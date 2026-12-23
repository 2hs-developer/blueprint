# Blueprint

> **생각을 구조로, 목표를 실행으로 — Blueprint와 함께 이어가는 계획**
>
> Blueprint는 말로 설명한 계획을 구조로 정리하고, 오늘의 실행까지 이어 주는 2027 **AI 계획 OS**입니다.

Blueprint는 빈 칸을 손으로 채우는 대신 **한두 줄로 계획을 말하면**, 목표를 구조로 정리하고 목적에 맞는 **포맷(View)** 으로 보여 주며, 맥락형 리마인드 · 네이티브 위젯 · 종이 인쇄까지 이어 주는 2027년 **AI 계획 OS**입니다.

- **Goal Graph가 정규 데이터(canonical)** 이고 **View는 렌더링 렌즈**입니다. 같은 목표 데이터를 만다라트(9×9), 분기/월간 로드맵, OKR, 루틴 표 등으로 **데이터 이전 없이** 바꿔 볼 수 있습니다.
- **만다라트(9×9, 핵심 1 + 세부 8 + 실행 64 = 73칸)** 는 첫 번째 플래그십 View입니다.
- **Claude, Pickle 같은 AI 에이전트**가 **Remote MCP**로 연결되어 계획 작성 · 업데이트 · 맥락형 리마인드를 대신 수행합니다.

## 라이브 시안 보드 (Mockups v0.3)

**[▶ 전체 화면 시안 보드 열어 보기](https://pickle.com/m/kbM1_DM9KiHq20eZVPXdgQ)**

인증·온보딩부터 핵심 계획, 결제·구독·계정, 네이티브 위젯, 브랜드·심볼 적용 ver까지 전 과정을 담은 **Figma식 아트보드 보드 v0.3**입니다. **23개 아트보드**를 **온보딩·인증 / 핵심 계획 / 결제·계정 / 위젯 / 브랜드·심볼 적용 ver** 5개 섹션으로 정리했고, 아트보드를 탭하면 필수 요소 · 숨기는 요소 · 상태(빈/오류) 명세가 열립니다. `S-08`·`S-07S`·`S-10`·`S-11`은 **한 화면 동적 점진 공개**(옵션을 고르면 이전 응답은 요약 칩으로 접히고 다음 질문이 이어서 열림 · 하단 `미리보기 1·2·3`)로 동작합니다. **05 브랜드·심볼 적용 ver(B-01~B-04)** 는 기존 19개 아트보드 구성은 그대로 두고, 사용자가 고른 **로고마크**(`docs/assets/blueprint-logo-mark.png`)와 **종이 마스코트**(`docs/assets/blueprint-mascot.png`)를 적용한 브랜드 키트 · 로그인 · 온보딩 · 빈 상태 비교 시안입니다. 라이트/다크(◐)는 **폰 시안 화면에만** 적용되고, 바깥 Figma 캔버스·툴바·캡션·명세 드로어는 항상 라이트로 유지됩니다.

## 라이브 UI 프로토타입 (시안 확정까지 보류)

**[▶ Blueprint UI 프로토타입 열어 보기](https://pickle.com/m/IFAn7oDFSycTJL0ZqHTz0A)**

> **잠시 보류** — 화면 시안(Mockups v0.3)이 확정될 때까지 v3 프로토타입 업데이트는 멈췄습니다. 아래 링크는 입력 UX 비교용 이전 버전입니다.

브라우저(모바일·데스크톱)에서 바로 눌러 볼 수 있는 **읽기 전용 체험 링크**입니다. v3는 새 계획 입력 UX 비교를 위한 **A 스텝형 / B 대화형 / C 한 장 집중** 스위처와 보드의 만다라트·로드맵·OKR·루틴 포맷 전환, 라이트·다크 테마를 담은 **레이아웃 실험용 프론트엔드 프로토타입**입니다(실제 DB 저장·AI 연동 전, 변경은 저장되지 않음). 다중 보드·아카이브, 진행률 %·메모, 인쇄·공유, 위젯, MCP 설정 등 아직 프로토타입에 없는 기능은 [`docs/screen-spec.md`](docs/screen-spec.md)의 **프로토타입 v3 갭 표**를 참고하세요.

## 왜 Blueprint인가

1. **계획 세우기가 쉽다** — 빈 9×9 칸을 혼자 고민하지 않고, Blueprint와 함께 핵심 목표 → 세부 목표 → 실행 계획까지 자연스럽게 채워집니다.
2. **진행 상태 파악이 쉽다** — 단순 완료/미완료 토글이 아니라 진행률(%), 메모, 기간, 연도별 아카이브(다중 보드)를 한눈에 봅니다.
3. **놓치지 않기가 쉽다** — 8개 목표를 나열하는 기계적 알림 대신, AI가 생활 맥락을 이해하고 지금 필요한 1~2개만 짚어 주는 **맥락형 리마인드**와 **홈·잠금화면 네이티브 위젯**을 제공합니다.

## 핵심 기능

### 1. AI Conversational Intake & Format Recommendation
- 평소 대화하듯 계획을 이야기하면 AI가 목표를 추출해 **Goal Graph**(`goal_nodes`, `goal_relations`)로 구조화합니다.
- 목적에 가장 잘 맞는 **View(포맷)** 를 추천합니다. 예: "올해 큰 목표 8개" → 만다라트, "분기별 실행" → 분기 로드맵.
- Phase 1은 기본 MCP 도구 7종으로 대화 → Goal Graph 흐름을 완성하고, Phase 3+에서 `recommend_format` · `switch_view` 자동 추천을 붙입니다.

### 2. Goal Graph ↔ View 분리 (Mandalart · Roadmap · OKR · Routine)
- **Goal Graph**: 목표 · 계층 · 관계 · 진행률 · 메모 · 기간을 담는 정규 데이터. View와 독립적입니다.
- **View**: `board_views`에 View별 설정(`config`)만 저장하는 렌더링 렌즈. 전환 · 추가는 행 추가 · 선택만으로 끝나며 **데이터를 복제 · 이전하지 않습니다**.
- View 후보: **만다라트(플래그십 View #1)** · 분기/월간 로드맵 · OKR · 아이젠하워 매트릭스 · 데일리/위클리 루틴 표 · 마인드맵.
- 새 View는 `ViewRenderer` 인터페이스만 구현해 등록합니다.

### 3. Remote MCP & Contextual AI Reminders
- **Remote MCP Server**(Streamable HTTP + OAuth/API Key)로 Claude · Pickle 등 AI 에이전트가 보드를 직접 읽고 갱신합니다.
- Phase 1 고정 도구 7종: `list_boards` · `get_board` · `create_board` · `upsert_cell` · `update_progress` · `get_stale_or_focus_goals` · `create_contextual_reminder`
- **맥락형 리마인드**: 일정 · 최근 대화 맥락과 진행 로그를 비교해 지금 현실적으로 시도할 수 있는 **1~2개**만 골라 부드럽게 제안하고, **"할게요 / 미룰게요 / 완료!"** 원탭 응답으로 `progress_logs`를 갱신합니다.
- **네이티브 위젯**: Android(Kotlin + Jetpack Glance) · iOS(Swift + WidgetKit) 홈 · 잠금화면 위젯.

### 4. Analog Print / Export — PDF · PNG · QR · Retrospective Poster
- **300DPI 고해상도 내보내기 프리셋**: A4 · A3 · 포스터(A2) · 다이어리 내지 · 폰/태블릿 월페이퍼 · 시즌 결산 포스터.
- **QR 코드**: 인쇄물 모서리의 QR로 해당 보드의 **라이브 진행 페이지**에 연결. 공개 인쇄물용은 만료 · 철회 가능한 읽기 전용 토큰을 사용합니다.
- **시즌/연말 결산 포스터**: "진행률 도장 찍힌" 스탬프와 하이라이트, 다음 시즌 미리보기를 담은 SNS 공유용 4:5 · 1:1 이미지.

### 5. Neutral + Cobalt Design System (System / Light / Dark)
- 깔끔한 **중립 캔버스**(라이트 `#F6F7F9` / `#FFFFFF`, 다크 `#0F1115` / `#171A21`)의 모던 생산성 앱 스타일.
- **Blueprint Cobalt**(라이트 `#2B59FF` / 다크 `#6E8FFF`)는 활성 상태 · 주요 액션 · 진행률 바에만 절제해 사용합니다.
- 테마 모드는 **시스템 따름 기본** + 라이트 / 다크 / 시스템 수동 선택. 다크 모드 완성도를 우선합니다.
- 클래식 청사진 블루(cyanotype)는 인쇄/내보내기 포스터의 선택 테마로만 허용합니다.

### 6. Hybrid Monetization Foundation
- **하이브리드(Hybrid) 수익화** 방향: Freemium base + 건당 Export/시즌팩 + 구독(멀티뷰 · MCP 코칭 · 맥락 리마인드).
- Phase 1은 결제 연동 없이 `entitlements` · `print_exports` placeholder와 **서버/RLS 게이팅 지점**만 준비합니다. 권한 판정은 항상 서버에서 합니다.

## 기술 스택

- **모노레포**: pnpm workspaces + Turborepo, 전 계층 TypeScript(`strict`)
- **모바일**: React Native (Expo) — iOS & Android, 네이티브 위젯(Android Kotlin + Jetpack Glance, iOS Swift + WidgetKit)
- **웹**: Next.js (App Router)
- **MCP 서버**: TypeScript MCP SDK · Remote MCP Server(Streamable HTTP + OAuth/API Key)
- **백엔드**: Supabase (PostgreSQL + Auth + RLS + Edge Functions)
- **품질**: Zod · Vitest · ESLint / Prettier

## 아키텍처 (목표 저장소 구조)

```text
blueprint/
├── apps/
│   ├── mobile/          # React Native (Expo) — iOS & Android
│   │   └── targets/     # 네이티브 위젯 (android-widget, ios-widget)
│   ├── web/             # Next.js (App Router)
│   └── mcp-server/      # Remote MCP Server (Streamable HTTP)
├── packages/
│   ├── shared-types/    # 도메인 타입 · Zod 스키마 (웹/앱/MCP 공유)
│   ├── core/            # Goal Graph↔View 매핑, 9×9/3×3 매핑, 달성률 계산, 리마인드 규칙 (순수 로직)
│   └── client/          # 웹·앱 공용: 디자인 토큰, 화면 문구·단계 흐름, Supabase 계정 데이터 접근
├── docs/
│   ├── 2027-mandalart-prd.md
│   ├── requirements.md
│   ├── screen-spec.md
│   ├── ideas-backlog.md
│   ├── assets/          # 브랜드 자산 (blueprint-logo-mark.png · blueprint-mascot.png)
│   └── mockups/         # 전체 화면 시안 보드 (index.html)
├── supabase/            # PostgreSQL + Auth + RLS + Edge Functions
├── CLAUDE.md            # AI 에이전트 작업 규칙
├── STATUS.md            # Pickle ↔ Claude Code 맥락 공유 보드
└── CHANGELOG.md         # 변경 이력
```

**데이터 흐름**: `대화(AI/MCP) → Goal Graph(goal_nodes · goal_relations) → View(board_views) 렌더링 → 리마인드 · 위젯 · 인쇄/내보내기`

## 빠른 시작 (Windows 11 + Claude Code)

1. **준비물**: VS Code(Claude Code 확장) · Git · Node.js LTS · pnpm
2. **저장소 클론** (PowerShell):
   ```powershell
   git clone https://github.com/2hs-developer/blueprint.git
   cd blueprint
   ```
3. **Claude Code로 폴더 열기** — `CLAUDE.md`와 `STATUS.md`를 자동으로 읽어 작업 맥락을 파악합니다.
4. **이슈 하나만 짧게 지시** — 예:
   ```text
   이슈 #1 해 줘
   ```
   Claude Code가 `gh issue view 1`로 이슈를 읽고, PRD · 작업 규칙에 따라 구현 · 검증 · 보고까지 진행합니다.
5. 이슈 목록은 `gh issue list`, 상세는 `gh issue view <N>`으로 확인합니다.

## 로컬 실행 · 검증

저장소 폴더에서 실행합니다(Node.js 24 이상 · pnpm 12).

```powershell
pnpm install
```

```powershell
pnpm check
```

`pnpm check`는 전체 패키지의 타입 검사 · 단위 테스트 · 빌드를 한 번에 돌립니다(`turbo run typecheck test build`).

| 명령 | 하는 일 |
| --- | --- |
| `pnpm typecheck` / `pnpm test` / `pnpm build` / `pnpm lint` | 전체 패키지에 각각 실행 |
| `pnpm format` | Prettier로 코드 정리 |
| `pnpm --filter @blueprint/supabase test` | 데이터베이스 구조 · 접근 권한 · 쓰기 함수 검증 (Docker 불필요, [`supabase/README.md`](supabase/README.md)) |
| `pnpm --filter @blueprint/web dev` | 웹 개발 서버 (http://localhost:3000) — 둘러보기 · 로그인 · 회원가입 · 설정 |
| `pnpm --filter @blueprint/mcp-server build` 후 `pnpm --filter @blueprint/mcp-server start` | AI 연결 서버 (http://localhost:8787/health, 사용법은 [`apps/mcp-server/README.md`](apps/mcp-server/README.md)) |
| `pnpm --filter @blueprint/mobile start` | Expo 개발 서버 (휴대폰의 Expo Go 앱으로 QR을 찍어 확인, PC와 같은 Wi-Fi) |
| `pnpm --filter @blueprint/mobile web` | 모바일 앱을 PC 브라우저에서 미리보기 |

비밀값은 `.env.example`을 복사한 `.env`에만 두며, `.env`는 커밋되지 않습니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) | AI 에이전트 작업 규칙 — 확정 스택, Goal Graph ↔ View 원칙, 품질 기준, 최소 프롬프트 워크플로, Context Sync |
| [`STATUS.md`](STATUS.md) | Pickle ↔ Claude Code 공유 현황 보드 — 현재 상태, 확정 결정, 다음 할 일, 핸드오프 로그 |
| [`docs/2027-mandalart-prd.md`](docs/2027-mandalart-prd.md) | 제품 · 데이터 모델 · MCP 도구 · 리마인드 · 인쇄/내보내기 · 수익화 · 로드맵 단일 진실 소스(PRD) |
| [`docs/requirements.md`](docs/requirements.md) | 사용자 관점 요구사항 명세서 v0.4(Phase 1 구현 기준) — 리뷰 불만 추적표, Must/Should/Later 요구사항 33건과 수용 기준, NFR, Open Decisions **OD-01~OD-11** |
| [`docs/owner-intent.md`](docs/owner-intent.md) | 사용자 의도 · "누가 무엇을 정하는가" 판단 기준 · 결정 기록 — AI 에이전트가 같은 판단을 다시 묻지 않기 위한 문서 |
| [`docs/screen-spec.md`](docs/screen-spec.md) | 화면 설계서 v0.3 — Core UX 원칙(한 화면에 할 일 하나), **동적 점진 공개 확정 패턴**, IA · 화면 흐름도, 화면별 명세(인증 S-07G·S-07L·S-07S · 프로필 S-08 · S-01~S-06 · 결제·계정 S-09·S-09P·S-10·S-11 · 위젯 W-01~W-04), 브랜드 자산·카피 원칙, 프로토타입 v3 갭 표 |
| [`docs/mockups/index.html`](docs/mockups/index.html) | **전체 화면 Figma식 시안 보드 v0.3** — 23개 아트보드(5개 섹션: 온보딩·인증 4 · 핵심 계획 6 · 결제·계정 5 · 위젯 4 · 브랜드·심볼 적용 ver 4), 단일 HTML 파일, 통일 버튼 규격(44px), `S-08`·`S-07S`·`S-10`·`S-11` 한 화면 동적 점진 공개(실제 진행 + 미리보기 1·2·3), 라이트/다크(폰 시안만), 섹션 필터, 한 장 보기, 아트보드별 명세 드로어. `B-01`~`B-04`는 로고마크·마스코트를 적용한 심볼 적용 비교 시안. S-02의 A·C는 **1차 후보(미확정)**, B는 제외 |
| [`docs/assets/`](docs/assets) | 브랜드 자산 원본 — `blueprint-logo-mark.png`(로고마크 1번, 1024px) · `blueprint-mascot.png`(종이 마스코트 3번, 1024px). 시안 보드에는 320px WebP 인라인 data URI로 임베드 |
| [`docs/ideas-backlog.md`](docs/ideas-backlog.md) | View · 인쇄 · MCP 코칭 · 비즈니스 확장(6) · 수익화 모델(5) 아이디어를 단계별로 보관하는 백로그 |
| [`CHANGELOG.md`](CHANGELOG.md) | 프로젝트 초기(2027 만다라트 PRD)부터 현재 Blueprint까지의 변경 이력 |

## 변경 이력 (Changelog)

Blueprint는 **2027 만다라트 기획서**에서 출발해 **AI 계획 OS**로 진화했습니다. 최근 흐름 요약:

- **2026-12-23 · 프로젝트 시작** — 2027 만다라트 PRD와 초기 `README.md` 작성 (`6f25b43`)
- **2026-12-23 · 작업 규칙 & 이슈 세팅** — `CLAUDE.md` 추가, Phase 1–2 GitHub 이슈 #1~#5 생성 (`8665ef4`)
- **2026-12-23 · 맥락 동기화** — `STATUS.md` 도입, Context Sync · 교차 검토 규칙 추가 (`f7ec9c3`)
- **2026-12-23 · AI 계획 OS 확장** — Goal Graph ↔ View 분리, 인쇄용 PDF/PNG · QR, 하이브리드 수익화 기반, `docs/ideas-backlog.md`, Issue #6 (`8e5841a`)
- **2026-12-23 · 저장소 이름 변경 & 디자인 시스템 확정** — `mandalart-2027` → `blueprint`, 뉴트럴 화이트/차콜 + Blueprint Cobalt, System/Light/Dark (`65ce546`, `d64b4a5`)
- **2026-12-23 · 문서 체계 정리** — `README.md` 전면 재작성, `CHANGELOG.md` 도입 (`2ccc56f`, `9c7543d`)
- **2026-12-23 · 라이브 UI 프로토타입 공개 링크 & 저장소 공개 상태 반영** — `README.md`에 프로토타입 링크 추가, `STATUS.md`를 공개(Public) 기준으로 갱신 (`b14c9fa`)
- **2026-12-23 · 요구사항 명세서·화면 설계서 v0.1** — `docs/requirements.md`(리뷰 불만→REQ 추적, 수용 기준) · `docs/screen-spec.md`(S-01~S-07·W-01, IA·흐름도, 프로토타입 v3 갭 표), 입력 UX는 B 제외·A/C 1차 후보로 기록 (`5c8cfce`)
- **2026-12-23 · 전체 화면 시안 보드 v0.1** — `docs/mockups/index.html` Figma식 아트보드 보드(9개: S-07·S-01·S-02A·S-02C·S-03·S-04·S-05·S-06·W-01, 뉴트럴 캔버스 + Blueprint Cobalt, Light/Dark, 필터·한 장 보기·명세 드로어, 외부 리소스 0) (`ff16fe4`, `f2c6698`)
- **2026-12-23 · 시안 보드 v0.2 전면 확장** — 19개 아트보드·4개 섹션(온보딩·인증 / 핵심 계획 / 결제·계정 / 위젯), 마케팅 카피·통일 버튼 규격·위젯 4종, `OD-10` 추가, 라이트/다크를 폰 시안 화면에만 적용, README에 라이브 시안 보드 링크 추가 (`f3985da`)
- **2026-12-23 · 시안 보드 v0.3 브랜드 자산 & 심볼 적용 시안** — 로고마크(1번)·종이 마스코트(3번)를 `docs/assets/`에 저장, “AI와 함께” → **“Blueprint와 함께”** 카피 전환(README·화면 설계서·요구사항·시안), `05 브랜드·심볼 적용 ver`(`B-01` 키트 · `B-02` 로그인 · `B-03` 온보딩 1/3 · `B-04` 빈 상태·리마인드) 추가로 **23개 아트보드 / 5개 섹션**, 시안 보드 v0.3 (이 커밋)
- **2026-12-23 · 시안 보드 v0.2.1 동적 점진 공개 UX** — `S-08` Hero(1/3 직업·역할 → 2/3 계획 스타일 → 3/3 돌아보는 주기 → `Blueprint 시작하기`, 요약 칩 접힘·탭 수정), `S-07S`(이메일 → 이름 → 약관·가입 CTA), `S-10`(해지 방법 선택 시 사유·환불 기준 펼침), `S-11`(확인 체크 시 `탈퇴하기` 비활성→활성), 실제 인터랙션 + 하단 `미리보기 1·2·3`, `screen-spec` §4 확정 패턴 반영 (이 커밋)

**[전체 변경 이력 보기 (CHANGELOG.md)](CHANGELOG.md)**
