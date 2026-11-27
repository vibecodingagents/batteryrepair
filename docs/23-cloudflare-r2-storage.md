# 23 — Cloudflare R2 storage and media

Use separate public product-media and private file buckets in each environment. D1 stores asset metadata, classification, checksums, byte sizes, MIME type, review status, retention and authorized resource relation; never store image blobs in D1. Keep private buckets without public development URLs or public custom domains. Public media is only reviewed, licensed catalogue images, service illustrations and brand assets. Do not place diagnostic photos, VINs, invoices or vendor onboarding evidence in public media.

## Upload lifecycle
Authorize authenticated uploader or scoped verified guest upload grant; validate target resource, allowed type, declared length, size/rate limit. Use random immutable storage keys, not filename or phone number. Stream upload with a hard byte limit; check magic bytes and safely decode permitted images. Quarantine new uploads in private storage. Enforce scanning and content validation before release; if approved scanning service unavailable, hold the file rather than treating it safe. Strip unnecessary metadata and generate responsive variants via approved offline/build processing (avoid paid transformations by default). Reject active HTML/SVG for untrusted files. Verify object exists and checksum before marking ready in D1. Handle R2/D1 non-atomicity via pending state, retries and orphan cleanup. No direct user-chosen bucket keys.

## Access rules
Public assets: use content-hashed immutable keys and long CDN TTL only after review. Public custom domain may be `media.batteryrepair.in` after DNS approval. For removals or rights revocation, unpublish reference, purge cached copy and remove object as required. Private download: use authenticated Worker endpoint that joins file metadata to owner, active branch/job/assignment, role and consent status before each stream. Set `Cache-Control: private, no-store`, correct content type, nosniff and safe content-disposition. No public enumeration. Do not log signed URLs or raw object keys containing private data. Exceptional short-lived signed R2 S3 URLs may be issued only after authorization with documented expiry and revocation limitations; sensitive vendor material uses reauthorized streaming by default. A vendor has no blanket access to customer attachments.

## Operations
Delete expired quarantine objects and orphan objects only after verified DB reference check and grace period. Respect audit and statutory retention, deletion requests and legal hold. Keep encrypted off-platform recovery copies where required and approved; a second R2 bucket alone is not protection from account compromise. Restore-test representative metadata + files in nonproduction. Monitor storage bytes, Class A/B operations and abnormal downloads; no unbounded list calls or public upload. R2 usage can exceed included allowance.

## Tests
Public asset loads; unpublished image denied; invalid file rejected; over-limit upload stops; customer A cannot fetch B's invoice; vendor suspension or consent withdrawal denies download; expiry and stale token rejected; orphan cleanup idempotent; private cache bypass. Verify no private file references in SEO, GA4, HTML, public API or logs.

References: https://developers.cloudflare.com/r2/ ; https://developers.cloudflare.com/r2/api/workers/workers-api-reference/ ; https://developers.cloudflare.com/r2/api/s3/presigned-urls/
