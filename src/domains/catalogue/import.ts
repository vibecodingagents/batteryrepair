import { GuardedBatch, GuardFailedError } from "../../lib/db/guarded-batch";
import type { Actor } from "../identity/actor";
import { authorize, CatalogueAdminError } from "./admin";
import { SLUG_RE } from "./visibility";

/**
 * Doc 06 staged CSV import for vehicle models/variants. Preview is a dry run;
 * commit creates DRAFT records only (never published), once per checksum.
 * Cells are data only — anything that looks like a spreadsheet formula is
 * rejected, so exported files can never execute in a spreadsheet.
 */
export const MODEL_HEADERS = [
  "category_slug",
  "brand_name",
  "brand_slug",
  "model_name",
  "model_slug",
  "market",
  "lifecycle_status",
  "variant_name",
  "variant_slug",
  "year_from",
  "year_to",
  "oem_variant_code",
  "source_url",
  "source_date",
] as const;
export const MAX_IMPORT_BYTES = 100_000;
export const MAX_IMPORT_ROWS = 100;

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

export interface PreviewRow {
  line: number;
  action: "create" | "skip_existing" | "error";
  label: string;
  errors: string[];
  values: Record<(typeof MODEL_HEADERS)[number], string>;
}

const FORMULA = /^[=+\-@\t\r]/;

async function sha256(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function previewModelImport(db: D1Database, actor: Actor | null, text: string) {
  await authorize(db, actor, "catalogue.edit");
  if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES)
    throw new CatalogueAdminError("invalid", "File is larger than 100 KB.");
  const rows = parseCsv(text.replace(/^﻿/, ""));
  if (rows.length === 0) throw new CatalogueAdminError("invalid", "The file is empty.");
  const header = rows[0]!.map((h) => h.trim());
  if (header.join(",") !== MODEL_HEADERS.join(","))
    throw new CatalogueAdminError("invalid", `Header must be exactly: ${MODEL_HEADERS.join(",")}`);
  const body = rows.slice(1);
  if (body.length === 0) throw new CatalogueAdminError("invalid", "No data rows.");
  if (body.length > MAX_IMPORT_ROWS)
    throw new CatalogueAdminError("invalid", `At most ${MAX_IMPORT_ROWS} rows per import.`);

  const { results: cats } = await db
    .prepare("SELECT id, slug FROM vehicle_categories")
    .all<{ id: string; slug: string }>();
  const catBySlug = new Map(cats.map((c) => [c.slug, c.id]));
  const seen = new Set<string>();
  const preview: PreviewRow[] = [];
  const thisYear = new Date().getUTCFullYear();

  for (const [i, cells] of body.entries()) {
    const values = Object.fromEntries(
      MODEL_HEADERS.map((h, j) => [h, (cells[j] ?? "").trim()]),
    ) as PreviewRow["values"];
    const errors: string[] = [];
    if (cells.length !== MODEL_HEADERS.length)
      errors.push(`Expected ${MODEL_HEADERS.length} columns, found ${cells.length}.`);
    for (const [k, v] of Object.entries(values)) {
      if (FORMULA.test(v)) errors.push(`${k}: values may not start with = + - @ (formula-like).`);
      if (v.length > 200) errors.push(`${k}: too long.`);
    }
    if (!catBySlug.has(values.category_slug)) errors.push("category_slug: unknown category.");
    for (const k of ["brand_slug", "model_slug", "variant_slug"] as const)
      if (!SLUG_RE.test(values[k]) || values[k].length > 80)
        errors.push(`${k}: must be lowercase-hyphenated.`);
    for (const k of ["brand_name", "model_name", "variant_name"] as const)
      if (!values[k]) errors.push(`${k}: required.`);
    if (values.market !== "IN") errors.push("market: only IN is supported.");
    if (!["current", "discontinued", "unknown"].includes(values.lifecycle_status))
      errors.push("lifecycle_status: current, discontinued or unknown.");
    const yf = values.year_from === "" ? null : Number(values.year_from);
    const yt = values.year_to === "" ? null : Number(values.year_to);
    for (const [k, y] of [
      ["year_from", yf],
      ["year_to", yt],
    ] as const)
      if (y !== null && (!Number.isInteger(y) || y < 1990 || y > thisYear + 1))
        errors.push(`${k}: invalid year.`);
    if (yf !== null && yt !== null && yf > yt) errors.push("year_from must not be after year_to.");
    try {
      if (new URL(values.source_url).protocol !== "https:")
        errors.push("source_url: must be https.");
    } catch {
      errors.push("source_url: required valid URL.");
    }
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(values.source_date) ||
      Number.isNaN(Date.parse(values.source_date))
    )
      errors.push("source_date: YYYY-MM-DD.");
    const key = `${values.category_slug}/${values.brand_slug}/${values.model_slug}/${values.variant_slug}`;
    if (seen.has(key)) errors.push("Duplicate row in this file.");
    seen.add(key);

    let action: PreviewRow["action"] = errors.length ? "error" : "create";
    if (action === "create") {
      const exists = await db
        .prepare(
          `SELECT 1 FROM vehicle_variants v JOIN vehicle_models m ON m.id = v.model_id JOIN vehicle_brands b ON b.id = m.brand_id
            WHERE m.category_id = ?1 AND b.slug = ?2 AND m.slug = ?3 AND v.slug = ?4`,
        )
        .bind(
          catBySlug.get(values.category_slug),
          values.brand_slug,
          values.model_slug,
          values.variant_slug,
        )
        .first();
      if (exists) action = "skip_existing";
    }
    preview.push({
      line: i + 2,
      action,
      label: `${values.brand_name} ${values.model_name} ${values.variant_name}`,
      errors,
      values,
    });
  }

  const checksum = await sha256(text);
  const counts = {
    create: preview.filter((r) => r.action === "create").length,
    skip: preview.filter((r) => r.action === "skip_existing").length,
    error: preview.filter((r) => r.action === "error").length,
  };
  const existing = await db
    .prepare("SELECT status FROM catalogue_imports WHERE checksum = ?")
    .bind(checksum)
    .first<{ status: string }>();
  if (existing?.status === "committed")
    return { checksum, rows: preview, counts, alreadyCommitted: true };
  if (!existing) {
    await db
      .prepare(
        "INSERT INTO catalogue_imports (id, kind, checksum, uploaded_by, status, row_count, error_count, created_at) VALUES (?, 'models', ?, ?, 'previewed', ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), checksum, actor!.userId, preview.length, counts.error, Date.now())
      .run();
  }
  return { checksum, rows: preview, counts, alreadyCommitted: false };
}

/** Commit an error-free previewed file. Creates brands/models/variants/sources as DRAFT. */
export async function commitModelImport(
  db: D1Database,
  actor: Actor | null,
  text: string,
  requestId: string,
) {
  const preview = await previewModelImport(db, actor, text);
  if (preview.alreadyCommitted)
    throw new CatalogueAdminError("stale", "This file was already imported.");
  if (preview.counts.error > 0)
    throw new CatalogueAdminError("invalid", "Fix all row errors before committing.");
  const now = Date.now();
  const ids = new Map<string, string>();
  const stableId = (kind: string, key: string) => {
    const k = `${kind}:${key}`;
    if (!ids.has(k)) ids.set(k, crypto.randomUUID());
    return ids.get(k)!;
  };
  const batch = new GuardedBatch(db).guarded(
    db
      .prepare(
        "UPDATE catalogue_imports SET status = 'committed', committed_at = ?1 WHERE checksum = ?2 AND status = 'previewed'",
      )
      .bind(now, preview.checksum),
  );
  const { results: cats } = await db
    .prepare("SELECT id, slug FROM vehicle_categories")
    .all<{ id: string; slug: string }>();
  const catBySlug = new Map(cats.map((c) => [c.slug, c.id]));
  for (const r of preview.rows.filter((x) => x.action === "create")) {
    const v = r.values;
    const brandId = stableId("brand", v.brand_slug);
    const modelKey = `${v.category_slug}/${v.brand_slug}/${v.model_slug}`;
    const sourceId = stableId("source", `${v.source_url}|${v.source_date}`);
    batch
      .add(
        db
          .prepare(
            "INSERT INTO vehicle_brands (id, slug, name, publish_status, is_demo) VALUES (?, ?, ?, 'draft', 0) ON CONFLICT(slug) DO NOTHING",
          )
          .bind(brandId, v.brand_slug, v.brand_name),
      )
      .add(
        db
          .prepare(
            `INSERT INTO vehicle_models (id, category_id, brand_id, name, slug, market, lifecycle_status, summary, publish_status, is_demo, updated_at)
             SELECT ?1, ?2, b.id, ?3, ?4, 'IN', ?5, NULL, 'draft', 0, ?6 FROM vehicle_brands b WHERE b.slug = ?7
             ON CONFLICT(category_id, brand_id, slug) DO NOTHING`,
          )
          .bind(
            stableId("model", modelKey),
            catBySlug.get(v.category_slug),
            v.model_name,
            v.model_slug,
            v.lifecycle_status,
            now,
            v.brand_slug,
          ),
      )
      .add(
        db
          .prepare(
            "INSERT INTO data_sources (id, source_type, reference, retrieved_at, license_status, public_attribution, is_demo) VALUES (?, 'oem_catalogue', ?, ?, 'unknown', NULL, 0) ON CONFLICT(id) DO NOTHING",
          )
          .bind(sourceId, v.source_url, Date.parse(v.source_date)),
      )
      .add(
        db
          .prepare(
            `INSERT INTO vehicle_variants (id, model_id, name, slug, year_from, year_to, oem_variant_code, publish_status, is_demo, updated_at)
             SELECT ?1, m.id, ?2, ?3, ?4, ?5, ?6, 'draft', 0, ?7 FROM vehicle_models m JOIN vehicle_brands b ON b.id = m.brand_id
              WHERE m.category_id = ?8 AND b.slug = ?9 AND m.slug = ?10`,
          )
          .bind(
            crypto.randomUUID(),
            v.variant_name,
            v.variant_slug,
            v.year_from === "" ? null : Number(v.year_from),
            v.year_to === "" ? null : Number(v.year_to),
            v.oem_variant_code || null,
            now,
            catBySlug.get(v.category_slug),
            v.brand_slug,
            v.model_slug,
          ),
      );
  }
  batch.add(
    db
      .prepare(
        "INSERT INTO audit_events (id, actor_id, action, resource_type, resource_id, request_id, outcome, metadata, occurred_at) VALUES (?, ?, 'catalogue.import_committed', 'catalogue_import', ?, ?, 'success', ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        actor!.userId,
        preview.checksum.slice(0, 16),
        requestId,
        JSON.stringify(preview.counts),
        now,
      ),
  );
  try {
    await batch.run();
  } catch (err) {
    if (err instanceof GuardFailedError)
      throw new CatalogueAdminError("stale", "This file was already imported.");
    throw err;
  }
  return preview.counts;
}
