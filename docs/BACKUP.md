# Backup and restore

Two stores hold data: **MongoDB** (all records, audit log, outbox) and **file storage** (uploaded logos, brochures, videos, photos,
design PDFs, catalogue images). Generated PDFs/XLSX are produced on demand and need no backup.

## Daily backup configuration

### MongoDB – managed (recommended)
Enable the provider's continuous/point-in-time backups (e.g. MongoDB Atlas Cloud Backup) with:
- daily snapshots retained for 35 days, weekly for 12 weeks, and point-in-time restore for the last 7 days;
- snapshots stored in the same region as the bucket (data residency India if required).

### MongoDB – self-managed
Schedule a daily `mongodump` with the MongoDB Database Tools (not bundled with this project):

```powershell
mongodump --uri "$env:MONGODB_URI" --gzip --archive="D:\backups\fec-$(Get-Date -Format yyyyMMdd).archive.gz"
```

- Run from Windows Task Scheduler / cron at a quiet hour (e.g. 02:30 IST).
- Copy the archive off the server (another region/bucket) and keep 35 daily + 12 weekly copies.
- Encrypt archives at rest; they contain personal data and audit logs.

### Files
- **S3**: enable bucket versioning and a lifecycle rule (keep non-current versions 35 days); optionally cross-region replication.
- **Local storage** (`STORAGE_LOCAL_DIR`): copy the directory daily alongside the database dump, e.g. `robocopy .data\storage D:\backups\storage /MIR`.

Back up the database and files at about the same time; database records reference files by storage key.

## Restore

1. Put the app into maintenance (stop the app and the outbox worker) to avoid writes during restore.
2. Restore MongoDB:
   - Atlas: restore the chosen snapshot / point in time to the cluster (or to a new cluster and switch `MONGODB_URI`).
   - Self-managed:
     ```powershell
     mongorestore --uri "$env:MONGODB_URI" --gzip --archive="D:\backups\fec-20270105.archive.gz" --drop
     ```
3. Restore files: S3 – restore object versions as of the same time (or the replica bucket); local – copy the directory back.
4. Start the app; check `GET /api/health`, sign in, open a few exhibitors, download a pass PDF and an uploaded file.
5. In **Communications → Delivery log**, review `pending` messages before restarting the worker so restored messages are not re-sent unintentionally (each message has an idempotency key; delivered messages keep their status).
6. Record the restore in the audit/ops log.

## Rehearsal
Restore the latest backup into a separate staging database at least once before go-live and monthly during the event window
(December 2026 – January 2027). Verify record counts per collection and that a random sample of files downloads.
