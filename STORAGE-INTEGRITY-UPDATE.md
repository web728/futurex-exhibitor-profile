# Private media integrity and fabricator deposit notice

## What changed
- Stall Design shows the configured deposit amount/currency, explains that an external fabricator pays the organizer directly by DD, and distinguishes self-fabrication. Existing configured amounts, declarations, approvals and payment workflows are unchanged.
- An upload must pass a storage size check (S3 HEAD or local stat) before metadata is attached. Catalogue/design submission checks ownership, file kind and actual availability. A missing legacy asset is named in the submission error instead of silently accepting the reference.
- Authorized downloads check existence/size before creating signed URLs, and return a clear 404 for missing objects or 503 when verification is unavailable. Private storage and original access checks remain intact.
- Production storage must be explicit; relative local storage is rejected to avoid writing into disposable release folders. Existing S3 keys and database records are unchanged.

## Hostinger configuration
Use the same existing private R2 bucket with:
  STORAGE_PROVIDER=s3
  S3_BUCKET=futurex-exhibitor-connect
  S3_REGION=auto
  S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
  S3_FORCE_PATH_STYLE=true
  S3_ACCESS_KEY_ID=<existing or rotated access key>
  S3_SECRET_ACCESS_KEY=<existing or rotated secret key>

The endpoint must not include the bucket name. Do not make the bucket public. Keep any existing local directory/backup intact. The application does not automatically move or delete any asset or change its key. Rotating credentials on the same bucket does not delete stored objects; verify new credentials before revoking an old one.

## Read-only inventory
Run from a trusted local checkout or server with the same production DB/storage environment; do not share the .env. Install project dependencies as usual. Choose a private output directory outside the Git repository.
  npx tsx scripts/audit-storage.ts --output /absolute/private/path/storage-audit.csv

Optionally compare a confirmed old local storage root (the folder containing event-ID subfolders):
  npx tsx scripts/audit-storage.ts --local-dir /absolute/old/storage --output /absolute/private/path/storage-audit-with-backup.csv

R2 checks use HEAD, not full file transfer. The CSV lists company, metadata ID, file name, exact key, expected size, and storage status for each non-deleted/non-infected asset record (including obsolete uploads). 'available' means matching size, not a full content hash check. 'missing' means the selected backend reported not found; 'storage_error' means no conclusion could be made. If a local candidate exists, it is SHA-256 verified against MongoDB metadata before the report labels it verified_original. The audit writes only a new CSV and never modifies MongoDB or files. It does not restore any files. It can take time for large inventories.

## Recover existing missing assets
1. Download Reports > Media ZIP Export. Read missing-files.csv for currently referenced submitted files. The audit includes older/draft records as well; do not ask exhibitors to re-upload obsolete records.
2. Search the exact object key in the same R2 bucket. Check Hostinger previous releases/backups and prior storage providers. Preserve existing backups. A signed URL does not prove an object exists.
3. If original bytes are found, verify size and SHA-256 before restoring the same key in R2, or replace the attachment through the portal. Back up first and never overwrite an existing valid object. If no original survives, the exhibitor or admin must re-upload the file using an existing authorized form edit/unlock. A currently valid attachment need not be replaced.
4. Verify one affected and one unaffected exhibitor, upload a fresh logo/PDF, submit, open the file after a reload, then check media export. Check again after deployment/restart.
5. Keep the bucket private. Do not publish the audit report, credentials, or signed links.

This update cannot reconstruct missing file bytes, and no production database, bucket, deployment or backup was accessed or changed.
