# 흐름 ① 만들기: 네 사람이 함께 쓰는 약속

> 2026-12-26. 화면은 `start.html`과 `docs/screens/`, 이유는 `1-start.md`, 결정은 `owner-intent.md` D-44 ~ D-64.
> 이 문서는 **누가 어느 파일을 맡고, 무엇을 어떤 이름으로 부르는지**만 정한다. 이름을 바꾸려면 이 문서를 먼저 고친다.

## 1. 한눈에

1. 한 줄을 적으면 **기기**에 둔다. 로그인하면 `make-plan`이 **서버의 시작 전 보관함**(`plan_starts`, 한 사람에 한 줄)에 넣고 AI를 부른다.
2. 화면은 답을 기다리되, 계획은 늘 **보관함에서 읽는다**. 그래서 나갔다 와도 같다.
3. `start_plan` 한 번으로 계획 전체를 만든다. 같은 번호로 다시 불러도 계획은 하나다. 보관함은 그때 지운다.
4. 시작한 뒤에는 `update_item`으로 시작하고 그만한다.

**할 일의 상태는 셋이다.** 하는 중(`stage: doing`), 나중에(`stage: later`), 끝냄(`status: done`). 끝냄이 앞선다(`itemState`). 잠시 쉬기는 없다.

## 2. 조각과 순서

앞 조각이 운영에 나간 뒤에 다음 조각을 낸다. 만드는 일은 1 ~ 5를 함께 시작해도 된다. 파일이 겹치지 않는다.

| 조각 | 내용 | 맡는 사람 | 맡는 파일(여기만 고친다) | 혼자 내보내도 되는 이유 |
| --- | --- | --- | --- | --- |
| 0 | 타입, 규칙, DB 파일과 테스트 | 끝남 | `packages/shared-types`, `packages/core`, `supabase/migrations/20261226001000`, `001100` | 더하기만 했다. 아직 운영 DB에 넣지 않았다 |
| 1 | DB를 운영에 넣는다. MCP 서버의 진행률을 DB와 맞춘다(`tools.ts`의 `projectMandalart`에 `progressOptionsFor(board)`) | DB | `supabase/migrations`, `supabase/README.md`, `supabase/tests`(아래 AI 것 빼고), `apps/mcp-server` | 지금 앱이 부르는 함수와 답이 그대로다 |
| 2 | **읽기 먼저**: 새벽 4시, 하는 중/나중에, 고른 것 모두 보기, 진행률 세는 법. 이어서 새 함수를 부르는 코드와 기기 보관 | DB(1 다음) | `packages/client` 전부 | 옛 계획은 보이는 것이 같다. 새 계획은 아직 없다 |
| 3 | `make-plan` 함수 | AI | `supabase/functions/make-plan`(새로), `supabase/functions/_shared/plan-*.ts`(새로), `_shared/gemini.ts`, `_shared/providers.ts`, `supabase/eval`, `supabase/tests/make-plan*.test.ts` | 부르는 화면이 아직 없다. `generate-board-draft`는 그대로 둔다 |
| 4 | 웹 화면 | 웹 | `apps/web` 전부 | 1 ~ 3이 나간 뒤에 낸다. 먼저 오늘과 계획, 다음에 새 흐름을 낸다 |
| 5 | 앱 화면 | 앱 | `apps/mobile` 전부 | 4와 같다. 웹을 기다리지 않는다 |
| 6 | 간편 로그인(카카오, Google) | 코드 끝남 (#13). 회사에 등록한 뒤 켠다: `docs/social-login-setup.md` | `packages/client/src/start/social.ts`, 웹 `lib/social.ts`와 `/auth/return`, 앱 `src/flow/social.ts` | 켜지 않으면 단추를 보이지 않는다 |
| 7 | 다른 기기에서 메일을 눌러도 적은 글이 이어짐(`keep-first-line`) | 나중 | 새 함수 하나 | §5를 본다 |
| 8 | 영역이 8개로 찬 계획에 직접 적은 일 더하기 | DB | `supabase/migrations/20261226001200`, 그다음 `packages/core`의 `STARTABLE_AREAS` | DB만 넣으면 아무것도 바뀌지 않는다. 순서는 §5를 본다 |

**순서에서 꼭 지킬 것**: 웹과 앱 모두 2를 담아 나간 뒤에 `start_plan`을 부르는 화면을 연다. 옛 화면은 "나중에"를 몰라서 61개를 오늘에 섞는다.

## 3. 부르는 것

### 화면이 부르는 DB 함수 (로그인한 본인)

| 이름 | 넣는 것 | 받는 것 | 오류 |
| --- | --- | --- | --- |
| `agree_to_terms(p_version)` | 동의한 약관의 판 | `profiles` 한 줄. `onboarded_at`도 채워서 세 가지 질문으로 가지 않는다 | `invalid_version` |
| `start_plan(p_plan, p_change_id)` | `StartPlanInput`. `startPlanInput()`으로 만든다. 번호는 보관함의 `change_id`, 보관함이 없으면(직접 적기) 기기에서 만들어 저장해 둔 번호 | `{ board_id, repeated }` | `no_consent`(지금 약관에 동의한 기록이 없음, 화면에는 `NoConsentError`) · `invalid_plan` · `invalid_date` · `nothing_picked` · 제목과 한도 오류는 `create_board`와 같다 |
| `update_item(p_goal_id, p_fields)` | `{ stage?, from?, time_of_day? }`. 반복하는 일을 시작하거나 그만할 때는 `from`(본인의 오늘)이 꼭 있어야 한다 | 고친 `goal_nodes` 한 줄 | `invalid_item` · `invalid_date` · `goal_not_found` |
| `update_item_progress(p_goal_id, …)` **(조각 8 뒤)** | `update_progress`와 같다. 칸 번호 대신 할 일 번호를 넣는다. 아홉 칸 아래의 할 일에만 쓴다 | 고친 `goal_nodes` 한 줄 | `goal_not_found`, 나머지는 `update_progress`와 같다 |
| `set_habit_check(...)` | 그대로. 시작 전날도 받는다(새 계획만) | 그대로 | `invalid_date`: 계획을 만들기 전 날, 그만둔 뒤의 날 |
| `set_goal_repeat(...)` | 그대로. 반복을 끄면 언제까지였는지 DB가 기억하고, 다시 켜면 그때 한 날도 센다 | 그대로 | 그대로 |

보관함은 표를 바로 읽고(`select`), `draft`와 `picks`만 고치고(`update`), 버릴 때 지운다(`delete`). 모양은 `PlanStartSchema`다. 7일 동안 손대지 않으면 보이지 않고, 누군가 이 흐름을 쓸 때 조금씩 지워진다.

### `packages/client`에 있는 것 (화면은 DB를 바로 부르지 않는다)

| 쓰는 곳 | 이름 |
| --- | --- |
| 만들고 시작하기 | `createStartApi(client)`: `agreeToTerms` · `getPlanStart` · `makePlan` · `savePlanStart` · `discardPlanStart` · `startPlan` · `updateItem`. `savePlanStart`는 읽은 뒤에 다른 곳에서 바뀌었으면 쓰지 않고 `plan_changed`를 낸다. 그러면 다시 읽는다 |
| 기기 보관 | `createStartDraftStore(storage)`: `read(누구)` · `save` · `clear`. **로그아웃, 회원탈퇴, 시작한 뒤에 화면이 `clear`를 부른다.** `own`이고 `pressed`면 저절로 이어 간다. `unclaimed`(주소를 적기 전의 글)는 칸에 보여 주되 누르게 한다. `other`(다른 사람의 글)는 내용을 주지 않는다. `save`가 `false`면 저장됐다고 말하지 않는다 |
| 기기와 서버의 글이 다를 때 | `laterLine(기기, 보관함)`. 나중에 적은 것 |
| 오늘 | `HomeModel`의 `day` · `starts_on` · `chosen` · `later_count`, 할 일마다 `repeat` · `time_of_day` · `due_date`. `orderTodayItems(model.picks, model.day)`로 줄 세운다. **체크하는 날짜는 `deviceClock().today`가 아니라 `model.day`다.** 밤 12시 뒤에 만든 계획에서 둘이 다르다 |
| 계획 화면에서 오늘 | `clockOfPlan(deviceClock(), board).today` |

### `make-plan` (로그인한 본인, POST)

넣는 것 `MakePlanInput { line, year, start_day }` → 받는 것 `MakePlanResult { result }`. 계획은 보관함에서 읽는다.

| `result` | 화면 |
| --- | --- |
| `ready` | 보관함의 계획을 보여 준다 |
| `making` | 이미 만들고 있다. 2초마다 보관함을 다시 읽는다 |
| `unclear` | "무엇부터 바꾸고 싶으세요?" 한 번만 묻는다. 두 번째에는 있는 글로 만든다 |
| `failed` | 못 만들었다. 보관함의 `fails`가 2 이상이면 직접 적기를 앞에 둔다 |
| `limited` | 오늘 몫을 다 썼거나 Google이 429로 거절했다. 글은 남아 있다 |
| `care` | 109 안내. 글을 남기지 않는다 |
| `no_consent` | 동의 창을 연다 |
| `too_many_boards` | 계획 50개가 찼다 |

401 로그인이 풀림 · 400 글이 4 ~ 200자가 아님.

**함수 안의 순서** (AI 담당): `checkPlanText` → `care`와 길이는 여기서 끝낸다 → `plan_make_begin`. 동의는 `agree_to_terms`가 남긴 판이 `TERMS_VERSION`과 같은지로만 본다. `p_agreed`는 이제 쓰지 않는다 → `go`일 때만 AI → 답을 `PlanDraftAnswer`로 읽는다. 반복이 없으면 `readPlanLine`으로 이름에서 읽는다 → 할 일이 3개보다 적으면 `failed` → `pickStarters(draft, start_day, line)` → `plan_make_end`. `last_ask`가 참이면 `unclear`로 답하지 않는다. 화면이 닫혀도 끝나게 `EdgeRuntime.waitUntil`에 넣는다. `plan_make_*`는 서버 열쇠로만 부른다.

### `packages/core`에 있는 것 (다시 만들지 않는다)

| 쓰는 곳 | 이름 |
| --- | --- |
| 하루와 시작하는 날 | `dayOf`(새벽 4시) · `dayOfPlan`(밤 12시 뒤에 만든 계획) · `startChoice` · `startInJanuary` · `summarizeStartDay`(쉬는 날, 첫날의 수) |
| 글 확인 | `checkPlanText`. 화면과 서버가 같은 것을 쓴다 |
| 직접 적기 | `readPlanLines` · `firstPicks` · `linesOver` · `draftFromLines` · `addHandItems` · `splitPlanText`(그대로 옮기기) |
| 기한 | `dueWithin`(끝나는 날을 넘지 않게) · `dueFromStart` · `moveDueDates` |
| 3개 고르기 | `pickStarters` · `checkStarters` |
| 아홉 칸 | 시작 전 `countPlan`, 시작 뒤 `projectMandalart(goals, config, progressOptionsFor(board))` |
| 오늘 | `itemState` · `orderTodayItems` · `summarizeHabits` · `canCheckEarly` |
| 이/가, 을/를 | `withParticle` |

### `packages/client`에 있는 것 (웹과 앱이 함께 쓴다)

| 쓰는 곳 | 이름 |
| --- | --- |
| 오늘의 말과 동그라미 | `talkOf` · `entriesOf` · `entryLines` · `weekOf` · `restOf` · `startWordOf`(`src/plan/today-lines.ts`). 모두 `readPlan`의 모양을 받는다. `OpenedHome`은 `planReadOf`로 바꾼다 |
| 계획 탭 | `layoutOf` · `allAreas` · `planProgressOf` · `goalSide` · `timesOf`(`src/plan/layout.ts`). 횟수는 `readPlan(…, { counts: true })` |
| 할 일 고치기 | `formOf` · `itemOf` · `changesOf` · `pickedDue`(`src/plan/item-form.ts`). 반복을 바꾸거나 끝내는 날은 `repeatFrom(board)` |
| 시작 전의 계획 | `planOfRow` · `planOfHand` · `periodOf` · `draftFrom` · `startWords`(`src/start/open-plan.ts`). 보관함의 기한은 만든 날의 시작일에서 센 그대로 둔다 |
| 가입 뒤 어디로 | `firstStep` · `wayOf`(`src/start/first-step.ts`). 누른 버튼과 1월 1일은 `StartDraft`의 `way`와 `january`에 있다 |
| 동의 | 새 가입은 `legalNotices('new')`와 `TERMS_VERSION`, 옛 가입은 `LEGAL`. 전문가가 볼 것은 `LEGAL_TO_CHECK` |

`stage`가 비어 있는 할 일: 계획 전체가 비어 있으면 옛 계획이니 지금처럼 보인다. 다른 할 일에 값이 있으면 방금 적은 일이니 하는 중으로 본다.

## 4. 정한 것과 이유

| 정한 것 | 이유 |
| --- | --- |
| 새 표는 하나, 화면이 부르는 새 함수는 셋 | 적을수록 어긋날 곳이 적다 |
| 가입 전의 글은 우선 **기기에만** 둔다 | 로그인 전에 서버가 글을 받는 길이 없어서 막을 것도 없다. 간편 로그인은 같은 기기에서 끝나므로 이것으로 충분하다 |
| 미리 한 날은 **한 번 더 한 것**으로 센다. `1-start.md` 4-5의 "시작을 오늘로 당긴다"를 바꾼다 | 1월 1일에 시작하는 계획을 12월 20일에 미리 하면, 당길 때는 그사이 11일이 못 한 날이 된다 |
| 새 계획의 진행률은 **적은 할 일의 평균**, 옛 계획은 지금처럼 8칸의 평균 | 빈 칸을 세면 직접 적은 3개를 다 해도 5%다(D-54). 64개가 다 있으면 두 값이 같다. 시작하는 날(`period_start`)이 있으면 새 계획이다 |
| 그만한 날부터 다시 시작한 날까지는 하기로 한 날이 아니다. 그만둔 동안 숫자는 그대로 | 그만했다고 100%가 되거나 깎이지 않는다 |
| 옛 계획은 `stage` 없음, 때는 "아무 때나", 시작하는 날 없음 | 지금 보이는 것이 하나도 바뀌지 않는다. 할 일 하나를 처음 시작하거나 그만할 때, 반복하거나 기한이 있거나 손댄 일은 하는 중으로, 나머지는 나중에로 한 번 나눈다 |

## 5. 이 흐름에 없는 것

- **다른 기기에서 이어지는 첫 글**(조각 7). 그때까지 메일 화면은 "적던 화면으로 돌아오세요"라고 말하고, 다른 기기에서는 글이 저장됐다고 말하지 않는다. 새로 로그인한 기기에 글이 없으면 한 줄 적기가 비어 있다.
- **영역이 8개인 계획에 직접 적은 일 더하기**(조각 8). 아홉 번째 영역은 아홉 칸에 들어갈 자리가 없다. 칸을 늘리면 이미 깔린 앱이 계획을 통째로 열지 못한다. 그래서 **칸 없이 목표로만** 두고 아홉 칸 아래에 보여 준다. `projectMandalart`의 `more_areas`, 목록과 마인드맵에서는 다른 영역과 똑같이 나온다. 영역은 모두 16개까지다. 직접 적은 영역은 목표의 `by_hand`가 `true`다. 이름을 바꿔도 이것으로 찾는다. 비어 있으면 모르는 것이다(먼저 만든 계획). `startPlanInput`이 저절로 넣는다.
  - **순서**: ① `20261226001200`을 운영에 넣는다. ② 웹과 앱이 `more_areas`를 그린다. ③ 그 화면이 나간 뒤에 `STARTABLE_AREAS`를 `PLAN_AREA_MAX`로 올린다. 그때까지 `addHandItems`는 8개를 넘으면 `null`을 준다. 화면은 `AI 계획에 더하기`를 보이지 않고 `내가 적은 것만 쓰기`만 둔다. **AI 계획은 보통 8개를 다 채우므로 거의 늘 이렇다.** 확정한 화면과 다른 단 한 곳이다.
  - 아홉 칸 아래의 할 일은 아직 이름 고치기, 지우기, 기한 고치기를 못 한다. 지금 함수가 칸 번호로 찾는다. 흐름 ③에서 넣는다.
- 네이버와 Apple 로그인, 메일 보내는 서비스, 아침 8시 알림, 인쇄.
- 옛 계획의 진행률을 새 방식으로 바꾸기. 흐름 ③에서 한다. 웹과 앱이 모두 `progressOptionsFor`를 쓴 뒤라야 숫자가 어긋나지 않는다.
- 주 5번을 주중에 3번으로 줄이면 이미 한 2번을 안 세는 문제와, 한 주 안에 그만했다가 다시 시작할 때의 횟수. 흐름 ③에서 한 주를 하나로 세면 함께 풀린다(`3-daily-build.md` §6).

## 6. 화면의 약속이 사실이 되는 때 (`1-start.md` 4-7)

| 약속 | 조각 | 준비된 것 |
| --- | --- | --- |
| "오늘 미리 해도 돼요" | 1 | DB와 규칙, 테스트 |
| 하루는 새벽 4시까지 | 2 | `dayOf`. 서버는 화면이 넘긴 날짜를 쓴다 |
| "나갔다 와도 이어서 만들어요" | 3 | 보관함. 화면이 닫힌 뒤에도 함수가 끝까지 도는지는 운영에서 확인해야 한다 |
| AI가 고른 3개, 아침과 저녁, 언제까지 | 3 | 칸과 고르는 규칙. AI가 답하는 시간은 재 봐야 한다 |
| 109 안내 | 3(서버), 4와 5(화면) | `checkPlanText`. 낱말과 문구는 **전문가 확인이 남았다** |
| 동의한 사람의 글만 AI로 | 3 | `plan_make_begin`이 거절한다 |
| 직접 적은 줄에서 횟수를 읽는다 | 4와 5 | `readPlanLines` |

약속이 사실이 되기 전에 그 문장이 있는 화면을 내보내지 않는다.

## 7. 내보내기 전에 볼 것

- 조각마다 `pnpm typecheck`와 맡은 곳의 테스트.
- 동시에 두 번 누르기는 테스트용 DB로 볼 수 없다. 운영과 같은 DB에서 `start_plan`과 `plan_make_begin`을 두 번 함께 불러 본다.
- 옛 웹 화면을 열어 둔 채 DB를 넣고, 체크하기와 새 계획 만들기가 되는지 본다.
