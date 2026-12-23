# STATUS.md — 2027 AI-Native 만다라트 공유 현황

> Pickle과 Claude Code가 서로 맥락을 맞추는 **단일 공유 보드**.
> 작업 시작 시 이 파일을 먼저 읽고, 작업 완료·방향 변경·막힘 발생 시 짧고 사실 위주로 갱신해 커밋·푸시한다.
> 제품·데이터 모델·MCP 명세의 단일 진실 소스는 [`docs/2027-mandalart-prd.md`](docs/2027-mandalart-prd.md), 작업 규칙은 [`CLAUDE.md`](CLAUDE.md)다.

_최종 갱신: 2026-12-23 (Pickle)_

## 현재 상태
- 단계: **기획·저장소 초기 세팅 완료**. Phase 1 구현은 아직 시작 전(Issue #1 착수 대기).
- 저장소: `2hs-developer/mandalart-2027` (비공개/Private), 기본 브랜치 `main`.
- 준비된 것:
  - `docs/2027-mandalart-prd.md` — PRD(아키텍처·데이터 모델·MCP 도구 7종·로드맵)
  - `README.md` — 프로젝트 소개 + Claude Code 시작 프롬프트
  - `CLAUDE.md` — Claude Code 작업 규칙(확정 스택·품질 기준·최소 프롬프트 워크플로·Context Sync)
  - GitHub Issues #1~#5 — 모두 OPEN, 체크리스트 전부 미완료
- 사용자 환경: **Windows 11**, GitHub·개발 도구가 처음이라 단계별 안내 필요. 한국어로 짧게 지시하는 스타일.
- 열린 이슈: #1 모노레포 초기 세팅 · #2 Supabase 스키마·RLS · #3 Remote MCP 서버 · #4 웹/앱 핵심 UI · #5 네이티브 위젯·맥락형 리마인드

## 확정된 결정 사항
- **모노레포**: pnpm workspaces + Turborepo, 전 계층 TypeScript(`strict`). `apps/mobile`, `apps/web`, `apps/mcp-server`, `packages/shared-types`, `packages/core`, `supabase/`.
- **모바일 앱**: React Native (Expo) — iOS & Android. (웹뷰/PWA 아님, 위젯은 네이티브 코드로 붙임)
- **웹**: Next.js (App Router).
- **MCP**: TypeScript MCP SDK 기반 Remote MCP Server(Streamable HTTP, `apps/mcp-server`), 도구 7종 — `list_boards`, `get_board`, `create_board`, `upsert_cell`, `update_progress`, `get_stale_or_focus_goals`, `create_contextual_reminder`.
- **백엔드**: Supabase (PostgreSQL + Auth + RLS + Edge Functions). 테이블 `boards`, `cells`, `progress_logs`, `reminders`, `mcp_tokens`. 모든 테이블 RLS 적용, `mcp_tokens`는 해시만 저장.
- **위젯**: Android Kotlin + Jetpack Glance(홈 화면), iOS Swift + WidgetKit(홈 화면 + 잠금 화면).
- **만다라트 규격**: 9×9, 73칸(핵심 1 + 세부 8 + 실행 64) 기준 달성률(%), 메모·기간 관리, 다중 보드(연도별 아카이브).
- **원칙**: 완성도 최우선. 최소 프롬프트 워크플로 — 사용자는 `이슈 #N 해 줘`처럼 짧게 지시, 에이전트는 합리적 기본값으로 진행하고 짧은 한국어로 보고. 비용·권한·되돌리기 어려운 결정만 질문.

## 다음 할 일
1. 사용자 Windows 11 개발 환경 세팅: **VS Code**(Claude Code 확장), **Git**, **Node.js LTS**, **pnpm**.
2. 저장소 클론 후 Claude Code로 `mandalart-2027` 폴더 열기(`CLAUDE.md`·`STATUS.md` 자동 인식).
3. **Issue #1** 착수: `이슈 #1 해 줘` → pnpm + Turborepo 모노레포 뼈대, `packages/shared-types`·`packages/core` 구현·단위 테스트.

## 미해결 / 확인 필요
- Issue #1을 막는 항목 없음.
- Windows 11에서는 iOS 위젯 로컬 빌드가 불가 → Phase 2(#5)에서 **EAS Build(클라우드 빌드)** 또는 Mac 환경이 필요한지 확인 필요.
- Issue #1 착수는 사용자가 PC 개발 환경 세팅을 마치는지에 달려 있음(아직 클론 전).

## 최근 핸드오프 로그
| 날짜 | 작성자 | 내용 | 관련 커밋·이슈 |
| --- | --- | --- | --- |
| 2026-12-23 | Pickle | `STATUS.md` 신규 추가, `CLAUDE.md`에 Context Sync 규칙 추가 | 이 커밋 |
| 2026-12-23 | Pickle | `CLAUDE.md` 추가(작업 규칙·확정 스택·로드맵), GitHub Issues #1~#5 생성 | `8665ef4` · #1~#5 |
| 2026-12-23 | Pickle | 2027 만다라트 PRD·README 초기 문서 작성, 비공개 저장소 `mandalart-2027`에 업로드 | `6f25b43` |
