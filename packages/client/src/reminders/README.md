# 리마인드 · 위젯 연결 (이슈 #5)

화면과 네이티브 코드는 여기 없다. 앱과 위젯이 따라야 할 순서만 적는다.

## 만들기

```ts
const sources = { boards, today, habits }; // 이미 쓰는 API 세 개
const reminders = createRemindersApi(client, sources, createQuickActions(client, 'app'));
const widgets = createWidgetsApi(sources, reminders, createQuickActions(client, 'widget'));
```

## 알림: 휴대폰이 직접 예약한다

서버 발송(푸시)은 쓰지 않는다. 유료 서비스나 외부 계정이 필요 없고, 앱이 꺼져 있어도 울린다. 앱의 구현은 `apps/mobile/src/reminders`에 있다(`expo-notifications`의 로컬 알림).

1. 사용자가 리마인드를 켤 때만 이유를 한 줄로 알리고 알림 권한을 요청한다. 허용하면 `updateSettings({ reminders_enabled: true })`.
2. 다음 때마다 계획을 새로 만든다: 앱을 열 때, 목표 · 진행률 · 습관 · 리마인드 · 설정을 바꾼 뒤, 시간대가 바뀐 뒤.
   1. 지난번에 저장한 계획에서 `show_at`이 지난 것은 이미 울린 것이다. `reminder_id`가 있으면 `markShown(id, show_at)`을 부른다. 없으면 `{ goal_id, shown_at: show_at, dismissed: false }`로 기기에 15일 동안 보관한다.
   2. `getPlan(boardIds, deviceClock(), 보관한 목록)`을 부른다.
   3. **성공했을 때만** 앱이 예약한 알림을 모두 지우고, 돌려받은 목록을 다시 예약한 뒤 기기에 저장한다. 알림 id는 `key`, 본문은 `message`, 시각은 `local_date` + `local_time`이다.
3. 버튼 `할게요 / 미룰게요 / 완료!`는 `respond(알림, 'accept' | 'later' | 'complete', deviceClock())`를 부르고 2번을 다시 한다. 인터넷이 없으면 기기에 두었다가 연결된 뒤 보낸다. `완료!`의 날짜는 누른 날이므로 누른 때의 시계를 함께 보관한다.
4. 알림을 누르면 `/b/:boardId?goal=:goalId`로 연다. `reminder_id`가 있으면 `&reminder=:id`를 붙인다.
5. 리마인드를 끄거나 로그아웃 · 탈퇴하면 예약한 알림과 기기에 저장한 목록을 모두 지운다.

**한계**: 웹이나 다른 기기에서 목표를 끝내도, 이 휴대폰의 앱을 열기 전까지는 예약된 알림이 그대로 울릴 수 있다. AI가 새로 만든 리마인드도 앱을 한 번 열어야 예약된다. 계획은 7일치라서 7일 동안 앱을 열지 않으면 알림이 멈춘다.

## 위젯: 앱이 요약을 써 주고 위젯은 읽는다

- 위 2번과 같은 때에 `widgets.getSnapshot(boardId, deviceClock())` 결과를 JSON으로 공유 저장소(Android SharedPreferences / iOS App Groups)에 쓰고 위젯을 새로 그린다. 형식은 `WidgetSnapshotSchema`다.
- 로그아웃 · 탈퇴 때는 `emptyWidgetSnapshot('signed_out', deviceClock())`으로 덮어쓴다.
- `date`가 오늘이 아니면 목록이 지난 것이다. 위젯은 업데이트 지연을 표시하고 완료 버튼을 숨긴다.

### 원탭 완료 · 되돌리기

앱 코드가 실행될 수 있으면 `widgets.complete(boardId, goalId, clock)` / `widgets.undo(...)`를 쓴다. 네이티브 코드가 직접 부를 때는 같은 DB 함수를 쓴다.

| 동작 | `POST {SUPABASE_URL}/rest/v1/rpc/…` | 본문 |
| --- | --- | --- |
| 목표 완료 | `update_progress` | `{ "p_cell_id", "p_status": "done", "p_source": "widget" }` |
| 목표 되돌리기 | `update_progress` | `{ "p_cell_id", "p_progress_pct": 누르기 전 값, "p_source": "widget", "p_is_undo": true }` (0이면 `"p_status": "todo"`도 함께) |
| 습관 체크 · 해제 | `set_habit_check` | `{ "p_goal_id", "p_date": 오늘 날짜, "p_checked": true / false, "p_source": "widget" }` |

- 로그인: **사용자 본인의 Supabase 로그인**이다. `Authorization: Bearer <사용자 access token>`과 `apikey: <공개(publishable) 키>`를 보낸다. MCP 토큰과 service role 키는 쓰지 않는다.
- access token은 iOS Keychain 공유 그룹 / Android 암호화 저장소에 둔다. 요약 JSON에는 넣지 않는다.
- 위젯은 토큰을 갱신하지 않는다. 앱과 위젯이 함께 갱신하면 로그인이 풀릴 수 있다. 만료됐으면 누른 내용을 저장해 두고 앱이 다음에 보낸다.
