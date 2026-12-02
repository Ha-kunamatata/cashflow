# 배포 가이드 (Cloudflare Pages)

## 빠른 시작 (최초 1회 설정)

1. [dash.cloudflare.com](https://dash.cloudflare.com) 가입 (무료)
2. 왼쪽 메뉴 **Workers & Pages** → **Create application** → **Pages** 탭 → **Connect to Git**
3. GitHub 인증 → `Ha-kunamatata/jalsalja` 저장소 선택
4. **빌드 설정**:
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory: `/`
5. **Save and Deploy** 클릭

배포 완료되면 `jalsalja.pages.dev` 주소가 발급됩니다.

## 자동 배포

- `main` 브랜치에 push → 프로덕션 자동 재배포
- 다른 브랜치 push → 프리뷰 URL 자동 생성 (`<branch>.jalsalja.pages.dev`)
- PR 생성 시 자동으로 프리뷰 링크가 PR 코멘트에 추가됨

## 로컬 개발

```bash
npm install          # 첫 1회
npm run dev          # http://localhost:5173 (핫리로드)
npm run build        # 프로덕션 빌드 → dist/
npm run preview      # 프로덕션 빌드 로컬 미리보기
npm run typecheck    # 타입 검사
npm test             # 단위 테스트
```

## 커스텀 도메인 연결 (선택)

도메인 구매 (예: Cloudflare Registrar, Namecheap, 가비아) 후:
1. Cloudflare Pages 프로젝트 → **Custom domains** → **Set up a custom domain**
2. 도메인 입력 → Cloudflare가 자동으로 DNS 설정 안내
3. 2분 안에 HTTPS 자동 발급 + 연결 완료

## 함께 챙길 것

- Firestore 보안 규칙(`firestore.rules`)은 자동 배포되지 않습니다. 바꾼 뒤에는 Firebase 콘솔 → Firestore → 규칙에 붙여넣고 게시하세요.
- 새 도메인을 쓰면 Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 추가해야 구글 로그인이 됩니다.
- 예전 주소 `cashflow-6mn.pages.dev`는 예전 Pages 프로젝트가 계속 배포하며, 접속하면 새 주소로 이동합니다(`src/app.ts`).

폴더 구조는 [`README.md`](README.md)를 참고하세요.
