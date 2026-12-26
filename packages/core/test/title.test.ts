import type { RepeatRuleInput } from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import { repeatFromTitle } from '../src/index.js';

const daily: RepeatRuleInput = { kind: 'daily' };
const week = (times_per_week: number): RepeatRuleInput => ({
  kind: 'weekly_count',
  times_per_week,
});
const on = (...weekdays: number[]): RepeatRuleInput => ({ kind: 'weekdays', weekdays });
const weekdays = on(1, 2, 3, 4, 5);

const REPEATS: [string, RepeatRuleInput][] = [
  // Every day
  ['매일 스트레칭하기', daily],
  ['매일 아침 물 한 잔 마시기', daily],
  ['매일아침 이불 개기', daily],
  ['매일매일 일기 쓰기', daily],
  ['책 읽기 매일', daily],
  ['매일 책을 30분 읽기', daily],
  ['매일 할 일 3개 적기', daily],
  ['매일 물 마시는 습관 만들기', daily],
  ['매일 저녁에는 산책하기', daily],
  ['날마다 감사한 일 적기', daily],
  ['아침마다 환기하기', daily],
  ['밤마다 가계부 쓰기', daily],
  ['하루 30분 걷기', daily],
  ['하루 한 시간 영어 공부하기', daily],
  ['하루에 두 번 양치하기', daily],
  ['하루 삼십 분 독서', daily],
  ['하루 만 보 걷기', daily],
  ['하루 1만 보 걷기', daily],
  ['하루 물 8잔 마시기', daily],
  ['물 하루 1.5L 마시기', daily],
  ['하루 10쪽씩 읽기', daily],
  ['1일 1커밋 하기', daily],
  ['하루 하나씩 버리기', daily],
  ['채소 매끼 먹기', daily],
  ['매일 유튜브 영상 편집하기', daily],
  // N times a week
  ['주 3회 30분 달리기', week(3)],
  ['주3회 운동', week(3)],
  ['근력 운동 주 2회', week(2)],
  ['점심 샐러드 주 2회', week(2)],
  ['도시락 주 2회 싸기', week(2)],
  ['주 삼회 유산소', week(3)],
  ['주 세 번 요가하기', week(3)],
  ['주 네번 달리기', week(4)],
  ['주 5일 운동하기', week(5)],
  ['주 3회 이상 운동하기', week(3)],
  ['주에 2번 부모님께 전화하기', week(2)],
  ['주당 4회 수영', week(4)],
  ['일주일에 3번 헬스장 가기', week(3)],
  ['일주일에 한 번 대청소', week(1)],
  ['1주일에 두 번 글쓰기', week(2)],
  ['한 주에 두 번 등산', week(2)],
  ['매주 2회 필라테스', week(2)],
  ['주 3회 하루 30분씩 걷기', week(3)],
  ['일주일에 하루 푹 쉬기', week(1)],
  ['매주 공고 살펴보기', week(1)],
  ['매주 책 한 권 읽기', week(1)],
  ['매주 주간 회고하기', week(1)],
  ['주마다 화분에 물 주기', week(1)],
  // Chosen weekdays
  ['평일 아침 6시에 일어나기', weekdays],
  ['평일에는 도시락 싸기', weekdays],
  ['평일 매일 30분 공부하기', weekdays],
  ['평일 하루 30분 영어 듣기', weekdays],
  ['주말 아침 등산 가기', week(1)],
  ['주말마다 가족과 산책', week(1)],
  ['매주 주말 자전거 타기', week(1)],
  ['주말 하루는 쉬기', week(1)],
  ['주말 하루 2시간 공부하기', week(1)],
  ['주말 등산 2회', week(2)],
  ['주말에 두 번 달리기', week(2)],
  ['주말 주 1회 등산', week(1)],
  ['주말에 한 번 대청소', week(1)],
  ['토요일마다 등산', on(6)],
  ['토·일 등산', on(6, 7)],
  ['매주 토일 등산', on(6, 7)],
  ['매주 월수금 헬스', on(1, 3, 5)],
  ['월수금 헬스장 가기', on(1, 3, 5)],
  ['매주 화목 요가', on(2, 4)],
  ['매주 월·수·금 달리기', on(1, 3, 5)],
  ['화, 목 수영하기', on(2, 4)],
  ['매주 토요일 등산', on(6)],
  ['매주 월요일 아침 주간 회의 준비하기', on(1)],
  ['일요일마다 반찬 준비하기', on(7)],
  ['금요일 저녁마다 영화 보기', on(5)],
  ['매주 화요일과 목요일 수영하기', on(2, 4)],
];

const NOT: string[] = [
  // Named in the task
  '매월 가계부 정리하기',
  '하루 만에 끝내기',
  '야식 주 1회로 줄이기',
  '배달 월 4회 이하로',
  '커피 하루 1잔만',
  '운동 주 1회로',
  // Limits and doing less
  '커피 하루 두 잔 마시기',
  '맥주 주 1회',
  '게임 하루 1시간',
  '낮잠 20분만 자기',
  '하루 2시간 이내로 휴대폰 보기',
  '매일 야식 참기',
  '매일 담배 안 피우기',
  '주 3회로 늘리기',
  '하루 만원으로 살기',
  '하루 1800kcal 먹기',
  // Other rhythms
  '매달 책 한 권 읽기',
  '한 달에 두 번 봉사하기',
  '월 2회 등산',
  '격주 토요일 봉사하기',
  '이틀에 한 번 달리기',
  '3일에 한 번 청소하기',
  '2주에 한 번 이발하기',
  '두 달마다 고치기',
  '매월 첫째 토요일 모임',
  // A stretch, a particular week, an open number
  '30일 동안 매일 걷기',
  '일주일 동안 매일 운동하기',
  '4주 동안 주 3회 달리기',
  '이번 주 3번 운동하기',
  '이번 주말 대청소',
  '주 2~3회 운동하기',
  '매주 두세 번 달리기',
  '주 10회 운동',
  '매주 월~금 운동하기',
  // Once, although a rhythm is mentioned
  '주 3회 운동 계획 세우기',
  '매일 운동할 시간 정하기',
  '매일 먹을 영양제 고르기',
  '매일 쓰는 물건 정리하기',
  '주말 여행 가기',
  '주말 스쿼트 30회',
  '주 4일 근무하는 회사 찾기',
  '주 5일제 회사로 이직하기',
  // Words that only look like one
  '매일경제 구독 해지하기',
  '전주 2번 가기',
  '제주 한 번 다녀오기',
  '가정의 화목 지키기',
  '화목하게 지내기',
  '하루 일과 정리하기',
  '하루 한강에서 보내기',
  '매주 일 정리하기',
  '주말농장 가꾸기',
  '토요일 결혼식 가기',
  '미수금 받기',
  // Two rhythms at once
  '매일 영어, 주말 등산',
  '매일 5분, 주 3회 30분 운동',
  // Sounds daily, does not say so
  '아침 7시에 일어나기',
  '아침 꼭 챙겨 먹기',
  '주말도 제때 일어나기',
  '하루 3시간 걸리는 출퇴근 바꿔 보기',
  '이번 달 매일 걷기',
  '자기 전 스트레칭하기',
  '',
];

/** The remaining goals of docs/design/options-views.html. */
const DRAFT_ONE_OFFS =
  `계단으로 출근하기|10km 대회 완주하기|점심 뒤 10분 걷기|운동 기록 남기기|밤 12시 전에 자기|자기 전 휴대폰 끄기|오후 커피 끊기|침실 조명 바꾸기|잠든 시간 적어 두기|건강검진 예약하기|치과 검진 두 번 받기|영양제 챙겨 먹기|거북목 교정 운동|독감 예방 접종하기|체지방률 재어 보기|안경 도수 맞추기|상비약 채워 두기|경력 한 줄로 정리|성과를 숫자로 쓰기|이력서 새로 쓰기|자기소개서 쓰기|동료에게 검토받기|영문 이력서 만들기|회사별로 고쳐 쓰기|대표 작업 3개 고르기|작업 과정 글로 쓰기|소개 사이트 만들기|작업 사진 정리하기|배운 점 적어 두기|추천서 2통 부탁하기|자격증 1개 따기|업무 발표 한 번 하기|자주 묻는 질문 정리|1분 자기소개 외우기|모의 면접 5번 하기|답변 녹음해 듣기|회사별 질문 준비|면접 옷 준비하기|역질문 5개 만들기|면접 기록 남기기|가고 싶은 10곳 적기|채용 알림 켜 두기|현직자 3명 만나기|연봉 기준 정하기|다섯 곳에 지원하기|회사 후기 읽기|이직 시기 정하기`.split(
    '|',
  );

describe('repeatFromTitle', () => {
  it.each(REPEATS)('%s', (title, rule) => {
    expect(repeatFromTitle(title)).toEqual(rule);
  });

  it.each([...NOT, ...DRAFT_ONE_OFFS])('no repeat: %s', (title) => {
    expect(repeatFromTitle(title)).toBeNull();
  });

  it('does not mind extra spaces or decomposed letters', () => {
    expect(repeatFromTitle('  주   3회  달리기 ')).toEqual(week(3));
    expect(repeatFromTitle('매일 걷기'.normalize('NFD'))).toEqual(daily);
  });

  it('answers quickly for a title of any length', () => {
    const start = performance.now();
    for (const part of ['월', '월 ', '1', '매일 ', '한 ', '하루 1', '주 ']) {
      repeatFromTitle(part.repeat(2000));
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
