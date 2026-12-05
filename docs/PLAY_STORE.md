# 잘살자 — 구글 플레이 배포 가이드 (TWA)

잘살자는 웹앱(https://jalsalja.pages.dev)을 **TWA(Trusted Web Activity)** 로 감싸 안드로이드 앱으로 올립니다.
웹을 고치면(푸시 → Cloudflare 자동 배포) 앱도 바로 바뀌므로, 스토어 재심사는 아이콘·이름·권한을 바꿀 때만 필요합니다.

> ⚠️ 아래 단계 중 🔑 표시는 **본인만** 할 수 있습니다(결제, 서명 키 비밀번호, 개인 정보 입력).

---

## 0. 준비물 체크

- [x] `public/manifest.json` — 이름·아이콘(192/512/maskable)·`start_url`·`scope`
- [x] `public/privacy.html` — 개인정보처리방침 + 계정·데이터 삭제 방법
      → 배포 후 주소: `https://jalsalja.pages.dev/privacy.html`
- [x] `privacy.html` 문의 이메일 입력
- [x] `public/.well-known/assetlinks.json` — 업로드 키 지문으로 먼저 생성, 4단계에서 앱 서명 키 지문 추가

## 1. 플레이 콘솔 개발자 계정 🔑

1. https://play.google.com/console 에서 **개인** 개발자 계정 생성 (1회 $25)
2. 신분 확인과 안드로이드 기기 인증까지 마치기

## 2. AAB 만들기 (PWABuilder 추천)

1. https://www.pwabuilder.com 에 `https://jalsalja.pages.dev` 입력 → **Package for stores → Android**
2. 옵션
   - Package ID: `com.hakunamatata.jalsalja` (한 번 정하면 못 바꿉니다)
   - App name: `잘살자`, Launcher name: `잘살자`
   - Version code `1`, Version name `1.0.0`
   - Display mode `standalone`, Status bar color `#F6F3EE`, Navigation bar color `#F6F3EE`
   - Signing key: **Create new** 🔑 — 비밀번호를 직접 정하고, 받은 `signing.keystore`와 `signing-key-info.txt`를 안전한 곳(클라우드 비공개 폴더 등)에 백업. 잃어버리면 업데이트가 어려워집니다.
3. 받은 zip 안의 `*.aab`가 스토어 업로드용입니다.

> 대안: Bubblewrap CLI (`npx @bubblewrap/cli init --manifest https://jalsalja.pages.dev/manifest.json`) — 같은 결과를 명령줄로 만듭니다.

## 3. 앱 만들고 내부 테스트로 올리기 (나만 쓰기)

1. 플레이 콘솔 → **앱 만들기** → 이름 `잘살자`, 기본 언어 한국어, 앱, 무료
2. **테스트 → 내부 테스트 → 새 버전 만들기** → `.aab` 업로드
3. **Play 앱 서명** 사용(기본값) 동의
4. 테스터 목록에 본인 구글 계정 추가 → 저장 → 검토 후 출시
5. 테스터 탭의 **참여 링크**를 폰에서 열어 수락 → 플레이 스토어에서 설치

내부 테스트는 심사가 짧고(보통 몇 분~몇 시간) 12명 조건도 없습니다.

## 4. 주소창 없애기 — Digital Asset Links

설치 직후 위쪽에 주소창이 보이면 이 단계가 아직 안 된 것입니다.

1. 플레이 콘솔 → **테스트 및 출시 → 설정 → 앱 서명** → *앱 서명 키 인증서*의 **SHA-256** 복사
   (PWABuilder zip에 들어 있는 `assetlinks.json`은 업로드 키 기준이라, Play 앱 서명을 쓰면 이 값으로 바꿔야 합니다)
2. `public/.well-known/assetlinks.json`의 `sha256_cert_fingerprints` 배열에 그 값을 추가 (업로드 키 지문은 이미 들어 있음):

   ```json
   [{
     "relation": ["delegate_permission/common.handle_all_urls"],
     "target": {
       "namespace": "android_app",
       "package_name": "com.hakunamatata.jalsalja",
       "sha256_cert_fingerprints": ["업로드_키_SHA-256", "앱_서명_키_SHA-256"]
     }
   }]
   ```

   업로드 키 지문은 PWABuilder zip으로 만든 테스트 빌드용, 앱 서명 키 지문은 Play에서 받은 앱용입니다. 둘 다 남겨 두세요.
3. 커밋하고 푸시 → `https://jalsalja.pages.dev/.well-known/assetlinks.json` 이 열리는지 확인
   (Vite는 `public/` 아래 점(.) 폴더도 그대로 `dist/`로 복사합니다)
4. 폰에서 앱 데이터 삭제 후 다시 실행

## 5. 구글 로그인 확인

- Firebase 콘솔 → Authentication → **승인된 도메인**에 `jalsalja.pages.dev` 가 있는지 확인
- TWA는 크롬 엔진을 쓰므로 웹과 같은 팝업 로그인이 동작합니다. 팝업이 막히면 알려주세요 — `signInWithRedirect` 대체 경로를 붙이면 됩니다.

## 6. 스토어 등록정보 · 정책 양식 🔑

| 항목 | 입력 |
|---|---|
| 개인정보처리방침 URL | `https://jalsalja.pages.dev/privacy.html` |
| 계정 삭제 URL | `https://jalsalja.pages.dev/privacy.html#delete` (앱 안 경로: 설정 → 계정 → 계정 삭제) |
| 앱 액세스 권한 | “구글 로그인 필요” — 심사용 테스트 계정 안내 |
| 광고 | 없음 |
| 콘텐츠 등급 | 설문 작성 (유틸리티/생산성) |
| 타겟층 | 만 18세 이상 |
| **건강 앱 선언** | 건강 관리 기능: 체중·운동·물 섭취 기록 / 의료 기기 아님 |
| 금융 기능 선언 | 개인 가계부(거래, 대출 기능 없음) |
| **데이터 보안** | 아래 "데이터 보안 양식" 참고 |

### 데이터 보안 양식

| 질문 | 답 |
|---|---|
| 데이터 수집/공유 여부 | 예 |
| 전송 중 암호화 | 예 (HTTPS) |
| 데이터 삭제 요청 방법 제공 | 예 (앱 안 계정 삭제 + 웹 안내 `privacy.html#delete`) |
| 개인 정보: 이름, 이메일, 사용자 ID | 수집, 필수, 목적 "계정 관리", "앱 기능" |
| 금융 정보: 기타 금융 정보 | 수집, 필수, 목적 "앱 기능" |
| 건강 및 피트니스: 건강 정보, 피트니스 정보 | 수집, 필수, 목적 "앱 기능" |
| 앱 활동: 기타 사용자 생성 콘텐츠 (공부 기록, 독서 메모, 회고) | 수집, 필수, 목적 "앱 기능" |
| 사진 (영수증) | 수집, **선택**, 목적 "앱 기능" (AI 영수증 인식을 쓸 때만) |
| 공유 | Gemini 전송은 이용자가 직접 실행한 동작이라 '공유' 예외에 해당할 수 있지만, 보수적으로 "금융 정보, 사진 → 공유(선택, 앱 기능)"로 표기 권장. 가구/목표 공유도 이용자가 직접 켠 기능 |

- 건강 앱 선언은 데이터 보안과 별도 양식입니다. "건강 및 피트니스" 범주, 의료 기기 아님으로 제출하세요.
- 타겟층은 만 18세 이상으로 두고, 처리방침의 아동 조항(만 14세 미만 대상 아님)과 충돌하지 않습니다.
- 알림을 쓰므로 Android 13 이상에서는 알림 권한을 앱에서 요청합니다(설정 → 알림 켜기).

그래픽: 아이콘 512px(`docs/store/play-icon-512.png`, 모서리 없는 정사각형. 플레이 스토어가 둥글게 자른다), 그래픽 이미지 1024×500, 폰 스크린샷 2장 이상.

## 7. 나중에 — 공개 출시

2023년 11월 이후 만든 **개인** 개발자 계정은 프로덕션 출시 전에
**비공개 테스트에 12명 이상이 14일 연속 참여**해야 합니다.

1. 테스트 → 비공개 테스트 트랙 생성, 같은 AAB 승격
2. 테스터 12명 이상(지인 구글 계정) 초대 → 14일 유지
3. 플레이 콘솔의 **프로덕션 액세스 신청** 설문 작성 → 승인 후 프로덕션 출시

## 8. 업데이트

- **웹 기능 변경**: 그냥 main에 푸시 → 자동 반영 (스토어 작업 없음)
- **아이콘·이름·패키지 설정 변경**: PWABuilder에서 같은 키스토어로 다시 빌드, Version code +1 → 새 버전 업로드

## 스토어 등록 자료

스크린샷 6장, 그래픽 이미지, 앱 이름과 설명 문구는 [store/LISTING.md](store/LISTING.md)에 있어요.
