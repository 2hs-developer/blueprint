# STATUS.md — 2027 AI 계획 OS 공유 현황

> Pickle과 Claude Code가 서로 맥락을 맞추는 **단일 공유 보드**.
> 작업 시작 시 이 파일을 먼저 읽고, 작업 완료·방향 변경·막힘 발생 시 짧고 사실 위주로 갱신해 커밋·푸시한다.
> 제품·데이터 모델·MCP 명세의 단일 진실 소스는 [`docs/2027-mandalart-prd.md`](docs/2027-mandalart-prd.md), 작업 규칙은 [`CLAUDE.md`](CLAUDE.md), 전체 아이디어 원천은 [`docs/ideas-backlog.md`](docs/ideas-backlog.md)다.

_최종 갱신: 2026-12-23 (Claude Code)_

## 현재 상태
- 단계: **Phase 1 구현 중 — Issue #1 · #2 · #3 · #7 완료**(모노레포 · 공용 패키지 · DB 스키마 · RLS · 쓰기 함수 · MCP 서버). Issue #7(로그인·온보딩·설정)도 완료. **Phase 1 이슈(#1 · #2 · #3 · #7 · #4 · #8)를 모두 닫았다.** 운영 Supabase에 DB 변경과 AI 초안 함수까지 올라가 있다. 웹도 배포했다(https://blueprint-web-sigma.vercel.app). 다음은 실제 휴대폰 확인과 Phase 2(#5).
- MCP 서버: `https://blueprint-mcp.vercel.app/mcp`(Vercel 프로젝트 `blueprint-mcp`, 상태 확인 `/health`). 연결 방법은 `apps/mcp-server/README.md`. MCP를 직접 등록할 수 없는 AI는 같은 서버의 REST(`GET /api/tools`, `POST /api/tools/<도구 이름>`)를 쓴다. **실제 토큰으로 도구를 호출하는 확인은 아직**(#7에서 가입·토큰 발급 화면이 생긴 뒤).
- DB: `supabase/migrations`의 SQL은 내장 PostgreSQL 테스트로 검증했고(`pnpm --filter @blueprint/supabase test`), **실제 Supabase 프로젝트(이름 `blueprint`, 무료 등급)에 2026-12-23 적용했다**(`supabase db push --remote`, 표 12개 RLS 켜짐·권한 설정 읽기 전용 조회로 확인. 시드는 넣지 않았다). 이 PC는 `supabase login`·`supabase link` 완료, DB 비밀번호는 커밋되지 않는 `.env`의 `SUPABASE_DB_PASSWORD`. 쓰기 규칙·접근 권한 표는 `supabase/README.md`.
- 코드 검증: 저장소 폴더에서 `pnpm install` 후 `pnpm check`(타입 검사 · 단위 테스트 · 빌드). 실행 방법은 `README.md`의 "로컬 실행 · 검증".
- 도구 버전: Node.js 26 · pnpm 12 · TypeScript 6.0.x(7.x는 typescript-eslint 미지원이라 고정 — `owner-intent.md` D-15) · Next.js 16 · Expo SDK 58 · Zod 4 · Vitest 5.
- 사용자 PC 개발 환경(Windows 11): Git · GitHub CLI(`gh`, `2hs-developer` 로그인) · Node.js LTS · pnpm 설치 완료, 저장소는 `C:\2hs\projects\blueprint`에 클론.
- `docs/owner-intent.md` — **사용자 의도·판단 기준·결정 기록**(신규). 작업 시작 시 이 파일 다음으로 읽는다.
- 저장소: `2hs-developer/blueprint` (**공개/Public** — 친구 공유를 위해 의도적으로 공개 전환됨), 기본 브랜치 `main`. (2026-12-23 `mandalart-2027` → `blueprint`로 이름 변경)
- 준비된 것:
  - `docs/2027-mandalart-prd.md` — PRD를 **AI 계획 OS**로 확장(Goal Graph ↔ View 분리, 인쇄/내보내기, 하이브리드 수익화, MCP Phase 2 후보, 새 로드맵)
  - `docs/requirements.md` — **사용자 관점 요구사항 명세서 v0.4 — Phase 1 구현 기준**(Claude Code 교차 검토 반영): 기존 앱 리뷰 불만 `PP-01`~`PP-12` → `REQ-xx` 추적표, Must(Phase 1) 14 · Should(Phase 2) 13 · Later 6 요구사항과 수용 기준, NFR 10건, Open Decisions 11건(OD-09 종료 · OD-10 옵션 1 확정 · OD-11 무료 LLM 제공자 신설)
  - `docs/screen-spec.md` — **화면 설계서 v0.2.1 초안**: Core UX 원칙(한 화면에 할 일 하나 / 점진적 공개), **§4 한 화면 동적 점진 공개 확정 패턴**(v0.2.1 — 이전 응답은 상단 요약 칩으로 접히고 다음 질문만 현재 포커스), UX-07 OD-10 트레이드오프, IA·라우트, ASCII 화면 흐름도, 화면별 명세 `S-01`~`S-11`(인증 `S-07G`·`S-07L`·`S-07S` · 프로필 `S-08` · 결제·계정 `S-09`·`S-09P`·`S-10`·`S-11`) + `W-01`~`W-04`(위젯 4종), 통일 버튼 규격, 프로토타입 v3 갭 표
  - `docs/mockups/index.html` — **전체 화면 Figma식 시안 보드 v0.3**(단일 자기완결 HTML, 외부 CDN·폰트·이미지 0): **23개 아트보드 / 5개 섹션** — 01 온보딩·인증(`S-07G` 둘러보기·로그인 게이트 · `S-07L` 로그인 · `S-07S` 회원가입 · `S-08` 프로필·성향) · 02 핵심 계획(`S-01`·`S-02A`·`S-02C`·`S-03`·`S-04`·`S-05`) · 03 결제·구독·계정(`S-06`·`S-09` 요금제 · `S-09P` 결제 · `S-10` 구독 관리 · `S-11` 회원탈퇴) · 04 네이티브 위젯(`W-01` Android 2×2·4×2 · `W-02` Android 4×4 · `W-03` iOS 홈 · `W-04` iOS 잠금) · 05 브랜드·심볼 적용 ver(`B-01` 브랜드 키트 & 앱 아이콘 · `B-02` S-07L 로그인 · `B-03` S-08 온보딩 1/3 · `B-04` S-01 빈 상태·리마인드 — 기존 19개 구성은 두고 로고마크·마스코트만 적용한 비교 시안). **v0.2.1 동적 점진 공개**(v0.2.2에서 `S-08`·`S-07S` 중복 STEP 라벨 제거 + 요약 칩 상·하 여백 정리, v0.2.3에서 요약 칩 위·아래 여백 16px 대칭 + 옵션 카드 `›`/`✓`를 광학 중앙 정렬 인라인 SVG로 교체, v0.2.4에서 CTA 위 알림 배너 `.prog-done` 여백·패딩·라운드 통일, v0.3에서 `05 브랜드·심볼 적용 ver`와 320px WebP data URI 임베드·“Blueprint와 함께” 카피): `S-08` Hero(1/3 직업·역할 → 2/3 계획 스타일 → 3/3 돌아보는 주기 → `Blueprint 시작하기`, 요약 칩 탭 수정) · `S-07S`(이메일 → 이름 → 약관·가입 CTA) · `S-10`(해지 방법 선택 시 사유·환불 기준 펼침) · `S-11`(확인 체크 시 `탈퇴하기` 비활성→빨간 활성) — 아트보드 하단 `미리보기 1·2·3` 토글 + 옵션 클릭으로 실제 진행, Focus/Drawer 클론도 동기화. 툴바 섹션 필터(전체/온보딩·인증/핵심 계획/결제·계정/위젯) · 보드/한 장 보기 · `◐` 라이트·다크 토글은 **폰 시안 화면에만** 적용(바깥 Figma 캔버스·툴바·캡션·명세 드로어는 항상 라이트) · 아트보드별 명세 드로어 · 버튼은 하나의 규격(44px · 16px 패딩 · 14px 라운드 · 13px/800)
  - **라이브 시안 보드(읽기 전용)** — https://pickle.com/m/kbM1_DM9KiHq20eZVPXdgQ (브라우저·Pickle 앱에서 바로 보는 시안 보드. `mini-app update` 후 v0.3 반영. 라이트/다크 토글은 폰 시안 화면에만 적용)
  - `docs/assets/` — 브랜드 자산 원본: `blueprint-logo-mark.png`(로고마크 1번, 1024px) · `blueprint-mascot.png`(종이 마스코트 3번, 1024px). 시안 보드에는 320px WebP 인라인 data URI로 임베드
  - `docs/ideas-backlog.md` — View·인쇄·MCP 코칭·비즈니스 확장(6)·수익화 모델(5) 아이디어를 단계별로 전부 보관
  - `README.md` — Blueprint 기준 정규 소개(핵심 기능·아키텍처·빠른 시작·문서 링크·변경 이력 요약)
  - `CHANGELOG.md` — 프로젝트 초기부터 현재까지의 변경 이력(Keep a Changelog 형식)
  - **라이브 UI 프로토타입(읽기 전용 · 시안 확정까지 업데이트 보류)** — https://pickle.com/m/IFAn7oDFSycTJL0ZqHTz0A (입력 UX 비교용 v3 프론트 프로토타입: A 스텝형 / B 대화형 / C 한 장 집중 스위처, 만다라트·로드맵·OKR·루틴 뷰 전환, 라이트·다크. 서버 저장·AI 연동 전)
  - `CLAUDE.md` — 작업 규칙(확정 스택·아키텍처 원칙 Goal Graph↔View·품질 기준·최소 프롬프트 워크플로·Context Sync·교차 검토)
  - GitHub Issues #1~#12 — **#1 · #2 · #3 완료(CLOSED)**, 나머지 OPEN. #1·#2·#3·#4·#6 본문 끝에 **v0.4 교차 검토 반영** 섹션이 있고, 본문과 다르면 그 섹션이 우선한다
- 사용자 환경: **Windows 11**, GitHub·개발 도구가 처음이라 단계별 안내 필요. 한국어로 짧게 지시하는 스타일.
- 열린 이슈 — **Phase 1**: #7 인증·온보딩·설정(MCP 토큰 발급) · #4 웹/앱 보드 UI(만다라트 View #1) · #8 앱 내 AI 보드 초안 생성 / **Phase 2**: #5 네이티브 위젯·맥락형 리마인드 · #6 인쇄용 PDF/PNG 내보내기(QR 포함) & 하이브리드 권한 · #9 오프라인 읽기·재연결 동기화 · #10 습관·루틴 체크 · #11 캘린더 연동 · #12 회원탈퇴(iOS 출시 전 필수)

## 확정된 결정 사항
- **제품 비전**: 만다라트 전용 앱 → **AI 계획 OS**. 자유 대화 → AI가 **Goal Graph**로 구조화 → 추천 포맷(View)으로 렌더링 → 리마인드·위젯·인쇄까지 연결. 만다라트(9×9)는 **첫 번째 플래그십 View**.
- **UX 원칙(핵심 확정 · 입력 UX는 후보)**: 핵심 원칙은 **"한 화면에 할 일 하나 / 점진적 공개"**. Prototype v3 피드백에서 **B(순수 AI 챗봇형)는 제외**("그냥 AI 챗봇 같아서 별로"), **A(스텝형)·C(한 장 집중 미니멀 캔버스)는 확정안이 아니라 B보다 나은 1차 후보**(개선·신규 대안 여지 있음 — 최종 입력 UX는 미확정, `requirements.md` OD-01). 리뷰 불만 기능(다중 보드·아카이브, 진행률 %·메모, 일정·습관, 위젯, 테마, 공유, 최소 권한)은 최소주의를 이유로 빼지 않고 요구사항·화면 명세에 추적한다.
- **데이터 아키텍처**: **Goal Graph(canonical: `goal_nodes`, `goal_relations`) ↔ View(렌더링 렌즈: `board_views`)** 분리. View 전환·추가는 `board_views` 행 추가/선택만으로 하며 Goal Graph 데이터는 이전·복제하지 않는다. `boards`/`cells`는 만다라트 View #1의 호환·투영 레이어(`cells.goal_node_id`).
- **아날로그 인쇄/내보내기**(Phase 2, #6): 고해상도 PDF/PNG 프리셋(A4/A3/포스터/다이어리 내지/폰·태블릿 월페이퍼), 라이브 진행 페이지로 연결되는 QR(만료·철회 가능 읽기 전용 토큰), 시즌/연말 결산 포스터("진행률 도장 찍힌 결산 포스터") 초안.
- **UI 디자인 시스템 & 테마**: 중립 캔버스 우선(라이트 `#F6F7F9`/`#FFFFFF`, 다크 `#0F1115`/`#171A21`, Linear·Notion·Toss 스타일 — 풀스크린 블루 테마 아님). Blueprint Cobalt(`#2B59FF` 라이트 / `#6E8FFF` 다크)는 활성 상태·주요 액션·진행률 바에만 절제 사용. 청사진 블루(cyanotype)는 인쇄/내보내기 포스터의 선택 테마로만 허용(#6). 테마 모드는 **시스템 따름 기본** + 앱·웹 설정에서 라이트/다크/시스템 수동 선택(다크 모드 완성도 우선). PRD §2.1.
- **브랜드 자산·카피**: 로고마크 1번(`docs/assets/blueprint-logo-mark.png`) · 종이 마스코트 3번(`docs/assets/blueprint-mascot.png`)을 공식 브랜드 자산으로 사용. 히어로·온보딩 카피는 “생각을 구조로, 목표를 실행으로 / **Blueprint와 함께** 이어가는 계획” — “AI와 함께” 표현 대신 브랜드 우선.
- **수익화**: **하이브리드(Hybrid)** 방향 — Freemium base + Pay-per-Export/시즌팩 + 구독(멀티뷰·MCP 코칭·맥락 리마인드). Phase 1은 과금 없이 `entitlements`·`print_exports` placeholder와 서버 게이팅 지점만 준비. 5개 수익화 모델·6개 확장 트랙은 `docs/ideas-backlog.md`.
- **MCP 도구**: Phase 1 핵심 7종 고정(`list_boards`, `get_board`, `create_board`, `upsert_cell`, `update_progress`, `get_stale_or_focus_goals`, `create_contextual_reminder`). Phase 2 후보: `recommend_format`, `switch_view`, `export_printable_plan`.
- **모노레포**: pnpm workspaces + Turborepo, 전 계층 TypeScript(`strict`). `apps/mobile`, `apps/web`, `apps/mcp-server`, `packages/shared-types`, `packages/core`, `supabase/`.
- **모바일 앱**: React Native (Expo) — iOS & Android. (웹뷰/PWA 아님, 위젯은 네이티브 코드로 붙임)
- **웹**: Next.js (App Router).
- **백엔드**: Supabase (PostgreSQL + Auth + RLS + Edge Functions). 모든 테이블 RLS 적용, `mcp_tokens`는 해시만 저장.
- **위젯**: Android Kotlin + Jetpack Glance(홈 화면), iOS Swift + WidgetKit(홈 화면 + 잠금 화면).
- **만다라트 규격**: 9×9, 73칸(핵심 1 + 세부 8 + 실행 64) 기준 달성률(%), 메모·기간 관리, 다중 보드(연도별 아카이브).
- **아이디어 관리**: 아이디어는 버리지 않고 `docs/ideas-backlog.md`에 단계(MVP / Phase 2 / Phase 3+ / Future Business)만 표시해 보관.
- **저장소 공개 범위**: `2hs-developer/blueprint`는 **공개(Public)** 저장소(친구 공유 목적, 의도된 결정). 따라서 비밀값(API 키·토큰 등)은 절대 커밋하지 않는다.
- **협업 규칙**: Pickle ↔ Claude Code **교차 검토(크로스체크)** — 상대 AI 작업 후 턴을 시작하면 잘된 점·놓친 점/리스크·사용자 결정 필요 사항을 1~2줄씩 `크로스체크 메모`에 기록.
- **원칙**: 완성도 최우선. 최소 프롬프트 워크플로 — 사용자는 `이슈 #N 해 줘`처럼 짧게 지시, 에이전트는 합리적 기본값으로 진행하고 짧은 한국어로 보고. 비용·권한·되돌리기 어려운 결정만 질문.

## 다음 할 일
1. **운영 Supabase 반영 완료(2026-12-24, 사용자 승인)**: 마이그레이션 5개 모두 적용, Edge Function `generate-board-draft` 배포, 비밀값 `LLM_PROVIDER` · `LLM_API_KEY` 등록. 다시 올릴 때의 명령은 `supabase/README.md`.
1. **검증용 시험 계정(D-35)**: 운영 Supabase에 `blueprint-test@example.com` 계정이 하나 있다(사용자 허락, 2026-12-24). 비밀번호는 이 PC의 `.env`(`TEST_USER_PASSWORD`)에만 있다. 로그인한 화면 검증은 이 계정으로 한다. 사용자 본인 가입은 아직 안 해 봤다 — 가입 확인 메일은 Supabase 가입 주소로만 온다.
2. **웹 배포 완료**: https://blueprint-web-sigma.vercel.app (Vercel 프로젝트 `blueprint-web`, 2026-12-24). Supabase 로그인 설정에도 등록했다(Site URL = 이 주소, Redirect URLs = 이 주소와 `http://localhost:3000`). 설정은 `supabase/config.toml`의 `[auth]`에 있고 `supabase config push`로 올린다.
3. 이 PC의 `.env`에 Supabase 주소·키, Gemini 키가 들어 있다(커밋 안 됨). 휴대폰에서 보려면 `pnpm --filter @blueprint/mobile start` 후 Expo Go로 QR.

## 미해결 / 확인 필요
- **OD-11은 Gemini 무료 등급으로 확정(D-27)**. Issue #8 착수 때 공식 문서에서 무료 한도·약관(입력의 학습 이용 여부)을 다시 확인한다. 다른 사람에게 공개하기 전에 유료 등급이나 다른 제공자로 바꾼다.
- **공개 전에 필요한 것**: 자체 메일 발송(SMTP) 설정(지금은 시간당 2통 · 소유자 주소로만 발송, D-32), 약관·개인정보처리방침 전문(D-34), AI 제공자 유료 전환(D-27), Vercel 유료 플랜(무료는 비상업용).
- **기기에서 미확인**: 모바일 앱은 안드로이드 번들 생성과 PC 브라우저 미리보기로만 확인했다. 실제 휴대폰(Expo Go)에서는 아직 안 돌려 봤다 — 보안 저장소·키보드 동작은 기기에서 확인이 필요하다.
- ⚠️ **공개 저장소 보안 주의(Claude Code 필독)**: 저장소가 `공개(Public)`이므로 `.env` / API 키 / 토큰 / Supabase service role key 등 비밀값을 **절대 커밋하지 말 것**. Issue #1 착수 시 **가장 먼저 `.gitignore`에 `.env*`·키 파일·시크릿을 등록**하고, 예제 값은 `.env.example`에 플레이스홀더로만 둘 것. 커밋 전 `git diff --cached`로 시크릿 포함 여부를 확인할 것.
- **실제 Supabase**: 마이그레이션 3개를 적용했고 권한은 읽기 전용 조회로 확인했다(RLS 12개 표, anon 접근 0). 실제 사용자로 쓰는 확인은 #7에서 가입 화면이 생긴 뒤에 한다(D-28). 시드는 실제 프로젝트에 넣지 않았다.
- 이 PC에는 Docker가 없다. 로컬 Supabase(`supabase start`)가 필요해지면 Docker Desktop 설치가 필요하다.
- `docs/requirements.md`는 **v0.4 — Phase 1 구현 기준**(OD-09 종료, **OD-10은 옵션 1 확정**). `docs/screen-spec.md`는 **v0.5** — 확정 결정(OD-01 A 스텝형 · OD-05 이메일 로그인 · OD-10 옵션 1 · Phase 1 온라인 전용)을 본문에 반영했다. 남은 "미확정"은 Phase 2 항목(OD-02·03·06)뿐이다. **2026-12-23 확정**: OD-01 = A 스텝형, OD-05 = 이메일 로그인, 호스팅 = Vercel(`owner-intent.md` D-24~D-26). 남은 미확정: OD-02 무료·유료 경계, OD-03 결제 수단, OD-04 인쇄 실물 규격, OD-06 위젯 구성, OD-07 습관 반복 스키마, OD-08 캘린더 연동 범위, OD-11은 Gemini 무료 등급으로 확정(D-27).
- Prototype v3는 A/B/C 입력 UX 비교용이라 리뷰 불만 기능 상당수가 미반영 — 반영/미반영 현황은 `screen-spec.md` §6 갭 표 참고. 실제 구현 기준은 `requirements.md`·`screen-spec.md`다.
- Windows 11에서는 iOS 위젯 로컬 빌드가 불가 → Phase 2(#5)에서 **EAS Build(클라우드 빌드)** 또는 Mac 환경이 필요한지 확인 필요.
- 인쇄 프리셋 실물 규격(다이어리 내지 바인더 종류, POD 포스터 최종 사이즈·용지)과 결제 수단(PG/앱스토어 IAP)은 Phase 2(#6) 착수 시 확정 필요.

## 크로스체크 메모
> 상대 AI가 작업한 뒤 턴을 시작할 때 `최근 핸드오프 로그`의 작성자를 확인하고, 아래를 1~2줄씩 가볍게 기록한다. (작업을 막지 않는 상호 사각지대 점검)
> - 잘된 점 (1~2줄) · 놓친 점/리스크/개선 제안 (1~2줄, 없으면 "특이사항 없음") · 사용자 결정이 필요한 부분 (있을 때만)

| 날짜 | 검토자 | 검토 대상(작성자·커밋) | 잘된 점 | 놓친 점 / 리스크 / 개선 제안 | 사용자 결정 필요 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-23 | Claude Code | `a0b52bb`까지의 문서 전체(Pickle) — `requirements.md` v0.2~v0.3 · `screen-spec.md` · PRD · 이슈 #1·#2 | 리뷰 불만(PP) → REQ → 화면(S) → 이슈 추적이 일관되고, 미확정을 OD로 분리해 임의 확정을 막았다 | 달성률 계산식 부재, 앱 내 AI를 맡을 주체 부재, MCP 토큰 발급 화면이 어느 이슈에도 없음, `profiles`·`share_tokens` 테이블 부재, 공유 주소 불일치(`/b/…` vs `/share/:token`), "서비스 계층"이 실제로는 없음, Phase 1 화면에 Phase 2 오프라인 요구가 섞임, 보드 복제·회원탈퇴 REQ 누락 → v0.4에 반영 | OD-11 (이슈 본문 갱신·#4 분할·신규 이슈는 같은 날 사용자 승인 후 완료) |
| 2026-12-23 | Pickle | `f7ec9c3` (Pickle) — Claude Code 작업 아님 | — | — | — |
| 2026-12-24 | Claude Code | 직전 작업자가 Claude Code 자신이라 교차 검토 대상 없음(`origin/main`에 다른 AI의 새 커밋 없음). 대신 사용자 요청으로 `screen-spec.md` 본문을 점검 | 화면별 `상태` 표와 매핑 REQ가 있어 확정 결정을 화면 단위로 반영하기 쉬웠다 | 본문 30여 곳에 "미확정"·"가정"·옵션 2·기기 보관 서술이 남아 상단 메모와 어긋나 있었다 → v0.5에서 정리. `S-07*`·`S-08` 담당 이슈가 #4로 적혀 있던 것도 #7로 고침. 시안 보드(`docs/mockups/index.html`)의 "미확정" 표기는 손대지 않았다 | 없음 |

## 최근 핸드오프 로그
| 날짜 | 작성자 | 내용 | 관련 커밋·이슈 |
| --- | --- | --- | --- |
| 2026-12-27 | Claude Code (에이전트 팀) | **카카오 · Google 로그인을 웹과 앱에 만들었다. 꺼져 있다.** 사장이 두 회사에 등록하고 키를 `.env`에 적으면 켠다(순서와 명령: `docs/social-login-setup.md`). 네이버는 하지 않음: 사전 검수가 필요하고 Supabase가 이메일을 받지 못한다. 확인은 가짜 회사 서버로 했다. 미확인: 실제 카카오 · Google, 실제 휴대폰에서 브라우저를 다녀오는 것 | #13 |
| 2026-12-26 | Claude Code (에이전트 팀) | **흐름 ①을 만드는 중**(약속: `docs/design/flows/1-start-build.md`, 화면 명세: `docs/screens/`). 끝: 조각 0(타입·규칙), 운영 DB에 `001000`·`001100` 반영(있던 계획의 값은 그대로임을 비교해 확인), 웹·앱 공통 부품(`components/start`, `src/start`, 웹 견본 `apps/web/gallery`). 조각 1·2(MCP, `packages/client`)와 3(`make-plan`, 운영에 배포함. 부르는 화면은 아직 없음)도 끝. 조각 8의 데이터(`001200`)도 운영에 반영하고 있던 값이 그대로임을 확인함. MCP 서버도 새로 배포함. `STARTABLE_AREAS`는 아래쪽 영역을 그리는 화면이 나간 뒤에 올린다. 조각 4·5(웹·앱 화면)의 첫 판과 공통 규칙(`packages/client`)도 저장소에 있음. 새 흐름은 `NEXT_PUBLIC_START_FLOW=1`(운영 웹은 켜짐), `EXPO_PUBLIC_START_FLOW=on`일 때 켜진다. 검수 두 번에서 잃은 자료와 바뀐 진행률은 없음. **웹의 새 오늘과 계획 화면은 새 흐름을 끈 채 운영에 배포함**(두 번 검수, 실제 계정으로 로그인한 확인은 아직). 앱도 고친 것까지 저장소에 있음(실제 휴대폰 확인 전). `001300`(지금 약관에 동의해야 새 계획을 시작함)도 운영에 반영함. **안드로이드 설치 파일(0.1.0)을 처음 만듦**(`pnpm apk`, 결과 `C:\2hs\apk`, 서명 키 `C:\2hs\keys`, 2026-12-27 사장의 안드로이드폰에 설치되고 첫 화면이 나오는 것을 확인). **Google 로그인을 웹 운영과 새 설치 파일에서 켬**(2026-12-27, Google 쪽도 프로덕션으로 게시, 사장이 실제 계정으로 로그인되는 것을 확인). 카카오는 코드만 있고 사장의 등록(본인인증)이 필요, 네이버는 이메일을 받을 수 없어 만들지 않음. 설치 파일을 만들 때 `EXPO_PUBLIC_LOGIN_PROVIDERS=google pnpm apk`. 휴대폰에서 여는 법과 눌러 볼 10가지는 `docs/phone-check.md`(`pnpm phone`, 같은 Tailscale 계정의 기기만 접속). **2026-12-27 웹의 새 흐름을 켬(D-65).** 손님으로 가입 화면까지 공개된 웹에서 확인함. 실제 가입 메일, 실제 AI로 계획 만들기, 동시에 두 번 부르기는 아직 확인 전. 켜기 전 필요: 새 약관 글(`legalNotices('new')`)을 사장과 전문가가 확인. 흐름 ③의 데이터 약속은 `flows/3-daily-build.md`(SQL은 확정 뒤). 남은 확인: 두 번 동시에 부르기, 실제 휴대폰, 109 문구 전문가 확인. **흐름 ③**(날마다 쓰기)은 `flows/3-daily.md`와 `flows/daily.html`, 검수 두 번 뒤 고쳐 사장에게 보냄(2026-12-26, 답 기다림). 물은 것 둘: 어제 것을 누르는 곳(추천: 날짜 옆 "어제"), 힘든 주 뒤에 앱이 먼저 말할지(추천: 한 줄로 말한다) |
| 2026-12-26 | Claude Code (에이전트 팀) | **구조와 표시 방법을 사장이 모두 정했다**(D-52 ~ D-58). 확정 화면은 `docs/design/year/screens.html`. 계획 화면은 `plan.html`로 확정(D-62). 간편 로그인은 #13. 흐름 ①의 눌러 보는 화면은 안 셋을 합쳐 셋이 검수하고 고쳤다: `docs/design/flows/start.html`(확정 D-64, 만드는 중). 화면이 약속하지만 아직 없는 기능은 `flows/1-start.md` 4-7. 다음: 흐름 ①(계획을 만들고 오늘 하나 하기)을 글로 정리 → 뼈대 → 검수 | 이 커밋 |
| 2026-12-26 | Claude Code (에이전트 팀) | **웹 오프라인 배포**(#9 웹 쪽): 연결 없이 보고 체크, 다시 연결되면 보냄. 로그아웃 · 탈퇴 때 기기 자료를 지움. 적던 메모는 창을 닫아도 저장. 보안 검토 문서 공개(`docs/security-review-1.md`, 남은 항목은 표 참고). 미확인: Safari · Firefox · 휴대폰, 실제 탈퇴. 앱(모바일) 오프라인은 아직 연결 전 | 이 커밋 · #9 |
| 2026-12-26 | Claude Code (에이전트 팀) | **사장 답을 기다리는 중: 전체 구조의 네 가지**. 그림은 `docs/design/year/decide.html` 한 장, 구조 초안 3은 `docs/design/structure.md`(오늘 · 계획 두 곳). 추천: 3개로 시작 / 한 것만 글로 / 전체 %를 두지 않음 / 가입 전에 한 줄. **답이 오기 전에는 새 구조로 코드를 바꾸지 않는다.** 웹 오프라인은 코드 검토에서 나온 7건과 메모가 사라지는 문제를 고치는 중(배포 전) | 이 커밋 · #4 · #9 |
| 2026-12-26 | Claude Code (에이전트 팀) | **방향 변경: 모든 화면의 UX를 처음부터 다시 한다**(I-30). 순서는 `docs/design/ux-process.md`. 보여 준 홈 · 인쇄 · 위젯 안은 모두 거절(T-11 · T-12). **새 화면 개발은 멈춤**, 화면 목록 · 쓰는 상황 · 다른 서비스 사례를 조사 중. 배포 완료: 공통 한도와 비밀번호 재설정 링크(마이그레이션 000900), Google AI 안내 문구. 병합만 됨: 앱 알림(실제 휴대폰 미확인). **병합 전**: 웹 오프라인(`worktree-agent-ab9c1a5052ec0ebb4`, 코드 검토 중), 보안 검토 문서(`worktree-agent-ac76caa0677b4829a`, 고친 항목을 갱신한 뒤 공개) | 이 커밋 · #3 · #5 · #7 · #9 |
| 2026-12-26 | Claude Code (에이전트 팀) | **2차 UX 검수(`docs/design/review-web-2.md`) 지적을 고쳐 웹에 배포**: 홈 습관 순서(운영 확인: 습관 11개가 7일 안에 모두 나옴), 새 계획 먼저 열기, 직접 적은 목표의 반복 묻기, 마인드맵 체크 표시, 확대 · 키보드. **앱(Expo)에 확정 디자인과 세 가지 계획표 적용**(`docs/design/built/mobile/`): 브라우저로만 확인했고 **실제 휴대폰은 미확인**. **진행 중**: 앱에 2차 검수 수정 반영. **사장 결정 대기 5건**: `docs/owner-intent.md` §4 | 이 커밋 · #4 · #10 · #12 |
| 2026-12-26 | Claude Code (에이전트 팀) | **1차 검수 지적을 고쳐 웹에 배포**: 초안의 매일 · 주 N회 목표는 반복 자동(D-50, 운영 확인), 저장 순서, 연결 끊김, 알림 위치, 반복만 남김(D-51), 긴 제목. **AI 문장 2차 수정은 되돌림**: 12건 1회 평가는 좋았지만 운영 확인에서 이직 영역이 통째로 빠졌다. 다음에는 같은 입력을 여러 번 돌려 평가한다(코드는 `worktree-agent-a13d964cc04c2a7e1` 브랜치, 로컬). **진행 중**: 앱(Expo)에 새 디자인 적용, 2차 UX 검수. **사장 결정 대기**: 로그인 전 한 줄 써 보기, 위젯, 인쇄 | 이 커밋 · #4 · #8 · #10 |
| 2026-12-26 | Claude Code (에이전트 팀) | **세 가지 계획표 화면과 중복 저장 방지를 웹에 배포**(D-48, #4 · #9). 동시 요청은 운영에서 확인(같은 만들기 10번 → 1개). 1차 UX 검수(`docs/design/review-web-1.md`)와 코드 검수 완료, **수정 진행 중**: 매일 목표의 반복 자동 켜기(D-50), 연속 저장 순서, 연결 끊김 처리, 알림 위치, AI 문장. **사장 결정 대기**: 로그인 전 한 줄 써 보기, 위젯 모양, 인쇄 모양. **다음: 수정 병합 · 배포 → 앱에 적용** | 이 커밋 · #4 · #9 |
| 2026-12-26 | Claude Code (에이전트 팀) | **새 디자인을 웹에 적용해 배포**(홈 · 새 계획 · 보드 · 목표 창 · 반복 설정 · 회원탈퇴). AI 초안 제목을 8~16자로 다듬어 운영 반영(#8). 알림 규칙 · 위젯 데이터(#5) 운영 DB 반영, 화면과 실제 발송은 없음. 오프라인 규칙(#9)은 합쳤지만 화면에 연결 전. 테스트 545개 통과. 확인 못 한 것: 화면의 마지막 탈퇴 버튼, 가입 완료, 실제 휴대폰. **진행 중**: 세 가지 계획표 화면, 중복 저장 방지, UX · 코드 검수. **사장 결정 대기**: 위젯 · 인쇄 모양(`options-widgets.html` · `options-print.html`). **다음: 검수 지적 수정 → 앱에 적용** | 이 커밋 · #4 · #5 · #8 · #9 · #10 · #12 |
| 2026-12-26 | Claude Code (에이전트 팀) | **세 가지 계획표의 서버와 규칙을 병합하고 운영 DB에 반영**(D-48 · D-49): 9칸 표 · 할 일 목록(`task_list`) · 마인드맵. 운영에서 만들기 · 바꾸기 · 동시에 12번 바꾸기 후 목표가 그대로인 것을 확인. **화면은 아직 없다.** 진행 중: 확정 디자인의 웹 적용, AI 초안 문장 다듬기(#8), 위젯 · 인쇄 비교 시안(#5 · #6). **다음: 웹 병합 → 계획표 화면 → UX 검수 → 앱 적용** | 이 커밋 · `2ee77b2` |
| 2026-12-26 | Claude Code (에이전트 팀) | **서버 · 규칙 4건 병합 및 운영 반영**: 회원탈퇴(#12) · 습관(#10) · 오늘 할 것 · 보안 수정 7건. 만든 사람과 다른 에이전트가 코드 검수 → 지적 반영 → 총괄 검토 후 병합. 운영에 마이그레이션 4개 · 함수 2개 · MCP 서버 · 웹 배포. 임시 계정 2개로 운영 확인: AI 초안 → 첫날 추천 3개 → +10% → 되돌리기 → 완료 → 습관 체크/해제 → 탈퇴 후 로그인 거절(임시 계정은 삭제됨). **화면은 아직 옛 디자인**이다. **다음: 사장이 `docs/design/options.html`에서 안을 고르면 웹 · 앱에 적용**(기준 시안 `final-v2.html`). 못 한 것: `progress_logs` 정리 작업, 가입 CAPTCHA | 이 커밋 · #10 · #12 |
| 2026-12-24 | Claude Code | **Supabase 로그인 주소 등록**(사용자 승인): `config.toml`에 `[auth]` 추가 후 `supabase config push`. 바뀐 것은 `site_url` · `additional_redirect_urls` 2개뿐(다른 9개 원격 설정은 그대로). 실제 메일 링크는 아직 받아 보지 못했다 | 이 커밋 |
| 2026-12-24 | Claude Code | **웹 배포**(사용자 승인): Vercel 프로젝트 `blueprint-web`, 루트 폴더 `apps/web`, Vercel 서버에서 빌드(Windows에서는 로컬 빌드가 심볼릭 링크 권한으로 실패). `turbo.json` 빌드에 환경 변수 전달 추가(없으면 Supabase 설정이 빠진 채 빌드된다). 확인: 배포 주소에서 둘러보기 · 로그인 화면 · 로그인 보호. 배포 주소에서의 로그인은 AI가 해 보지 않았다. Supabase 로그인 주소 등록은 미완(대시보드에서 사용자가) | 이 커밋 |
| 2026-12-24 | Claude Code | **운영 반영 · #4 · #8 닫음**(사용자 승인): 마이그레이션 2개 적용, 비밀값 등록, AI 초안 함수 배포(import 설정 `deno.json`은 함수 폴더 안에 있어야 묶인다 — 옮겨서 해결). 시험 계정으로 확인: 로그인 없이 401, 새 계획 → 약 12초에 세부 8 · 실행 64(73칸) 보드 생성, 요청 1건 기록, 목표 기간 저장·해제, 웹 화면에서 채워진 보드 표시 | 이 커밋 · #4 · #8 |
| 2026-12-24 | Claude Code | **Issue #8 구현**: Edge Function `generate-board-draft`(프롬프트 · 응답 검증 · Gemini 어댑터 · 제공자 선택 · 하루 횟수 제한 · 25초 제한), 웹·앱 새 계획 화면 연결(`startPlan`: 초안 실패 시 빈 보드 + 안내). 검증: `pnpm check` 통과(supabase 53 · client 36 테스트), **실제 Gemini 호출로 8영역×8실행 초안 확인**(`gemini-flash-lite-latest`, 약 4~15초). 운영 배포는 안 함 — 화면에서 초안이 채워지는 것은 배포 후 확인 필요. 결정 D-40 · D-41 | 이 커밋 · #8 |
| 2026-12-24 | Claude Code | **Issue #4 구현**: 웹·앱에 홈(보드 목록·연도 필터·보관함·보드 관리), 새 계획(질문 1개 → 추천 카드 → 보드), 만다라트 보드(전체 보기 ↔ 영역 3×3), 목표 편집 시트(진행률·상태·메모·기한·기간·색상·기록·삭제). 보기 등록 지점 `createRendererRegistry`. DB 함수 `set_goal_period` 추가(운영 DB 미적용). 검증: `pnpm check` 19개 작업 통과, 웹은 시험 계정으로 생성 → 영역·목표 추가 → 완료 → 영역 13% · 전체 2%(core 규칙과 일치) → 이름 변경 · 복제(0%로) · 보관 · 삭제 · 없는 보드 · 다크 모드 확인. 앱은 브라우저 미리보기에서 같은 계정으로 목록 → 보드 → 영역 → 진행률 30% 저장 확인, 안드로이드 번들 생성. 실제 휴대폰에서는 미확인. 결정 D-36~D-39 | 이 커밋 · #4 |
| 2026-12-24 | Claude Code | **Issue #7 닫음**: 시험 계정으로 실제 확인 — 로그인 → 내 정보 3문항 → 홈, 설정의 테마 변경, 토큰 만들기(1회 표시) → 운영 서버 REST 200 · MCP 도구 7개 → 지운 뒤 401, 로그아웃 → 보호 화면이 로그인으로 이동. 확인 중 찾은 버그 2개 수정: 내 정보 저장이 DB 권한에 막힘(upsert → update 후 insert), 웹에서 토큰 지우기 확인 창이 선택을 잃음. 메일이 필요한 가입 확인·비밀번호 재설정은 실제 메일로는 미확인 | 이 커밋 · #7 |
| 2026-12-24 | Claude Code | **Issue #7 구현**: `packages/client`(공용 토큰·문구·단계 흐름·계정 데이터 접근), 웹·앱에 둘러보기 · 로그인 · 회원가입 · 내 정보 온보딩 · 설정(테마 3모드 · AI 연결 토큰). 로그인 방식은 이메일 + 비밀번호(D-32). 검증: `pnpm check` 19개 작업 통과(client 20 · web 5 · mobile 3 테스트), 웹은 브라우저에서 둘러보기·로그인 오류·가입 단계·다크 모드·로그인 보호 확인, 앱은 안드로이드 번들 생성 + 브라우저 미리보기 확인. **실제 계정으로 하는 확인은 아직**(이슈 열어 둠). 결정 D-32~D-34 | 이 커밋 · #7 |
| 2026-12-24 | Claude Code | **REST 엔드포인트 추가 · 화면 설계서 정리**(사용자 요청): MCP 서버에 `GET /api/tools` · `POST /api/tools/<도구 이름>` 추가(Bearer 토큰, MCP와 같은 도구 정의·Zod 검증·오류 코드), 재배포. `screen-spec.md` v0.5 — 확정 결정을 본문에 반영. 테스트: mcp-server 30. 결정 D-30·D-31, 의도 I-12 | 이 커밋 · #3 |
| 2026-12-23 | Claude Code | **Issue #3 완료 + 사전 준비**: 사용자가 Supabase 프로젝트 · Vercel · Gemini 키를 준비, 마이그레이션 3개를 실제 프로젝트에 적용. `apps/mcp-server`(Streamable HTTP · Bearer 토큰 · 도구 7종 · 권한 `read`/`write`)를 구현해 `https://blueprint-mcp.vercel.app`에 배포. 서버는 `mcp_*` DB 함수만 부른다. 테스트: mcp-server 21 · supabase 39 · core 53. 결정 D-24~D-29 | 이 커밋 · #3 |
| 2026-12-23 | Claude Code | **Issue #2 완료**: `supabase/migrations`(표 12개 · 제약 · RLS · 권한, 쓰기 함수 5개 `create_board`·`upsert_cell`·`update_progress`·`delete_cell`·`duplicate_board`), `supabase/seed.sql`(73칸 보드 + 일부만 채운 보드), `supabase/tests`(PGlite 테스트 35개: 사용자 격리 · 쓰기 함수 · `core` 계산과 일치). 이슈 본문과 다르게 한 것은 `owner-intent.md` D-19~D-23. 실제 Supabase 적용은 아직 | 이 커밋 · #2 |
| 2026-12-23 | Claude Code | **Issue #1 완료**: pnpm + Turborepo 모노레포, `packages/shared-types`(12개 테이블 Zod 스키마 · MCP 도구 7종 입력 · 만다라트 상수), `packages/core`(9×9↔3×3 좌표, Goal Graph → 73칸 투영, PRD §4.4 진행률, 진행 기록·방치 판정, View 등록 지점), `apps/web`·`apps/mobile`·`apps/mcp-server` 뼈대. `pnpm check` 통과(타입 검사 · 테스트 62개 · 빌드). AI가 정한 기본값은 `owner-intent.md` D-15~D-18 | 이 커밋 · #1 |
| 2026-12-23 | Claude Code | **이슈 정리(v0.4 반영)**: #4를 둘로 나눔(#7 인증·온보딩·설정 / #4 보드 UI), 신규 이슈 #8 앱 내 AI 초안 생성 · #9 오프라인 동기화 · #10 습관 · #11 캘린더 · #12 회원탈퇴 생성, #1·#2·#3·#4·#6 본문 끝에 v0.4 반영 섹션 추가. `requirements.md`·`CLAUDE.md`·`README.md`의 이슈 번호 갱신 | 이 커밋 · #1~#12 |
| 2026-12-23 | Claude Code | **요구사항 교차 검토 반영(v0.4) + `docs/owner-intent.md` 신규**: 사용자 PC 개발 환경 세팅·클론 완료. 교차 검토 12건을 사용자가 고른 대로 반영 — 진행률 계산 규칙(PRD §4.4), 앱 내 AI 초안 생성(PRD §5.3, 무료 LLM, OD-11), OD-10 옵션 1, Phase 1 온라인 전용, `profiles`·`share_tokens`, 쓰기용 DB 함수, `/share/:token` 통일, REQ-33. 사용자 의도(I-01~I-10)와 판단 기준을 `owner-intent.md`에 기록하고 `CLAUDE.md`에 읽기·쓰기 규칙 추가. `main`에 반영 | `936c94f` |
| 2026-12-23 | Pickle | 시안 보드 **v0.3 — 브랜드 자산 저장 + “Blueprint와 함께” + `05 브랜드·심볼 적용 ver`**: 로고마크·마스코트를 `docs/assets/`에 저장(원본 sha256 동일), 320px WebP data URI로 HTML에 **각 1회만** 임베드(총 ~16KB), `S-07L`·캡션·명세·README·screen-spec·requirements의 “AI와 함께”→“Blueprint와 함께” 카피 전환, 기존 19개 구성은 둔 채 `B-01`~`B-04` 비교 시안 · `브랜드` 필터 · 명세 드로어 추가(총 23개 아트보드 / 5개 섹션) | 이 커밋 |
| 2026-12-23 | Pickle | 시안 보드 **v0.2.4 — CTA 위 알림 배너 간격 통일**: `.prog-done`을 `margin: 12px 0; padding: 10px 12px; border-radius: 12px;`로 통일해 `S-07S`·`S-08`·`S-10`·`S-11`의 알림 배너가 CTA 버튼과 맞닿지 않게 정리 | 이 커밋 |
| 2026-12-23 | Pickle | 시안 보드 **v0.2.3 — `S-08`·`S-07S` 여백·화살표 정렬 수정**: `.prog-sum` 요약 칩 위·아래 여백 16px/16px 대칭(진행 바 `margin-bottom: 16px` · 칩 `margin: 0 0 16px` · 질문 `margin-top: 0`), `.opt-mark`의 `›`/`✓` 텍스트 글리프를 16×16 인라인 SVG 화살표·체크로 교체해 광학 중앙 정렬 | 이 커밋 |
| 2026-12-23 | Pickle | 시안 보드 **v0.2.2 — `S-08`·`S-07S` 요약 칩 여백 정리 & 중복 STEP 라벨 제거**: 칩 유지(탭 수정) · `STEP n / 3` eyebrow 제거 · 진행 바/칩/질문 여백 조정, 라이트·다크 640px 넘침 0 | 이 커밋 |
| 2026-12-23 | Pickle | 시안 보드 **v0.2.1 — 한 화면 동적 점진 공개 UX 개편**: `S-08` Hero(1/3 직업·역할 → 2/3 계획 스타일 → 3/3 돌아보는 주기 → `Blueprint 시작하기`, 이전 응답은 상단 요약 칩 `직장인 ✎`으로 접힘·탭하면 수정), `S-07S`(이메일 → 이름 → 약관·가입 CTA), `S-10`(해지 방법 선택 시 사유·환불 기준 펼침), `S-11`(확인 체크 시 `탈퇴하기` 회색 비활성→빨간 활성). 시안 보드에 실제 인터랙션(옵션 클릭 진행 · 하단 `미리보기 1·2·3` · Focus/Drawer 클론 동기화) 추가, `docs/screen-spec.md` §4 공통 패턴 및 4개 화면 명세 갱신, 버전 문자열 v0.2.1 | 이 커밋 |
| 2026-12-23 | Pickle | 시안 보드 **v0.2** 전면 확장 — 19개 아트보드·4개 섹션(온보딩·인증 4 / 핵심 계획 6 / 결제·계정 5 / 위젯 4), `S-07G`·`S-07L`·`S-07S`·`S-08`·`S-09`·`S-09P`·`S-10`·`S-11`·`W-01`~`W-04` 추가, 마케팅 카피 정비(“생각을 구조로, 목표를 실행으로”), 통일 버튼 규격(44px · 16px 패딩 · 14px 라운드 · 13px/800 — `PDF로 저장`/`PNG로 저장` 포함), 위젯 16px 패딩 그리드, 라이트/다크를 **폰 시안 화면에만** 적용(캔버스는 항상 라이트). `requirements.md`·`screen-spec.md`에 **OD-10** 추가, README에 라이브 시안 보드 링크(`https://pickle.com/m/kbM1_DM9KiHq20eZVPXdgQ`)·새 태그라인 반영 | 이 커밋 |
| --- | --- | --- | --- |
| 2026-12-23 | Pickle | `docs/mockups/index.html` 전체 화면 Figma식 시안 보드 v0.1 작성 — 9개 아트보드(S-07·S-01·S-02A·S-02C·S-03·S-04·S-05·S-06·W-01), 뉴트럴 캔버스 + Blueprint Cobalt 절제, 한국어 샘플 문구, 툴바(필터·보드/한 장 보기·라이트/다크 토글·흐름 칩), 아트보드별 명세 드로어(필수·숨김·상태). S-02 A·C는 1차 후보(미확정)로 표기, B 제외. README·STATUS·CHANGELOG 연결 | 이 커밋 |
| 2026-12-23 | Pickle | `docs/requirements.md`·`docs/screen-spec.md` 초안 v0.1 작성(리뷰 불만→REQ 추적, Must/Should/Later 32건, IA·흐름도·S-01~S-07·W-01 명세, 프로토타입 v3 갭 표) / README·CLAUDE·STATUS·CHANGELOG 연결, 입력 UX는 "B 제외 · A/C는 1차 후보(미확정)"로 기록 | `5c8cfce` |
| 2026-12-23 | Pickle | 라이브 UI 프로토타입 링크(`https://pickle.com/m/IFAn7oDFSycTJL0ZqHTz0A`)를 `README.md`에 추가, 저장소 공개(Public) 상태를 `STATUS.md`에 반영하고 `.gitignore`/시크릿 금지 주의 추가 | `b14c9fa` |
| 2026-12-23 | Pickle | `README.md`를 현재 Blueprint 기준 정규 소개로 전면 재작성, `CHANGELOG.md` 신규 도입, `CLAUDE.md` 빠른 참조·Context Sync에 변경 이력 기록 규칙 추가 | 이 커밋 |
| 2026-12-23 | Pickle | UI 디자인 시스템·테마 원칙 확정(중립 캔버스 + Blueprint Cobalt 절제, 청사진 블루는 인쇄 포스터 한정, 테마 모드 System/Light/Dark) — PRD §2.1 추가, #4 수용 기준 반영 | 이 커밋 · #4 |
| 2026-12-23 | Pickle | 저장소 이름 변경 반영: `2hs-developer/mandalart-2027` → `2hs-developer/blueprint` (로컬 remote URL·문서 참조 동기화, PRD 파일명 `docs/2027-mandalart-prd.md`는 이슈 링크 유지를 위해 유지) | 이 커밋 |
| 2026-12-23 | Pickle | PRD를 AI 계획 OS로 확장(Goal Graph↔View, 인쇄/내보내기, 하이브리드 수익화), `docs/ideas-backlog.md` 신규·크로스체크 규칙 추가, `CLAUDE.md`·`STATUS.md`·`README.md` 갱신, #1·#2·#4 보강 및 #6 생성 | 이 커밋 · #1 #2 #4 #6 |
| 2026-12-23 | Pickle | `STATUS.md` 신규 추가, `CLAUDE.md`에 Context Sync 규칙 추가 | `f7ec9c3` |
| 2026-12-23 | Pickle | `CLAUDE.md` 추가(작업 규칙·확정 스택·로드맵), GitHub Issues #1~#5 생성 | `8665ef4` · #1~#5 |
| 2026-12-23 | Pickle | 2027 만다라트 PRD·README 초기 문서 작성, 비공개 저장소 `mandalart-2027`에 업로드 | `6f25b43` |
