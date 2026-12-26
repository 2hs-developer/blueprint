// The plan of the approved screens (docs/design/flows/start.html): eight areas
// of eight, so the app can be laid over them.
import { addDays } from '@blueprint/core';

// name|how often|when: d daily, w weekdays, n times a week, o once in N days; a morning, p evening
const POOL = {
  몸: '물 한 잔|d|a;스트레칭|d|a;산책 20분|n3|p;물병 들고 다니기|d;계단으로 올라가기|w12345;점심 먹고 10분 걷기|w12345;근력 운동 10분|w135|p;주말에 뒷산 오르기|w6|a',
  여행: '여권 새로 만들기|o7;가고 싶은 곳 세 곳 적기|o14;엄마에게 쉬는 날 묻기|o10;여행 적금 모으기|o30;숙소 예약|o72;비행기표 알아보기|o60;여행 가방 정리하기|o120;사진첩 만들기|o200',
  검진: '건강 검진 날짜 잡기|o20;치과 예약|o30;안경 도수 확인하기|o45;예방 주사 맞기|o50;먹는 약 정리하기|o14;혈압 재기|w7|a;엄마 검진 함께 가기|o90;검진 결과 모아 두기|o100',
  영어: '영어 한 문장|w12345;여행 영어 책 고르기|o20;단어 5개 외우기|d;노래 한 곡 따라 부르기|n1;영어 영상 10분 보기|n2|p;공항에서 쓸 말 적기|o80;길 묻는 연습|n1;식당에서 주문하는 연습|n1',
  식사: '아침밥 먹기|d|a;채소 한 접시|d;커피는 한 잔만|d;저녁 8시 전에 먹기|d|p;도시락 싸기|n2|a;간식 줄이기|d;장보기 목록 쓰기|w6;새 요리 하나 배우기|o60',
  잠: '11시 30분에 눕기|d|p;휴대폰 멀리 두기|d|p;같은 시각에 일어나기|d|a;이불 정리하기|d|a;낮잠 20분만 자기|w67;침실 불 낮추기|d|p;베개 바꾸기|o30;자기 전에 씻기|d|p',
  돈: '쓴 돈 적기|d|p;안 보는 구독 끊기|o14;비상금 만들기|o150;보험 살펴보기|o60;적금 하나 고르기|o20;한 달 예산 세우기|o10;영수증 모으기|d;중고로 팔기|o40',
  마음: '일기 세 줄 쓰기|d|p;고마운 일 적기|d|p;혼자 걷는 시간 갖기|n1;친구에게 연락하기|n1;책 10쪽 읽기|d|p;하루 5분 쉬기|d;사진 한 장 찍기|d;취미 하나 찾기|o60',
};
const FIRST = ['물 한 잔', '산책 20분', '여권 새로 만들기'];

export function exampleDraft(startDay) {
  let id = 0;
  const areas = Object.entries(POOL).map(([title, items]) => ({
    title,
    items: items.split(';').map((text) => {
      const [name, often, when] = text.split('|');
      const rest = often.slice(1);
      return {
        id: `a${(id += 1)}`,
        title: name,
        repeat:
          often[0] === 'd'
            ? { kind: 'daily' }
            : often[0] === 'w'
              ? { kind: 'weekdays', weekdays: [...rest].map(Number) }
              : often[0] === 'n'
                ? { kind: 'weekly_count', times_per_week: Number(rest) }
                : null,
        time_of_day: when === 'a' ? 'morning' : when === 'p' ? 'evening' : 'any',
        due_date: often[0] === 'o' ? addDays(startDay, Number(rest)) : null,
        ask: false,
      };
    }),
  }));
  const all = areas.flatMap(({ items }) => items);
  return {
    wish: '몸을 챙기고 엄마와 여행 가기',
    end_day: null,
    areas,
    starters: FIRST.map((name) => all.find(({ title }) => title === name).id),
  };
}
