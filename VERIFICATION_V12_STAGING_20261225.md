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

## Authorized functional testing — blocked pending user sign-in

The user subsequently authorized tester-only functional and authorization testing, synthetic imports in gated stages of 1, 5 and 71 products, and documentation-only commits to develop/cloudflare-v1.2. This file records evidence only and changes no application, migration, workflow or deployment configuration.

Native Chrome accessibility capture failed twice. An alternative staging browser opened the login form but had no authenticated session. No password or token was requested for sharing. No authenticated application writes or import stages were executed.

A synthetic stage-1 XLS fixture was prepared locally: 2 sheets, header row 4, 1 product, 1 unique product ID, 0 variations, 1 importable row, 0 review rows, 0 errors, unset source cost and preserved leading-zero codes. These are local file-parser checks only, not deployed database or UI success.

The update-token revocation is authorized but not yet confirmed. User-side revocation of only torishu-manager-v1.2-update is required; other tokens and OAuth rights must remain unchanged.

## Pending gates

- Actual Firebase login/logout/session retention on the new version.
- Existing UI, product/report writes and persistence, four-role read and write authorization, cross-store isolation, offline input protection and responsive layouts.
- Deployed stage-1 import, then stage-2/3 only after prior-stage acceptance including data preservation and performance observations.
- Import classification, units, external/variation identities, independent flags, unset/zero cost, duplicate protection, controlled interruption/resume and audit records.
- Actual Worker CPU mean/P50/P95/P99/max where available, CPU limit errors, API timings/errors, D1/account usage changes and 71-item request count.
- No production readiness or free-tier stability conclusion can be drawn while these remain unverified.

Normal use, automatic builds and manual deployments remain stopped. Only approved testers may participate after sign-in. No extra deployment, migration, cloud restore, real catalog import, bulk deletion, payment or other-project change is authorized. Stop on unexpected changes, errors, timeouts or CPU-limit failure; do not blindly retry.
