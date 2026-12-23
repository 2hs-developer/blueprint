# 2027 AI-Native 만다라트 앱 — 기획서 & 기술 아키텍처 (PRD)

> **목적**: 사람이 직접 앱을 열어 손으로 칸을 채우고 관리하는 수고를 최소화하고, **AI 에이전트(Claude, Pickle 등)와 MCP로 연결**되어 계획을 쉽게 세우고, 맥락에 맞게 리마인드 받고, 진행 상황을 편하게 업데이트하는 **2027년 만다라트 서비스** 구축.

---

## 1. 핵심 제품 철학

기존 만다라트 앱(예: Mojise 만다라트 등)은 **"예쁘게 채워두기 → 방치"**되는 문제가 큼.  
이 서비스는 사용자가 진짜 원하는 3가지를 가장 편안하게 해결하는 데 집중한다.

1. **계획 세우기가 쉽다**: 빈 9×9 칸을 혼자 고민하지 않고, AI와 대화하며 핵심 목표 → 세부 목표 → 실행 계획까지 자연스럽게 채워진다.
2. **진행 상태 파악이 쉽다**: 단순 완료/미완료 토글이 아니라 **진행률(%)·메모·기간·여러 개의 만다라트 보드**를 한눈에 본다.
3. **놓치지 않기가 쉽다**: 8개 목표를 쭉 나열하는 기계적 알림 대신, **AI가 생활 맥락을 이해하고 지금 필요한 계획만 짚어주는 맥락형 리마인드**와 **홈·잠금화면 위젯**을 제공한다.

---

## 2. 참고 앱(Mojise 만다라트) 분석 및 개선 포인트

### 가져갈 장점 (간결한 UX)
- 9×9 전체 보드(줌아웃 미니맵 뷰)와 3×3 집중 편집 뷰의 자연스러운 전환
- 상단 전체 달성률 프로그레스 바 (73칸 기준: 핵심 1 + 세부 8 + 실행 64)
- 군더더기 없는 깔끔한 시각화

### 리뷰 기반 보완 기능 (차별화)
- **다중 만다라트 & 연도별 보관(아카이브)**: 2026·2027년 등 여러 보드 생성, 복제, 보관, 주제별 관리
- **진행률(%) + 칸별 메모**: 단순 완료 체크 외에 `0~100%` 슬라이더/수치, 짧은 메모·기록 히스토리
- **기간·주기(습관) 연결**: 달성 목표 기간(연간/반기/분기/월간)과 주간/일간 실행 계획 연결
- **중간 목표별 색상 커스터마이징 & 다크모드**: 영역별 가독성 강화
- **네이티브 홈 화면 / 잠금화면 위젯**: Android(갤럭시) + iOS 모두 지원
- **공유 안정화 & 배터리 최적화**: 불필요한 백그라운드 상주 없이 푸시/위젯만 효율적으로 동작

---

## 3. 권장 기술 아키텍처 (완성도 최우선)

웹뷰 하이브리드 대신 **React Native(Expo) + TypeScript 모노레포** 구조를 채택한다.
- **선정 근거**: 웹뷰의 네트워크 로딩 지연 및 iOS/Android 버전별 렌더링 차이(예: 토스 기술 블로그 사례)를 피하고 네이티브급 UX 완성도를 확보한다.
- **AI 협업 이점**: 프론트엔드·웹·백엔드·MCP 서버를 모두 **TypeScript**로 통일해 Claude Code 등 AI 에이전트 작업 시 일관성과 정확도를 극대화한다.

```text
mandalart-2027/ (Monorepo - pnpm / Turborepo)
├── apps/
│   ├── mobile/          # React Native (Expo) - iOS & Android
│   │   ├── targets/     # 네이티브 위젯 확장
│   │   │   ├── android-widget/  # Kotlin + Jetpack Glance (홈/잠금화면 위젯)
│   │   │   └── ios-widget/      # Swift + WidgetKit (홈/잠금화면 위젯)
│   ├── web/             # Next.js (App Router) - 데스크톱/모바일 웹
│   └── mcp-server/      # Remote MCP Server (Streamable HTTP + OAuth/API Key)
├── packages/
│   ├── shared-types/    # 도메인 타입, Zod 스키마 (웹/앱/MCP 공유)
│   └── core/            # 달성률 계산, 9x9 매핑, 리마인드 규칙 로직
└── supabase/            # PostgreSQL + Auth + RLS + Edge Functions
```

### 위젯 데이터 동기화 전략
- **공통 원칙**: 위젯은 웹뷰가 아닌 OS 네이티브 코드로 구현한다.
- **동기화 흐름**: 앱 로그인/업데이트 시 공유 저장소(Android SharedPreferences / iOS App Groups)에 핵심 요약 JSON(오늘 집중 목표, 전체 달성률, 최근 리마인드)을 저장하고 위젯 타임라인/갱신을 트리거한다.

---

## 4. 핵심 데이터 모델 (PostgreSQL / Supabase)

- `boards` (만다라트 보드)
  - `id`, `user_id`, `title`, `year`, `period_start`, `period_end`, `theme_color`, `is_archived`, `created_at`
- `cells` (보드 내 칸 — 총 81칸 중 핵심 1 + 세부 8 + 실행 64 매핑)
  - `id`, `board_id`, `level` (`core` | `sub` | `action`), `parent_cell_id`, `position_index` (`0..8`), `title`, `memo`, `color`, `status` (`todo` | `in_progress` | `done`), `progress_pct` (`0..100`), `target_date`, `updated_at`, `updated_by` (`user` | `ai_mcp`)
- `progress_logs` (진행 기록·체크 히스토리)
  - `id`, `cell_id`, `delta_note`, `previous_pct`, `new_pct`, `source` (`app` | `web` | `widget` | `mcp`), `logged_at`
- `reminders` (맥락형 리마인드)
  - `id`, `user_id`, `board_id`, `cell_id` (nullable), `cadence` (`weekly` | `monthly` | `contextual`), `message`, `reason_context`, `scheduled_for`, `status` (`pending` | `sent` | `accepted` | `dismissed`)
- `mcp_tokens` (AI 에이전트 연동 토큰 — 사용자별 스코프 제어)
  - `id`, `user_id`, `label` (예: `Claude`, `Pickle`), `token_hash`, `scopes`, `last_used_at`

---

## 5. MCP (Model Context Protocol) 도구 명세

AI 에이전트가 만다라트를 자연스럽게 읽고, 업데이트하고, 리마인드할 수 있도록 **최소·명확한 도구 세트**를 제공한다.

| Tool 이름 | 설명 | 주요 입력 |
| --- | --- | --- |
| `list_boards` | 사용자의 만다라트 보드 목록 조회 | `include_archived?` |
| `get_board` | 보드 전체(또는 특정 세부영역 3×3) 구조와 진행률 조회 | `board_id`, `sub_goal_id?` |
| `create_board` | 새 만다라트 보드 생성 (초안 일괄 생성 지원) | `title`, `year`, `core_goal`, `sub_goals[]?` |
| `upsert_cell` | 특정 칸의 제목·메모·목표일·색상 추가/수정 | `board_id`, `cell_id` or (`level`, `parent_id`, `position_index`), `fields` |
| `update_progress` | 실행 계획 진행률(%)·상태 업데이트 및 히스토리 로그 기록 | `cell_id`, `progress_pct?`, `status?`, `note?` |
| `get_stale_or_focus_goals` | 최근 기록이 없거나 이번 주/이번 달 집중이 필요한 목표 추천 | `board_id`, `timeframe` (`week`\|`month`), `limit` |
| `create_contextual_reminder` | AI가 파악한 생활 맥락에 맞춘 개인화 리마인드 등록 | `board_id`, `cell_id`, `message`, `reason_context`, `scheduled_for` |

> **보안 원칙**: 모든 MCP 요청은 사용자별 토큰(`Bearer`) 또는 OAuth로 인증되며, Supabase RLS를 통해 본인 데이터에만 접근한다.

---

## 6. 맥락형 AI 리마인드 UX 설계

단순 알림("오늘 할 일 8개입니다")이 아니라 아래 흐름으로 작동한다.
1. **맥락 수집 (옵트인)**: 사용자가 평소 쓰는 AI(Claude, Pickle 등)가 MCP를 통해 이번 주 일정/관심사/최근 대화 맥락과 만다라트 진행 로그를 비교한다.
2. **선별 & 부드러운 제안**: 64개를 다 꺼내지 않고, 지금 시점에 현실적으로 시도해 볼 **1~2개**만 골라 제안한다.  
   *(예: "이번 주는 야근 일정이 많아 보이네요. 건강 영역의 '주 3회 러닝' 대신 '점심 15분 산책'으로 가볍게 챙겨볼까요?")*
3. **원탭 응답**: 알림/위젯/AI 채팅에서 **"할게요 / 미룰게요 / 완료!"** 한 번이면 `progress_logs`가 갱신된다.

---

## 7. 단계별 구현 로드맵 (2027 시작 기준)

- **Phase 1 (핵심 MVP — 1~2주)**: DB 스키마 + Expo 앱/Next.js 웹 기본 9×9 & 3×3 뷰 + 원격 MCP 서버(`list/get/create/upsert/update_progress`) → *Claude/Pickle과 연동해 2027 만다라트 즉시 작성 가능*
- **Phase 2 (위젯 & 리마인드 — 2~3주)**: Android(갤럭시) 홈/잠금화면 위젯(Jetpack Glance) + iOS WidgetKit + 맥락형 리마인드 푸시 알림
- **Phase 3 (완성도 고도화)**: 목표별 색상 테마·다크모드, 주간/월간 회고 리포트, 연도별 아카이브·복제, 이미지/링크 공유 카드

---

## 8. Claude Code에 바로 넘길 첫 시작 프롬프트

```text
첨부한 `2027-mandalart-prd.md`를 기반으로 프로젝트 초기 세팅을 시작해 줘.
1. pnpm + Turborepo 모노레포 구조(apps/mobile, apps/web, apps/mcp-server, packages/shared-types, packages/core)를 생성해 줘.
2. 먼저 `packages/shared-types`에 boards, cells(9x9/3x3 매핑 포함), progress_logs, reminders Zod 스키마와 타입을 정의하고, `packages/core`에 전체/세부 달성률 계산 함수를 작성해 줘.
3. 이어서 `apps/mcp-server`에 MCP TypeScript SDK 기반 Streamable HTTP 서버 스캐폴딩과 7개 도구 스텁을 만들어 줘.
4. 각 단계마다 로컬 실행 확인 방법을 짧게 알려줘.
```
