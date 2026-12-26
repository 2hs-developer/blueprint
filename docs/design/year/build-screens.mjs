// Builds screens.html: the screens as decided in D-52 to D-58.
// node docs/design/year/build-screens.mjs   (styles and shared pieces come from decide.html)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const decide = readFileSync(join(here, 'decide.html'), 'utf8');
const cut = (a, b) => decide.slice(decide.indexOf(a) + a.length, decide.indexOf(b));

const page = String.raw`
.phones{gap:32px 28px}
.phones .ph{zoom:.9}
.full{height:auto!important;min-height:844px}
.ph button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.ph button:focus-visible{outline:3px solid var(--accent);outline-offset:-3px;border-radius:12px}
/* one habit: name, rule, then the week. 28px marks leave about 8px around each letter. */
.h{display:flex;align-items:flex-start;padding:16px 12px 16px 4px;position:relative}
.h+.h:before{content:"";position:absolute;top:0;left:56px;right:16px;height:1px;background:var(--border)}
.h .ck{height:48px;margin-top:-12px}
.h .ck i{width:28px;height:28px;border-width:1.5px;display:flex;align-items:center;justify-content:center}
.h .tx{flex:1;padding-left:4px;line-height:24px}
.h .tx small{display:block;font-size:13px;line-height:20px;color:var(--small)}
.h .go{margin-top:2px}
.w{display:flex;gap:8px;margin-top:12px}
.w i{font-style:normal;width:28px;height:28px;border-radius:50%;font-size:13px;line-height:1;display:flex;align-items:center;justify-content:center;color:var(--small);border:1px solid #A3ABBA;flex:none}
.w .on{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:500}
.w .off{border-color:transparent}
.w .now{border:2px solid var(--text);color:var(--text);font-weight:700}
.old{width:342px;max-width:100%}
/* percent per area and per item */
.nine.mid div{height:88px}.nine.mid .c{font-size:16px;line-height:1.4}
.nine b{font-weight:500;font-size:16px;line-height:24px;color:var(--accent)}
.nine b.z0{color:var(--small);font-weight:400}
.it{padding:14px 16px 16px}
.it+.it{border-top:1px solid var(--border)}
.it .l{display:flex;justify-content:space-between;gap:12px;line-height:24px}
.it .bar{height:6px;margin-top:10px}.it .bar i{height:6px}
.it .r{white-space:nowrap}
.env{width:72px;height:72px;border-radius:50%;background:var(--soft);display:flex;align-items:center;justify-content:center;margin-bottom:24px}
.saved{background:var(--alt);border-radius:16px;padding:12px 16px;margin-top:20px}
.sk div{background:#E3E6EB}.sk .c{background:var(--soft)}
`;

const body = String.raw`
const phone=(h,m,c='',id='')=>'<figure><div class="ph '+c+'"'+(id?' id="'+id+'"':'')+'>'+h+'</div><figcaption>'+m+'</figcaption></figure>';
const D7='월화수목금토일';
const faint=I.tick.replace('#fff','#A3ABBA');
// [name, rule, plan (weekdays, or a number of times), done]
const TODAY=[['물 한 잔','매일, 아침','월화수목금토일','화목'],['근력 운동 10분','월, 수, 금','월수금','수'],['산책 20분','일주일에 3번, 저녁',3,'화'],['영어 한 문장','월, 화, 수, 목, 금','월화수목금','월화목'],['숙소 예약','3월 14일까지']];
const ticked=new Set();
const week=(p,done)=>typeof p==='number'
 ?Array(Math.max(p,done.length)).fill(0).map((_,i)=>'<i class="'+(i<done.length?'on':'')+'">'+(i+1)+'</i>').join('')
 :[...D7].map(d=>'<i class="'+(done.includes(d)?'on':!p.includes(d)?'off':d==='금'?'now':'')+'">'+d+'</i>').join('');
const habit=([n,r,p,done],i)=>{const t=ticked.has(i);return '<div class="h"><button class="ck '+(t?'on':'')+'" data-i="'+i+'" aria-pressed="'+t+'" aria-label="'+n+(t?', 했어요':', 아직 안 했어요')+'"><i>'+(t?I.tick:faint)+'</i></button><div class="tx">'+n+'<small>'+r+'</small>'+(p?'<div class="w">'+week(p,done+(t?'금':''))+'</div>':'')+'</div>'+go+'</div>'};
const todayScreen=()=>os('7:10')+'<div class="hd"><span class="sub">'+WISH+'</span><span class="tap">'+I.gear+'</span></div><div class="bd" style="padding-top:8px"><h1 style="margin-bottom:24px">3월 12일 금요일</h1><div class="card">'+TODAY.map(habit).join('')+'</div></div>'+tabs(0);

// (40+20+40)/8, (100+100+80)/8, 100/8, 20/8 and 500/64
const AR=[['몸',13],['여행',35],['검진',13],['영어',3],['식사',0],['잠',0],['돈',0],['마음',0]];
const IT=[['여행','여행 적금 모으기',80,''],['몸','물 한 잔',40,'146일'],['몸','산책 20분',40,'62번'],['몸','스트레칭',20,'73일'],['영어','영어 한 문장',20,'52번']];
const DONE=[['여행','여권 새로 만들기'],['여행','숙소 예약'],['검진','치과 예약']];
const planScreen=planTop('9칸 표')+'<div style="margin:20px 0 24px"><p>올해 진행률<span class="pct">8%</span></p><div class="bar"><i style="width:8%"></i></div><p class="cap" style="margin-top:8px">아직 시작하지 않은 일도 함께 셌어요.</p></div>'
 +nine('몸을 챙기고<br>엄마와<br>여행 가기',AR.map(([a,p])=>a+'<b class="'+(p?'':'z0')+'">'+p+'%</b>'),'mid')
 +'<h2 style="margin:32px 0 12px">하고 있는 일</h2><div class="card">'+IT.map(([a,n,p,c])=>'<div class="it"><p class="cap">'+a+'</p><div class="l"><span>'+n+'</span><span class="r">'+(c?'<span class="cap" style="margin-right:8px">'+c+'</span>':'')+'<span class="acc" style="font-weight:500">'+p+'%</span></span></div><div class="bar"><i style="width:'+p+'%"></i></div></div>').join('')+'</div>'
 +'<h2 style="margin:32px 0 12px">끝낸 일</h2><div class="card">'+DONE.map(([a,n])=>'<div class="it"><p class="cap">'+a+'</p><div class="l"><span>'+n+'</span><span class="acc" style="font-weight:500">끝냄</span></div></div>').join('')+'</div></div>'+tabs(1);

const LINE='내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어';
const mail=os('8:53')+back()+'<div class="bd" style="padding-top:32px"><div class="env"><svg width="36" height="36" fill="none" stroke="#2B59FF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="28" height="21" rx="4"/><path d="m5 11 13 10 13-10"/></svg></div><h1>메일을 확인해 주세요</h1><p style="margin-top:12px">harin@example.com</p><p class="sub" style="margin-top:4px">메일에 있는 버튼을 누르면 가입이 끝나요.</p><p class="cap" style="margin-top:24px">메일이 안 보이면 스팸함도 봐 주세요.</p></div><div class="foot" style="padding-bottom:12px"><div class="btn">메일함 열기</div><div class="link" style="margin-top:4px">메일 다시 보내기</div></div>';
const making=os('8:55')+'<div class="hd"></div><div class="bd"><h1>적어 둔 글로<br>계획을 만들고 있어요</h1><div class="saved" style="margin-bottom:24px">'+LINE+'</div>'+nine('2027년',Array(8).fill(''),'sk')+'</div>';

const sec=(id,t,p,h)=>'<section id="'+id+'"><h2>'+t+'</h2><p>'+p+'</p><div class="opts"><div class="opt"><div class="phones">'+h+'</div></div></div></section>';
document.querySelector('main').innerHTML='<div class="top"><h1>고친 화면 세 가지</h1><p>말씀하신 대로 고쳤습니다. 고르실 것은 없습니다. 어색한 곳만 알려 주세요.</p></div>'
 +sec('s1','1. 오늘 화면: 요일에 여백 주기','동그라미를 키워 글자 둘레를 넓히고, 습관마다 높이도 키웠습니다. 누르는 버튼에는 옅은 체크를 넣어 요일 동그라미와 구분했습니다. 왼쪽 체크를 눌러 보세요.',phone('','금요일 아침','','today'))
 +sec('s2','2. 계획 화면: 영역마다, 할 일마다 진행률','아홉 칸에는 영역의 진행률이, 아래에는 할 일의 진행률이 나옵니다. 할 일 위에 어느 영역인지 적었고, 많이 한 것부터 보입니다.',phone(planScreen,'6월 말, 아래로 내리면 나오는 부분까지 편 모습','full'))
 +sec('s3','3. 가입할 때: 메일 확인만','적은 글을 빼고 메일함을 여는 버튼을 넣었습니다. 적은 글은 다음 화면에서 보입니다.',phone(mail,'메일 확인하기')+phone(making,'메일을 확인하면 바로 만들기'));
const T=document.getElementById('today');
const draw=()=>{T.innerHTML=todayScreen()};draw();
T.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(!b)return;const i=+b.dataset.i;ticked.has(i)?ticked.delete(i):ticked.add(i);draw();T.querySelector('[data-i="'+i+'"]').focus({preventScroll:true})});
`;
writeFileSync(join(here, 'screens.html'), `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>고친 화면 세 가지</title>
<style>${cut('<style>', '</style>')}${page}</style>
</head>
<body>
<main></main>
<script>${cut('<script>', 'const ph=k=>')}${body}</script>
</body>
</html>
`);
