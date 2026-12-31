# iOS 1.0.2 (6) — 2026-12-08

## Scope
Working tree based on 34f1651 with current user changes retained.
- Monthly sales charts, totals and client/pharmaceutical-company detail filters.
- Current-month EDI client status and duplicate-submission prevention.
- Medicine unified search and ingredient button.
- White launch background.

## Release fixes
- Restored the existing iOS scene-lifecycle plugin registration omitted from app.json.
- Restored login-screen deletion link for pending users and prior self-service public deletion/privacy pages.
- Removed temporary deletion-module test alias; tests now exercise the real implementation.
- Restored deletion migration in development/test DB, aligned sales fixture and medicine response-field expectations.
- Restored deleted-login block for registration/access/file tokens and account locks around EDI writes; added stale-cache regression test.

## Validation / deployment
- Generated Expo Router types for newly added routes.
- Production App Review login, sales filters/monthly/month detail and EDI client status returned 200 before deployment.
- Initial concurrent test run encountered resource-related timeouts; sequential verification in progress.
- Build and final upload/review status: pending.
- App Store version: 7bb992ec-dddd-468e-809a-da1bcc82f43d.
- Review submission draft: 00accbf4-3a6f-45e9-80b7-f70173ba2af4.
- Release automatically after approval.

## Resume 2026-12-10
- Sequential server verification completed: 369 tests across 16 files passed.
- Server deployed with rollback archive: /opt/ckp/releases/build6-20261210/server-before.tar.gz.
- Production health, review login, sales filters/monthly/detail, EDI status and medicine lookup returned 200 after deploy.
- Existing ckpno1.com deletion page had reverted to email/phone instructions. Self-service deletion and privacy pages are now served at https://api.ckpno1.com/delete-account.html and /privacy.html. Native login/account links and pending App Store privacy/review links updated.
- Disposable pending account: registration 201, deletion 200, immediate ID reuse blocked. No existing customer account was deleted.
- App typecheck and lint passed; limited native build concurrency to avoid previous resource contention.
