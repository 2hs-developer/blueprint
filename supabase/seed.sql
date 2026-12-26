-- LOCAL DEVELOPMENT ONLY. `supabase db reset` runs this after the migrations.
-- Never run it against a hosted project: it creates a demo user.
--
-- Contents
--   1. Demo user (no password; it only owns the sample data)
--   2. "2027 나의 청사진"  — full board: 1 core + 8 sub + 64 action = 73 cells,
--                            with sample progress and history, and three
--                            habits (daily, weekdays, N times a week)
--   3. "2027 사이드 프로젝트" — partly filled board (empty squares have no rows)
--
-- Everything is created through the same write functions the apps use, so the
-- Goal Graph, the mandalart cells and the calculated progress always agree.

-- The sample checks are dated in the plan's year (January 2027). The guard
-- that refuses a check for a day that has not come yet is off while the
-- sample data is written, so a reset works on any date.
alter table public.habit_checks disable trigger habit_checks_guard;

do $$
declare
  v_user constant uuid := '00000000-0000-4000-8000-000000000001';
  v_board uuid;
  v_side uuid;
  v_cell record;
  v_pct integer;
begin
  insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
  values (
    v_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'demo@blueprint.local', now(), now()
  )
  on conflict (id) do nothing;

  insert into public.profiles (user_id, role, planning_style, review_cadence, theme_mode, onboarded_at)
  values (v_user, 'employee', 'step_by_step', 'weekly', 'system', now())
  on conflict (user_id) do nothing;

  -- ------------------------------------------------------------------------
  -- Full board
  -- ------------------------------------------------------------------------
  v_board := app.create_board(
    v_user, '2027 나의 청사진', 2027, '균형 잡힌 2027년 만들기',
    $json$[
      {"title": "건강", "actions": [
        "주 3회 30분 달리기", "매일 물 1.5L 마시기", "밤 12시 전에 잠들기", "분기마다 건강검진·치과",
        "주 2회 근력 운동", "평일 점심 샐러드 2번", "하루 7천 보 걷기", "아침 스트레칭 10분"]},
      {"title": "커리어", "actions": [
        "분기 목표 3개 정하고 회고", "사내 발표 2회 하기", "포트폴리오 새로 정리", "멘토와 분기 1회 만나기",
        "업무 자동화 1건 만들기", "영문 이력서 갱신", "관심 직무 사람 5명 만나기", "주간 업무 일지 쓰기"]},
      {"title": "재테크", "actions": [
        "월급의 30% 저축", "가계부 매주 정리", "비상금 6개월치 모으기", "연금 계좌 납입 한도 채우기",
        "구독 서비스 정리", "보험 점검 받기", "경제 뉴스 주 3회 읽기", "연말정산 미리 준비"]},
      {"title": "배움", "actions": [
        "책 24권 읽기", "영어 회화 주 2회", "온라인 강의 4개 완강", "배운 것 월 1회 글로 정리",
        "자격증 1개 따기", "독서 모임 참여", "새 도구 분기 1개 익히기", "하루 20분 단어 공부"]},
      {"title": "관계", "actions": [
        "부모님께 주 1회 전화", "친구와 월 1회 식사", "기념일 미리 챙기기", "고마운 사람에게 편지 쓰기",
        "가족 여행 1번", "동료와 점심 월 2회", "연락 끊긴 친구 3명에게 안부", "모임에서 먼저 말 걸기"]},
      {"title": "취미", "actions": [
        "기타 한 곡 완주", "사진 산책 월 2회", "새 요리 월 1개", "전시·공연 분기 1회",
        "등산 6번 가기", "그림 수업 들어 보기", "보드게임 모임 만들기", "베란다 텃밭 가꾸기"]},
      {"title": "생활 습관", "actions": [
        "아침 7시 기상", "하루 계획 5분 쓰기", "주말 대청소", "자기 전 휴대폰 30분 멀리하기",
        "일요일에 한 주 돌아보기", "옷장·책상 분기 정리", "식단 미리 짜기", "지출 없는 날 월 4번"]},
      {"title": "마음 돌봄", "actions": [
        "명상 주 3회", "감사 일기 쓰기", "혼자 걷는 시간 갖기", "분기 1회 완전히 쉬는 날",
        "힘든 날 기록 남기기", "상담 1번 받아 보기", "좋아하는 것 목록 만들기", "월말 나에게 편지 쓰기"]}
    ]$json$::jsonb,
    'user'
  );

  -- Sample progress. Area 0 (건강) is finished; the rest are mixed.
  for v_cell in
    select c.id, c.position_index as slot, p.position_index as area
    from public.cells c
    join public.cells p on p.id = c.parent_cell_id
    where c.board_id = v_board and c.level = 'action'
    order by p.position_index, c.position_index
  loop
    v_pct := case
      when v_cell.area = 0 then 100
      else (array[0, 30, 60, 100])[(v_cell.area + v_cell.slot) % 4 + 1]
    end;
    if v_pct > 0 then
      perform app.update_progress(v_user, v_cell.id, v_pct, null, null, 'app');
    end if;
  end loop;

  -- One change made by an AI agent, with a note.
  perform app.update_progress(
    v_user,
    (select c.id from public.cells c where c.board_id = v_board and c.title = '책 24권 읽기'),
    50, null, '올해 12권째 읽음', 'mcp'
  );

  -- Cross links live in goal_relations; the hierarchy is parent_goal_id.
  insert into public.goal_relations (user_id, board_id, source_goal_id, target_goal_id, relation_type)
  select v_user, v_board, s.id, t.id, x.relation_type
  from (values
    ('아침 7시 기상', '밤 12시 전에 잠들기', 'depends_on'),
    ('가계부 매주 정리', '월급의 30% 저축', 'aligns_with'),
    ('배운 것 월 1회 글로 정리', '포트폴리오 새로 정리', 'related_to')
  ) as x (source_title, target_title, relation_type)
  join public.goal_nodes s on s.board_id = v_board and s.title = x.source_title
  join public.goal_nodes t on t.board_id = v_board and t.title = x.target_title;

  insert into public.reminders (user_id, board_id, cell_id, cadence, message, reason_context, scheduled_for)
  select v_user, v_board, c.id, 'contextual',
         '이번 주 근력 운동이 한 번 남았어요. 퇴근길에 30분 어때요?',
         '최근 2주 동안 근력 운동 기록이 없음', now() + interval '1 day'
  from public.cells c
  where c.board_id = v_board and c.title = '주 2회 근력 운동';

  -- Habits (issue #10). Dates are local calendar dates; 2027-01-04 is a Monday.
  -- From here on these three goals take their value from the checks.
  perform app.set_goal_repeat(
    v_user, (select g.id from public.goal_nodes g where g.board_id = v_board and g.title = '하루 20분 단어 공부'),
    '{"kind": "daily"}', '2027-01-01', 'app'
  );
  perform app.set_goal_repeat(
    v_user, (select g.id from public.goal_nodes g where g.board_id = v_board and g.title = '경제 뉴스 주 3회 읽기'),
    '{"kind": "weekdays", "weekdays": [1, 3, 5]}', '2027-01-01', 'app'
  );
  perform app.set_goal_repeat(
    v_user, (select g.id from public.goal_nodes g where g.board_id = v_board and g.title = '명상 주 3회'),
    '{"kind": "weekly_count", "times_per_week": 3}', '2027-01-04', 'app'
  );
  perform app.set_habit_check(v_user, g.id, x.check_date, true, x.source)
  from (values
    ('하루 20분 단어 공부', date '2027-01-01', 'app'),
    ('하루 20분 단어 공부', date '2027-01-02', 'app'),
    ('하루 20분 단어 공부', date '2027-01-04', 'widget'),
    ('경제 뉴스 주 3회 읽기', date '2027-01-06', 'web'),
    ('명상 주 3회', date '2027-01-04', 'app'),
    ('명상 주 3회', date '2027-01-06', 'widget')
  ) as x (title, check_date, source)
  join public.goal_nodes g on g.board_id = v_board and g.title = x.title;

  -- ------------------------------------------------------------------------
  -- Partly filled board: 3 sub goals; one of them has no actions yet and
  -- holds a directly entered value.
  -- ------------------------------------------------------------------------
  v_side := app.create_board(
    v_user, '2027 사이드 프로젝트', 2027, '나만의 서비스 출시하기',
    $json$[
      {"title": "기획", "actions": ["문제 정의 한 줄로 쓰기", "사용자 5명 인터뷰", "핵심 기능 3개 고르기"]},
      {"title": "개발", "actions": ["첫 화면 만들기", "로그인 붙이기"]},
      {"title": "출시 준비"}
    ]$json$::jsonb,
    'user'
  );

  perform app.update_progress(
    v_user,
    (select c.id from public.cells c where c.board_id = v_side and c.title = '문제 정의 한 줄로 쓰기'),
    null, 'done', null, 'web'
  );
  perform app.update_progress(
    v_user,
    (select c.id from public.cells c where c.board_id = v_side and c.title = '사용자 5명 인터뷰'),
    40, null, '2명 완료', 'web'
  );
  perform app.update_progress(
    v_user,
    (select c.id from public.cells c where c.board_id = v_side and c.title = '출시 준비'),
    20, null, null, 'app'
  );
end;
$$;

alter table public.habit_checks enable trigger habit_checks_guard;

-- One recorded AI draft request (issue #8), so access tests cover the table.
insert into public.ai_draft_requests (user_id)
values ('00000000-0000-4000-8000-000000000001');
