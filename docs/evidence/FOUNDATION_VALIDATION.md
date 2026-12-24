# Cloud Frame foundation verification

Date: 24 December 2026. Checkout: `/Users/DELL/Desktop/SE/cloud_frame`. Branch: `codex/engineering-foundation`.

## Passed on the Mac

- Pinned dependency installation via `npm ci`; package audit at install reported zero known vulnerabilities. This is not an independent supply-chain assessment.
- Project-local PostgreSQL setup on loopback port 55439, with generated password and no system service installation.
- Migration 001 applied; repeated migration preserves existing records.
- TypeScript strict type checking via `npm run typecheck`.
- OpenAPI structural/schema checks: 11 operations and 13 schemas.
- All 13 integration/HTTP tests passed in the final checkout. Tests use a uniquely named temporary PostgreSQL schema and remove that schema after completion.
- Authenticated gstack browser walkthrough: connected with the generated token, created a project and simulated instance, observed running, stopped it, confirmed deletion and observed retained volume metadata. Browser console reported no errors. Desktop and 390 px mobile screenshots were visually inspected; mobile document width equalled viewport width (390 px), with no horizontal overflow.
- Git ignores `.env`, `.local/`, raw hardware evidence and private discovery worksheets.

## Test coverage

1. Repeated migration without data loss.
2. Project/create/stop/start/restart/delete workflow with retained volume and released compute.
3. Idempotent replay with current operation state; changed-input conflict.
4. Concurrent duplicate requests allocate once.
5. Concurrent distinct requests cannot oversubscribe project quota or leave partial intents.
6. Node capacity across projects; disabled-node rejection.
7. Start reacquires quota after other workloads consume freed capacity.
8. Cross-project read/mutation/poll/replay denial; revoked-actor denial.
9. Conflicting action rejection and idempotent deletion.
10. Unknown adapter outcome retains reservation; another worker reconciles existing allocation.
11. Paused stale worker cannot overwrite a newer generation or resurrect a deleted resource.
12. Bounded retry exhaustion remains reconciling with retained reservations.
13. HTTP authentication, origins, input/media/size errors, asynchronous responses and live response validation against OpenAPI schemas.

## Pending / limits

The initial authenticated browser action was temporarily blocked by an approval-review usage limit. After review resumed accepting actions, the walkthrough completed. A full keyboard/screen-reader accessibility audit remains pending. Browser checks cover this small development console only.

The GitHub Actions workflow is authored but has not run remotely; no remote repository or push exists. No real VM, Dell host command, network-isolation test, filesystem-retention test, workload benchmark, backup/restore test or production IAM acceptance has occurred. Simulator records are not real VM evidence. M0/M1/M2/M5 gates remain open.

The console and database were started locally for verification. `npm run dev` binds 127.0.0.1:4310 and includes the simulator worker. Stop the app with Ctrl+C; stop only the managed project database using `npm run db:stop`. Keep `.env` and `.local` local to this Mac.
