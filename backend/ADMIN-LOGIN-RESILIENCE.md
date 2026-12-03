# Pangyo admin login resilience (2026-12-03)

Pilot only. Do not merge or deploy until staging and actual Edge validation pass. Existing URL, deployment ID, Script Properties, database, images and HQ integrations unchanged. Only root/Pangyo files changed.

- Entry: 10s config timeout, error code, explicit reconnect; no fallback to other stores.
- Auth: 30s client timeout (does not cancel server), no automatic signin retries. If signin succeeds, retry loadAdmin only; session remains in memory. Expired session returns to PIN entry. Existing draft key retained; read timeout 5s, writes not timed out. Existing ordering, saving, alerts retained.
- Health: 10s lightweight check and build label; no database probe. Server traces contain operation, build, request ID, duration and success, never arguments or raw errors.
- P2 optimization of rate-limit/session cleanup/DB locking deferred until live timings are available; do not remove lock.

## Release gate
1. Record actual current Apps Script deployment version and source; compare with base commit e465a9e8c5d486270967b29e63819b48858835dd. Preserve old version for rollback. Do not overwrite unreviewed live-only changes.
2. Run node backend/admin-login-test.cjs against a checkout of this branch. Mock tests are not actual browser/GAS tests.
3. Use a separate test project and copied/nonproduction Sheets. Test Edge normal/InPrivate/Chrome and mobile, correct/wrong PIN, timed-out signin, DB timeout and retry (one signin), session expiry, blocked draft storage, edit/re-auth/restore, save, preorder view and alerts, and diagnostics without secrets.
4. After approval, update EXISTING Pangyo deployment (Manage deployments → edit → new version), never new production URL. Merge only reviewed entry changes after pilot approval. Roll back via prior deployment version and Git revert if needed. Apply remaining stores separately only after Pangyo passes. Do not copy Pangyo DB identifiers or draft key to other stores.
