# CLAUDE.md — 2027 AI 계획 OS (만다라트 View #1)

이 파일은 이 저장소에서 작업하는 AI 에이전트(Claude Code)가 가장 먼저 읽는 작업 규칙이다.
제품·데이터 모델·MCP 도구 명세의 **단일 진실 소스(Source of Truth)** 는
[`docs/2027-mandalart-prd.md`](docs/2027-mandalart-prd.md)다. 작업 전 해당 이슈와 PRD의 관련 섹션을 반드시 읽어라.
단계별 전체 아이디어 원천 목록은 [`docs/ideas-backlog.md`](docs/ideas-backlog.md)다.
사용자 관점 요구사항·수용 기준은 [`docs/requirements.md`](docs/requirements.md), 화면 IA·흐름·화면별 명세는 [`docs/screen-spec.md`](docs/screen-spec.md)다.
사용자의 의도와 "누가 무엇을 정하는가"의 기준, 결정 기록은 [`docs/owner-intent.md`](docs/owner-intent.md)다.

## 이 프로젝트가 하는 일
- **AI 계획 OS**: 사용자가 말로 자유롭게 계획을 이야기하면 AI가 **Goal Graph**(정규 목표 데이터)로 구조화하고, AI가 추천한 **포맷(View)** 으로 보여 주며, 진행률·맥락형 리마인드·홈·잠금화면 네이티브 위젯·아날로그 인쇄(고해상도 PDF/QR)까지 이어 주는 2027년 서비스.
- **만다라트(9×9, 핵심 1 + 세부 8 + 실행 64 = 73칸)** 는 첫 번째 **플래그십 View**다. 같은 Goal Graph를 분기/월간 로드맵, OKR, 아이젠하워 매트릭스, 루틴 표, 마인드맵 등으로 **데이터 이전 없이** 전환할 수 있다.
- 사용자는 한국어로 아주 짧게 지시한다. 예: `이슈 #1 해 줘`.

## 확정 기술 스택 (임의 변경 금지)
| 계층 | 스택 |
| --- | --- |
| 모노레포 | pnpm workspaces + Turborepo, 전 계층 TypeScript |
| 모바일 앱 | React Native (Expo) — iOS & Android |
| 웹 | Next.js (App Router) |
| MCP 서버 | TypeScript MCP SDK, Remote MCP Server, Streamable HTTP (`apps/mcp-server`) |
| 백엔드 | Supabase (PostgreSQL + Auth + RLS + Edge Functions) |
| 네이티브 위젯 | Android Kotlin + Jetpack Glance, iOS Swift + WidgetKit |
| 앱 내 AI | Supabase Edge Function에서 LLM API 호출. 지금은 무료 등급, 제공자는 교체 가능한 인터페이스 뒤에 둔다(PRD §5.3, 제공자는 OD-11) |
| 품질 | TypeScript `strict`, Zod, Vitest(단위 테스트), ESLint/Prettier |

## 목표 저장소 구조
```text
blueprint/
├── apps/
│   ├── mobile/          # React Native (Expo)
│   │   └── targets/     # android-widget (Kotlin + Glance), ios-widget (Swift + WidgetKit)
│   ├── web/             # Next.js (App Router)
│   └── mcp-server/      # Remote MCP Server (Streamable HTTP)
├── packages/
│   ├── shared-types/    # 도메인 타입·Zod 스키마 (웹/앱/MCP 공유)
│   ├── core/            # Goal Graph↔View 매핑, 9×9/3×3 매핑, 달성률 계산, 리마인드 규칙 (순수 로직)
│   └── client/          # 웹·앱 공용: 디자인 토큰, 화면 문구·단계 흐름, Supabase 계정 데이터 접근
├── docs/
│   ├── 2027-mandalart-prd.md
│   ├── requirements.md
│   ├── screen-spec.md
│   ├── owner-intent.md
│   └── ideas-backlog.md
└── supabase/            # SQL migrations (PostgreSQL + Auth + RLS + Edge Functions)
```

## 아키텍처 원칙: Goal Graph ↔ View(Format) 분리
- **Goal Graph가 단일 정규 데이터(canonical)** 다: 목표·계층·관계·진행률·메모·기간은 `goal_nodes` / `goal_relations`에만 저장한다. View(배치·좌표·그룹핑)는 데이터가 아니다.
- **View는 렌더링 렌즈**다: `board_views`(`view_type`: `mandalart` | `task_list` | `quarterly_roadmap` | `monthly_roadmap` | `okr` | `eisenhower` | `routine_table` | `mindmap`)가 View별 설정(`config`)만 보관하고, 렌더러는 Goal Graph를 읽어 그린다.
- View를 바꾸거나 추가해도 **Goal Graph 데이터를 복제·마이그레이션하지 않는다**. View 전환은 `board_views` 행을 추가·선택하는 것으로 끝난다.
- 기존 `boards` / `cells`는 **만다라트 View #1의 호환·투영 레이어**로 유지한다: `cells.goal_node_id`가 `goal_nodes.id`를 가리키고, 9×9 매핑은 `packages/core`의 Goal Graph ↔ Mandalart 매퍼가 담당한다(Phase 1 쓰기는 DB 함수(RPC) 하나에서 Goal Graph와 투영을 한 트랜잭션으로 동기화하고, 웹·앱·MCP 서버가 모두 그 함수를 호출한다).
- 새 View는 `ViewRenderer` 인터페이스(등록 지점)만 구현하면 붙는다. UI·서버에서 Goal Graph를 직접 중복 해석하지 않는다.

## 작업 규칙 (최소 프롬프트 워크플로)
**구현 전 기준 확인**: [`docs/requirements.md`](docs/requirements.md)의 해당 `REQ-xx` 수용 기준과 [`docs/screen-spec.md`](docs/screen-spec.md)의 화면 명세(`S-xx`·`W-01`)를 먼저 확인한다. `Open Decisions`(OD-xx)로 남은 사항은 임의로 확정하지 말고, 기본값이 필요하면 이유를 남긴다.
1. **이슈 먼저 읽기**: 이슈 번호가 주어지면(예: `#3 해 줘`) `gh issue view <N>`으로 본문을 읽는다. Scope 밖 구현은 하지 않되, Done criteria는 모두 충족한다.
2. **질문은 최소화**: 사용자는 GitHub·개발 도구가 익숙하지 않고, 직접 읽고 판단하는 일을 줄이고 싶어 한다. 누가 정하는지는 [`docs/owner-intent.md`](docs/owner-intent.md) §1을 따른다. AI가 정해도 되는 것은 합리적 기본값으로 정하고 무엇을 왜 골랐는지 **짧은 한국어**로 알린다. 사용자에게 물을 때는 선택지와 추천안을 함께 낸다.
3. **직접 로컬 검증**: 구현 후 `pnpm install` → `pnpm typecheck` → `pnpm test` → `pnpm build`(해당 패키지 범위)를 실행해 확인한다. 실패하면 고친 뒤 보고한다.
4. **완료 보고**: 바뀐 내용 요약, 복붙 가능한 확인 명령어, 남은 일을 짧은 한국어로 정리한다. 이슈 체크리스트를 갱신하고, Done criteria를 충족하면 이슈를 닫는다.
5. **다음 단계 제안**: 다음에 진행할 이슈 번호를 하나 추천한다.
6. **기다리는 동안 놀지 않기**(I-25): 오래 걸리는 작업의 결과를 기다릴 때는 파일이 겹치지 않는 다음 일을 바로 시작한다. 앞 결과가 꼭 필요한 일만 기다린다. 사용자의 확인이 필요하면 묻되, 나머지 일은 계속한다.

## Context Sync (Pickle ↔ Claude Code)
- 작업 시작 시 [`STATUS.md`](STATUS.md)를 먼저 읽어 최신 맥락·결정 사항·이슈 상태를 확인한다.
- 작업 완료 시(또는 방향 변경·막힘 발생 시) `STATUS.md`의 현재 상태·다음 할 일·미해결·최근 핸드오프 로그(최신 항목이 위로)를 짧고 사실 위주로 갱신하고, 커밋·푸시에 포함한다.
- **교차 검토(크로스체크)**: 턴/작업을 시작할 때 `STATUS.md`의 `최근 핸드오프 로그` 작성자로 직전 작업을 확인하고, **다른 AI 에이전트**가 바꾼 뒤라면 이전 작업을 가볍게 교차 검토해 `STATUS.md`의 `크로스체크 메모`에 1~2줄씩 기록한다.
  - 잘된 점 (1~2줄)
  - 놓친 점 / 리스크 / 개선 제안 (1~2줄, 없으면 "특이사항 없음")
  - 사용자 결정이 필요한 부분 (있을 때만)
  - 작업을 막는 공식 감사가 아니라, 서로의 사각지대를 빠르게 메우는 가벼운 기록으로 유지한다.
- **사용자 의도 기록**: 작업 시작 시 `STATUS.md` 다음으로 [`docs/owner-intent.md`](docs/owner-intent.md)를 읽는다. 사용자가 대화에서 고민·선택·수정한 내용이 있으면 그 턴 안에 이 문서의 `사용자 의도`·`결정 기록`에 남기고 커밋·푸시한다. 맥락은 대화나 개별 AI의 메모가 아니라 저장소에 둔다.
- **의도가 달라졌을 때**: 사용자의 새 지시가 `owner-intent.md`에 적힌 의도와 맞지 않으면 조용히 한쪽을 따르지 말고 "이전에 정리한 의도(I-xx)와 맞지 않는 부분이 있습니다. 어느 쪽으로 할까요?"라고 묻는다.
- 사용자에게 다음 행동을 안내할 때는 GitHub Issues(`#1`~`#12`)와 `STATUS.md` 기준으로 최소 프롬프트로 이어갈 수 있게 적는다.
- 제품·기능에 의미 있는 변경(새 기능·방향 변경·주요 문서 결정)이 있으면 [`CHANGELOG.md`](CHANGELOG.md)에 항목을 추가하고, `README.md`는 항상 현재형의 깔끔한 정규 소개로 유지한다(변경 서술은 CHANGELOG에만).

## 코딩 컨벤션
- 도메인 타입과 Zod 스키마는 `packages/shared-types`에만 정의하고, 앱·서버는 그것을 import한다. 테이블: Phase 1 정규 `goal_nodes`, `goal_relations`, `board_views` + `boards`, `cells`, `progress_logs`, `reminders`, `mcp_tokens`, `profiles`, Phase 2 placeholder `print_exports`, `entitlements`, `share_tokens`.
- 9×9/3×3 매핑, Goal Graph ↔ View 투영, 달성률 계산, 리마인드 규칙 같은 순수 로직은 `packages/core`에 둔다. UI·서버에서 중복 구현하지 않는다.
- 웹과 앱이 함께 쓰는 것(디자인 토큰 · 버튼 규격 · 화면 문구 · 단계 흐름 · Supabase 데이터 접근)은 `packages/client`에 둔다. 색상·문구를 앱마다 따로 적지 않는다.
- 달성률은 73칸 기준(핵심 1 + 세부 8 + 실행 64). 계산 규칙은 PRD §4.4를 따르고 단위 테스트로 고정한다.
- Supabase는 모든 테이블에 RLS를 적용해 사용자 본인 데이터만 접근 가능하게 한다. `mcp_tokens`는 해시만 저장하고 원문 토큰을 로그·커밋에 남기지 않는다.
- MCP 도구 7종의 이름과 입력은 PRD §5.1 표를 그대로 따르며 Phase 1에서 고정한다: `list_boards`, `get_board`, `create_board`, `upsert_cell`, `update_progress`, `get_stale_or_focus_goals`, `create_contextual_reminder`. Phase 2 후보 도구(`recommend_format`, `switch_view`, `export_printable_plan`)는 Phase 1에 구현하지 않는다.
- 권한(`entitlements`) 판정은 서버/RLS에서 한다. 클라이언트 기능 플래그를 신뢰하지 않는다.
- 비밀값(`.env`, 토큰, Supabase service role key) 커밋 금지. `.env.example`만 커밋한다.
- 커밋은 Conventional Commits(`feat:`, `fix:`, `docs:`, `chore:`, `test:`)로 작고 명확하게. 관련 없는 패키지·설정을 깨뜨리지 않는다. 이슈 작업 커밋에는 `(#N)` 또는 `Closes #N`을 포함한다.
- 코드·식별자·주석은 영어, 사용자에게 보이는 UI 문구와 보고는 한국어.
- UI 작업 시 다크 모드·색상 테마·접근성을 기본으로 고려한다.

## 로드맵 ↔ 이슈
- **Phase 1 (핵심 MVP — Goal Graph 기반 + 만다라트 View #1 + MCP)**: #1 모노레포·shared-types·core → #2 Supabase 스키마·RLS → #3 Remote MCP 서버(7개 도구) → #7 인증·온보딩·설정(MCP 토큰 발급) → #4 웹/앱 보드 UI(만다라트 View #1) → #8 앱 내 AI 보드 초안 생성
- **Phase 2 (위젯·리마인드 + 인쇄/내보내기·하이브리드 권한)**: #5 네이티브 위젯·맥락형 리마인드 → #6 아날로그 인쇄용 PDF/PNG 내보내기(QR 포함) & 하이브리드 권한 구조 · #9 오프라인 읽기·재연결 동기화 · #10 습관·루틴 체크 · #11 캘린더 연동 · #12 회원탈퇴(iOS 출시 전 필수)
- **Phase 3 (멀티뷰 & 확장)**: 분기/월간 로드맵·OKR·아이젠하워·루틴 표·마인드맵 View, `recommend_format`/`switch_view`, 시즌 회고 포스터 고도화, 확장 트랙(굿즈 POD·템플릿 마켓·챌린지·B2B·팀 OKR) — 아이디어는 `docs/ideas-backlog.md` 참조, 착수 시 이슈 분할

## 빠른 참조
- 현황 보드: `STATUS.md`
- PRD: `docs/2027-mandalart-prd.md`
- 요구사항 명세서: `docs/requirements.md`
- 화면 설계서: `docs/screen-spec.md`
- 구현 전 확인: `docs/requirements.md`의 REQ 수용 기준 · `docs/screen-spec.md`의 화면 명세(S-01~S-11·W-01~W-04)
- 사용자 의도·판단 기준·결정 기록: `docs/owner-intent.md`
- **디자인 취향 기준: `docs/design/taste.md`** — 화면을 만들거나 시안을 추천하기 전에 읽는다
- **화면 문구 · 여백 기준: `docs/design/writing.md`** — 화면에 글을 적기 전에 읽는다
- **UX를 다시 만드는 순서: `docs/design/ux-process.md`** — 화면을 설계하거나 고치기 전에 읽는다. `screen-spec.md`의 화면별 명세는 새 설계가 확정된 흐름부터 바뀐다
- 아이디어 백로그: `docs/ideas-backlog.md`
- 변경 이력: `CHANGELOG.md`
- 이슈 목록: `gh issue list`
- 이슈 상세: `gh issue view <N>`
