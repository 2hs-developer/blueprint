# Changelog

Blueprint의 주요 변경 사항을 최신순으로 기록합니다.
형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를 따르며, 버전 번호는 첫 공개 배포(Phase 1 MVP) 시점부터 붙입니다.
현재는 기획·문서 단계이므로 모든 변경 사항을 `[Unreleased]` 아래에 기록합니다.

## [Unreleased]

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
