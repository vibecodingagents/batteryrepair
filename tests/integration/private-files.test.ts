import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { getAuthorizedFile, streamPrivateFile } from "../../src/domains/files/repository";
import { actor, insertUser } from "../helpers/fixtures";

let ownerId: string;
let otherId: string;
let fileId: string;
let pendingId: string;
let invoiceId: string;

async function addFile(owner: string | null, status: string, classification = "customer_upload") {
  const id = crypto.randomUUID();
  const key = `private/${crypto.randomUUID()}`;
  const now = Date.now();
  await env.PRIVATE_FILES.put(key, "synthetic-file-body");
  await env.DB.prepare(
    "INSERT INTO file_objects (id,storage_key,bucket,owner_user_id,classification,mime_type,byte_size,status,download_name,is_demo,created_at,updated_at) VALUES (?,?,'private',?,?,?,?,?,?,1,?,?)",
  )
    .bind(id, key, owner, classification, "text/html", 19, status, "report<script>.html", now, now)
    .run();
  return id;
}

describe("private R2 downloads are reauthorized per request", () => {
  beforeEach(async () => {
    ownerId = await insertUser("owner");
    otherId = await insertUser("other");
    fileId = await addFile(ownerId, "ready");
    pendingId = await addFile(ownerId, "quarantined");
    invoiceId = await addFile(null, "ready", "invoice");
  });

  it("owner can stream a ready file with no-store, nosniff and attachment disposition", async () => {
    const file = await getAuthorizedFile(env.DB, actor(ownerId), fileId);
    expect(file).not.toBeNull();
    const res = await streamPrivateFile(env.PRIVATE_FILES, file!);
    expect(res!.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res!.headers.get("X-Content-Type-Options")).toBe("nosniff");
    // Active content types are never served inline.
    expect(res!.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(res!.headers.get("Content-Disposition")).toBe(
      'attachment; filename="report_script_.html"',
    );
    expect(new TextDecoder().decode(await res!.arrayBuffer())).toBe("synthetic-file-body");
  });

  it("denies anonymous, other customers, suspended owners and unready files identically", async () => {
    expect(await getAuthorizedFile(env.DB, null, fileId)).toBeNull();
    expect(await getAuthorizedFile(env.DB, actor(otherId), fileId)).toBeNull();
    expect(
      await getAuthorizedFile(env.DB, actor(ownerId, { profileStatus: "suspended" }), fileId),
    ).toBeNull();
    expect(await getAuthorizedFile(env.DB, actor(ownerId), pendingId)).toBeNull();
    expect(await getAuthorizedFile(env.DB, actor(ownerId), "not-a-uuid")).toBeNull();
  });

  it("admin access to invoices requires an MFA-assured session", async () => {
    const adminId = await insertUser("admin");
    expect(
      await getAuthorizedFile(env.DB, actor(adminId, { roles: ["admin"] }), invoiceId),
    ).toBeNull();
    expect(
      await getAuthorizedFile(
        env.DB,
        actor(adminId, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true }),
        invoiceId,
      ),
    ).not.toBeNull();
    // Admin does not get blanket access to customer uploads.
    expect(
      await getAuthorizedFile(
        env.DB,
        actor(adminId, { roles: ["admin"], twoFactorEnabled: true, mfaAssured: true }),
        fileId,
      ),
    ).toBeNull();
  });
});
