# CLAUDE.md — 2027 AI-Native 만다라트

이 파일은 이 저장소에서 작업하는 AI 에이전트(Claude Code)가 가장 먼저 읽는 작업 규칙이다.
제품·데이터 모델·MCP 도구 명세의 **단일 진실 소스(Source of Truth)** 는
[`docs/2027-mandalart-prd.md`](docs/2027-mandalart-prd.md)다. 작업 전 해당 이슈와 PRD의 관련 섹션을 반드시 읽어라.

## 이 프로젝트가 하는 일
- 9×9 만다라트(핵심 1 + 세부 8 + 실행 64 = 73칸)를 AI 에이전트와 MCP로 쉽게 세우고, 진행률(%)·메모·기간으로 관리하고, 맥락형 리마인드와 홈·잠금화면 네이티브 위젯으로 이어 가는 2027년 서비스.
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
| 품질 | TypeScript `strict`, Zod, Vitest(단위 테스트), ESLint/Prettier |

## 목표 저장소 구조
```text
mandalart-2027/
├── apps/
│   ├── mobile/          # React Native (Expo)
│   │   └── targets/     # android-widget (Kotlin + Glance), ios-widget (Swift + WidgetKit)
│   ├── web/             # Next.js (App Router)
│   └── mcp-server/      # Remote MCP Server (Streamable HTTP)
├── packages/
│   ├── shared-types/    # 도메인 타입·Zod 스키마 (웹/앱/MCP 공유)
│   └── core/            # 9×9/3×3 매핑, 달성률 계산, 리마인드 규칙 (순수 로직)
├── docs/
│   └── 2027-mandalart-prd.md
└── supabase/            # SQL migrations (PostgreSQL + Auth + RLS + Edge Functions)
```

## 작업 규칙 (최소 프롬프트 워크플로)
1. **이슈 먼저 읽기**: 이슈 번호가 주어지면(예: `#3 해 줘`) `gh issue view <N>`으로 본문을 읽는다. Scope 밖 구현은 하지 않되, Done criteria는 모두 충족한다.
2. **질문은 최소화**: 사용자는 GitHub·개발 도구가 익숙하지 않다. 세부 사항은 합리적 기본값으로 정하고, 무엇을 왜 골랐는지 **짧은 한국어**로 알려준다. 되돌리기 어렵거나 비용·권한이 드는 결정(유료 API, 계정 생성, 배포)만 묻는다.
3. **직접 로컬 검증**: 구현 후 `pnpm install` → `pnpm typecheck` → `pnpm test` → `pnpm build`(해당 패키지 범위)를 실행해 확인한다. 실패하면 고친 뒤 보고한다.
4. **완료 보고**: 바뀐 내용 요약, 복붙 가능한 확인 명령어, 남은 일을 짧은 한국어로 정리한다. 이슈 체크리스트를 갱신하고, Done criteria를 충족하면 이슈를 닫는다.
5. **다음 단계 제안**: 다음에 진행할 이슈 번호를 하나 추천한다.

## Context Sync (Pickle ↔ Claude Code)
- 작업 시작 시 [`STATUS.md`](STATUS.md)를 먼저 읽어 최신 맥락·결정 사항·이슈 상태를 확인한다.
- 작업 완료 시(또는 방향 변경·막힘 발생 시) `STATUS.md`의 현재 상태·다음 할 일·미해결·최근 핸드오프 로그(최신 항목이 위로)를 짧고 사실 위주로 갱신하고, 커밋·푸시에 포함한다.
- 사용자에게 다음 행동을 안내할 때는 GitHub Issues(`#1`~`#5`)와 `STATUS.md` 기준으로 최소 프롬프트로 이어갈 수 있게 적는다.

## 코딩 컨벤션
- 도메인 타입과 Zod 스키마는 `packages/shared-types`에만 정의하고, 앱·서버는 그것을 import한다. 테이블: `boards`, `cells`, `progress_logs`, `reminders`, `mcp_tokens`.
- 9×9/3×3 매핑, 달성률 계산, 리마인드 규칙 같은 순수 로직은 `packages/core`에 둔다. UI·서버에서 중복 구현하지 않는다.
- 달성률은 73칸 기준(핵심 1 + 세부 8 + 실행 64). 계산 규칙은 PRD §2·§4를 따르고 단위 테스트로 고정한다.
- Supabase는 모든 테이블에 RLS를 적용해 사용자 본인 데이터만 접근 가능하게 한다. `mcp_tokens`는 해시만 저장하고 원문 토큰을 로그·커밋에 남기지 않는다.
- MCP 도구 7종의 이름과 입력은 PRD §5 표를 그대로 따른다: `list_boards`, `get_board`, `create_board`, `upsert_cell`, `update_progress`, `get_stale_or_focus_goals`, `create_contextual_reminder`.
- 비밀값(`.env`, 토큰, Supabase service role key) 커밋 금지. `.env.example`만 커밋한다.
- 커밋은 Conventional Commits(`feat:`, `fix:`, `docs:`, `chore:`, `test:`)로 작고 명확하게. 관련 없는 패키지·설정을 깨뜨리지 않는다. 이슈 작업 커밋에는 `(#N)` 또는 `Closes #N`을 포함한다.
- 코드·식별자·주석은 영어, 사용자에게 보이는 UI 문구와 보고는 한국어.
- UI 작업 시 다크 모드·색상 테마·접근성을 기본으로 고려한다.

## 로드맵 ↔ 이슈
- **Phase 1 (핵심 MVP)**: #1 모노레포·shared-types·core → #2 Supabase 스키마·RLS → #3 MCP 서버 → #4 웹/앱 핵심 UI
- **Phase 2 (위젯·리마인드)**: #5 네이티브 위젯·맥락형 리마인드

## 빠른 참조
- 현황 보드: `STATUS.md`
- PRD: `docs/2027-mandalart-prd.md`
- 이슈 목록: `gh issue list`
- 이슈 상세: `gh issue view <N>`
