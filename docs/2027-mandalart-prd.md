# 2027 AI-Native 만다라트 앱 — 기획서 & 기술 아키텍처 (PRD)

> **목적**: 사람이 직접 앱을 열어 손으로 칸을 채우고 관리하는 수고를 최소화하고, **AI 에이전트(Claude, Pickle 등)와 MCP로 연결**되어 계획을 쉽게 세우고, 맥락에 맞게 리마인드 받고, 진행 상황을 편하게 업데이트하는 **2027년 AI 계획 OS** 구축.

---

## 1. 핵심 제품 철학 — AI 계획 OS

### 1.1 제품 비전: 만다라트 앱 → AI 계획 OS
이 서비스는 "만다라트 작성 앱"을 넘어 **AI 계획 OS**를 지향한다.
- 사용자는 앱을 열어 칸을 채우는 대신, 평소 대화하듯 AI에게 계획을 이야기한다.
- AI는 대화에서 목표를 추출해 **Goal Graph(정규 목표 그래프)** 로 구조화하고, 지금 목적에 가장 잘 맞는 **포맷(View)** 을 추천해 보여 준다.
- 만다라트(9×9)는 **첫 번째 플래그십 View**일 뿐, 같은 Goal Graph를 분기/월간 로드맵, OKR, 아이젠하워 매트릭스, 루틴 표, 마인드맵 등으로 **데이터 이전 없이** 언제든 전환할 수 있다.
- 세운 계획은 진행률·메모·맥락형 리마인드·홈/잠금화면 위젯으로 이어지고, 고해상도 PDF/PNG 인쇄물(QR로 라이브 보드 연결)과 결산 포스터로 **아날로그·SNS**까지 확장된다.

### 1.2 사용자가 진짜 원하는 3가지
기존 만다라트 앱(예: Mojise 만다라트 등)은 **"예쁘게 채워두기 → 방치"**되는 문제가 큼.  
이 서비스는 사용자가 진짜 원하는 3가지를 가장 편안하게 해결하는 데 집중한다.

1. **계획 세우기가 쉽다**: 빈 9×9 칸을 혼자 고민하지 않고, AI와 대화하며 핵심 목표 → 세부 목표 → 실행 계획까지 자연스럽게 채워진다.
2. **진행 상태 파악이 쉽다**: 단순 완료/미완료 토글이 아니라 **진행률(%)·메모·기간·여러 개의 만다라트 보드**를 한눈에 본다.
3. **놓치지 않기가 쉽다**: 8개 목표를 쭉 나열하는 기계적 알림 대신, **AI가 생활 맥락을 이해하고 지금 필요한 계획만 짚어주는 맥락형 리마인드**와 **홈·잠금화면 위젯**을 제공한다.

### 1.3 Goal Graph ↔ View(Format) 분리 원칙
| 축 | 역할 | 저장 | 바뀌는 시점 |
| --- | --- | --- | --- |
| **Goal Graph** | 목표·계층·관계·진행률·메모·기간 등 **정규 데이터(canonical)** | `goal_nodes`, `goal_relations` | 사용자/AI가 목표를 수정할 때만 |
| **View (Format)** | 같은 Goal Graph를 보여 주는 **렌더링 렌즈** (배치·좌표·그룹핑) | `board_views` | 언제든 추가·전환 (데이터 이전 없음) |

- **View는 데이터를 소유하지 않는다.** 새 View를 추가하거나 전환해도 Goal Graph는 그대로이며, 저장되는 것은 `board_views.config`(View별 배치 설정)뿐이다.
- 만다라트의 9×9 좌표·3×3 영역 매핑은 Goal Graph의 투영(projection)으로 계산하며(`packages/core`), Phase 1의 `boards`/`cells`는 View #1(만다라트)의 호환·투영 레이어다.
- 전체 View·인쇄·비즈니스 아이디어 원천은 [`ideas-backlog.md`](ideas-backlog.md)에 단계별로 보관한다.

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

### 2.1 UI 디자인 시스템 & 테마 (확정)

> 무거운 풀스크린 "블루 청사진" 테마가 아니라, **깔끔한 중립 캔버스 + 절제된 포인트 컬러**의 모던 생산성 앱(Linear / Notion / Toss 스타일)을 지향한다.

| 항목 | 라이트 모드 | 다크 모드 |
| --- | --- | --- |
| **기본 캔버스(배경)** | 중립 오프화이트 `#F6F7F9` / 카드 `#FFFFFF` | 딥 뉴트럴 차콜 `#0F1115` / 카드 `#171A21` |
| **포인트 컬러(Blueprint Cobalt)** | `#2B59FF` | `#6E8FFF` |

- **중립 캔버스 우선**: 화면 전체를 파란 청사진 배경으로 채우지 않는다. 배경·카드·구분선은 중립 계열로 두고, 정보 위계는 명도·타이포·간격으로 만든다.
- **Blueprint Cobalt는 아껴서**: 활성 상태(선택된 탭·칸·뷰), 주요 액션(주 버튼), 진행률 프로그레스 바에만 제한적으로 사용한다. 일반 텍스트·대면적 배경에는 쓰지 않는다.
- **청사진 블루(cyanotype)의 위치**: 고전적인 청사진 블루 계열은 **인쇄/내보내기 포스터의 선택 테마**로만 허용한다(§7, 기능 #6). 앱/웹 본문 UI에는 적용하지 않는다.
- **테마 모드**: 기본값은 **시스템 따름(System default)** 이며, 앱·웹 설정에서 **라이트 / 다크 / 시스템**을 수동 선택할 수 있다. **다크 모드 완성도를 우선**해 위 두 모드 모두 대비·명도 위계를 검수한다.
- **적용 범위**: 웹(`apps/web`)과 앱(`apps/mobile`)이 동일한 토큰(색상·간격·타이포)을 공유한다. 토큰은 `packages/shared-types` 또는 공용 테마 패키지에 두고 중복 정의하지 않는다.

---

## 3. 권장 기술 아키텍처 (완성도 최우선)

웹뷰 하이브리드 대신 **React Native(Expo) + TypeScript 모노레포** 구조를 채택한다.
- **선정 근거**: 웹뷰의 네트워크 로딩 지연 및 iOS/Android 버전별 렌더링 차이(예: 토스 기술 블로그 사례)를 피하고 네이티브급 UX 완성도를 확보한다.
- **AI 협업 이점**: 프론트엔드·웹·백엔드·MCP 서버를 모두 **TypeScript**로 통일해 Claude Code 등 AI 에이전트 작업 시 일관성과 정확도를 극대화한다.

```text
blueprint/ (Monorepo - pnpm / Turborepo)
├── apps/
│   ├── mobile/          # React Native (Expo) - iOS & Android
│   │   ├── targets/     # 네이티브 위젯 확장
│   │   │   ├── android-widget/  # Kotlin + Jetpack Glance (홈/잠금화면 위젯)
│   │   │   └── ios-widget/      # Swift + WidgetKit (홈/잠금화면 위젯)
│   ├── web/             # Next.js (App Router) - 데스크톱/모바일 웹
│   └── mcp-server/      # Remote MCP Server (Streamable HTTP + OAuth/API Key)
├── packages/
│   ├── shared-types/    # 도메인 타입, Zod 스키마 (웹/앱/MCP 공유)
│   └── core/            # Goal Graph↔View 매핑, 달성률 계산, 리마인드 규칙 로직
├── docs/
│   ├── 2027-mandalart-prd.md
│   └── ideas-backlog.md
└── supabase/            # PostgreSQL + Auth + RLS + Edge Functions
```

### View 렌더링 파이프라인 (Goal Graph ↔ View 분리)
- **정규 데이터**: `goal_nodes`·`goal_relations` (모든 View 공통).
- **View 설정**: `board_views` (`view_type`: `mandalart` | `task_list` | `quarterly_roadmap` | `monthly_roadmap` | `okr` | `eisenhower` | `routine_table` | `mindmap`, `config` JSONB).
- **렌더러**: `ViewRenderer` 인터페이스(입력: Goal Graph + `board_views.config` → 출력: React 컴포넌트). Phase 1은 `mandalart` View #1만 구현하고, 다른 View는 같은 인터페이스로 등록한다.
- **매핑 로직**: Goal Graph ↔ 만다라트 9×9·3×3 투영, View 전환 헬퍼는 `packages/core` 순수 함수로 두고 단위 테스트로 고정한다.
- **쓰기 경로**: 모든 변경은 Goal Graph에 먼저 쓰고, `cells` 투영은 같은 트랜잭션에서 재계산한다(이중 진실 금지). 웹·앱은 Supabase에 직접 쓰므로 별도 서비스 계층이 없다. 따라서 쓰기는 **DB 함수(RPC) 하나**로 모으고 웹·앱·MCP 서버가 모두 그 함수를 호출한다. 클라이언트가 `goal_nodes`·`cells`를 따로따로 직접 수정하지 않는다.

### 위젯 데이터 동기화 전략
- **공통 원칙**: 위젯은 웹뷰가 아닌 OS 네이티브 코드로 구현한다.
- **동기화 흐름**: 앱 로그인/업데이트 시 공유 저장소(Android SharedPreferences / iOS App Groups)에 핵심 요약 JSON(오늘 집중 목표, 전체 달성률, 최근 리마인드)을 저장하고 위젯 타임라인/갱신을 트리거한다.

---

## 4. 핵심 데이터 모델 (PostgreSQL / Supabase)

> 원칙: **Goal Graph(정규 데이터)** 와 **View(렌더링 렌즈)** 를 분리한다. 모든 View는 같은 Goal Graph를 읽는다.

### 4.1 Phase 1 정규 테이블

- `goal_nodes` (정규 목표 노드 — View 독립)
  - `id`, `user_id`, `board_id` (계획 컨테이너 `boards.id`), `parent_goal_id` (self FK, nullable — `core → sub → action` 계층), `level` (`core` | `sub` | `action`), `title`, `memo`, `status` (`todo` | `in_progress` | `done`), `progress_pct` (`0..100`), `target_date`, `period` (`year` | `half` | `quarter` | `month` | `week` | `day`, nullable), `color`, `position_index` (형제 간 정렬 힌트 — View 좌표 아님), `created_at`, `updated_at`, `updated_by` (`user` | `ai_mcp`)
- `goal_relations` (목표 간 의미 관계 — View 독립)
  - `id`, `user_id`, `board_id`, `source_goal_id`, `target_goal_id`, `relation_type` (`parent_child` | `depends_on` | `aligns_with` | `blocks` | `related_to`), `created_at`, `updated_at`
  - 계층은 `goal_nodes.parent_goal_id`를 기본으로 하고, 교차 관계(의존·정렬 등)는 `goal_relations`에 둔다. `parent_child` 관계는 무결성 확인·교차 View 조회용으로 병행할 수 있다.
- `board_views` (View 설정 — 렌더링 렌즈)
  - `id`, `board_id`, `user_id`, `view_type` (`mandalart` | `task_list` | `quarterly_roadmap` | `monthly_roadmap` | `okr` | `eisenhower` | `routine_table` | `mindmap`), `title`, `is_default`, `config` JSONB (View별 배치·좌표·그룹핑: 예 `mandalart`는 3×3 영역 배치, `eisenhower`는 사분면 배정), `created_at`, `updated_at`
  - Phase 1에서는 보드당 `view_type='mandalart'` 1개를 기본 생성한다. View 전환은 새 `board_views` 행을 추가·선택하는 것으로 충분하며 Goal Graph 데이터는 이동하지 않는다.
- `boards` (계획 컨테이너 — 기존 유지)
  - `id`, `user_id`, `title`, `year`, `period_start`, `period_end`, `theme_color`, `is_archived`, `created_at`, `updated_at`
- `cells` (만다라트 View #1 투영·호환 레이어 — 기존 유지 + `goal_node_id`)
  - `id`, `board_id`, `goal_node_id` (FK → `goal_nodes.id`), `level` (`core` | `sub` | `action`), `parent_cell_id`, `position_index` (`0..8`, View 좌표), `title`, `memo`, `color`, `status` (`todo` | `in_progress` | `done`), `progress_pct` (`0..100`), `target_date`, `updated_at`, `updated_by` (`user` | `ai_mcp`)
  - `cells`는 만다라트 `board_views`에서 Goal Graph를 9×9(73칸: 핵심 1 + 세부 8 + 실행 64)로 투영한 결과다. 정규 값의 원천은 `goal_nodes`이며, `title`·`memo`·`status`·`progress_pct`·`target_date` 등은 투영 시 동기화한다(Phase 1은 쓰기용 DB 함수 안에서 한 트랜잭션으로 동기화, 이후 구체화 뷰(materialized view)로 대체 가능).
  - 만다라트에서 목표가 놓인 칸은 `cells.position_index` 한 곳에만 저장한다(`board_views.config`에 중복 저장하지 않는다).
  - 제목이 없는 빈 칸은 `goal_nodes`·`cells` 행을 만들지 않는다. 빈 칸은 `packages/core`의 투영이 자리만 채워 그린다.
- `progress_logs` (진행 기록·체크 히스토리)
  - `id`, `cell_id` (nullable 호환), `goal_node_id` (**필수**), `delta_note`, `previous_pct`, `new_pct`, `source` (`app` | `web` | `widget` | `mcp`), `logged_at`
  - `goal_node_id`로 View와 무관하게 목표별 진행 기록을 보존한다.
- `profiles` (사용자 프로필·성향 — S-08)
  - `user_id` (PK, FK → `auth.users.id`), `role` (`employee` | `student` | `freelancer` | `founder` | `other`), `planning_style` (`big_picture` | `step_by_step` | `daily_routine`), `review_cadence` (`daily` | `weekly` | `monthly`), `theme_mode` (`system` | `light` | `dark`), `onboarded_at` (nullable), `created_at`, `updated_at`
  - 포맷 추천(S-02)과 리마인드 맥락에만 쓴다. 민감 정보는 저장하지 않는다.
- `reminders` (맥락형 리마인드)
  - `id`, `user_id`, `board_id`, `cell_id` (nullable), `goal_node_id` (nullable), `cadence` (`weekly` | `monthly` | `contextual`), `message`, `reason_context`, `scheduled_for`, `status` (`pending` | `sent` | `accepted` | `dismissed`), `created_at`, `updated_at`
- `mcp_tokens` (AI 에이전트 연동 토큰 — 사용자별 스코프 제어)
  - `id`, `user_id`, `label` (예: `Claude`, `Pickle`), `token_hash`, `scopes`, `last_used_at`, `created_at`

### 4.2 Phase 2 placeholder (마이그레이션만 준비 — Phase 1 비활성)

- `print_exports` (인쇄/내보내기 작업)
  - `id`, `user_id`, `board_id`, `view_id` (FK → `board_views.id`), `export_type` (`pdf` | `png`), `preset` (`a4` | `a3` | `poster` | `diary_insert` | `wallpaper_phone` | `wallpaper_tablet` | `retrospective_poster`), `include_qr` (bool), `qr_target_url`, `status` (`queued` | `ready` | `failed` | `expired`), `storage_path`, `entitlement_id` (nullable), `created_at`, `expires_at`
- `entitlements` (경량 하이브리드 권한)
  - `id`, `user_id`, `tier` (`free` | `plus` | `pro`), `feature_key` (예: `print_export`, `season_pack`, `multi_view`, `mcp_coaching`, `contextual_reminder`) 또는 `feature_flags` JSONB, `source` (`subscription` | `one_time` | `promo` | `trial`), `status` (`active` | `expired` | `revoked`), `valid_from`, `valid_until`, `metadata` JSONB, `created_at`
  - Phase 1에서는 마이그레이션·타입만 준비하고 과금 연동·게이팅은 Phase 2(#6)에서 활성화한다.
- `share_tokens` (읽기 전용 공유 링크·QR 토큰)
  - `id`, `user_id`, `board_id`, `view_id` (FK → `board_views.id`, nullable), `token_hash` (UNIQUE), `expires_at` (nullable), `revoked_at` (nullable), `created_at`
  - 원문 토큰은 생성 시 1회만 보여 주고 해시만 저장한다. `/share/:token` 페이지와 인쇄물 QR이 이 토큰을 쓴다(§7.2).

### 4.3 테이블 역할 요약

| 테이블 | 단계 | 역할 | View 종속성 |
| --- | --- | --- | --- |
| `goal_nodes` / `goal_relations` | Phase 1 | **정규 데이터(canonical)** | 없음 |
| `board_views` | Phase 1 | View 설정(렌더링 렌즈) | View별 `config`만 보관 |
| `boards` | Phase 1 | 계획 컨테이너(연도·아카이브) | 없음 |
| `cells` | Phase 1 | 만다라트 View #1 투영·호환 | 만다라트 좌표 |
| `progress_logs` | Phase 1 | 진행 히스토리 | 없음(`goal_node_id` 기준) |
| `reminders` / `mcp_tokens` | Phase 1 | 리마인드·MCP 토큰 | 없음 |
| `profiles` | Phase 1 | 사용자 프로필·성향·테마 설정 | 없음 |
| `print_exports` / `entitlements` / `share_tokens` | Phase 2 placeholder | 인쇄 작업·경량 권한·공유 토큰 | 없음 |

### 4.4 진행률·달성률 계산 규칙

> 용어: 목표 하나의 값은 **진행률**(`progress_pct`), 영역·보드 단위로 모은 값은 **달성률**이다. 이 규칙은 `packages/core`의 순수 함수로 구현하고 단위 테스트로 고정한다.

1. **모든 깊이의 목표가 진행률을 가진다.** 핵심·세부·실행 어느 단계든 `progress_pct`(정수 `0..100`)가 있다.
2. **하위 목표가 없는 목표는 직접 입력한다.** 실행 칸은 항상 직접 입력이다. 실행 칸을 하나도 채우지 않은 세부 목표, 세부 목표를 하나도 채우지 않은 핵심 목표도 직접 입력할 수 있다.
3. **하위 목표가 하나라도 있는 목표는 자동 계산한다.** 값은 하위 8칸의 진행률 평균이고, **빈 칸은 0%로 센다**(분모는 항상 8). 이때 직접 입력은 막는다. 하위 목표가 모두 지워지면 다시 직접 입력으로 돌아간다(마지막 계산값을 유지).
4. **영역 달성률**은 그 세부 목표의 진행률이고, **전체 달성률**은 핵심 목표의 진행률이다. 64개 실행 칸이 모두 채워진 보드에서는 73칸 평균과 같은 값이 된다.
5. **반올림**: 평균은 반올림하지 않은 하위 값으로 계산하고, 저장·표시할 때만 정수로 반올림한다(0.5는 올림).
6. **상태와 진행률의 일관성**:
   - `done`이면 100, 100이면 `done`이다.
   - `todo`이면 0이다.
   - 진행률을 1~99로 바꾸면 `in_progress`가 된다. 100에서 내리면 `in_progress`, 0으로 내리면 직전 상태가 `in_progress`일 때는 그대로 두고 그 밖에는 `todo`가 된다.
   - 자동 계산되는 목표의 상태도 같은 규칙으로 정한다(0 → `todo`, 100 → `done`, 그 밖 → `in_progress`).
7. **기록**: 직접 입력으로 값이 바뀔 때만 `progress_logs`에 남긴다. 자동 계산으로 바뀐 상위 목표의 값은 기록하지 않는다.

---

## 5. MCP (Model Context Protocol) 도구 명세

AI 에이전트가 만다라트를 자연스럽게 읽고, 업데이트하고, 리마인드할 수 있도록 **최소·명확한 도구 세트**를 제공한다.

### 5.1 Phase 1 핵심 도구 7종 (고정 — 임의 변경 금지)

| Tool 이름 | 설명 | 주요 입력 |
| --- | --- | --- |
| `list_boards` | 사용자의 만다라트 보드 목록 조회 | `include_archived?` |
| `get_board` | 보드 전체(또는 특정 세부영역 3×3) 구조와 진행률 조회 | `board_id`, `sub_goal_id?` |
| `create_board` | 새 만다라트 보드 생성 (초안 일괄 생성 지원) | `title`, `year`, `core_goal`, `sub_goals[]?` |
| `upsert_cell` | 특정 칸의 제목·메모·목표일·색상 추가/수정 | `board_id`, `cell_id` or (`level`, `parent_id`, `position_index`), `fields` |
| `update_progress` | 실행 계획 진행률(%)·상태 업데이트 및 히스토리 로그 기록 | `cell_id`, `progress_pct?`, `status?`, `note?` |
| `get_stale_or_focus_goals` | 최근 기록이 없거나 이번 주/이번 달 집중이 필요한 목표 추천 | `board_id`, `timeframe` (`week`\|`month`), `limit` |
| `create_contextual_reminder` | AI가 파악한 생활 맥락에 맞춘 개인화 리마인드 등록 | `board_id`, `cell_id`, `message`, `reason_context`, `scheduled_for` |

- `create_board`의 `sub_goals[]` 각 항목은 `{ title, actions?: string[] }`이다. `actions`는 그 세부 목표 아래 실행 계획 제목(최대 8개)이며, 주면 핵심·세부·실행 초안을 한 번에 만든다.
- 도구 입력의 `cell_id`는 만다라트 투영의 칸을 가리킨다. 서버는 그 칸의 `goal_node_id`를 찾아 Goal Graph에 쓴다(§3 쓰기 경로).

### 5.2 Phase 2 후보 도구 (Phase 1에는 구현하지 않음)

| Tool 이름 | 설명 | 주요 입력 |
| --- | --- | --- |
| `recommend_format` | 대화·의도에서 목적에 가장 맞는 View(포맷)를 추천 (예: "올해 큰 목표 8개" → 만다라트, "분기별 실행" → 분기 로드맵) | `intent` 또는 `conversation_summary`, `goal_hints?` |
| `switch_view` | 보드의 View 추가·전환 — `board_views` 행 생성·선택만 하며 Goal Graph 데이터는 이동하지 않음 | `board_id`, `view_type`, `title?`, `config?` |
| `export_printable_plan` | 인쇄용 PDF/PNG 내보내기 요청(프리셋·QR 포함) — `print_exports` 작업 생성 후 다운로드 URL 반환 | `board_id`, `view_id?`, `preset`, `format` (`pdf`\|`png`), `include_qr?` |

> **보안 원칙**: 모든 MCP 요청은 사용자별 토큰(`Bearer`) 또는 OAuth로 인증되며, Supabase RLS를 통해 본인 데이터에만 접근한다. Phase 2 후보 도구는 `entitlements`(예: `print_export`, `multi_view`, `mcp_coaching`)로 게이팅한다.

### 5.3 앱 내 AI 초안 생성 (Phase 1)

MCP는 외부 AI 에이전트(Claude, Pickle 등)가 보드를 다루는 길이고, 이 절은 **앱·웹이 직접 AI를 불러** "한두 줄 입력 → 보드 초안"(S-02, REQ-03)을 만드는 길이다.

- **지금은 무료 등급 LLM API를 쓴다.** 품질·속도·호출 한도의 한계는 받아들인다. 서비스 단계에서 유료 모델로 바꾼다(`docs/owner-intent.md` I-03).
- **제공자는 교체 가능해야 한다.** 호출 코드는 `generateBoardDraft(input) → { core_goal, sub_goals[] }` 형태의 인터페이스 하나 뒤에 두고, 제공자·모델은 환경변수로 고른다. 출력은 `create_board` 입력과 같은 Zod 스키마로 검증한다.
- **호출은 서버에서만 한다.** Supabase Edge Function이 로그인한 사용자의 요청만 받아 LLM을 부른다. API 키는 클라이언트·저장소에 두지 않는다.
- **실패해도 막히지 않는다.** 타임아웃·한도 초과·검증 실패 시 빈 만다라트 보드로 시작하게 한다(REQ-03 ⑤).
- **입력 UI는 챗봇이 아니다.** 입력창 하나와 결과 카드 하나만 쓴다(screen-spec UX-03).
- 제공자 선택과 사용자 입력의 학습 이용 여부는 `requirements.md` OD-11에서 정한다.

---

## 6. 맥락형 AI 리마인드 UX 설계

단순 알림("오늘 할 일 8개입니다")이 아니라 아래 흐름으로 작동한다.
1. **맥락 수집 (옵트인)**: 사용자가 평소 쓰는 AI(Claude, Pickle 등)가 MCP를 통해 이번 주 일정/관심사/최근 대화 맥락과 만다라트 진행 로그를 비교한다.
2. **선별 & 부드러운 제안**: 64개를 다 꺼내지 않고, 지금 시점에 현실적으로 시도해 볼 **1~2개**만 골라 제안한다.  
   *(예: "이번 주는 야근 일정이 많아 보이네요. 건강 영역의 '주 3회 러닝' 대신 '점심 15분 산책'으로 가볍게 챙겨볼까요?")*
3. **원탭 응답**: 알림/위젯/AI 채팅에서 **"할게요 / 미룰게요 / 완료!"** 한 번이면 `progress_logs`가 갱신된다.

---

## 7. 아날로그 인쇄 / 내보내기 (Print & Export)

> Phase 2(#6) 범위. **고해상도 PDF/PNG**로 종이 위 계획을 꺼내고, **QR 코드**로 종이와 라이브 보드를 연결하며, **시즌 결산 포스터**로 한 해를 돌아본다.

### 7.1 내보내기 프리셋

| 프리셋 | 용도 | 규격(기준) | 출력 | 비고 |
| --- | --- | --- | --- | --- |
| `a4` | 가정/사무실 출력, 데일리 | 210×297mm · 300DPI (2480×3508px) | PDF, PNG | 기본 여백 12mm |
| `a3` | 벽면 계획표 | 297×420mm · 300DPI (3508×4961px) | PDF, PNG | 9×9 가독성 최적 |
| `poster` | 큰 벽면/선물용 | A2(420×594mm) 기준 · 300DPI, POD 주문 규격 확장 | PDF, PNG | 무광 대형 포스터(POD) 연계 |
| `diary_insert` | 다이어리 속지 | 6공/바인더 내지 규격(예: A5 148×210mm) · 300DPI | PDF | 기존 다이어리에 끼워 쓰는 축소판 |
| `wallpaper_phone` | 폰 배경 | 1290×2796px(세로) · 안전영역(상태바/위젯) 반영 | PNG | 잠금/홈 화면용 |
| `wallpaper_tablet` | 태블릿 배경 | 2048×2732px | PNG | 가로/세로 |
| `retrospective_poster` | 시즌 결산 | A3/포스터 + 4:5·1:1 SNS 비율 | PDF, PNG | 진행률 도장(stamp) 포함 |

- 공통: 보드 제목·연도·전체 달성률(73칸 기준)·영역별 색상·범례·(선택) QR. 인쇄용은 고대비 라이트 테마 기본(다크 모드는 선택).
- 해상도: 300DPI 이상. 화면용 월페이퍼는 3x 픽셀 기준.

### 7.2 QR 코드 — 종이 ↔ 라이브 보드 연결
- 인쇄물 모서리/하단에 QR 배치. 스캔 시 해당 보드의 **읽기 전용 라이브 진행 페이지**(`/share/:token`)로 이동한다.
- 공유 범위: QR과 공유 링크는 **만료·철회 가능한 읽기 전용 공유 토큰**(`share_tokens`, §4.2)을 쓴다. 토큰은 해시로 저장하고 범위는 해당 보드·View로 최소화한다. 소유자가 로그인한 상태로 열면 편집 가능한 `/b/:boardId`로 갈 수 있는 링크를 함께 보여 준다.
- 개인정보: QR에는 토큰만 넣는다. 보드 ID와 개인 식별 정보는 넣지 않는다(서버가 토큰으로 보드·View를 찾는다).
- QR은 서버에서 생성하며 `print_exports.include_qr`·`qr_target_url`로 기록한다.

### 7.3 시즌/연말 결산 포스터
- 분기 말·연말에 `progress_logs` 스냅샷으로 생성: 영역별 최종 달성률, **"진행률 도장 찍힌" 스탬프**, 하이라이트 1~2개, 다음 시즌 미리보기.
- 산출: A3/포스터(PDF/PNG) + SNS 바이럴 공유용 4:5·1:1 PNG(공유 문구 옵션).
- Phase 2에서는 초안 템플릿 1종, Phase 3에서 시즌별 디자인·자동 생성(스케줄)으로 고도화한다.

### 7.4 렌더링 파이프라인 & 데이터
1. `packages/core`: Goal Graph + View 설정 → 인쇄 레이아웃(그리드·여백·QR 자리) 계산(순수 함수).
2. `apps/web` 서버 경로(Next.js Route Handler/Edge Function): SVG/HTML 템플릿 → PDF(예: Playwright/React-PDF) → PNG 래스터화.
3. Supabase Storage에 저장하고 `print_exports` 레코드(`status`, `storage_path`, `expires_at`)를 갱신, 서명 URL로 다운로드.
4. 권한: `entitlements`의 `print_export` 기능으로 게이팅(무료=저해상도 미리보기·워터마크, 유료=고해상도·워터마크 제거).

---

## 8. 비즈니스 & 하이브리드 수익화 로드맵

> 전제: 1인 ~ 소규모 창업자(개인 개발자)가 운영 부담을 감당하면서 **AI 네이티브**라는 차별점을 살릴 수 있는 모델을 우선한다. 전체 아이디어는 [`ideas-backlog.md`](ideas-backlog.md)에 보관한다.

### 8.1 창업자 적합 수익화 모델 5가지 (요약)

| 모델 | 구조 | 장점 | 유의점 | 적합도 |
| --- | --- | --- | --- | --- |
| 1. Freemium | 무료 핵심(만다라트 1~2개·기본 MCP) + 유료 고급 기능 | 진입장벽 없음, 바이럴 | 무료 사용자 서버 비용 | 높음 (기반) |
| 2. Free Trial | 14일/1개월 전체 기능 체험 후 구독 | 가치 체감 쉬움 | 체험 종료 이탈 관리 필요 | 중간 |
| 3. Upfront Paid (고가치 즉시 번들) | 결제 즉시 "2027 만다라트 완성 패키지"(템플릿·인쇄·가이드) 제공 | 초기 현금흐름, 1인 운영에 단순 | 환불·기대치 관리 | 중간 |
| 4. Pay-per-Export / Goods | 인쇄 PDF/포스터·굿즈 건당 결제 | 계획에 돈 쓰는 순간에 과금, 부담 작음 | 결제 단가 낮음, POD 운영 | 높음 |
| 5. Hybrid | Freemium + 건당 Export/시즌팩 + 구독(MCP·맥락 리마인드·멀티뷰) | 무료 유입 → 가치 순간 과금 → 지속 사용은 구독 | 게이팅 설계 필요 | **권장** |

### 8.2 권장: 하이브리드(Hybrid) 구조
- **무료(Freemium base)**: 만다라트 View #1, 보드 1~2개, 기본 MCP 도구(읽기·기본 기록), 워터마크 저해상도 미리보기.
- **건당(Pay-per-Export / Season Pack)**: 고해상도 PDF/PNG 인쇄(워터마크 제거), 시즌 결산 포스터, 굿즈(POD) 주문.
- **구독(Subscription)**: 멀티뷰(로드맵·OKR·아이젠하워·루틴·마인드맵), MCP/AI 코칭(`recommend_format`, `switch_view`, 대화형 기록·재협상·자동 회고), 맥락형 리마인드·위젯 고급 기능.
- **Phase 1 범위**: 결제 연동 없이 `entitlements`·기능 플래그·서버 게이팅 지점만 준비한다(Phase 2 #6에서 인쇄 게이팅 활성화, 결제 PG·앱스토어 IAP는 별도 이슈).
- **원칙**: 권한 판정은 서버/RLS에서 한다. 클라이언트 플래그를 신뢰하지 않는다.

### 8.3 미래 확장 트랙 (아이디어 백로그 연계)
1. **Personal AI Planning OS (B2C 앱·웹)** — 핵심 구독 상품.
2. **Analog Print-on-Demand 굿즈 커머스** — 무광 대형 포스터, 데스크 매트, 자석 보드, 다이어리 리필.
3. **템플릿·디자인 스킨 마켓플레이스** — 디자이너/크리에이터 수익 배분(수수료 20~30%).
4. **시즌 챌린지 & 그룹 코칭** — 공유 보드, 주간 AI 요약, 함께 달리는 시즌 이벤트.
5. **B2B 코칭 / 아카데미 / 컨설팅 플랜** — 코치·학원·컨설턴트용 대시보드·권한.
6. **팀 OKR / 온보딩 MCP 워크스페이스** — Slack/Notion/Claude 연동 팀 목표·온보딩.

---

## 9. 단계별 구현 로드맵 (2027 시작 기준)

- **Phase 1 (핵심 MVP — 1~2주): Goal Graph 기반 + 만다라트 View #1 + MCP**
  - Goal Graph 정규 스키마(`goal_nodes`·`goal_relations`·`board_views`) + `boards`/`cells` 만다라트 투영
  - Expo 앱/Next.js 웹: 만다라트 View #1(9×9 전체 뷰·3×3 집중 편집·진행률/메모) + `ViewRenderer` 확장 지점
  - Remote MCP 서버 7개 핵심 도구 → *Claude/Pickle과 연동해 2027 계획 즉시 작성*
  - 이슈: #1 → #2 → #3 → #4
- **Phase 2 (위젯·리마인드·인쇄·수익화 기반 — 2~3주)**
  - #5 Android/iOS 네이티브 위젯 + 맥락형 리마인드 푸시·원탭 응답
  - #6 아날로그 인쇄용 PDF/PNG 내보내기(프리셋·QR·시즌 결산 포스터 초안) & 경량 하이브리드 권한(`entitlements`) 구조
- **Phase 3 (멀티뷰 & 확장 — 완성도 고도화)**
  - 다중 View 렌더러: 분기/월간 로드맵, OKR, 아이젠하워 매트릭스, 데일리/위클리 루틴 표, 마인드맵 + AI 포맷 추천(`recommend_format`)·원클릭 전환(`switch_view`)
  - 주간/월간/분기 자동 회고 리포트, 시즌 결산 포스터 고도화, 연도별 아카이브·복제, 공유 카드
  - 확장 트랙: 굿즈 POD, 템플릿 마켓, 시즌 챌린지, B2B·팀 OKR MCP 워크스페이스 (아이디어: `docs/ideas-backlog.md`)

---

## 10. Claude Code에 바로 넘길 첫 시작 프롬프트

```text
첨부한 `2027-mandalart-prd.md`를 기반으로 프로젝트 초기 세팅을 시작해 줘.
1. pnpm + Turborepo 모노레포 구조(apps/mobile, apps/web, apps/mcp-server, packages/shared-types, packages/core)를 생성해 줘.
2. 먼저 `packages/shared-types`에 boards, cells(9x9/3x3 매핑 포함), progress_logs, reminders Zod 스키마와 타입을 정의하고, `packages/core`에 전체/세부 달성률 계산 함수를 작성해 줘.
3. 이어서 `apps/mcp-server`에 MCP TypeScript SDK 기반 Streamable HTTP 서버 스캐폴딩과 7개 도구 스텁을 만들어 줘.
4. 각 단계마다 로컬 실행 확인 방법을 짧게 알려줘.
```
