# apps/mobile — Blueprint 앱 (Expo · React Native)

화면 구성은 웹과 같다(`app/` 폴더가 경로): 둘러보기/홈 `index` · `login` · `signup` · `onboarding/profile` · `settings` · `settings/profile` · `legal/[doc]`.

- 색·버튼 규격·문구·단계 흐름·데이터 접근은 `packages/client`에서 가져온다(`src/ui.tsx`가 그 토큰으로 부품을 만든다).
- 로그인 세션은 기기 보안 저장소(Keychain / Keystore)에 둔다. 한 값의 크기 제한 때문에 나눠서 저장한다(`src/lib/chunked-storage.ts`).
- 저장소 루트 `.env`의 `SUPABASE_URL` · `SUPABASE_ANON_KEY`를 읽는다(`app.config.ts`).
- 메일의 링크(이메일 확인 · 비밀번호 재설정)는 웹 화면으로 열린다. 확인한 뒤 앱으로 돌아와 계속한다.

휴대폰에서 보기(Expo Go 앱, PC와 같은 Wi-Fi) — 뜨는 QR을 찍는다:

```powershell
pnpm --filter @blueprint/mobile start
```

PC 브라우저에서 미리보기:

```powershell
pnpm --filter @blueprint/mobile web
```

```powershell
pnpm --filter @blueprint/mobile test
```
