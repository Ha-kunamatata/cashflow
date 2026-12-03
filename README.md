# 잘살자 (Let's live well)

**돈도 건강도, 오늘부터 잘살자.** 가계부와 현금흐름 예측, 체중과 운동 기록을 한 앱에서 관리하는 PWA입니다.
상단의 `자금 / 건강` 전환으로 두 공간을 오가며, 구글 계정으로 로그인하면 폰과 PC에서 같은 데이터를 씁니다.

- 웹: https://jalsalja.pages.dev
- 안드로이드: 구글 플레이 출시 준비 중 (TWA, [`docs/PLAY_STORE.md`](docs/PLAY_STORE.md))
- 개인정보처리방침: https://jalsalja.pages.dev/privacy.html

## 주요 기능

### 자금 공간

| 탭 | 화면 | 내용 |
|---|---|---|
| 오늘 | 홈 | 잔고, 이번 달 수입과 지출, 저축률, 월급 D-day, 최근 지출, 이번 달 예산, 다가오는 입출금 |
| 기록 | 가계부 | 달력과 월별 요약, 카테고리별 예산, 은행 내역 불러오기, 메모로 카테고리 자동 추천 |
| | 고정 지출 | 매달 반복되는 수입과 지출, 할부, 카드 관리, 구독과 반복 지출 자동 감지 |
| 통계 | 리포트 | 6개월 현금 흐름, 카테고리 추이, 카테고리별 지출, 전월 비교, 연간 리뷰 |
| | 잔고 예측 | 고정 지출과 가계부로 1년 뒤까지 잔고를 예측하고 위험선 아래로 떨어지는 날을 표시 |
| 목표 | 저축 목표 | 목표 금액과 기한, 현재 속도로 달성 예상, 공유 코드로 함께 모으기 |
| | 위시리스트 | 사고 싶은 것과 구매 가능 시점, 잔고 영향 |
| 자산 | 자산 | 통장, 예적금, 현금 등 자산 목록과 순자산 |
| | 투자 | 보유 종목과 관심 종목, 직접 입력한 현재가로 수익률 계산 (외부 시세 API 미사용) |

**은행 내역 불러오기**: 은행이나 카드사에서 받은 엑셀(.xlsx, .xls), CSV 파일이나 결제 문자를 넣으면 날짜와 금액, 가맹점을 읽어 카테고리를 자동으로 붙입니다. 이미 적은 기록은 중복으로 빼 두고, 매달 반복되는 항목은 고정 지출로, 마지막 잔액은 잔고로 바로 넣을 수 있습니다. 사용자가 고친 분류는 다음부터 그대로 적용되고, 한 번에 되돌릴 수 있습니다. 파일은 기기 안에서만 읽고 어디에도 올리지 않습니다.

그 밖에 가구 공유(자금 기록을 가족과 함께), 위험선과 예산, 월급 알림, JSON과 CSV 내보내기를 지원합니다.
AI 분석과 영수증 인식은 설정 > 고급 기능에서 본인의 Gemini API 키를 등록한 경우에만 켜집니다.

### 건강 공간

| 탭 | 내용 |
|---|---|
| 오늘 | 오늘의 링(체중, 운동, 물), 최근 7일 요약, 체중과 체성분 기록, 운동 체크, 물, 수면, 기분과 메모 |
| 기록 | 달력과 목록, 날짜별 수정 |
| 통계 | 실측과 추세 체중(EMA) 차트, BMI 눈금, 수면과 운동 관계 등 자동 인사이트, 16주 히트맵, 주간 분석 |
| 목표 | 목표 체중과 도달 예측, 마일스톤, 배지, 백업과 삭제 |
| 운동 | 운동 목표(횟수, 분, km 등)와 요일 설정 |

건강 기록은 가구 공유를 켜도 공유되지 않습니다.

### 테마

설정 > 화면 테마에서 세 가지 중 고를 수 있고, 계정에 저장되어 모든 기기에 적용됩니다.

| 테마 | 느낌 |
|---|---|
| 웜 내추럴 (기본) | 따뜻한 베이지 바탕에 짙은 숲색 포인트 |
| 클린 라이트 | 하얀 바탕에 파란 포인트 |
| 딥 다크 | 검정 바탕에 라임 포인트 |

## 개발

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # 프로덕션 빌드 → dist/
npm run typecheck  # TypeScript 타입 검사
npm run lint       # ESLint
npm test           # Vitest
```

`main`에 병합하면 Cloudflare Pages가 자동으로 배포합니다. PR마다 미리보기 주소가 댓글로 달립니다.
GitHub Actions(`ci.yml`)는 타입 검사, 린트, 테스트, 빌드를 확인합니다. 배포 설정은 [`DEPLOY.md`](DEPLOY.md)를 참고하세요.

## 기술 스택

| 분류 | 사용 |
|---|---|
| 빌드 | Vite 5, TypeScript 5 (ES Modules, 일부 화면 렌더러는 JS) |
| 인증과 데이터 | Firebase Authentication(Google), Cloud Firestore 실시간 동기화 |
| 스타일 | CSS 변수 기반 디자인 토큰(테마 3종), Pretendard(자체 호스팅) |
| 차트와 아이콘 | 자체 SVG 차트, 자체 선 아이콘(`src/money/icons.js`) |
| PWA | Web App Manifest, Service Worker(오프라인 첫 화면 캐시) |
| 보안 | Firestore 보안 규칙, CSP와 HSTS 헤더(`public/_headers`) |
| AI (선택) | Google Gemini API, 사용자 본인 키 |
| 테스트와 품질 | Vitest, ESLint 9, Prettier |

## 프로젝트 구조

```
├── index.html              앱 마크업 (화면 골격, 시트)
├── firestore.rules         Firestore 보안 규칙 (Firebase 콘솔에 직접 게시)
├── public/
│   ├── manifest.json       PWA 매니페스트
│   ├── sw.js               서비스워커
│   ├── _headers            Cloudflare 캐시와 보안 헤더
│   └── privacy.html        개인정보처리방침
├── docs/PLAY_STORE.md      구글 플레이(TWA) 출시 가이드
└── src/
    ├── app.ts              진입점: 로그인, 이벤트 연결, 서비스워커 등록
    ├── ui.ts               폼, 시트, 탭 이동, 테마 적용
    ├── state.ts            전역 상태와 저장, 테마 이름
    ├── firebase.ts         인증, Firestore 읽기와 쓰기, 가구 공유, 계정 삭제
    ├── forecast.ts         잔고 예측 엔진
    ├── budget.ts, recurring.ts, assets.ts, streak.ts, utils.ts, config.ts, types.ts
    ├── ai.ts               Gemini 연동 (선택 기능)
    ├── render.js           자금 화면 렌더러 모음 (src/money/ 재수출)
    ├── money/              자금 공간 화면별 렌더러
    │   ├── home.js  ledger.js  entries.js  report.js  forecast.js
    │   ├── goals.js  wishlist.js  assets.js  finance.js  budget.js  settings.js
    │   ├── ledgerData.js   가계부 집계 (일, 월, 연)
    │   └── icons.js        선 아이콘과 카테고리 아이콘
    ├── health/             건강 공간 (model, analytics, charts, store, view, index)
    ├── styles/
    │   ├── style.css       기본 스타일
    │   └── theme.css       디자인 토큰과 테마 3종 (마지막에 로드)
    └── *.test.ts           단위 테스트
```

## 데이터 저장 위치

| 데이터 | 위치 |
|---|---|
| 자금 기록 | Firestore `users/{uid}/data/main` (가구 공유 중이면 `households/{code}/data/main`) |
| 건강 기록 | Firestore `users/{uid}/data/health` (본인만 접근) |
| 공유 목표 | Firestore `sharedGoals/{code}` |
| Gemini 키, 테마 캐시 | 기기 브라우저 저장소 (클라우드로 보내지 않음) |

계정 삭제는 설정 > 계정 > 계정 삭제에서 할 수 있으며, 위 클라우드 데이터와 로그인 정보를 함께 지웁니다.
