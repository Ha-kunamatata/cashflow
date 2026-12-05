# 글자 체계 (Typography)

잘살자는 한글이 주인공이고, 금액, 시간, 무게 같은 숫자와 짧은 로마자(PR, BMI, kg, D-38, AI)가 그 사이에 섞인다.
공간 표시(학사모, 원 동전, 힘준 팔)는 별도 체계(`seal.css`, `pictos.ts`)라 이 문서에서 다루지 않는다.

토큰은 `src/styles/type.css`에 있고 `theme.css`가 맨 먼저 불러온다.

## 글꼴

- 싣는 글꼴은 **Pretendard Variable** 하나 (`src/styles/pretendard.css`, 글자 범위별 분할).
- `--ff`가 기본 글꼴 묶음이다. `--font`, `--mono`는 예전 이름으로 남겨 두었고 둘 다 `--ff`를 가리킨다.
  따로 고정폭 글꼴(DM Mono)을 싣지 않는다. 숫자는 Pretendard의 고정폭 숫자(`tnum`)로 자리를 맞춘다.
- 대비책(-apple-system, Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic)은 Pretendard가 아직 없을 때 쓰는 기기 글꼴일 뿐, 따로 내려받지 않는다.
- 가변 글꼴이라 굵기 45~920이 모두 진짜 글꼴이다. 가짜 굵게(브라우저가 획을 두껍게 그리는 것)는 생기지 않는다.

## 크기 단계

모두 `rem`이라 기기 글자 크기 설정(안드로이드 '글자 크기 크게', 브라우저 확대)에 맞춰 함께 커진다.

| 역할 | 토큰 | 크기 (16px 기준) | 줄 높이 | 자간 | 쓰는 곳 |
| --- | --- | --- | --- | --- | --- |
| hero | `--fs-hero` | 36 | tight 1.2 | `--ls-hero` −0.03em | 잔고처럼 화면 전체의 주인공 숫자 |
| display | `--fs-display-lg` / `--fs-display` | 32 / 28 | tight | `--ls-hero` / `--ls-display` −0.025em | 화면 머리, 카드 하나의 주인공 숫자 |
| title | `--fs-title` / `--fs-title-sm` | 24 / 20 | snug 1.35 | `--ls-title` −0.02em | 화면 제목, 시트 제목, 작은 핵심 숫자 |
| heading | `--fs-heading` | 18 | snug | `--ls-heading` −0.015em | 카드 제목, 강조 금액 |
| body | `--fs-body-lg` / `--fs-body` / `--fs-body-sm` | 16 / 15 / 14 | body 1.6 (문단) | `--ls-body` −0.01em | 입력칸 / 기본 본문 / 촘촘한 목록 |
| label | `--fs-label` | 13 | snug | `--ls-body` | 라벨, 칩, 둘째 줄 |
| caption | `--fs-caption` | 12 | snug | `--ls-caption` 0 | 날짜, 출처, 보조 설명 |
| micro | `--fs-micro` | 11 | tight | 0 | 달력 칸, 아주 작은 표시 |

굵기: `--fw-regular` 400, `--fw-medium` 500, `--fw-semibold` 600, `--fw-bold` 700, `--fw-heavy` 800.
숫자: 목록 금액 `--fw-num` 700, 카드의 주인공 숫자 `--fw-num-focal` 800. 글자에는 900을 쓰지 않는다 (인장만 예외).

## 규칙

1. **크기는 토큰으로.** 새 CSS에 `font-size: 13px`를 쓰지 않고 `var(--fs-label)`을 쓴다. 단계 사이 값(12.5px, 15.5px)은 만들지 않는다.
   아이콘, 이모지 크기는 글자가 아니라서 px로 둬도 된다.
2. **한국어 줄바꿈.** 바탕에 `word-break: keep-all` (어절 단위로 줄바꿈)과 `overflow-wrap: anywhere` (그래도 넘치는 긴 낱말만 끊기),
   `line-break: strict`. 입력칸, 숫자, 코드는 `overflow-wrap: normal`.
3. **제목은 `text-wrap: balance`, 문단은 `text-wrap: pretty`.** 제목 끝에 한 어절, 문단 끝에 한 글자만 떨어지는 줄을 막는다.
   지원하지 않는 브라우저에서는 그냥 무시된다.
4. **자간.** 한글은 클수록 조금 좁히고(최대 −0.03em), 12px 이하에서는 0. 한글 라벨에 대문자 변환이나 넓은 자간을 주지 않는다.
   px 자간 대신 em 토큰을 써서 크기가 바뀌어도 비율이 같다.
5. **숫자 한 가지.** 돈, 시간, 무게는 모두 Pretendard + `font-variant-numeric: tabular-nums` (바탕에 걸려 있다).
   천 단위 쉼표는 `toLocaleString('ko-KR')` (`fmtFull`, `fmtShort`)으로만 만든다.
6. **빼기 기호.** 화면에 보이는 음수는 하이픈(-)이 아니라 진짜 빼기 기호 `−`(U+2212, `utils.ts`의 `MINUS`).
   숫자 폭과 같고 더하기(+)와 높이가 맞는다. 저장 값, 입력칸, CSV 내보내기에는 쓰지 않는다.
7. **숫자와 단위는 붙인다.** `3,200원`, `20분`, `72.4kg`, `80%`, `D-38`. 큰 숫자 옆 단위는 작고 흐리게(`.unit`), 띄우지 않는다.
   예외: 금액을 글로 읽어 주는 `krwWords`(`1억 2,345만 원`)는 읽기 형식이라 만, 억 뒤를 띄운다.
8. **로마자 약어는 대문자 그대로**(PR, BMI, RPE, AI), 단위는 소문자(kg, km). 작게 쓸 때만 `--ls-caps`로 조금 벌린다.
9. **카드마다 주인공 숫자는 하나.** 나머지 숫자는 `--fw-num` 이하, 보조 글은 `--c-text2`/`--c-text3`(AA 대비).
10. **긴 이름은 한 줄 말줄임.** 가게, 항목, 과목 이름(`.recent-tx-name`, `.bs-tx-name`, `.rti-name` …)은 `min-width: 0` + `text-overflow: ellipsis`.

## 이렇게, 이렇게 말고

| 이렇게 | 이렇게 말고 |
| --- | --- |
| `font-size: var(--fs-label)` | `font-size: 12.5px` |
| `letter-spacing: var(--ls-title)` | `letter-spacing: -.8px` |
| `−8,000원` (`MINUS`) | `-8,000원`, `- 8,000원` |
| `72.4kg`, `20분` | `72.4 kg`, `20 분` |
| 제목 `text-wrap: balance` | `<br>`로 줄을 억지로 맞추기 (기기 폭마다 어긋난다) |
| 카드 핵심 숫자 800, 목록 금액 700 | 모든 숫자 900 |
| 한글 라벨 `letter-spacing: 0` | 한글 라벨에 `text-transform: uppercase; letter-spacing: 1px` |
| `font-family: var(--ff)` | `font-family: 'DM Mono'` (싣지 않은 글꼴) |

## 확인

- 390px, 360px, 그리고 루트 글자 크기 130%(`html { font-size: 130% }`)에서 겹침, 가로 스크롤이 없어야 한다.
- 금액의 계산된 `font-family` 첫 글꼴은 Pretendard, `font-variant-numeric`에 `tabular-nums`.
