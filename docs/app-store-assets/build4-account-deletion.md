# Build 4 — account deletion remediation

## Change
- Signed-in users: Account → 계정 영구 삭제 → confirmation → permanent deletion and local sign-out.
- Pending/unapproved users: login screen → account deletion link → existing credentials → deletion. No approval, new account, password creation, email or phone required.
- Existing build 3 direct URL also leads to the working form: https://ckpno1.com/delete-account.html.
- Deletes full app user row (including password, contact and financial profile fields), manager profile, inquiries and refresh sessions. Client business records remain with the departed user's assignment removed.
- Retained settlement/sales rows and EDI rows use a random detached subject, not the former login ID. Original login cannot inherit retained records on reuse.
- Settlement records expire one calendar year after their creation date. EDI photos/submissions expire six calendar months after registration. This applies to deleted accounts; active users' operational records are not bulk-purged.
- Missing historical dates expire immediately. Shared image objects are not removed while another business record references them. Failed storage deletes remain queued for retry.
- Old access/file tokens are blocked using a one-way ID digest until the previous token lifetime plus a one-day safety margin expires. Same-ID registration is blocked for that interval.

## Deployment
- Additive migration: ckp-server/migrations/003_account_deletion.sql.
- Systemd service and timer: deploy/systemd/ckp-retention.*. Runs every minute using the existing server environment; no secrets stored in unit files.
- Code/web rollback backup on production: /opt/ckp/releases/before-account-deletion-mPuQhN.
- Existing accounts were not deleted during deployment. Only newly created disposable verification accounts were used for deletion testing.

## Validation
- Server: 341 tests passed (14 files), typecheck/build and app/server contract consistency check passed.
- App: TypeScript and Expo lint passed; web export and iOS simulator Release build succeeded.
- Production web: pending account permanent deletion completed; subsequent login returned 401.
- Production storage: disposable object put → durable purge queue → removal verified; worker reported zero failures.
- iOS 27.2 iPhone 17 Pro Max simulator: launch/login, account screen, confirmation/cancel verified.
- iPadOS 27.2 iPad Pro M4 simulator: launch/login and permanent deletion completed; success message and sign-out observed.
- The same previously logged-in account on iPhone was denied access and returned to login on the next authenticated request.
- No physical-device testing is claimed. Archive/upload status is recorded after completion.

## Apple submission blocker observed
App Store Connect API returned FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED. Browser Business page showed the Developer Program License Agreement update requiring the Account Holder, while the free-app agreement was active with a new agreement available. User is checking with the Account Holder. Do not describe this build as submitted until Apple confirms its review state.

## Final release state (2026-11-23)
- Archive succeeded: /Users/apartmentary/Library/Developer/CKPRelease/CKP-build4.xcarchive; verified version 1.0.0, build 4.
- Upload/export attempt failed with Apple's required-agreement error. Offline export also cannot complete because this Mac has development identities only; distribution signing requires the Apple service used by the previous release.
- Browser rechecked: build 3 still selected, 5.1.1 rejection unresolved, not submitted for a new review. Developer Program License Agreement warning remains on the Chankook Na Business page.
- Review-only deletion account ckp_delete_review4 is approved, login verified, no assigned clients. Its generated credentials are stored outside the repository in CKPRelease/build4-deletion-review-account.json (mode 0600); not yet sent to Apple.
- Draft response: build4-review-reply-ko.md. Do not send until build 4 is uploaded and the deletion-test credentials are added to private Review Notes.
- Account Holder acceptance is required before retrying upload; no new submission has been claimed or performed.
