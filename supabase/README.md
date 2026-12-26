# supabase/ — 데이터베이스 구조 · 접근 권한 · 쓰기 함수

| 파일 | 내용 |
| --- | --- |
| `migrations/20261223000000_init_schema.sql` | 표 12개, 제약·인덱스, `updated_at` 트리거, RLS 정책, 권한 |
| `migrations/20261223000100_write_functions.sql` | 쓰기 함수 5개(`create_board` · `upsert_cell` · `update_progress` · `delete_cell` · `duplicate_board`) |
| `seed.sql` | **로컬 전용** 예시 데이터: 73칸을 모두 채운 보드 1개 + 일부만 채운 보드 1개 |
| `migrations/20261224000000_goal_period.sql` | 목표의 기간(`period`)을 저장하는 함수 `set_goal_period` (이슈 #4) |
| `migrations/20261224000100_ai_draft_quota.sql` | AI 초안 요청 기록 표 `ai_draft_requests`와 하루 횟수 제한 함수 `ai_claim_draft` (이슈 #8) |
| `migrations/20261226000100_habits.sql` | 습관·루틴(이슈 #10): 반복 규칙 표 `goal_repeat_rules`, 날짜별 체크 표 `habit_checks`, 함수 `set_goal_repeat` · `set_habit_check`. 습관 목표의 진행률은 체크로 계산해 저장하고 `update_progress`로는 바꿀 수 없다 |
| `functions/generate-board-draft/` | AI 보드 초안 Edge Function. 로직은 `functions/_shared/`(프롬프트 · 응답 검증 · 제공자 어댑터 · 요청 처리)에 있고 `tests/draft.test.ts`가 검증한다 |
| `tests/` | 내장 PostgreSQL(PGlite)로 마이그레이션·시드·RLS·쓰기 함수를 검증하는 테스트 |

## 검증

Docker 없이 돌아간다. 저장소 폴더에서:

```powershell
pnpm --filter @blueprint/supabase test
```

테스트는 매번 새 PostgreSQL을 메모리에 띄워 마이그레이션과 시드를 적용한다(`supabase db reset`과 같은 순서).
Supabase가 기본 제공하는 것(`auth.users`, `auth.uid()`, `anon`·`authenticated`·`service_role` 역할)은 `tests/supabase-stub.sql`이 흉내 낸다.
실제 Supabase 프로젝트에 적용해 확인하는 것은 아직 하지 않았다(프로젝트를 만든 뒤 진행).

Docker Desktop과 Supabase CLI가 있으면 로컬 Supabase로도 확인할 수 있다.

```powershell
supabase start
```

```powershell
supabase db reset
```

## 쓰기 규칙

- 목표는 **함수로만** 쓴다. `goal_nodes` · `cells` · `progress_logs`는 본인도 읽기만 할 수 있다.
- 함수 하나가 한 트랜잭션에서 `goal_nodes` 쓰기 → 상위 목표 진행률 재계산(PRD §4.4) → `cells` 동기화 → `progress_logs` 기록을 처리한다.
- 진행률 규칙은 `packages/core/src/progress/rules.ts`와 같아야 한다. 한쪽을 바꾸면 다른 쪽도 바꾼다(`tests/schema.test.ts`가 두 결과를 비교한다).
- 만다라트에서 목표가 놓인 칸은 `cells.position_index`에 있다. 화면은 `placementsFromCells(cells)`로 배치를 만들어 `projectMandalart`에 넘긴다.
- 오류 메시지는 `코드: 설명` 꼴이다(예: `derived_progress_locked: ...`). 호출하는 쪽은 코드로 분기한다.

| 함수 | 하는 일 |
| --- | --- |
| `create_board(p_title, p_year, p_core_goal, p_sub_goals)` | 보드 + 기본 만다라트 View + 핵심 목표, 선택으로 세부 목표(최대 8)와 실행 계획(각 최대 8) |
| `upsert_cell(p_board_id, p_fields, p_cell_id \| p_level, p_parent_id, p_position_index)` | 칸 하나를 만들거나 고친다(`title` · `memo` · `target_date` · `color`) |
| `update_progress(p_cell_id, p_progress_pct, p_status, p_note, p_source)` | 하위 목표가 없는 목표의 진행률·상태 직접 입력 |
| `delete_cell(p_cell_id)` | 칸을 비운다(그 아래 목표도 함께 삭제). 핵심 목표는 지울 수 없다 |
| `duplicate_board(p_board_id, p_title, p_year, p_reset_progress)` | 목표·관계·View·칸을 새 보드로 복사. 진행 기록은 복사하지 않는다 |

구현은 비공개 스키마 `app`에 있고(`app.create_board(p_user_id, ...)` 등), `public`의 함수는 로그인한 사용자(`auth.uid()`)로 그것을 부른다. MCP 서버(#3)는 토큰 주인의 `user_id`로 `app.*`를 쓴다.

## 접근 권한 표

로그인하지 않은 방문자(`anon`)는 어떤 표도 읽지 못하고 어떤 함수도 부르지 못한다. 아래는 로그인한 사용자 기준이다. "본인"은 `user_id = auth.uid()`(또는 본인 보드에 속한 행)이다.

| 표 | 읽기 | 추가 | 수정 | 삭제 | 다른 사용자의 행 |
| --- | --- | --- | --- | --- | --- |
| `boards` | 본인 | 함수로만 | 본인(제목·연도·기간·색·보관) | 본인 | 접근 불가 |
| `goal_nodes` | 본인 | 함수로만 | 함수로만 | 함수로만 | 접근 불가 |
| `cells` | 본인 보드 | 함수로만 | 함수로만 | 함수로만 | 접근 불가 |
| `progress_logs` | 본인 목표 | 함수로만 | 불가 | 불가(목표 삭제 시 함께 삭제) | 접근 불가 |
| `goal_relations` | 본인 | 본인 | 본인(관계 종류) | 본인 | 접근 불가 |
| `board_views` | 본인 | 본인 | 본인(제목·기본 여부·설정) | 본인 | 접근 불가 |
| `profiles` | 본인 | 본인 | 본인 | 불가(계정 삭제 시 함께 삭제) | 접근 불가 |
| `reminders` | 본인 | 본인 | 본인(내용·시각·상태) | 본인 | 접근 불가 |
| `mcp_tokens` | 본인 | 본인 | 본인(이름만) | 본인 | 접근 불가 |
| `entitlements` | 본인 | 서버만 | 서버만 | 서버만 | 접근 불가 |
| `print_exports` | 본인 | 서버만 | 서버만 | 서버만 | 접근 불가 |
| `share_tokens` | 본인 | 서버만 | 서버만 | 서버만 | 접근 불가 |

자식 표의 `user_id`·`board_id`는 복합 외래 키로 묶여 있어, 본인 `user_id`를 적고 남의 보드에 행을 붙이는 것도 막힌다.


## AI 초안 함수 배포 (이슈 #8)

운영 Supabase에 올리는 명령이다. 2026-12-24에 한 번 실행해 배포돼 있다(코드를 고치면 다시 실행). `supabase` 폴더에서 실행한다.

```powershell
pnpm --filter @blueprint/shared-types build
```

```powershell
pnpm exec supabase db push --linked
```

```powershell
pnpm exec supabase secrets set --env-file ../.env.functions
```

```powershell
pnpm exec supabase functions deploy generate-board-draft
```

- `.env.functions`는 `LLM_PROVIDER` · `LLM_API_KEY`(· 선택 `LLM_MODEL` · `AI_DRAFT_DAILY_LIMIT`)만 담은 파일이다. 커밋되지 않는다(`.env*` 무시).
- 다른 제공자로 바꾸려면 `functions/_shared/<이름>.ts` 어댑터를 추가하고 `providers.ts`에 한 줄을 더한 뒤 `LLM_PROVIDER`를 바꾼다.
- 함수가 배포되지 않은 동안에도 앱은 동작한다: 새 계획은 빈 보드로 시작한다.
- 공용 타입은 `functions/generate-board-draft/deno.json`이 `packages/shared-types/dist`에서 가져온다. 그래서 배포 전에 `shared-types`를 빌드해야 하고, 이 설정 파일은 함수 폴더 안에 있어야 한다.