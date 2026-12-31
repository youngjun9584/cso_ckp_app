# CKP-CSO App Store 제출 작업 기록

확인일: 2026-10-28 (한국 시간). **심사 제출 완료 — WAITING_FOR_REVIEW.**

## 대상

- App Store Connect 앱: https://appstoreconnect.apple.com/apps/6827014506/distribution/ios/version/inflight
- 앱 이름: CKP-CSO / Apple ID: 6827014506
- 번들 ID: com.ckp.cso
- 버전 화면: 1.0 (로컬 앱 버전 1.0.0)
- Expo 프로젝트: @parkbears-team/ckp

## 등록한 항목

- 버전 설명, 프로모션 텍스트, 검색 키워드, 지원 URL, 저작권 저장.
- 연령 등급 설문 저장: 4+, 대한민국 전체.
- 개인정보처리방침 URL: https://ckpno1.com/privacy.html
- 개인정보 선택 사항 URL: https://ckpno1.com/delete-account.html
- 개인정보 데이터 유형 11개와 각 항목의 사용 목적/신원 연결/광고 추적 여부 저장.
  - 이름, 이메일 주소, 전화번호, 주소, 사진 또는 비디오, 기타 사용자 콘텐츠, 검색 기록, 사용자 ID, 제품 상호 작용, 실적 데이터, 기타 진단 데이터.
  - 앱 기능 목적, 신원에 연결됨, 광고 추적 미사용. 서버 요청 로거의 URL/IP/요청 시간/오류 기록 및 회원/EDI/거래처 저장 기능을 기준으로 작성.
- 사용자가 게시 동의 문구 수락을 승인한 뒤 개인정보 게시 완료. 화면에서 "용준 박 님이 몇 초 전에 게시함"을 확인함. privacy-published.png에 증거 보관.
- 가격은 무료, 앱 제공 지역은 대한민국 1개로 설정. 배포 방법은 기존 공개 설정 유지.

## 심사 계정

- 사용자가 기존 심사 전용 계정의 Apple 심사팀 제공을 승인함.
- 계정 정보는 ../play-store-assets/README.md의 기존 자료 참조. 이 파일에 비밀번호를 중복 기재하지 않음.
- 운영 API에서 로그인과 거래처 조회가 모두 HTTP 200임을 확인.
- 사용자가 제공한 담당자 이름/성/국제 형식 전화번호와 승인된 이메일 peopleusdeveloper@gmail.com, 심사 계정, 영어 심사 메모 저장 완료. 연락처 필수값 오류가 사라지고 저장 버튼이 비활성화됨을 확인함.
- 개인정보 게시 동의와 테스트 계정의 Apple 심사팀 제공 모두 사용자 승인 완료.

## iOS 빌드

- 배포용 빌드는 서명 자격증명이 없어 중단됨. App Store Connect에는 빌드 없음.
- EAS 원격 iOS buildNumber는 현재 4. 완성된 배포용 빌드는 없음.
- 사용자가 직접 Apple 로그인/2단계 인증을 완료했으나, EAS가 "You have no team associated with your Apple account"로 실패함. 로그인 자체는 성공, 개발자 팀 조회/서명 준비 단계 실패. 사용자 비밀번호를 받거나 입력하지 않았음.
- 터미널 제목: Apple Developer 인증 · CKP iOS 배포
- 터미널 handle: term_f6407b74-4956-44e8-97ef-3e24ee9852d5 (출력 cursor 71, 빌드 명령 실패 후 셸)
- 원래 명령: ckp-app 폴더에서 npx eas-cli@latest build --platform ios --profile production --no-wait
- 같은 계정으로 빌드를 반복하기 전에 앱 소유 팀의 개발자/서명 권한을 해결할 것.
- 브라우저 developer.apple.com/account에서 현재 계정이 "용준 박 (대기 중)", "멤버십을 구입하시기 바랍니다" 상태임을 직접 확인함. 증거: apple-membership-pending.png.
- App Store Connect 앱은 Chankook Na 팀에 속함. 현재 계정은 App Store Connect에 접근하지만 서명 가능한 개발자 팀을 조회하지 못함. 팀이 개인 등록인지 조직 등록인지는 아직 확인하지 못했음.
- Apple 공식 문서: 개인 등록자의 초대 사용자는 App Store Connect만 접근하고 Developer Program 팀 멤버가 아님. 조직 계정은 적절한 역할/Certificates, Identifiers & Profiles 접근 권한이 필요함. 현재 사용자의 별도 멤버십 결제가 기존 앱 팀의 서명 권한을 부여한다고 가정하지 말 것.
- eas.json에 ios-simulator 프로필과 submit.production.ios.ascAppId를 추가함. 기존 Android 제출 설정은 유지.
- 시뮬레이터 빌드 성공: https://expo.dev/accounts/parkbears-team/projects/ckp/builds/e9b1d94e-f14f-4961-8073-af7d2288164b
- 빌드 결과: iOS Simulator 전용, 버전 1.0.0, buildNumber 3. **App Store에 업로드할 수 있는 배포용 빌드가 아님.**
- 로컬 파일: /tmp/ckp-ios-review/CKP.app
- iPhone 16 Pro Max 시뮬레이터에 설치/실행함. UUID 52D8847F-4C86-4DED-8B7E-C9F71535E31B.
- Xcode 27.1에서는 기존 Simulator.app 대신 Device Hub(com.apple.dt.Devices)를 사용함. 구성요소 누락이 아니었음. cua native Device Hub의 iOS 접근성 트리로 앱 조작 가능.
- Orca serve-sim은 SimulatorKit의 이전 위치를 참조하여 실행 실패. 별도 수정하지 않고 Device Hub를 사용함.

## 스크린샷

- iPhone 16 Pro: ko-KR/iphone-medium/*.png, 1206×2622, 의약품/거래처 등록/EDI 등록 3장 업로드 완료.
- iPad Pro 13-inch (M4): ko-KR/ipad/*.png, 2064×2752, 동일 기능 3장 업로드 완료.
- iPhone 16 Pro Max: ko-KR/iphone/*.png, 1320×2868, 별도 원본 보관. 현재 기본 업로드 영역은 중형 iPhone 규격이므로 이 파일들은 업로드하지 않음.
- 로그인은 심사 전용 계정으로 실제 운영 API에 접속. 실제 고객 자료를 캡처하지 않았고 등록 폼은 빈 상태를 캡처함.
- 홈 화면은 계정 표시 이름에 다른 스토어명이 있어 등록 자료에서 제외함.
- Device Hub의 Screenshot 버튼으로 Desktop에 생성한 원본 PNG를 사용. 이미지 합성/리사이즈 없음.
- medium 캡처 도중 파일 복사 시점 문제로 잘못 선택된 첫 파일을 수정한 뒤, 크기와 실제 화면을 모두 확인하여 업로드함.
- Apple 화면에서 iPhone/iPad 각 "10개 중 3개의 앱 스크린샷" 확인.
- 네이티브 파일 선택창은 목록 보기, 파일명 오름차순, 첫 파일 클릭 후 마지막 파일 Shift 클릭으로 3장 선택하여 업로드.

## 남은 항목

1. 앱 소유 팀(Chankook Na)의 개인/조직 등록 형태와 현재 사용자 서명 권한 확인. 조직이면 올바른 팀 초대/인증서 권한을, 개인이면 소유자 본인의 적법한 서명 준비가 필요할 수 있음. 권한 변경이나 타인의 인증정보 공유를 임의로 진행하지 말 것.
2. 올바른 팀에서 서명 설정 → production 빌드 → App Store Connect 업로드/빌드 선택.
3. 콘텐츠 권한: 사용자가 "타사 자료가 포함되며 필요한 사용 권한을 보유함"이라고 명시적으로 답변. 해당 yes 항목 선택 후 완료 및 앱 정보 저장을 실행함. 화면에서 "예, 이 앱은 타사 콘텐츠에 대한 필요한 권한을 갖고 있습니다." 확인함.
4. 콘텐츠 권한 저장 후 Apple "심사에 추가" 재검사 완료. 현재 **"빌드를 선택해야 합니다" 한 항목만 남음**. 최신 증거는 submission-build-only.png. submission-validation.png는 콘텐츠 권한 저장 이전의 증거임.
5. 빌드 선택 후 다시 유효성 검사를 실행하여 심사 제출하고 제출 상태를 직접 확인할 것. 의료/비즈니스 카테고리는 기존값 유지. 이전 검사에 의료 기기 선언 오류는 없었음.
6. 2026-10-28 사용자 역할은 관리자(Admin)로 변경된 상태를 확인함. 앞선 App Manager용 인증서 접근 체크박스 안내는 더 이상 적용하지 않음. Apple 공식 문서상 조직 Admin은 Certificates, Identifiers & Profiles 권한이 기본 부여됨.
7. 사용자가 Apple Developer Program 계약 업데이트 안내를 제공함. 해당 계약은 Account Holder가 developer.apple.com/account에서 검토·수락해야 함. 관리자 권한으로 대신 처리할 수 있다고 가정하지 말 것.
8. 2026-10-28 App Store 버전 화면에는 업로드 안내만 있고, TestFlight에서도 '빌드 없음' 및 '테스트를 시작하려면 빌드를 제출하십시오'를 직접 확인함. 증거: testflight-no-build-20261028.png.
9. Developer 계정의 인증서 링크를 직접 열었을 때 'Unable to find a team with the given Team ID 4Z5DZ3K599 to which you belong. Please contact Apple Developer Program Support.' 오류를 확인함. 증거: developer-team-error-20261028.png. 이 ID가 앱 소유 팀 ID라고 단정하지 말 것.
10. 먼저 소유자가 갱신 계약을 수락한 뒤 현재 사용자의 개발자 팀 접근을 재확인할 것. 계약 미수락은 일부 멤버십 리소스 접근을 중단할 수 있으므로, 현 팀 오류가 별도 원인인지 아직 확정하지 않음. 여전히 접근 불가하면 실제 조직 등록/팀 연결을 확인하고 Apple 지원 문의가 필요함. 본인 개인 멤버십 구매를 해결책으로 안내하지 말 것.
11. 현재 심사 로그인 필드의 비밀번호가 이전에 검증한 값과 달라져 있음. 사용자 수정일 수 있으므로 덮어쓰지 않았음. 제출 전 현재 등록된 심사 계정의 실제 로그인 가능 여부를 다시 검증할 것. 비밀번호는 이 파일에 기록하지 않음.
12. 참고: https://developer.apple.com/help/account/access/roles/ 및 https://developer.apple.com/help/app-store-connect/reference/account-management/role-permissions/

## 확인 결과

- TypeScript 검사 및 ESLint 통과.
- production 설정의 release 환경 검사 통과.
- 운영 /v1/meta 정상, 개인정보/삭제 안내 페이지 HTTP 200.
- 사용자 작업 전부터 eas.json/package.json 변경 및 ckp-play-store-assets.zip 미추적 파일이 있었음. 이 작업과 구분하여 보존할 것.

## 화면 조작 참고

- 연결된 브라우저 확장은 업무 Chrome 프로필이며, Apple에 로그인된 창은 별도 개인 Chrome 프로필임.
- cua native Google Chrome 접근으로 로그인된 App Store Connect 창을 조작함.
- Chrome 창 메뉴에서 App Store Connect 창을 선택하면 원래 작업 창으로 복귀할 수 있음. 사용자가 다른 창을 활성화하므로 상태를 먼저 확인할 것.
- 일반 Terminal 앱의 computer-use 접근은 도구의 안전 제한으로 차단됨. 대신 공식 Orca terminal CLI로 별도 대화형 터미널을 생성하고 사용자가 직접 입력하도록 준비함. 네이티브 Terminal 앱을 우회 조작하지 않음.
- Apple 비밀번호/인증번호를 채팅에 요청하지 않을 것. 사용자 인증을 기다리는 동안 다른 앱으로 포커스를 옮기지 않도록 주의할 것.

## 2026-10-28 API 키 방식 배포 진행

- 사용자가 제공하고 로컬에 설정한 App Store Connect API 키로 앱 조회 HTTP 200 확인. 키 파일은 저장소 밖에 있으며 Git에 추가하지 않음.
- 실제 프로젝트는 `ios/CKP.xcworkspace`, scheme `CKP`. 사용자 예제의 TestApplication 이름을 실제 이름으로 변경해 실행함.
- Team ID `UPDFB82929`로 자동 서명 및 아카이브 성공. 기존 사용자 Apple ID의 팀 조회 문제 없이 API 키로 진행 가능함.
- 아카이브: `/Users/apartmentary/Library/Developer/CKPRelease/CKP-5.xcarchive`. 파일명과 무관하게 최종 Info.plist의 실제 버전은 1.0.0, 빌드 번호는 1임. 생성된 Info.plist의 하드코딩 값이 빌드 설정 값보다 우선함. Apple에 기존 빌드가 없어 중복 없음.
- 운영 환경 `EXPO_PUBLIC_API_MODE=live`, `EXPO_PUBLIC_API_BASE_URL=https://ckpno1.com`으로 빌드함. 번들 ID `com.ckp.cso`, 서명 Team ID 확인.
- TypeScript, ESLint, 운영 환경 검사 통과. iPhone/iPad 스크린샷 각 3개가 COMPLETE 상태임을 API로 확인.
- 현재 App Store Connect에 저장된 심사 비밀번호는 로그인 HTTP 401. 기존 문서의 승인된 심사 전용 계정으로 HTTP 200을 확인한 뒤 해당 비밀번호를 Apple 심사 정보에 복원함. 사용자 계정 자체의 비밀번호는 변경하지 않음.
- App Store Connect 내보내기 및 업로드 실행 중. 로그: `/Users/apartmentary/Library/Developer/CKPRelease/export-upload.log`.

- 업로드 완료: `Uploaded CKP`, `EXPORT SUCCEEDED` 확인. buildUpload ID `868e46f2-43f5-4f7d-b16a-d583021276e0`, 버전 1.0.0(1), API 상태 PROCESSING, 업로드 오류 없음.
- Hermes 프레임워크 dSYM 누락 경고가 있으나 업로드는 성공함. 심사 제출을 차단하는 오류가 아니며 해당 프레임워크 충돌 분석에 제한이 있을 수 있음.

## 최종 결과: 심사 제출 완료

- 제출 시각: 2026-10-28 15:00:05 한국 시간 (06:00:05 UTC).
- App Store 버전: 1.0. 연결 빌드: 1.0.0 (1).
- Build ID: `868e46f2-43f5-4f7d-b16a-d583021276e0`. 처리 상태 VALID, APP_STORE_ELIGIBLE 확인 후 연결.
- Review submission ID: `f0772ec5-47c7-4ee8-8e13-e30fe41254e3`.
- 최종 제출 요청 성공 후 별도 GET으로 앱 버전 및 심사 제출 상태 모두 `WAITING_FOR_REVIEW` 확인.
- 출시 방식: 기존 `AFTER_APPROVAL` 유지 (심사 승인 후 자동 출시).
- 이전 계약/개인 Apple ID 팀 접근 문제는 API 키 방식의 이번 빌드·업로드·최종 제출을 차단하지 않았음. 계약 자체를 에이전트가 수락한 것은 아님.
- 키 파일이나 인증 토큰을 Git에 추가하지 않았으며, 배포 아카이브·로그·인증 도우미는 저장소 밖 Library/Developer/CKPRelease에 보관.
- 위의 이전 '남은 항목'과 실패 기록은 경과 기록임. 빌드 생성·업로드·심사 제출은 모두 완료됨.

## 2026-10-30 수정본 재제출 진행

- 이전 빌드 1의 심사 상태 REJECTED / UNRESOLVED_ISSUES 확인. 사용자는 반려 사유가 앱 실행 직후 종료뿐이라고 확인함.
- 수정 커밋 `0271990`: React Compiler 실험 플래그 비활성화. 해당 수정 유지.
- app.json의 ios.buildNumber를 2로 설정하고 Expo prebuild로 네이티브 설정 반영. 원래 네이티브 주요 파일은 저장소 밖 native-backup-20261029에 백업.
- 코드 타입 검사 및 ESLint 통과.
- Release 시뮬레이터 빌드로 iPhone 16 Pro / iOS 18.4에서 앱 실행, 심사 계정 로그인, 홈 및 의약품 목록 로딩 확인. 증거: build2-runtime-check.png. 실기기 확인은 수행하지 않음.
- 배포 아카이브: `/Users/apartmentary/Library/Developer/CKPRelease/CKP-build2.xcarchive`. 최종 Info.plist 버전 1.0.0, 빌드 2 확인.
- 같은 Pods 산출물을 동시에 준비하는 시뮬레이터/아카이브 빌드 충돌이 있어 순차 빌드로 재실행하여 모두 성공함.
- API 키 서명으로 업로드 성공 (`Uploaded CKP`, `EXPORT SUCCEEDED`). Hermes dSYM 경고는 이전 빌드와 동일. Apple 처리 완료 대기.
- 심사 메모에 Build 2 변경 내용 및 실제 시뮬레이터 검증 범위를 추가함. 기존 계정 로그인 HTTP 200 재확인.

### 빌드 2 재제출 완료

- 제출 시각: 2026-10-30 09:04:39 한국 시간.
- 빌드 1.0.0 (2), Build ID `d1ea259b-d3f9-4aff-b0a1-61d2cf2e4a6e`.
- Apple 처리 상태 VALID / APP_STORE_ELIGIBLE 확인 후 기존 버전에 연결.
- 기존 반려 항목을 수정 완료로 전환하고 재제출 성공.
- 별도 GET으로 앱 버전 WAITING_FOR_REVIEW, 연결된 빌드 번호 2, AFTER_APPROVAL 확인.
- 사용자 수정 커밋을 보존하고 app.json에 ios.buildNumber=2만 추가함. 키 파일 Git 추가 없음.
