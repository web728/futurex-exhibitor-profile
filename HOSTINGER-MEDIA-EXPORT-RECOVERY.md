# Hostinger media ZIP export recovery
Production log: ENOENT while reading a logo under the current release's nodejs/.data/storage directory. MongoDB contains file metadata and storage keys, not the original file bytes. A release-specific directory must not be used as persistent upload storage. A missing local file previously caused the complete POST /api/exports/media request to return HTTP 500.

## Code changes
- Export available submitted logos, brochures, videos, photos and designs, even if other stored files are missing or a source stream fails. Stage one asset at a time in private temporary disk storage; no unbounded aggregate in-memory server buffer. Clean temporary files after streaming, failure or cancellation. A 512 MiB per-export limit returns a clear 413 requesting a smaller company selection. Large browser downloads still require sufficient client memory/disk.
- ZIP includes manifest.csv, EXPORT-SUMMARY.txt and missing-files.csv when necessary. Partial ZIP name and UI warning explicitly report unavailable files; no placeholder/dummy image. Missing metadata, deleted or infected assets, wrong company/type and failed reads are excluded. Existing admin/event scope and publication-consent switch retained. Duplicate company folder names disambiguated. A ZIP with zero available media contains only reports.
- All login, email, approval and upload/preview code from the 23 December login-session-mail archive retained. No live database or file migration performed.

## Recover actual missing uploads (separate from code update)
The log points to local storage, not an S3 response. Do not blindly switch backends: asset keys do not identify which backend originally stored each object. Back up the existing files and database first. If using local storage, move/copy retained release storage to a private, writable persistent directory outside hbuilds/versions and outside any web-served document root. The exact directory must be confirmed with the hosting provider.

Example SSH inspection (read-only):
  find "$HOME/domains/portal.odishaminingexpo.com/hbuilds/versions" -type d -path '*/nodejs/.data/storage' -print

If previous release directories exist, use File Manager or SSH to COPY contents from each verified storage directory to a permanent private directory, preserving the event/company/kind/object hierarchy; do not overwrite existing files. Check the copied objects against available metadata (size and SHA-256). For example, after creating and confirming the destination:
  mkdir -p "$HOME/futurex-private-storage"
  chmod 700 "$HOME/futurex-private-storage"
  rsync -av --ignore-existing "/absolute/path/to/verified/old/nodejs/.data/storage/" "$HOME/futurex-private-storage/"

Set STORAGE_PROVIDER=local and STORAGE_LOCAL_DIR to the actual absolute persistent directory, e.g. /home/u423551357/futurex-private-storage if confirmed. Restart/redeploy and verify one old logo plus a new test upload. Do not delete old sources. If previous versions/backups are gone, the missing original bytes must be restored from backup or re-uploaded; the export cannot recreate them.

For durable R2/S3 instead, configure STORAGE_PROVIDER=s3 with the existing private bucket, region, endpoint and existing access credentials, *after* verifying all current object keys are present; copy local originals under identical storage keys when necessary. Back up and validate before changing provider. Do not publicly expose files or credentials.

Deploy source with npm ci, npm run lint -- --max-warnings=0, npm run typecheck, npm run test:unit, npm run build. Test Reports > Media ZIP Export with selected companies, and inspect the summary and missing-files.csv. Verify a normal ZIP with all sources available, then a partial ZIP with an unavailable file. No production access or real storage migration was performed. 
