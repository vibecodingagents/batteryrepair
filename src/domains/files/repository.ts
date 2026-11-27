import { ADMIN_ROLES, hasRole, type Actor } from "../identity/actor";

export interface AuthorizedFile {
  id: string;
  storageKey: string;
  mimeType: string;
  byteSize: number;
  downloadName: string | null;
}

const SAFE_NAME = /[^A-Za-z0-9._-]/g;

/**
 * Join file metadata to the caller's scope before every stream (doc 23).
 * Phase 0 scope: owner may read own ready private files; admins (MFA-assured,
 * enforced by caller policy) may read ready system/invoice files. Branch,
 * job, assignment and consent joins are added with those domains.
 * Returns null for both "missing" and "forbidden" so IDs cannot be probed.
 */
export async function getAuthorizedFile(
  db: D1Database,
  actor: Actor | null,
  fileId: string,
): Promise<AuthorizedFile | null> {
  if (!actor || actor.profileStatus !== "active") return null;
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return null;
  const isAdmin = hasRole(actor, ADMIN_ROLES) && actor.mfaAssured;
  const row = await db
    .prepare(
      `SELECT id, storage_key, mime_type, byte_size, download_name
         FROM file_objects
        WHERE id = ?1 AND bucket = 'private' AND status = 'ready'
          AND (owner_user_id = ?2 OR (?3 = 1 AND classification IN ('invoice','system')))`,
    )
    .bind(fileId, actor.userId, isAdmin ? 1 : 0)
    .first<{
      id: string;
      storage_key: string;
      mime_type: string;
      byte_size: number;
      download_name: string | null;
    }>();
  if (!row) return null;
  return {
    id: row.id,
    storageKey: row.storage_key,
    mimeType: row.mime_type,
    byteSize: row.byte_size,
    downloadName: row.download_name
      ? row.download_name.replace(SAFE_NAME, "_").slice(0, 100)
      : null,
  };
}

const INLINE_SAFE = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf"]);

/** Stream an authorized private object with no-store, nosniff and safe disposition. */
export async function streamPrivateFile(
  bucket: R2Bucket,
  file: AuthorizedFile,
): Promise<Response | null> {
  const object = await bucket.get(file.storageKey);
  if (!object) return null;
  const type = INLINE_SAFE.has(file.mimeType) ? file.mimeType : "application/octet-stream";
  const name = file.downloadName ?? `file-${file.id.slice(0, 8)}`;
  return new Response(object.body, {
    status: 200,
    headers: {
      "Content-Type": type,
      "Content-Length": String(object.size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}
