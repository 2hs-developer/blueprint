# Changelog

Blueprint의 주요 변경 사항을 최신순으로 기록합니다.
형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를 따르며, 버전 번호는 첫 공개 배포(Phase 1 MVP) 시점부터 붙입니다.
현재는 기획·문서 단계이므로 모든 변경 사항을 `[Unreleased]` 아래에 기록합니다.

## [Unreleased]

### 2026-12-27 — 웹에서 한 줄로 시작하기

#### Added
- **하고 싶은 것을 한 줄 적으면 AI가 계획을 만들고, 먼저 할 3개를 골라 준다.** 더 고르거나 직접 적어 시작할 수도 있다.
- 가입할 때 이름을 묻지 않는다. 새 약관과 개인정보 안내(초안)를 쓴다.
- 카카오와 Google로 가입하고 로그인하는 화면을 웹과 앱에 만들었다. **아직 꺼 두었다**(두 회사에 등록한 뒤 켠다, #13).

### 2026-12-26 — 웹의 새 오늘과 계획 화면

#### Changed
- **웹의 오늘과 계획을 새 화면으로 바꿨다.** 요일마다 한 것이 보이고, 계획은 9칸 표, 할 일 목록, 마인드맵으로 본다. 이미 만든 계획과 기록은 그대로다.
- 영역을 열면 그 자리에서 할 일을 체크한다.
- 밤 12시가 지나도 새벽 4시까지는 전날로 센다.
- 다른 AI가 연결하는 서버도 새 방식의 계획을 앱과 같은 진행률로 읽는다.

#### Added
- 한 줄 적기부터 시작하는 새 흐름을 웹과 앱에 만들었다. **아직 꺼 두었다**(새 약관을 확인한 뒤 켠다).

### 2026-12-26 — 웹 오프라인, 앱 알림, 안전한 한도

#### Added
- **웹을 연결 없이 보고 체크**한다. 다시 연결되면 보낸다. 로그아웃하거나 탈퇴하면 그 기기의 자료를 지운다(#9).
- 휴대폰 앱 알림(#5, 실제 휴대폰 확인 전).
- 새 계획 화면에서 적은 글이 Google AI로 간다는 것을 알린다(#8).

#### Fixed
- 적던 메모가 목표 창을 닫으면 사라지던 문제.
- 비밀번호 재설정 링크가 다른 브라우저에서 끝나지 않던 문제(#7).
- 기록, AI 초안, AI 연결의 사용 한도를 어느 길로 쓰든 똑같이 센다(#3, #8).

### 2026-12-26 — 2차 검수 반영, 앱 새 디자인

#### Added
- **휴대폰 앱에 확정 디자인을 적용**: 홈, 새 계획, 계획표 세 가지, 목표 창, 설정, 회원탈퇴(실제 휴대폰 확인 전).
- 직접 적은 "매일 …" 목표를 저장하면 반복으로 해 둘지 묻는다. 마인드맵에 오늘 한 일이 체크로 보인다(웹).

#### Changed
- 홈이 습관을 고르게 보여 준다. 요일이 정해진 습관은 그날 나오고, 나머지도 일주일에 한 번은 나온다(#10).
- 홈은 가장 최근에 만들었거나 쓴 계획을 연다.

### 2026-12-26 — 1차 검수 반영

#### Changed
- AI 초안의 "매일" · "주 3회" 목표는 **반복이 자동으로 켜진다**. 하루 체크해도 끝난 일이 되지 않는다(#10).
- 홈은 습관만으로 채우지 않고 한 번이면 끝나는 일의 자리를 남긴다. 네 글자부터 계획을 만들 수 있다.

#### Fixed
- 진행률을 빠르게 바꾸고 완료하면 값이 되돌아가던 문제, 실패한 저장이 완료로 보이던 문제, 자정을 넘긴 되돌리기, 보드를 바꿀 때 이전 보드가 나타나던 문제.
- 연결이 끊겼을 때 `다시 시도`가 화면을 벗어나지 않는다. 알림이 진행률과 버튼을 가리지 않는다.

### 2026-12-26 — 계획표 세 가지

#### Added
- **같은 계획을 9칸 표 · 할 일 목록 · 마인드맵으로 바꿔 본다**(웹). 초안에서 골라 시작하고, 보드 위쪽에서 언제든 바꾼다. 목표와 진행률은 그대로다.

#### Fixed
- 응답이 끊겨 다시 보내도 같은 계획이나 기록이 두 번 저장되지 않는다. 긴 글을 저장하지 못하면 알려 주고 다시 저장할 수 있다.

### 2026-12-26 — 웹 새 디자인

#### Changed
- **웹 화면 전체를 새 디자인으로 교체**: 홈은 "오늘 할 것" 중심, 진행률은 밀어서 조절하거나 숫자로 입력, 새 계획은 만들어질 모습을 미리 보여 준다. 글꼴은 Pretendard를 직접 제공한다.
- **AI 초안의 할 일을 8~16자로 짧고 또렷하게** 만든다(#8).

#### Added
- 웹에서 습관 반복 설정(#10)과 회원탈퇴(#12).
- 알림을 고르는 규칙과 위젯용 데이터(#5), 오프라인 읽기와 다시 연결됐을 때 보내는 규칙(#9). 화면 연결은 아직이다.

### 2026-12-26 — 회원탈퇴 · 습관 · 오늘 할 것의 서버와 규칙, 보안 강화

#### Added
- **회원탈퇴 서버**(#12): 본인 데이터 전체와 로그인 계정을 지우는 Edge Function `delete-account`. 화면은 아직 없다.
- **습관·루틴의 데이터와 규칙**(#10): 매일 / 요일 / 주 N회 반복, 날짜별 체크, 연속 일수. 화면은 아직 없다.
- **오늘 할 것**: 홈에 보여 줄 실행 목표를 고르는 규칙과 되돌리기. 화면은 아직 없다.

#### Security
- 로그인 뒤 외부 사이트로 이동시킬 수 있던 주소를 막고, 계정당 저장 상한 · AI 전체 하루 상한 · 웹 보안 헤더를 추가했다. DB 오류 원문을 밖으로 보내지 않는다.

### 2026-12-24 — 웹 배포

#### Added
- 웹을 https://blueprint-web-sigma.vercel.app 에 배포. AI 초안 함수와 DB 변경도 운영 Supabase에 반영.

### 2026-12-24 — 앱 내 AI 보드 초안 (Issue #8)

#### Added
- **AI 초안**: 새 계획의 한두 줄 입력으로 세부 목표 8개와 실행 목표 초안을 채운 보드를 만든다. Supabase Edge Function `generate-board-draft`가 LLM을 부르고, 제공자는 환경변수로 바꾼다(지금은 Gemini 무료 등급).
- AI가 실패하거나 꺼져 있어도 입력을 핵심 목표로 둔 빈 보드로 시작한다. 사용자당 하루 횟수 제한(`ai_draft_requests`).

### 2026-12-24 — 보드 화면: 홈 · 새 계획 · 만다라트 · 목표 편집 (Issue #4)

#### Added
- **홈(S-01)**: 내 보드 목록(달성률), 연도 필터, 보관함, 보드 관리(이름 변경 · 복제 · 보관/복원 · 삭제 2단계 확인), `＋ 새 계획`.
- **새 계획(S-02)**: 질문 1개 → 추천 포맷 카드 1개 → 보드 생성.
- **보드(S-03)**: 만다라트 View #1 — 전체 보기(영역 9개)와 영역 3×3 집중 편집, 전체·영역 달성률, 보기 전환 시트(다른 보기는 `Phase 3 예정`).
- **목표 편집(S-04)**: 제목 · 진행률(0~100) · 완료 · 상태 · 메모 · 기한 · 기간 · 색상 · 기록. 하위 목표가 있으면 계산값만 보여 준다.
- **View 렌더러 등록 지점**: `createRendererRegistry`(packages/client)에 보기를 등록한다. 보기를 추가해도 목표 데이터는 옮기지 않는다.
- DB 함수 `set_goal_period`(목표의 기간 저장).

### 2026-12-24 — 로그인 · 온보딩 · 설정 (Issue #7)

#### Added
- **웹(`apps/web`) · 앱(`apps/mobile`)**: 둘러보기(예시 보드, 읽기 전용) · 로그인 · 회원가입(이메일 → 이름 → 비밀번호 → 약관) · 내 정보 온보딩(3문항, 건너뛰기) · 설정(계정 · 내 정보 · 테마 3모드 · AI 연결 토큰 만들기/지우기).
- **`packages/client`**: 웹·앱 공용 디자인 토큰(중립 캔버스 + Blueprint Cobalt, 버튼 규격), 문구, 단계 흐름, Supabase 계정 데이터 접근.
- 앱은 expo-router로 화면을 나누고 로그인 세션을 기기 보안 저장소에 둔다.

#### Changed
- 이메일 로그인 방식을 이메일 + 비밀번호로 확정(D-32).

### 2026-12-24 — REST 엔드포인트 · 화면 설계서 v0.5

#### Added
- **`apps/mcp-server` REST API**: `GET /api/tools`(도구 목록·입력 스키마), `POST /api/tools/<도구 이름>`. 커스텀 MCP를 등록할 수 없는 AI도 같은 Bearer 토큰으로 도구 7종을 쓸 수 있다. MCP와 같은 도구 정의·검증·오류 코드를 쓴다.

#### Changed
- **`docs/screen-spec.md` v0.5**: 확정 결정(OD-01 A 스텝형 · OD-05 이메일 로그인 · OD-10 옵션 1 · Phase 1 온라인 전용)을 본문에 반영하고 옛 "미확정"·기기 보관 서술을 정리.

### 2026-12-23 — Remote MCP 서버 (Issue #3) · 사전 준비

#### Added
- **`apps/mcp-server`**: Streamable HTTP MCP 서버(`/mcp`, `/health`), Bearer 토큰 인증, 도구 7종. Vercel에 배포(`https://blueprint-mcp.vercel.app`).
- **`supabase/migrations/…_mcp_functions.sql`**: 서버 전용 `mcp_*` 함수, 토큰 발급 함수 `create_mcp_token`(원문은 한 번만 반환, 해시만 저장), 토큰 권한 `read`·`write`.
- `packages/core`: 집중할 목표를 고르는 `pickFocusGoals`.
- 실제 Supabase 프로젝트 연결과 마이그레이션 적용.

#### Changed
- 확정: 계획 입력은 A 스텝형(OD-01), 로그인은 이메일(OD-05), 호스팅은 Vercel, 앱 내 AI는 Gemini 무료 등급으로 시작(OD-11).

### 2026-12-23 — Supabase 스키마 · RLS · 쓰기 함수 (Issue #2)

#### Added
- **`supabase/migrations`**: 표 12개(Goal Graph 3 · 보드/칸/기록 · 프로필 · 리마인드 · MCP 토큰 · Phase 2 placeholder 3)와 제약 · 인덱스 · `updated_at` 트리거. 모든 표에 RLS를 켜고, 로그인하지 않은 방문자는 아무것도 읽지 못한다.
- **쓰기 함수 5개**: `create_board` · `upsert_cell` · `update_progress` · `delete_cell` · `duplicate_board`. 목표 쓰기 → 상위 진행률 재계산(PRD §4.4) → `cells` 동기화 → 진행 기록을 한 트랜잭션에서 처리한다. `goal_nodes` · `cells` · `progress_logs`는 함수로만 쓸 수 있다.
- **`supabase/seed.sql`**(로컬 전용): 73칸을 모두 채운 예시 보드와 일부만 채운 보드.
- **`supabase/tests`**: 내장 PostgreSQL(PGlite)로 마이그레이션 · 시드 · 사용자 간 격리 · 쓰기 함수를 검증하는 테스트 35개. DB가 저장한 진행률을 `packages/core` 계산 결과와 비교한다.
- `packages/core`: 저장된 칸에서 만다라트 배치를 만드는 `placementsFromCells`.

#### Changed
- 만다라트에서 목표가 놓인 칸은 `cells.position_index`에 저장한다(`board_views.config`는 Phase 1에서 비워 둔다).

### 2026-12-23 — 모노레포 뼈대 · `shared-types` · `core` (Issue #1)

#### Added
- **모노레포**: pnpm workspaces + Turborepo, TypeScript `strict`, ESLint · Prettier · Vitest, `.gitignore`(비밀값 우선) · `.env.example`. `pnpm check` 한 번으로 타입 검사 · 테스트 · 빌드를 돌린다.
- **`packages/shared-types`**: 12개 테이블(`goal_nodes` · `goal_relations` · `board_views` · `boards` · `cells` · `progress_logs` · `reminders` · `mcp_tokens` · `profiles` · `print_exports` · `entitlements` · `share_tokens`)의 Zod 스키마와 타입, MCP 도구 7종의 입력 스키마, 만다라트 상수(73 = 1 + 8 + 64).
- **`packages/core`**: 9×9 ↔ 3×3 좌표 변환, Goal Graph → 만다라트 73칸 투영(빈 칸 포함), 진행률 · 달성률 계산(PRD §4.4), 진행 기록 · 방치 판정 도우미, View 등록 지점(만다라트 = View #1)과 Goal Graph를 건드리지 않는 View 전환 도우미. 단위 테스트 49개.
- **앱 뼈대**: `apps/web`(Next.js App Router) · `apps/mobile`(Expo) · `apps/mcp-server`(`GET /health`) — 모두 두 공용 패키지를 가져다 쓴다.

### 2026-12-23 — 요구사항 **v0.4** — Claude Code 교차 검토 반영 · 사용자 의도 문서 도입

#### Added
- **`docs/owner-intent.md`** — 사용자 의도(I-01~I-10), "누가 무엇을 정하는가" 판단 기준, 결정 기록(D-01~D-12)을 저장소에 둔다. 사용자가 대화에서 고민하고 정한 내용을 여기에 쌓아 같은 판단을 다시 묻지 않게 한다.
- **진행률·달성률 계산 규칙(PRD §4.4)** — 모든 깊이의 목표가 진행률을 가진다. 하위 목표가 없으면 직접 입력, 있으면 하위 8칸 평균(빈 칸 0%).
- **앱 내 AI 초안 생성(PRD §5.3, REQ-03)** — 앱·웹이 Supabase Edge Function을 통해 LLM을 불러 "한두 줄 → 보드 초안"을 만든다. 지금은 무료 등급, 제공자는 교체 가능(OD-11).
- **테이블** — `profiles`(Phase 1, S-08 프로필·테마 설정), `share_tokens`(Phase 2 placeholder).
- **REQ-33 회원탈퇴·데이터 삭제**, REQ-02에 보드 이름 변경·복제·삭제.

#### Changed
- **이슈 정리** — #4를 #7(인증·온보딩·설정, MCP 토큰 발급)과 #4(보드 UI)로 나누고, #8 앱 내 AI 보드 초안 생성 · #9 오프라인 읽기·재연결 동기화 · #10 습관·루틴 · #11 캘린더 연동 · #12 회원탈퇴를 새로 만들었다. #1·#2·#3·#4·#6 본문에 v0.4 반영 섹션 추가.
- **OD-09 종료** — `requirements.md` v0.4를 Phase 1 구현 기준으로 쓴다.
- **OD-10 확정: 옵션 1** — 로그인 후 DB 단일화. 비로그인은 읽기 전용이다.
- **Phase 1은 온라인 전용** — 오프라인 읽기와 재연결 동기화는 Phase 2(REQ-26).
- **쓰기 경로** — "서비스 계층" 대신 DB 함수(RPC) 하나로 모으고 웹·앱·MCP가 모두 호출한다.
- **공유 주소** — QR과 공유 링크를 `/share/:token`으로 통일(PRD §7.2).
- `create_board`의 `sub_goals[]` 항목 형태를 `{ title, actions?: string[] }`로 명시. `progress_logs.goal_node_id`는 필수.
- `CLAUDE.md` — 사용자 의도 기록·의도 충돌 시 질문 규칙 추가, 쓰기 경로·화면 ID 범위·계산 규칙 참조 갱신.

### 2026-12-23 — 시안 보드 `docs/mockups/index.html` **v0.3** — 브랜드 자산 저장 · “Blueprint와 함께” 카피 · `05 브랜드·심볼 적용 ver`(B-01~B-04)

#### Added
- **브랜드 자산 `docs/assets/`** — 사용자가 고른 **로고마크 1번**(`docs/assets/blueprint-logo-mark.png`, 1024px)과 **종이 마스코트 3번**(`docs/assets/blueprint-mascot.png`, 1024px)을 저장(`downloads/bp-mark-1-geo.png` · `downloads/bp-mark-3-mascot.png` 원본과 sha256 동일).
- **시안 보드 `05 브랜드 · 심볼 적용 ver`** — 기존 19개 아트보드 구성은 그대로 두고 로고마크·마스코트를 적용한 비교 시안 4개를 추가(총 **23개 아트보드 / 5개 섹션**, 필터 필 `브랜드`):
  - `B-01` 브랜드 키트 & 앱 아이콘 — 로고마크 라이트·다크·라운드 앱 아이콘 미리보기, 마스코트, 워드마크 “Blueprint”, 태그라인 “생각을 구조로, 목표를 실행으로 — Blueprint와 함께”, 색 토큰(Cobalt·Ink·Canvas·Surface)
  - `B-02` `S-07L` 로그인 (심볼 적용 ver) — 상단 로고마크 앱 아이콘 타일 + “Blueprint와 함께 이어가는 계획” 카피, 기존 로그인 구성 유지
  - `B-03` `S-08` 온보딩 1/3 (마스코트 적용 ver) — 종이 마스코트 원형 아바타 + 말풍선 위로 “지금 주로 어떤 일을 하세요?” + 역할 카드 5개
  - `B-04` `S-01` 빈 상태 · 리마인드 (마스코트 적용 ver) — 마스코트 빈 상태 + “첫 청사진을 그려 볼까요?” + `＋ 새 계획` CTA + Blueprint 리마인드 토스트
- 시안 보드 흐름 스트립에 `브랜드` 그룹(B-01~B-04) 추가, 아트보드별 명세 드로어 항목(B-01~B-04) 등록.

#### Changed
- **“AI와 함께” → “Blueprint와 함께”** — 히어로·온보딩 카피를 브랜드 우선으로 전환(`S-07L` 태그라인·캡션·명세, README 태그라인·소개, `docs/screen-spec.md` UX-06·`S-07L`, `docs/requirements.md` REQ-12 ⑥·NFR-04).
- **시안 보드 버전 문자열 v0.3** (타이틀·툴바·캔버스 헤더), 아트보드 수 19→23·섹션 4→5, `STATUS.md`·`README.md`·`CHANGELOG.md` 갱신.
- 브랜드 이미지는 320px WebP로 최적화해 CSS `:root`의 data URI(`--brand-logo` · `--brand-mascot`)로 **각 1회만** 임베드(총 ~16KB) — 외부 URL 0, 오프라인(Pickle 미니앱) 유지.
- `/workspace/blueprint-mockups/index.html` 동일 사본 동기화(sha256 일치). `mini-app update`는 메인 에이전트가 실행.

### 2026-12-23 — 시안 보드 `docs/mockups/index.html` **v0.2.4** — `S-07S`·`S-08`·`S-10`·`S-11` CTA 위 알림 배너 간격 통일

- `.prog-done` 알림 배너를 `margin: 12px 0; padding: 10px 12px; border-radius: 12px;`로 통일해 CTA 버튼과 맞닿지 않게 정리. 버전 문자열 v0.2.4(제목·툴바·캔버스 헤더) · `/workspace/blueprint-mockups/index.html` 동일 사본 동기화(sha256 일치) · `STATUS.md` 갱신. `mini-app update`는 메인 에이전트가 실행.

### 2026-12-23 — 시안 보드 `docs/mockups/index.html` **v0.2.3** — `S-08`·`S-07S` 요약 칩 여백 대칭(16px/16px) & 옵션 카드 화살표·체크 SVG 중앙 정렬

- `S-08`·`S-07S`의 `.prog-sum` 요약 칩 위·아래 여백을 16px/16px로 대칭 정리(진행 바 `margin-bottom: 16px`, 요약 칩 `margin: 0 0 16px`, 질문 `margin-top: 0`).
- `.opt-mark` 안의 `›`/`✓` 텍스트 글리프를 16×16 viewBox 인라인 SVG 화살표·체크로 교체해 광학적으로 중앙 정렬(`display: block`). 버전 문자열 v0.2.3(제목·툴바·캔버스 헤더) · `/workspace/blueprint-mockups/index.html` 동일 사본 동기화(sha256 일치) · `STATUS.md` 갱신. `mini-app update`는 메인 에이전트가 실행.

### 2026-12-23 — 시안 보드 `docs/mockups/index.html` **v0.2.2** — `S-08`·`S-07S` 요약 칩 여백 정리 & 중복 STEP 라벨 제거

- `S-08`·`S-07S`의 중복 `STEP n / 3 · ...` eyebrow 태그를 제거하고(요약 칩은 유지 — 탭하면 수정 단계로 점프), 진행 바·요약 칩·질문 사이 여백을 넓혀 라이트·다크 프레임 모두 640px 높이에서 넘침 없이 정리.
- 시안 보드 버전 문자열 v0.2.2(제목·툴바·캔버스 헤더) · `/workspace/blueprint-mockups/index.html` 동일 사본 동기화(sha256 일치) · `STATUS.md` 갱신. `mini-app update`는 메인 에이전트가 실행.

### 2026-12-23 — 시안 보드 `docs/mockups/index.html` **v0.2.1** — 한 화면 동적 점진 공개 UX 개편 (`S-08` Hero · `S-07S` · `S-10` · `S-11`)

#### Added
- **한 화면 동적 점진 공개(v0.2.1 확정 패턴)** — 여러 입력을 한 화면에 다 펼치지 않고, 답을 고르거나 입력을 마치면 이전 응답이 상단 **요약 칩**(`직장인 ✎`)으로 접히고 다음 질문만 현재 포커스로 열린다. 요약 칩을 탭하면 해당 단계로 돌아가 수정한다.
- **`S-08` 프로필·성향 온보딩 Hero 업그레이드** — 상단 진행 표시(`1/3`·`2/3`·`3/3` + 프로그레스 바) + `건너뛰기`; **1/3** “지금 주로 어떤 일을 하세요?” + 큰 옵션 카드 5개(`직장인`·`학생`·`프리랜서`·`창업·1인`·`준비 중/기타`); **2/3** `직장인 ✎` 요약 칩 + “평소 계획은 어떤 쪽에 가까워요?” + 1줄 설명 카드 3개(`큰 그림부터`·`단계별 실행`·`매일 루틴`); **3/3** `직장인 ✎`·`큰 그림부터 ✎` 요약 칩 + “얼마나 자주 돌아보는 게 편해요?”(`매일 가볍게`·`주 1회`·`월 1회`) + 굵은 **`Blueprint 시작하기`** CTA.
- **`S-07S` 회원가입 동적 점진 공개** — 이메일 → (입력 완료 시) 이름 → (입력 완료 시) 약관 동의 & `가입하고 시작하기` CTA. 완료한 입력은 요약 칩으로 접힘, 필수 약관 미동의 시 버튼 비활성.
- **`S-10` 구독 해지 차분한 동적 펼침** — 기본은 플랜 카드 + 해지 방법 2개만 보이고, 방법을 고르면 해지 사유·선택 방식에 맞는 환불 기준 요약·해지 버튼이 아래에 펼쳐짐.
- **`S-11` 회원탈퇴 비활성→활성 어포던스** — 삭제 전 확인 체크 2개를 모두 체크하면 `탈퇴하기`가 회색 비활성에서 빨간 활성(강조 링)으로 바뀜.
- **시안 보드 실제 인터랙션** — 아트보드와 `한 장 보기`/명세 드로어 클론 안의 옵션 카드·칩·체크박스·입력칸이 실제로 동작하고 상태를 공유. 아트보드 하단(및 Focus/Drawer)에 작은 **`미리보기 1·2·3` 토글** 추가.
- `docs/screen-spec.md` **v0.2.1** — §4 공통 패턴에 “동적 점진 공개” 추가, `S-07S`·`S-08`·`S-10`·`S-11` 레이아웃·필수 요소·숨기는 요소·상태 갱신.

#### Changed
- 시안 보드 버전 문자열 v0.2.1(제목·툴바·캔버스 헤더), `STATUS.md`·`README.md` 갱신.
- `/workspace/blueprint-mockups/index.html` 동일 사본 동기화(sha256 일치).

#### Notes
- `mini-app update`는 메인 에이전트가 실행합니다(이 커밋에는 사본 갱신만 포함).
- OD-02·03·05·10 등 미확정 항목 표기는 그대로 유지.

### 2026-12-23 — 시안 보드 `docs/mockups/index.html` **v0.2** 전면 확장 (전 과정 19개 아트보드 · OD-10)

#### Added
- **시안 보드 v0.2 — 19개 아트보드 / 4개 섹션** (`docs/mockups/index.html`, `/workspace/blueprint-mockups/index.html` 동일 사본):
  - **01 온보딩 & 인증**: `S-07G` 둘러보기(게스트) & 로그인 유도 게이트 · `S-07L` 로그인(OD-05 미확정 표기, 새 브랜드 카피) · `S-07S` 회원가입(약관 동의·기본 정보·완료 진입) · `S-08` 첫 사용자 프로필·성향 온보딩(직업·역할 / 계획 스타일 / 선호 주기 — 포맷 추천·AI 맥락 활용, **노출 시점 OD-10 미확정**)
  - **02 핵심 계획**: `S-01` 홈 · `S-02A` 새 계획 A 스텝형(1차 후보·미확정) · `S-02C` 새 계획 C 한 장 캔버스(1차 후보·미확정, B 제외) · `S-03` 보드 상세 · `S-04` 목표 편집 바텀시트 · `S-05` 인쇄·공유 내보내기
  - **03 결제 · 구독 · 계정**: `S-06` 설정·AI/MCP·테마 · `S-09` 요금제·업그레이드(Free vs Pro, OD-02/03 미확정 표기) · `S-09P` 결제 진행 & 완료(주문 요약·영수증/다음 결제일·`시작하기`) · `S-10` 구독 관리·해지·환불/취소(기간 만료 해지 vs 즉시 해지·사유·환불 기준) · `S-11` 회원탈퇴·데이터 삭제(유지/내보내기 안내·확인 체크박스 2개·되돌릴 수 없음 경고·빨간 확인 버튼)
  - **04 네이티브 위젯**: `W-01` Android Glance 홈 2×2 & 4×2 · `W-02` Android Glance 홈 4×4(주간 루틴 7일 체크 + 8영역 미니 요약) · `W-03` iOS WidgetKit 홈 systemSmall·systemMedium · `W-04` iOS WidgetKit 잠금화면 accessoryRectangular·accessoryCircular·Inline — 모든 타일 **16px 균일 패딩 · 24px 라운드**
  - **Studio Toolbar**: 섹션 필터 필(`전체` · `온보딩·인증` · `핵심 계획` · `결제·계정` · `위젯`), 보드 보기 / 한 장 보기, `◐` 라이트·다크 토글, 섹션별 헤더, 전체 흐름 스트립(인증 → 계획 → 결제 → 위젯)
  - 각 아트보드 캡션·`한 장 보기`·명세 드로어에 v0.2 필수 요소·숨기는 요소·상태·REQ/OD 배지 반영
- `docs/requirements.md` **v0.2** — **OD-10 온보딩·저장 아키텍처(미확정)** 추가: 옵션 1 로그인 후 DB 단일화 vs 옵션 2 로컬 체험 후 로그인 시 병합(동기화), §6.1 트레이드오프 표, REQ-01·REQ-14·추적표 갱신
- `docs/screen-spec.md` **v0.2** — 화면 목록 19개, **UX-07 OD-10**, IA·라우트 확장(`/login`·`/signup`·`/onboarding/profile`·`/pricing`·`/billing/checkout`·`/billing`·`/settings/account/delete`), 화면별 명세 `S-07G`·`S-07L`·`S-07S`·`S-08`·`S-09`·`S-09P`·`S-10`·`S-11`·`W-02`~`W-04` 추가 및 `W-01` 재작성, 통일 버튼 규격·브랜드 카피 원칙·시안 테마 규칙
- `README.md` — **라이브 시안 보드 링크** `https://pickle.com/m/kbM1_DM9KiHq20eZVPXdgQ` 추가(프로토타입 링크 위), 프로토타입은 “시안 확정까지 보류”로 표기, 새 태그라인, 문서 표·변경 이력 갱신
- `STATUS.md`·`CHANGELOG.md` 갱신

#### Changed
- **마케팅 카피 정비** — 원문 인용구 “벽에도 붙이는 AI 계획 OS”를 히어로에서 제거하고 “생각을 구조로, 목표를 실행으로 / AI와 함께 이어가는 계획”으로 통일(README·S-07L·캔버스 헤더)
- **버튼 규격 통일** — 모든 아트보드 주·보조 버튼을 하나의 `.btn` 규격으로 통일(최소 높이 44px · 좌우 패딩 16px · 라운드 14px · 13px/800 · line-height 1.2, 인라인 높이 덮어쓰기 제거). `S-05`의 `PDF로 저장` / `PNG로 저장` 크기·패딩 문제 해결
- **테마 적용 범위 변경** — `◐` 라이트/다크 토글이 **폰 시안 화면(`.pscreen`)에만** 적용되도록 변경. 바깥 Figma 캔버스·툴바·섹션 헤더·캡션·명세 드로어는 항상 라이트 유지(다크 시안을 밝은 보드에서 편하게 검수)
- 위젯 섹션 확대 — 넉넉하고 균일한 16px 패딩 그리드와 깔끔한 진행 링, 4×2 중형 타일이 세로로 늘어나던 문제 수정

#### Notes
- `S-02`의 A·C는 여전히 **1차 후보(미확정 · OD-01)**, B(순수 챗봇형)는 제외.
- 가격·무료/유료 경계(`OD-02`)와 결제 수단(`OD-03`), 로그인 수단(`OD-05`), 온보딩·저장 방식(`OD-10`)은 **미확정**으로 화면·명세에 표기만 했습니다.
- `mini-app update`는 메인 에이전트가 실행합니다(이 커밋에는 `/workspace/blueprint-mockups/index.html` 사본 갱신 포함).

### 2026-12-23 — 전체 화면 Figma식 시안 보드 `docs/mockups/index.html` v0.1

#### Added
- `docs/mockups/index.html` — **단일 자기완결 HTML** Figma식 아트보드 보드 (외부 CDN·폰트·스크립트·이미지 0, `Pretendard` 시스템 폴백):
  - **9개 아트보드**: `S-07` 온보딩 & 로그인 · `S-01` 홈 / 내 보드 보관함 · `S-02A` 새 계획 A 스텝형 · `S-02C` 새 계획 C 한 장 캔버스 · `S-03` 보드 상세 & 포맷 전환(9×9 만다라트 73칸 목업 + 영역 색·범례) · `S-04` 목표 편집 바텀시트(진행률 슬라이더·상태 3종·메모·기한) · `S-05` 인쇄 · 공유(프리셋 7종·QR SVG·인라인 오류/다시 시도·읽기 전용 링크) · `S-06` 설정 · 위젯 · AI/MCP(테마 3모드·토큰 1회 표시·리마인드 옵트인·최소 권한 안내) · `W-01` 네이티브 위젯(Android Glance 홈 2×2/4×2 + iOS WidgetKit 잠금 + 딥링크 주석)
  - **Studio Toolbar**: `Blueprint · Screen Mockups v0.1`, 필터 필(`전체`·`핵심(Must)`·`확장(Should)`·`위젯`), 보기 전환(`보드 보기` / `한 장 보기`, Prev/Next·키보드 ←/→), `◐` 라이트/다크 토글(첫 로드는 `prefers-color-scheme` 따름), 화면 흐름 칩(`S-07 → S-01 → S-02 → S-03 ⇄ S-04 / S-05 / S-06`, `W-01 → S-03`)
  - **아트보드 캡션 + Focus/Spec Drawer**: 아트보드를 탭하면 화면 클론 미리보기와 `docs/screen-spec.md`의 필수 요소 · 점진적 공개로 숨기는 요소 · 상태(빈/오류) · 매핑 REQ를 보여줌
  - 뉴트럴 캔버스 + **Blueprint Cobalt**(라이트 `#2B59FF` / 다크 `#6E8FFF`) 절제, `html lang="ko" data-wide`, safe-area 패딩, 컨트롤 44px 터치 타깃
- `README.md` 문서 표·변경 이력 요약에 시안 보드 연결
- `STATUS.md` 준비된 것·최근 핸드오프 로그 갱신

#### Notes
- **S-02 A·C는 1차 후보(미확정 · OD-01)** 로 아트보드·드로어에 명시했고, **B(순수 AI 챗봇형)는 제외**했습니다.
- 이 시안 보드는 `docs/screen-spec.md` v0.1 초안을 시각화한 목업이며, 구현 기준 문서는 `requirements.md`·`screen-spec.md`입니다.

### 2026-12-23 — 요구사항 명세서 & 화면 설계서 v0.1 (프로토타입 v3 갭 정리)

#### Added
- `docs/requirements.md` — 사용자 관점 요구사항 명세서 초안 v0.1: 기존 앱(Mojise 만다라트) 리뷰 불만 `PP-01`~`PP-12` → 요구사항 ID 매핑, **Must(Phase 1) 14 · Should(Phase 2) 12 · Later 6** 요구사항과 사용자 스토리·수용 기준·관련 이슈(#1~#6), 비기능 요구사항 10건, Open Decisions 9건(OD-01~OD-09)
- `docs/screen-spec.md` — 화면 설계서 초안 v0.1: Core UX 원칙("한 화면에 할 일 하나 / 점진적 공개" 확정, B 챗봇형 제외 · A/C는 1차 후보), Information Architecture·라우트, ASCII 화면 흐름도, 화면별 명세 `S-01`~`S-07` + `W-01`, **프로토타입 v3 갭 표**
- `README.md` 문서 표·저장소 구조·변경 이력 요약에 두 문서 추가
- `CLAUDE.md` 머리말·저장소 구조·빠른 참조에 두 문서 추가, 작업 규칙에 "구현 전 `requirements.md`의 REQ 수용 기준 · `screen-spec.md`의 화면 명세 확인" 1줄 추가
- `STATUS.md` 준비된 것·UX 원칙(핵심 확정/입력 UX 후보 구분)·미해결·최근 핸드오프 로그 갱신

#### Changed
- `README.md` 라이브 UI 프로토타입 소개를 v3 실제 범위(A 스텝형/B 대화형/C 한 장 집중 스위처, 보드 포맷 전환, 라이트·다크)에 맞게 정정 — v2 시절 문구 "인쇄 포스터 미리보기"는 v3에 없음
- UX 결정 기록 정확화: **B(순수 AI 챗봇형)는 제외**("그냥 AI 챗봇 같아서 별로"), **A(스텝형)·C(한 장 집중 미니멀 캔버스)는 확정안이 아니라 B보다 나은 1차 후보**(최종 입력 UX 미확정 — OD-01)

### 2026-12-23 — 라이브 UI 프로토타입 링크 추가 & 공개(Public) 상태 반영

#### Added
- `README.md`에 **라이브 UI 프로토타입** 섹션 추가 — 읽기 전용 체험 링크(https://pickle.com/m/IFAn7oDFSycTJL0ZqHTz0A), 홈 + 포맷 추천 / 만다라트·로드맵·OKR·루틴 뷰 전환 / 인쇄 포스터 미리보기 / 라이트·다크 테마 안내
- `STATUS.md`에 프로토타입 URL 기록 및 공개 저장소 보안 주의 추가(`.env`·API 키·토큰 절대 커밋 금지, Issue #1에서 `.gitignore` 우선)

#### Changed
- `STATUS.md` 저장소 공개 상태를 `비공개(Private)` → `공개(Public)`으로 수정(친구 공유를 위한 의도적 공개)
- `STATUS.md` 최근 핸드오프 로그 갱신, `README.md` 하단 변경 이력 요약 추가

### 2026-12-23 — README 전면 재작성 & `CHANGELOG.md` 도입

#### Added
- `CHANGELOG.md` 신규 도입 — 프로젝트 초기(2027 만다라트 PRD)부터 현재 Blueprint까지의 변경 흐름을 시간순으로 기록
- `README.md` 하단에 `변경 이력 (Changelog)` 요약 섹션과 `CHANGELOG.md` 링크 추가
- `CLAUDE.md` 빠른 참조에 `CHANGELOG.md` 추가, Context Sync에 변경 이력 기록 규칙 1줄 추가

#### Changed
- `README.md`를 현재의 **Blueprint (AI 계획 OS)** 기준 정규 소개 문서로 전면 재작성 — 핵심 기능(대화형 진입·Goal Graph ↔ View·Remote MCP·인쇄/내보내기·디자인 시스템·하이브리드 수익화), 기술 스택, 아키텍처, Windows 11 + Claude Code 빠른 시작, 문서 링크 정리
- `STATUS.md` 준비된 것 목록·최근 핸드오프 로그 갱신

### 2026-12-23 — UI 디자인 시스템 & 테마 원칙 확정 (`d64b4a5`)

#### Added
- PRD §2.1 UI 디자인 시스템 & 테마 — 뉴트럴 화이트/차콜 캔버스 + Blueprint Cobalt 포인트 컬러, System / Light / Dark 3모드
- 청사진 블루(cyanotype)는 인쇄/내보내기 포스터의 선택 테마로만 허용하는 원칙 명시
- 이슈 #4 수용 기준에 디자인 시스템·테마 원칙 반영

### 2026-12-23 — 저장소 이름 변경: `mandalart-2027` → `blueprint` (`65ce546`)

#### Changed
- GitHub 저장소 이름을 `2hs-developer/blueprint`로 변경하고 문서·로컬 remote URL 참조 동기화
- PRD 파일명 `docs/2027-mandalart-prd.md`는 이슈 링크 유지를 위해 유지

### 2026-12-23 — AI 계획 OS 확장 (`8e5841a`)

#### Added
- **Goal Graph ↔ View 분리** 아키텍처 — 정규 데이터(`goal_nodes`·`goal_relations`)와 렌더링 렌즈(`board_views`) 분리, 만다라트를 플래그십 View #1로 재정의
- **아날로그 인쇄/내보내기** — 고해상도 PDF/PNG 프리셋(A4/A3/포스터/다이어리 내지/월페이퍼/시즌 결산 포스터), QR 코드, 회고 포스터
- **하이브리드 수익화 기반** — `entitlements`·`print_exports` placeholder와 서버 게이팅 지점
- `docs/ideas-backlog.md` — View·인쇄·MCP 코칭·비즈니스 확장(6)·수익화 모델(5) 아이디어를 단계별로 보관
- Pickle ↔ Claude Code **AI 크로스체크(교차 검토)** 규칙
- GitHub Issue #6 (인쇄/내보내기 & 하이브리드 권한 구조) 생성, #1·#2·#4 본문 보강

#### Changed
- PRD를 만다라트 전용에서 **2027 AI 계획 OS** 기획서로 확장 (Phase 2 후보 MCP 도구 3종 추가 포함)
- MCP Phase 2 후보 도구: `recommend_format`, `switch_view`, `export_printable_plan`

### 2026-12-23 — AI 에이전트 맥락 동기화 보드 도입 (`f7ec9c3`)

#### Added
- `STATUS.md` — Pickle ↔ Claude Code가 공유하는 현황 보드(현재 상태, 확정 결정, 다음 할 일, 미해결, 핸드오프 로그)
- `CLAUDE.md`에 Context Sync(작업 시작 시 `STATUS.md` 읽기, 완료 시 갱신) 규칙 추가

### 2026-12-23 — 작업 규칙 문서 & Phase 1–2 이슈 세팅 (`8665ef4`)

#### Added
- `CLAUDE.md` — AI 에이전트 작업 규칙(확정 기술 스택, 저장소 구조, 최소 프롬프트 워크플로, 코딩 컨벤션, 로드맵)
- GitHub Issues #1~#5 — Phase 1(MVP) · Phase 2 구현 이슈 생성

### 2026-12-23 — 프로젝트 최초 생성 (`6f25b43`)

#### Added
- `docs/2027-mandalart-prd.md` — 2027 만다라트 PRD (참고 앱 분석, 아키텍처, 데이터 모델, MCP 도구 명세, 리마인드 UX, 로드맵)
- 초기 `README.md` — 프로젝트 소개, 기술 스택, Claude Code 시작 프롬프트
- 비공개 저장소 `2hs-developer/mandalart-2027` 초기 업로드
