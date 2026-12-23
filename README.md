# 2027 AI-Native 만다라트 — AI 계획 OS

> 사람이 앱을 열어 손으로 칸을 채우고 관리하는 수고를 최소화하고, **AI 에이전트(Claude, Pickle 등)와 MCP로 연결**되어 계획을 쉽게 세우고, 맥락에 맞게 리마인드 받고, 진행 상황을 편하게 업데이트하는 2027년 **AI 계획 OS**. 만다라트(9×9)는 첫 번째 플래그십 View이며, 같은 Goal Graph를 다른 포맷(View)으로 데이터 이전 없이 전환할 수 있습니다.

## 이 서비스가 해결하는 것

1. **계획 세우기가 쉽다** — 빈 9×9 칸을 혼자 고민하지 않고, AI와 대화하며 핵심 목표 → 세부 목표 → 실행 계획까지 자연스럽게 채워진다.
2. **진행 상태 파악이 쉽다** — 완료/미완료 토글이 아니라 진행률(%), 메모, 기간, 여러 개의 만다라트 보드(연도별 아카이브)를 한눈에 본다.
3. **놓치지 않기가 쉽다** — 8개 목표를 나열하는 기계적 알림 대신, AI가 생활 맥락을 이해하고 지금 필요한 1~2개만 짚어주는 **맥락형 리마인드**와 **홈·잠금화면 네이티브 위젯**을 제공한다.

## 기획서 (PRD)

전체 기획과 기술 아키텍처는 **[docs/2027-mandalart-prd.md](docs/2027-mandalart-prd.md)** 를 참고하세요.

포함 내용: AI 계획 OS 비전(Goal Graph ↔ View 분리) · 참고 앱(Mojise 만다라트) 분석 및 차별화 · 권장 아키텍처 · 핵심 데이터 모델(PostgreSQL/Supabase) · MCP 도구 명세 7종 + Phase 2 후보 · 맥락형 AI 리마인드 UX · 아날로그 인쇄/내보내기(PDF/PNG/QR) · 하이브리드 수익화 로드맵 · 단계별 구현 로드맵(2027).

## 아이디어 백로그

단계별(**MVP / Phase 2 / Phase 3+ / Future Business**)로 정리한 전체 아이디어는 **[docs/ideas-backlog.md](docs/ideas-backlog.md)** 에 보관합니다. View 후보, 인쇄/내보내기, MCP·AI 코칭, 비즈니스 확장 6가지, 창업자 적합 수익화 모델 5가지를 아이디어를 버리지 않고 단계만 표시해 관리합니다.

## 기술 스택 (요약)

- **모노레포**: pnpm + Turborepo, 전 계층 TypeScript 통일
- **앱**: React Native (Expo) — iOS & Android, 네이티브 위젯(Android Jetpack Glance / iOS WidgetKit)
- **웹**: Next.js (App Router)
- **MCP 서버**: Remote MCP Server (Streamable HTTP + OAuth/API Key) — `list_boards`, `get_board`, `create_board`, `upsert_cell`, `update_progress`, `get_stale_or_focus_goals`, `create_contextual_reminder`
- **백엔드**: Supabase (PostgreSQL + Auth + RLS + Edge Functions)

## 목표 저장소 구조

```text
mandalart-2027/
├── apps/
│   ├── mobile/          # React Native (Expo) - iOS & Android
│   │   └── targets/     # 네이티브 위젯 (android-widget, ios-widget)
│   ├── web/             # Next.js (App Router)
│   └── mcp-server/      # Remote MCP Server
├── packages/
│   ├── shared-types/    # 도메인 타입, Zod 스키마
│   └── core/            # 달성률 계산, 9x9 매핑, 리마인드 규칙 로직
├── docs/
│   ├── 2027-mandalart-prd.md
│   └── ideas-backlog.md
└── supabase/            # PostgreSQL + Auth + RLS + Edge Functions
```

## Claude Code 시작 프롬프트

```text
첨부한 `docs/2027-mandalart-prd.md`를 기반으로 프로젝트 초기 세팅을 시작해 줘.
1. pnpm + Turborepo 모노레포 구조(apps/mobile, apps/web, apps/mcp-server, packages/shared-types, packages/core)를 생성해 줘.
2. 먼저 `packages/shared-types`에 boards, cells(9x9/3x3 매핑 포함), progress_logs, reminders Zod 스키마와 타입을 정의하고, `packages/core`에 전체/세부 달성률 계산 함수를 작성해 줘.
3. 이어서 `apps/mcp-server`에 MCP TypeScript SDK 기반 Streamable HTTP 서버 스캐폴딩과 7개 도구 스텁을 만들어 줘.
4. 각 단계마다 로컬 실행 확인 방법을 짧게 알려줘.
```
