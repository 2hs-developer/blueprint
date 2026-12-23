# apps/web — Blueprint 웹 (Next.js App Router)

| 경로 | 화면 |
| --- | --- |
| `/` | 로그인 전: 둘러보기(S-07G, 예시 보드 읽기 전용) · 로그인 후: 홈(S-01) |
| `/new` | 새 계획 만들기(S-02): 질문 1개 → 추천 포맷 → 보드 생성 |
| `/b/<보드 id>` | 보드(S-03) + 목표 편집 시트(S-04). `?goal=<목표 id>`면 그 목표가 바로 열린다 |
| `/login` · `/signup` | 로그인(S-07L) · 회원가입(S-07S) |
| `/auth/confirm` | 메일의 링크가 도착하는 곳(이메일 확인 · 비밀번호 재설정) |
| `/onboarding/profile` · `/settings/profile` | 내 정보(S-08): 로그인 직후 1회 · 설정에서 수정 |
| `/settings` | 설정(S-06): 계정 · 내 정보 · 테마 · AI 연결 토큰 |
| `/terms` · `/privacy` | 약관 · 개인정보처리방침 안내 |

- 색·버튼 규격·문구·단계 흐름·데이터 접근은 `packages/client`에서 가져온다. 색은 `app/layout.tsx`가 CSS 변수(`--bp-*`)로 넣고 `app/globals.css`는 그 변수만 쓴다.
- 보기(View)는 `lib/boards.ts`의 등록부에 등록한다. 지금은 만다라트(`components/mandalart-view.tsx`) 하나다. 새 보기는 계산 규칙(`packages/core`)과 화면 부품을 만들어 등록하면 붙고, 목표 데이터는 옮기지 않는다.
- 로그인은 Supabase Auth(`@supabase/ssr`의 브라우저 클라이언트, 세션은 쿠키). 사용자가 볼 수 있는 데이터는 DB의 RLS가 정한다.
- 저장소 루트 `.env`의 `SUPABASE_URL` · `SUPABASE_ANON_KEY`를 읽는다(`next.config.ts`). 서버 전용 키는 웹에 넣지 않는다.
- Phase 1은 온라인 전용: 연결이 없으면 "인터넷 연결이 필요해요" + `다시 시도`를 보여 주고 입력은 유지한다.

```powershell
pnpm --filter @blueprint/web dev
```

```powershell
pnpm --filter @blueprint/web test
```
