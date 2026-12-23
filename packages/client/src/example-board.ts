import { projectMandalart, type GoalLike } from '@blueprint/core';

/**
 * The read-only example board for guests (screen-spec S-07G). Built in memory
 * from fixed sample text — nothing is fetched and nothing is saved.
 */
export interface ExampleGoal extends GoalLike {
  memo: string | null;
  target_date: string | null;
}

const AREAS: readonly [string, readonly string[]][] = [
  [
    '건강',
    [
      '주 3회 달리기',
      '하루 물 2L',
      '밤 12시 전 취침',
      '건강검진 받기',
      '아침 스트레칭',
      '야식 줄이기',
      '10km 완주',
      '체지방 3% 줄이기',
    ],
  ],
  [
    '커리어',
    [
      '분기 목표 정리',
      '사내 발표 1회',
      '포트폴리오 갱신',
      '멘토 만나기',
      '업무 자동화 1건',
      '영어 회의 참여',
      '자격증 취득',
      '연봉 협상 준비',
    ],
  ],
  [
    '배움',
    [
      '책 12권 읽기',
      '온라인 강의 수료',
      '영어 회화 주 2회',
      '글쓰기 주 1편',
      '스터디 참여',
      '새 도구 익히기',
      '강의 노트 정리',
      '배운 것 공유',
    ],
  ],
  [
    '돈',
    [
      '월 저축 50만 원',
      '가계부 쓰기',
      '구독 정리',
      '비상금 만들기',
      '투자 공부',
      '보험 점검',
      '연말정산 준비',
      '부수입 시도',
    ],
  ],
  [
    '관계',
    [
      '가족과 월 1회 식사',
      '친구에게 먼저 연락',
      '감사 표현하기',
      '모임 1개 참여',
      '부모님 여행',
      '경조사 챙기기',
      '옛 동료 만나기',
      '듣는 연습',
    ],
  ],
  [
    '취미',
    [
      '사진 100장 찍기',
      '기타 한 곡 완주',
      '등산 6회',
      '요리 새 메뉴 12개',
      '전시 관람 4회',
      '여행 2회',
      '식물 키우기',
      '그림 그리기',
    ],
  ],
  [
    '마음',
    [
      '하루 10분 명상',
      '주 1회 일기',
      '디지털 쉬는 날',
      '산책 습관',
      '감정 기록',
      '상담 받아 보기',
      '나를 위한 하루',
      '잘한 일 적기',
    ],
  ],
  [
    '생활',
    [
      '방 정리 주 1회',
      '옷장 비우기',
      '아침 루틴 만들기',
      '집밥 주 4회',
      '미룬 서류 처리',
      '사진 백업',
      '물건 줄이기',
      '주말 계획 세우기',
    ],
  ],
];

/** Progress of each area's eight actions: a believable mix, about 42% overall. */
const SAMPLE_PROGRESS: readonly (readonly number[])[] = [
  [100, 100, 100, 100, 80, 60, 100, 60],
  [100, 60, 40, 0, 100, 20, 0, 0],
  [100, 100, 50, 30, 0, 0, 70, 0],
  [20, 0, 0, 40, 0, 0, 0, 10],
  [100, 100, 100, 100, 100, 100, 100, 100],
  [60, 40, 0, 0, 100, 0, 30, 0],
  [100, 0, 50, 0, 0, 80, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const SLOTS = [0, 1, 2, 3, 5, 6, 7, 8];

function statusOf(pct: number): GoalLike['status'] {
  return pct >= 100 ? 'done' : pct > 0 ? 'in_progress' : 'todo';
}

export function exampleGoals(): ExampleGoal[] {
  const goals: ExampleGoal[] = [
    {
      id: 'example-core',
      parent_goal_id: null,
      level: 'core',
      title: '균형 잡힌 2027년',
      status: 'in_progress',
      progress_pct: 0,
      position_index: 4,
      memo: null,
      target_date: '2027-12-31',
    },
  ];
  AREAS.forEach(([area, actions], areaIndex) => {
    const subId = `example-sub-${areaIndex}`;
    goals.push({
      id: subId,
      parent_goal_id: 'example-core',
      level: 'sub',
      title: area,
      status: 'in_progress',
      progress_pct: 0,
      position_index: SLOTS[areaIndex] as number,
      memo: null,
      target_date: null,
    });
    actions.forEach((title, actionIndex) => {
      const pct = SAMPLE_PROGRESS[areaIndex]?.[actionIndex] ?? 0;
      goals.push({
        id: `example-action-${areaIndex}-${actionIndex}`,
        parent_goal_id: subId,
        level: 'action',
        title,
        status: statusOf(pct),
        progress_pct: pct,
        position_index: SLOTS[actionIndex] as number,
        memo: null,
        target_date: null,
      });
    });
  });
  return goals;
}

export const EXAMPLE_BOARD = { title: '2027 청사진', year: 2027, format: '만다라트' } as const;

/** The example board laid out as a mandalart, with derived progress. */
export function exampleProjection() {
  return projectMandalart(exampleGoals());
}
