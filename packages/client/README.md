# packages/client — 웹·앱 공용 클라이언트 코드

웹(`apps/web`)과 앱(`apps/mobile`)이 함께 쓰는 것을 한곳에 둔다. 같은 화면을 두 번 만들어도 색·문구·동작이 어긋나지 않게 하기 위해서다.

| 파일 | 내용 |
| --- | --- |
| `src/theme/tokens.ts` | 디자인 토큰: 라이트·다크 색상(중립 캔버스 + Blueprint Cobalt), 간격, 라운드, 글자 크기, **통일 버튼 규격**(44px · 16px · 14px · 13px/800), 테마 3모드 해석 |
| `src/flows/steps.ts` | "한 화면에 질문 하나" 단계 흐름(답하면 요약 칩으로 접힘, 칩을 누르면 다시 열림) |
| `src/flows/onboarding.ts` | 내 정보 3문항(S-08)의 선택지·문구·기본값 |
| `src/flows/signup.ts` | 회원가입 단계(S-07S)와 가입 버튼 활성 조건 |
| `src/account/api.ts` | Supabase 계정 데이터 접근: 로그인·가입·프로필·테마·AI 연결 토큰 |
| `src/account/errors.ts` | 오류를 "무엇이 문제인지 + 다음에 할 일" 한국어 문구로 바꾼다 |
| `src/example-board.ts` | 둘러보기(S-07G)용 예시 보드. 기기에 저장하지 않는다 |
| `src/legal.ts` | 약관·개인정보처리방침 자리의 안내 문구(정식 전문은 공개 전에 확정) |

색상은 앱에 직접 적지 않고 이 토큰을 쓴다. 테스트가 두 테마의 글자 대비(WCAG AA 4.5:1)를 확인한다.

```powershell
pnpm --filter @blueprint/client test
```
