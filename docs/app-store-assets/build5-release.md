# iOS 1.0.1 (5) — 2026-12-01

## Scope
Current working tree based on commit 341cfed, including the existing account deletion changes.
- CKP Corporation branding and app icon.
- Account → Change Password.
- Production API: https://api.ckpno1.com.
- Permanent account deletion remains available.
- Removed an unused layout variable from the password-change screen.

## Validation
- App TypeScript and Expo lint passed with no warnings after cleanup.
- Server TypeScript and contract consistency passed; 341 tests passed across 14 files.
- Production health and App Review account login returned 200.
- Incorrect current password was rejected with 401 INVALID_CREDENTIALS; review account password was not changed.
- Icon verified as 1024×1024 with no alpha channel.
- Native scene lifecycle fix preserved.

## App Store Connect
- Version ID: 6259bcd9-0105-4f4e-832a-6446a9983cb3.
- Version 1.0.1, build 5; automatic release after approval.
- Korean release notes and private review notes updated; review login preserved.
- Archive succeeded; bundle version 1.0.1/build 5 and production API URL verified.
- Release simulator build succeeded; iOS/iPadOS 27.2 login screens and new logo visually verified on iPhone 17 Pro Max and iPad Pro M4 simulators. No physical-device test is claimed.
- Apple upload/export succeeded. Some precompiled framework dSYM files were absent, producing non-blocking upload warnings (reduced crash symbolication for those frameworks).
- Apple processing COMPLETE, build VALID: fcdb2616-a62a-40fb-b970-623a567cf0ce.
- Submitted 2026-12-01 09:40:22 KST; review submission ID 2a8651b1-7ebe-4634-959b-ef322da4faae.
- Independently verified version 1.0.1/build 5: WAITING_FOR_REVIEW, releaseType AFTER_APPROVAL.
- This update is submitted, not yet approved or publicly released. Existing 1.0 remains available.
