# Ver.1.2 staging update verification — 2026-12-25 JST

## Scope and fixed release

- Worker: torishu-manager-staging only.
- Application commit: 4ca40a411d25759d145712edfb63d15428ad54b2.
- Approved source files: 64; built delivery artifacts: 20. Hash checks passed without rebuilding.
- Deployment CLI invocation: 1; database commands from deployment script: 0.
- Update completed 18:07:00–18:07:59 JST.
- Previous version: 627b836e-6382-4459-924a-c3086637024b.
- Active version: 65df21b2-4dd5-49f0-b8b0-234159881528.
- Previous deployment: 48315a8f-80ee-4f63-8b41-985b64531bc2.
- Active deployment: c7ba9d07-405e-41fb-8cf9-dc0e973f96ec.
- Single-version 100% traffic verified by update script and user dashboard review.
- Internal Wrangler HTTP retry count was not independently measured; one CLI invocation is not a claim of one HTTP request.

## Database preservation — passed

Post-update backup completed 18:08:51–18:09:02 JST. SQL export size was 31,520 bytes. File hashes matched the immediately preceding backup and the post-0004 reference. Actual SQL, bookmark values and private logs remain outside GitHub.

All 30 application/migration tables and 92 records matched; schema and SQLite sequences matched. Migration history retained exactly 0001 through 0004. Local quick_check succeeded. Local and remote foreign_key_check reported zero violations. Existing zero costs and NULL-capable schema were preserved; newly saving an unset cost in the deployed application is not yet tested.

## Bindings — script checks passed

The deployment script checked the expected D1 binding, Firebase provider/project variables, FIREBASE_API_KEY secret name and secret_text type, ASSETS binding, both rate-limiter namespaces and limits, compatibility date and subdomain configuration. Secret values were neither retrieved nor compared. Full deployed asset bytes were not downloaded for an independent comparison.

## Account dashboard — user-reported snapshot

Workers Free; payment method absent before update; Workers requests 0/100,000; observability events 0/200,000; D1 reads approximately 1,220/5,000,000 rows, writes 0/100,000 rows; storage 339.97 kB/5 GB; databases 1/10. Values are a time-specific dashboard snapshot, may lag and do not establish ongoing capacity or CPU stability. Shared account usage includes other applications.

Automatic builds remain disabled. The connected build branch remains develop/cloudflare-v1.1. The user confirmed no THUMB BATTLE update. Main, GitHub Pages and other projects were not modified.

## Authorized functional testing — initial preparation

The user subsequently authorized tester-only functional and authorization testing, synthetic imports in gated stages of 1, 5 and 71 products, and documentation-only commits to develop/cloudflare-v1.2. This file records evidence only and changes no application, migration, workflow or deployment configuration.

Native Chrome accessibility capture failed twice. An alternative staging browser opened the login form but had no authenticated session. No password or token was requested for sharing. No authenticated application writes or import stages were executed.

A synthetic stage-1 XLS fixture was prepared locally: 2 sheets, header row 4, 1 product, 1 unique product ID, 0 variations, 1 importable row, 0 review rows, 0 errors, unset source cost and preserved leading-zero codes. These are local file-parser checks only, not deployed database or UI success.

The update-token revocation is authorized but not yet confirmed. User-side revocation of only torishu-manager-v1.2-update is required; other tokens and OAuth rights must remain unchanged.

## Pending gates at initial preparation (see progress below)

- Actual Firebase login/logout/session retention on the new version.
- Existing UI, product/report writes and persistence, four-role read and write authorization, cross-store isolation, offline input protection and responsive layouts.
- Deployed stage-1 import, then stage-2/3 only after prior-stage acceptance including data preservation and performance observations.
- Import classification, units, external/variation identities, independent flags, unset/zero cost, duplicate protection, controlled interruption/resume and audit records.
- Actual Worker CPU mean/P50/P95/P99/max where available, CPU limit errors, API timings/errors, D1/account usage changes and 71-item request count.
- No production readiness or free-tier stability conclusion can be drawn while these remain unverified.

Normal use, automatic builds and manual deployments remain stopped. Only approved testers may participate after sign-in. No extra deployment, migration, cloud restore, real catalog import, bulk deletion, payment or other-project change is authorized. Stop on unexpected changes, errors, timeouts or CPU-limit failure; do not blindly retry.

## Stage 1 progress — 2026-12-25 19:17 JST

The user completed the actual Firebase sign-in. The agent observed the staging-A owner membership, dashboard with the pre-existing submitted report, and the two existing products (prices 0 and 128; existing costs 0). No credentials or tokens were shared or read.

One synthetic XLS was uploaded through the application UI. It contained two sheets; the product sheet was detected at header row 4 with one candidate, while the reference sheet produced zero candidates. The leading-zero code/barcode were visible in the preview. The management unit was explicitly set to the existing UI option for skewers. The server preview classified the item as new, with price 123. Save was invoked once, and the UI reported completion. Import history showed 2026/12/25 19:17:11, new=1, updated=0, unchanged=0.

Synthetic product identifier: 65bfd63a-9c8f-4b7d-8b3d-4b61bc510712. Synthetic external product identifier: TORISHU-QA-20261225-A01-001; no variation. Product list showed price 123, unset cost, the chosen unit and management targets off. After a page reload, the authenticated membership remained available, and the same new product and both existing products were displayed. This confirms application persistence through the deployed API; independent D1 record/audit/whole-database preservation verification is still pending.

This was the only import-save operation in this test. Session creation and ordinary read requests also occurred. Browser automation's first unit-selection attempt targeted the background data-scope dropdown and failed because the requested unit option was not present; the scope remained unchanged, and no API save resulted. The correct dialog-scoped control was then selected. This is a test-tool selection issue, not an application/API failure.

Stage 1 is NOT marked fully passed: actual Cloudflare CPU percentiles, CPU-limit errors, API timing/error counts, D1/account usage deltas, direct duplicate/tenant/audit checks and full protected-data comparison remain unverified. No five- or 71-item import has been run. Do not reuse the pre-test 92-record equality check unchanged after this authorized insertion; compare baseline protected records separately from expected test additions and session/revision/audit changes.

No logout/relogin persistence test, independent checkbox editing/reimport test, XLSX import, interruption/resume, or new-version four-role tests have yet been completed. Mobile-sized rendering was observed, but full device-size and actual-device coverage are not claimed. The application title/login still says Ver.1.1 while the inner footer says Ver.1.2; this observed labeling mismatch is recorded without changing code or deployment.

The desktop environment entered a reconnecting state after the successful UI checks. Further application writes are paused. Token revocation confirmation and user dashboard CPU/quota observations have been requested. No additional deployment, migration, restore, deletion, settings or payment changes were performed. Normal use remains stopped.
