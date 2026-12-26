# supabase/ — 데이터베이스 구조 · 접근 권한 · 쓰기 함수

| 파일 | 내용 |
| --- | --- |
| `migrations/20261223000000_init_schema.sql` | 표 12개, 제약·인덱스, `updated_at` 트리거, RLS 정책, 권한 |
| `migrations/20261223000100_write_functions.sql` | 쓰기 함수 5개(`create_board` · `upsert_cell` · `update_progress` · `delete_cell` · `duplicate_board`) |
| `seed.sql` | **로컬 전용** 예시 데이터: 73칸을 모두 채운 보드 1개 + 일부만 채운 보드 1개 |
| `migrations/20261224000000_goal_period.sql` | 목표의 기간(`period`)을 저장하는 함수 `set_goal_period` (이슈 #4) |
| `migrations/20261224000100_ai_draft_quota.sql` | AI 초안 요청 기록 표 `ai_draft_requests`와 하루 횟수 제한 함수 `ai_claim_draft` (이슈 #8) |
| `migrations/20261226000300_limits_and_hardening.sql` | 계정당 저장 한도(보드 50개 · 대기 리마인드 100개 · 보드당 View 20개 · 목표 연결 200개), AI 초안 전체 하루 한도, `mcp_issue_token` 제거 |
| `migrations/20261226000000_account_deletion.sql` | 회원탈퇴용 함수 `account_delete_data` · `account_export_paths` — 서버(service role)만 호출 (이슈 #12) |
| `functions/delete-account/` | 회원탈퇴 Edge Function. 로직은 `functions/_shared/account.ts`에 있고 `tests/account-deletion.test.ts`가 검증한다 |
| `migrations/20261226000100_habits.sql` | 습관·루틴(이슈 #10): 반복 규칙 표 `goal_repeat_rules`, 날짜별 체크 표 `habit_checks`, 함수 `set_goal_repeat` · `set_habit_check`. 습관 목표의 진행률은 체크로 계산해 저장하고 `update_progress`로는 바꿀 수 없다 |
| `migrations/20261226000400_integration.sql` | 통합 보완: 되돌리기 표시(`progress_logs.is_undo`), 진행률 변경 한도(계정당 1시간 600건), 습관 보호 규칙(아직 오지 않은 날 체크 불가 · 기간 최대 5년 · 보드 기간을 바꾸면 다시 계산), 보드 복사 시 반복 규칙 복사, 회원탈퇴에 습관 표 포함, 홈 화면용 읽기 함수 `goal_last_progress_logs` |
| `migrations/20261226000500_plan_formats.sql` | 계획표 세 가지(D-48): `board_views.view_type`에 `task_list` 추가, 기본 보기를 바꾸는 `set_default_view`, `create_board`에 선택 입력 `p_view_type` 추가. `board_views`만 쓰고 목표 · 칸 · 기록은 건드리지 않는다 |
| `migrations/20261226000700_apply_once.sql` | 응답이 사라져 다시 보낸 쓰기를 한 번만 적용한다(이슈 #9): 비공개 표 `app.applied_changes`, `update_progress` · `set_habit_check` · `create_board`에 선택 입력 `p_change_id`, `update_progress`에 `p_expected_pct` |
| `migrations/20261226000800_board_repeats.sql` | 초안으로 만든 계획의 반복(이슈 #10, D-50): `create_board`에 선택 입력 `p_repeats` · `p_repeats_from`. 보드와 반복 규칙을 한 트랜잭션으로 저장한다 |
| `migrations/20261226000900_shared_limits.sql` | 공통 한도: 진행 기록 한도를 기록을 쓰는 모든 함수에 적용, AI 초안 전체 횟수를 개인정보 없는 시간별 숫자(`app.ai_draft_totals`)로 집계, MCP · REST 요청과 칸 수정 횟수를 사용자별로 집계(`app.mcp_usage`), 토큰 10개 한도를 한 번에 하나씩 확인 |
| `migrations/20261226001000_plan_starts.sql` | 시작 전 보관함 `plan_starts`(한 사람에 한 줄, 7일), 동의 기록 `agree_to_terms`, AI로 만들기의 앞뒤 `plan_make_begin` · `plan_make_end`(서버만) |
| `migrations/20261226001100_start_plan.sql` | 계획 시작 `start_plan`, 할 일 시작 · 그만하기 `update_item`, 하는 중/나중에(`stage`) · 때(`time_of_day`), 시작 전날 체크, 새 계획의 진행률(할 일 평균). 약속은 `docs/design/flows/1-start-build.md` |
| `migrations/20261226001200_areas_below.sql` | 아홉 칸 아래의 영역: `start_plan`이 영역을 16개까지 받는다(아홉 번째부터는 칸 없는 목표), 직접 적은 영역 표시 `by_hand`, 할 일 번호로 진행률을 바꾸는 `update_item_progress` |
| `migrations/20261226001300_current_terms.sql` | 지금 약관의 판은 `app.current_terms_version()` 한 곳에 둔다(`packages/shared-types`의 `TERMS_VERSION`과 같아야 하고 테스트가 비교한다). 그 판에 동의한 기록이 없으면 `plan_make_begin`과 `start_plan`이 `no_consent`로 거절한다. `create_board`와 이미 있는 계획은 그대로 |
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
| `create_board(p_title, p_year, p_core_goal, p_sub_goals, p_view_type, p_change_id, p_repeats, p_repeats_from)` | 보드 + 만다라트 View + 핵심 목표, 선택으로 세부 목표(최대 8)와 실행 계획(각 최대 8). `p_view_type`(`mandalart` · `task_list` · `mindmap`)을 주면 그 보기를 기본으로 저장하고, 생략하면 만다라트다. MCP의 `create_board`에는 이 입력이 없다. `p_repeats`(`[{ "sub": 0, "action": 2, "rule": {"kind": "daily"} }]`, 순서는 0부터)는 만들 실행 목표의 반복 규칙이고 `p_repeats_from`은 시작하는 날(사용자의 현지 날짜)이다. 규칙 하나라도 거부되면 보드도 만들지 않는다(`invalid_repeats` · `invalid_repeat` · `invalid_date` · `habit_span_too_long`) |
| `set_default_view(p_board_id, p_view_type)` | 보드의 기본 보기를 바꾸고 그 `board_views` 행을 돌려준다. 해당 종류의 행이 없으면 만들고 있으면 다시 쓴다. 여러 번 불러도 결과가 같고, 보관한 보드도 바꿀 수 있다. 화면이 없는 종류는 `unsupported_view`, View 20개를 넘으면 `too_many_views`로 거부한다 |
| `upsert_cell(p_board_id, p_fields, p_cell_id \| p_level, p_parent_id, p_position_index)` | 칸 하나를 만들거나 고친다(`title` · `memo` · `target_date` · `color`) |
| `update_progress(p_cell_id, p_progress_pct, p_status, p_note, p_source, p_is_undo, p_change_id, p_expected_pct)` | 하위 목표가 없는 목표의 진행률·상태 직접 입력. `p_is_undo`(기본 `false`)를 `true`로 주면 기록에 "되돌리기"로 표시된다. 습관 목표는 거부한다(`habit_progress_locked`). `p_expected_pct`를 주면 지금 진행률이 그 값일 때만 저장하고, 다르면 `progress_conflict`로 거부한다 |
| `delete_cell(p_cell_id)` | 칸을 비운다(그 아래 목표도 함께 삭제). 핵심 목표는 지울 수 없다 |
| `duplicate_board(p_board_id, p_title, p_year, p_reset_progress)` | 목표·관계·View·칸을 새 보드로 복사. 진행 기록은 복사하지 않는다. 습관은 복사한 날 적용 중인 반복 규칙 하나만 복사하고(시작일은 복사한 날과 새 계획의 첫날 중 늦은 쪽, 서버 UTC 날짜 기준), 체크는 복사하지 않으므로 0%에서 시작한다 |
| `set_goal_repeat(p_goal_id, p_rule, p_effective_from, p_source)` | 목표를 습관으로 만들거나(반복 규칙) 해제한다. 규칙 시작일부터 계획 끝까지가 5년을 넘으면 거부한다(`habit_span_too_long`) |
| `set_habit_check(p_goal_id, p_date, p_checked, p_source, p_change_id)` | 습관의 하루를 체크하거나 해제한다. 지구 어디에서도 아직 시작하지 않은 날(UTC+14 기준 오늘보다 뒤)은 체크할 수 없다(`invalid_date`) |
| `start_plan(p_plan, p_change_id)` | 고른 것까지 계획 전체를 한 번에 만든다. 같은 번호로 다시 부르면 이미 만든 계획을 돌려준다. 시작 전 보관함의 줄을 지운다. 지금 약관에 동의한 기록이 없으면 `no_consent` |
| `update_item(p_goal_id, p_fields)` | 실행 목표를 시작(`doing`)하거나 그만한다(`later`). 때(`time_of_day`)도 고친다. 한 날과 반복은 지우지 않는다 |
| `agree_to_terms(p_version)` | 필수 약관에 동의한 때를 서버 시각으로 남긴다. 프로필이 없으면 기본값으로 만든다. 지금 판이 아니면 `invalid_version` |
| `goal_last_progress_logs(p_board_id, p_before)` | 읽기 전용. 목표마다 `p_before` 이전의 마지막 변화 기록 한 줄(되돌리기 · 메모만 남긴 기록 · 체크 해제는 제외). 호출한 사람의 권한(RLS)으로 실행된다 |

**한도와 보호 규칙** (`20261226000400`)

- 진행 기록은 계정당 **1시간에 600건**까지 쌓인다. 넘으면 `update_progress`와 습관 체크가 `too_many_progress_updates`로 거부된다(앱 · MCP 공통). 화면과 MCP 서버는 이 코드를 한국어 안내로 바꿔 보여 준다.
- 이 한도는 `progress_logs`의 트리거가 센다(`20261226000900`). 반복 설정이나 체크 해제처럼 기록이 남는 모든 쓰기에 같게 적용된다. 진행률이 바뀌지 않는 반복 설정은 기록을 남기지 않으므로 반복 64개짜리 새 계획은 한도를 쓰지 않는다.
- AI 연결(MCP · REST)은 사용자당 **1분 120회 · 1시간 2,000회** 요청(토큰을 모두 합쳐서, 묶음 요청은 안에 든 수만큼)과 **1시간 600칸** 수정까지다. 넘으면 429와 `Retry-After`로 답한다. MCP 도구 안에서 난 한도 오류는 도구 오류로 전달된다.
- AI 초안 전체 하루 한도는 계정을 지워도 줄지 않는다. 지운 계정에 대해서는 아무것도 남기지 않으므로, 다시 가입하면 개인 한도는 새로 시작하고 전체 한도만 적용된다.
- 보드의 연도나 기간(`year` · `period_start` · `period_end`)을 바꾸면 그 보드의 습관 진행률을 다시 계산한다. 바꾼 결과 습관 기간이 5년을 넘게 되면 보드 수정 자체가 `habit_span_too_long`으로 거부된다.
- MCP 도구 7개의 이름과 입력은 그대로다. `mcp_update_progress`는 되돌리기 표시를 쓰지 않는다.
- `seed.sql`은 2027년 1월 날짜의 예시 체크를 넣기 위해 "아직 오지 않은 날" 검사를 잠깐 끈다. 로컬 전용이다.

### 한 번만 적용 (`20261226000700`)

`p_change_id`(uuid)를 주면 같은 사용자의 같은 id는 한 번만 적용된다. 응답을 받지 못했으면 **같은 id로 같은 요청을 그대로** 다시 보낸다.

- **반복하면** 아무것도 쓰지 않고 처음 결과를 돌려준다. `create_board`는 처음 만든 보드의 id(그 뒤에 지웠어도 같은 id), 나머지는 지금 행에 처음 결과의 진행률 · 상태 · 시각을 넣은 것이다. 그사이 목표를 지웠으면 `cell_not_found` · `goal_not_found`다.
- **같은 id로 다른 요청**을 보내면 `change_id_reused`로 거부한다. `p_expected_pct`는 요청 내용이 아니라 조건이라서, `p_repeats_from`은 자정을 넘겨 다시 보낼 수 있어서 비교하지 않는다. `progress_conflict`로 거부된 변경은 다시 읽고 같은 id로 보내면 된다.
- 거부된 쓰기는 기록을 남기지 않는다. 기록은 쓰기와 같은 트랜잭션에 들어간다.
- **기간**: 적어도 30일. 예약 작업 없이, 새 기록이 생길 때마다 30일이 지난 기록을 20개까지(누구 것이든) 지운다. 30일이 지나 다시 보내면 새 요청으로 처리될 수 있다.
- 기록에는 요청의 해시와 결과 값만 있고 제목 · 메모는 없다. 표는 비공개 스키마에 있어 어떤 API 역할도 읽지 못하고, id는 사용자별로 따로 센다. 계정당 1시간 600건을 넘으면 `too_many_progress_updates`다.
- 새 입력이 없는 호출은 전과 똑같이 동작하고 기록도 남기지 않는다. MCP 도구와 `mcp_*` 함수는 바뀌지 않았으므로 **AI가 같은 도구를 두 번 부르면 두 번 적용된다**.
- **배포 순서**: 마이그레이션을 먼저 올리고 그다음 웹 · 앱을 배포한다. 새 웹 · 앱은 `p_change_id`와 `p_repeats`를 보내므로 마이그레이션(`000700` · `000800`)이 없으면 새 계획 만들기가 실패한다. 이미 배포된 웹과 MCP 서버는 마이그레이션 뒤에도 그대로 동작한다.

**동시 호출 확인(직접 해야 함).** 테스트용 PostgreSQL(PGlite)은 연결이 하나라 "동시에 온 두 호출"은 자동 테스트가 확인하지 못한다. 테스트 데이터만 있는 DB에 `psql` 창 두 개를 열고 확인한다. `<사용자>`는 테스트 계정의 id다.

```sql
-- 창 A
begin;
select set_config('request.jwt.claim.sub', '<사용자>', true);
select public.create_board('동시 확인', 2027, '핵심', p_change_id => '33333333-3333-4333-8333-333333333333');
-- 아직 commit 하지 않는다. 창 B에서 위 세 줄을 똑같이 실행하면 기다려야 한다.
commit;
-- 창 B가 풀리면서 A와 같은 id를 돌려준다. B도 commit 한 뒤 보드 수를 센다: 1이어야 한다.
select count(*) from public.boards where title = '동시 확인';
```

확인용 보드를 지우고 새 id로 한 번 더 하되, 이번에는 창 A에서 `commit` 대신 `rollback`을 한다. B가 보드를 만들어 역시 1이어야 한다. 끝나면 확인용 보드를 지운다.

구현은 비공개 스키마 `app`에 있고(`app.create_board(p_user_id, ...)` 등), `public`의 함수는 로그인한 사용자(`auth.uid()`)로 그것을 부른다. MCP 서버(#3)는 토큰 주인의 `user_id`로 `app.*`를 쓴다.

## 접근 권한 표

로그인하지 않은 방문자(`anon`)는 어떤 표도 읽지 못하고 어떤 함수도 부르지 못한다. 아래는 로그인한 사용자 기준이다. "본인"은 `user_id = auth.uid()`(또는 본인 보드에 속한 행)이다.

| 표 | 읽기 | 추가 | 수정 | 삭제 | 다른 사용자의 행 |
| --- | --- | --- | --- | --- | --- |
| `boards` | 본인 | 함수로만 | 본인(제목·연도·기간·색·보관) | 본인 | 접근 불가 |
| `goal_nodes` | 본인 | 함수로만 | 함수로만 | 함수로만 | 접근 불가 |
| `cells` | 본인 보드 | 함수로만 | 함수로만 | 함수로만 | 접근 불가 |
| `progress_logs` | 본인 목표 | 함수로만 | 불가 | 불가(목표 삭제 시 함께 삭제) | 접근 불가 |
| `goal_repeat_rules` | 본인 | 함수로만 | 함수로만 | 함수로만 | 접근 불가 |
| `habit_checks` | 본인 | 함수로만 | 불가 | 함수로만 | 접근 불가 |
| `plan_starts` | 본인(7일 안) | 서버만 | 본인(`draft` · `picks`만) | 본인 | 접근 불가 |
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

- `.env.functions`는 `LLM_PROVIDER` · `LLM_API_KEY`(· 선택 `LLM_MODEL` · `AI_DRAFT_DAILY_LIMIT` · `AI_DRAFT_GLOBAL_DAILY_LIMIT`)만 담은 파일이다. 커밋되지 않는다(`.env*` 무시).
- 다른 제공자로 바꾸려면 `functions/_shared/<이름>.ts` 어댑터를 추가하고 `providers.ts`에 한 줄을 더한 뒤 `LLM_PROVIDER`를 바꾼다.
- 함수가 배포되지 않은 동안에도 앱은 동작한다: 새 계획은 빈 보드로 시작한다.
- 공용 타입은 `functions/generate-board-draft/deno.json`이 `packages/shared-types/dist`에서 가져온다. 그래서 배포 전에 `shared-types`를 빌드해야 하고, 이 설정 파일은 함수 폴더 안에 있어야 한다.

## 비밀번호 재설정 메일 (이슈 #7)

웹의 `/auth/confirm`은 어느 기기에서 요청했든 링크를 열 수 있다. 링크에 든 값은 열자마자 주소창에서 지우고, 새 비밀번호를 보낼 때 한 번만 쓴다.

- **기본 메일 양식**: 앱에서 요청한 링크가 웹에서 열린다. 웹에서 요청한 링크는 요청한 그 브라우저에서만 열린다.
- **권장 양식**: 어디서 요청했든 어디서나 열리고, 메일 검사기가 링크를 먼저 열어도 쓸모없어지지 않는다. 대시보드 Authentication → Emails → Reset password의 링크를 아래로 바꾼다. **이 웹 버전을 배포한 뒤에** 바꾼다.

```html
<a href="{{ .SiteURL }}/auth/confirm?mode=recovery#token_hash={{ .TokenHash }}&type=recovery">비밀번호 다시 정하기</a>
```

Supabase 문서에 따르면 2026-06-03 이후 만든 무료 프로젝트는 기본 메일 서비스를 쓰는 동안 양식을 바꿀 수 없다. 직접 연결한 SMTP, Send Email hook, 유료 요금제 중 하나가 필요하다.

## 회원탈퇴 · 삭제 범위 (이슈 #12, REQ-33)

앱은 `delete-account` 함수를 로그인 토큰과 함께 `POST { "confirm": "delete-my-account" }`로 부른다(`packages/client`의 `deleteAccount(true)`). 지울 대상은 **토큰에서 읽은 사용자**뿐이고, 요청 본문에 적힌 사용자 id는 쓰지 않는다. 되돌릴 수 없다.

순서: ① 내보내기 파일 삭제 → ② DB 함수 `account_delete_data`가 아래 표의 행을 **한 트랜잭션**으로 삭제(중간에 실패하면 전부 되돌림) → ③ Auth 사용자 삭제.

카카오로 로그인하는 사람은 ②와 ③ 사이에 카카오 쪽 연결도 끊는다(이슈 #13). 비밀값 `KAKAO_ADMIN_KEY`가 있을 때만 하고, 실패하면 기록만 남기고 탈퇴는 끝낸다. 카카오 로그인을 켜기 전에 이 값을 등록하고 함수를 다시 배포한다: [`docs/social-login-setup.md`](../docs/social-login-setup.md).

| 표 / 대상 | 지워지는 것 | 방법 |
| --- | --- | --- |
| Storage `print-exports` 버킷 | 본인 내보내기 파일(`print_exports.storage_path`) | ① 함수가 Storage API로 삭제. 버킷 이름은 `PRINT_EXPORTS_BUCKET`으로 바꿀 수 있다 |
| `progress_logs` | 본인 목표의 진행 기록 전부 | ② 본인 `goal_nodes`에 속한 행 삭제 |
| `habit_checks` | 본인 습관의 날짜별 체크 전부 | ② `user_id` |
| `goal_repeat_rules` | 본인 습관의 반복 규칙 전부 | ② `user_id` |
| `reminders` | 본인 리마인드 전부 | ② `user_id` |
| `share_tokens` | 본인 공유 링크 전부(공유 주소가 즉시 끊김) | ② `user_id` |
| `print_exports` | 본인 내보내기 기록 전부 | ② `user_id` |
| `cells` | 본인 보드의 만다라트 칸 전부 | ② 본인 `boards`에 속한 행 삭제 |
| `goal_relations` | 본인 목표 사이의 관계 전부 | ② `user_id` |
| `board_views` | 본인 보드의 View 설정 전부 | ② `user_id` |
| `goal_nodes` | 본인 목표 전부(제목 · 메모 · 진행률 · 기간) | ② `user_id` |
| `boards` | 본인 보드 전부(보관한 보드 포함) | ② `user_id` |
| `mcp_tokens` | 본인 AI 연결 토큰 전부(연결한 AI가 즉시 끊김) | ② `user_id` |
| `entitlements` | 본인 이용 권한 기록 전부 | ② `user_id` |
| `ai_draft_requests` | 본인 AI 초안 요청 기록 전부 | ② `user_id` |
| `plan_starts` | 시작하지 않은 계획(적은 글 · 초안 · 고른 것) | ② `user_id` |
| `app.applied_changes` | 본인 변경 id 기록 전부 | ② `user_id` |
| `app.mcp_usage` | 본인 AI 연결 사용 횟수 | ② `user_id` |
| `profiles` | 본인 프로필(온보딩 답 · 테마) | ② `user_id` |
| `auth.users` | 로그인 계정(이메일 · 비밀번호 해시 · 이름 · 동의 시각)과 로그인 세션 | ③ 함수가 Auth 관리 API로 삭제 |

- **다시 시도해도 안전하다.** 단계마다 이미 지워진 것은 건너뛴다. ②까지 끝나고 ③이 실패하면 데이터는 이미 없고 로그인은 남아 있으므로, 같은 요청을 다시 보내면 ③만 마저 한다. ①이 실패하면 아무것도 지우지 않는다.
- **이중 안전장치.** 모든 표는 `auth.users`에 `on delete cascade`로 묶여 있어, ②와 ③ 사이에 다른 기기에서 생긴 행도 ③에서 함께 지워진다.
- **권한.** `account_delete_data` · `account_export_paths`는 `service_role`만 실행할 수 있다. 로그인한 사용자나 방문자가 직접 부르면 거부된다. service role key는 함수 안에서만 쓴다.
- **새 표를 추가할 때.** `tests/helpers.ts`의 `ALL_TABLES`에 넣으면 `tests/account-deletion.test.ts`가 실패한다. `account_delete_data`에 삭제를 추가하고(새 마이그레이션), 테스트의 예시 데이터에도 행을 넣는다.
- **하지 않는 것.** 구독 해지(결제 연동 이후), 삭제 전 내보내기(#6), Supabase가 보관하는 백업 · 로그에서의 삭제.
- **배포(아직 하지 않음).** `shared-types` 빌드 → `pnpm exec supabase db push --linked` → `pnpm exec supabase functions deploy delete-account`. 새 비밀값은 카카오 로그인을 켤 때만 필요하다(`KAKAO_ADMIN_KEY`). `db push`는 `20261226000000`부터 `20261226000900`까지를 함께 올려야 한다: 모든 표를 지우는 최신 삭제 함수는 `000900`에 있다.
