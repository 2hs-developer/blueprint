// Builds plan.html: when the plan screen appears, tapped through on three days of the year.
// node docs/design/year/build-plan.mjs   (styles and shared pieces come from decide.html)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const decide = readFileSync(join(here, 'decide.html'), 'utf8');
const cut = (a, b) => decide.slice(decide.indexOf(a) + a.length, decide.indexOf(b));

const page = String.raw`
/* whole-pixel line heights, so nothing below them lands on a fraction */
h1{line-height:32px}h2{line-height:28px}.top h1{line-height:38px}section>h2{line-height:32px}.opt h3{line-height:28px}figcaption{line-height:22px}.ph figcaption{line-height:20px}
.phones{gap:32px 28px}
.phones .ph{zoom:1}
.full{height:auto!important;min-height:844px}
.ph button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.ph button:focus-visible{outline:3px solid var(--accent);outline-offset:-3px;border-radius:12px}
.demo{display:flex;flex-wrap:wrap;gap:24px 40px;align-items:flex-start}
.side2{flex:1;min-width:260px;max-width:480px}
.side2 h3{margin-bottom:8px}.side2 p{line-height:24px}
.days{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 24px}
.days button{font:inherit;height:48px;padding:0 20px;border-radius:12px;border:0;background:#fff;color:var(--text);cursor:pointer}
.days button[aria-pressed=true]{background:var(--text);color:#fff}
.days button:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.steps{list-style:none;margin-top:24px;display:grid;gap:0;background:#fff;border-radius:16px;overflow:hidden}
.steps li{padding:16px 20px;display:grid;grid-template-columns:88px 1fr;gap:12px;line-height:24px}
.steps li+li{border-top:1px solid var(--border)}
.steps span:first-child{color:#454C59}
#live{height:844px;border-radius:32px}#sp{min-height:72px}#live .bd{overflow-y:auto;scrollbar-width:none}
.tabs button{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:13px;color:var(--small)}
.tabs button.on{color:var(--accent)}
.hd1{display:flex;justify-content:space-between;align-items:center;min-height:48px}
/* one habit: name, rule, then the week. 32px marks with 14px letters centre exactly at 100%, see check-align.mjs. */
.h{display:flex;align-items:flex-start;padding:16px 12px 16px 4px;position:relative}
.h+.h:before{content:"";position:absolute;top:0;left:56px;right:16px;height:1px;background:var(--border)}
.h .ck{height:48px;margin-top:-12px}
.h .ck i{width:28px;height:28px;border-width:1.5px;display:flex;align-items:center;justify-content:center}
.h .tx{flex:1;padding-left:4px;line-height:24px}
.h .tx small{display:block;font-size:13px;line-height:20px;color:var(--small)}
.h .go{margin-top:2px}
.w{display:flex;gap:4px;margin-top:12px}
.w i{font-style:normal;width:32px;height:32px;border-radius:50%;font-size:14px;line-height:32px;text-align:center;color:var(--small);box-shadow:inset 0 0 0 1px #A3ABBA;flex:none}
.w .on{background:var(--accent);box-shadow:none;color:#fff;font-weight:500}
.w .off{box-shadow:none}
.w .now{box-shadow:inset 0 0 0 2px var(--text);color:var(--text);font-weight:700}
.old{width:342px;max-width:100%}
/* percent per area and per item */
.nine.mid div{height:88px}.nine.mid .c{font-size:16px;line-height:24px}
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
const AREA=['몸','여행','검진','영어','식사','잠','돈','마음'];
const WATER=['물 한 잔','매일, 아침','월화수목금토일'],WALK3=['산책 20분','일주일에 3번, 저녁',3],STR=['스트레칭','매일, 아침','월화수목금토일'],ENG=['영어 한 문장','월, 화, 수, 목, 금','월화수목금'],PASS=['여권 새로 만들기','1월 8일까지'];
// Area numbers are the mean of its eight items; the total is the mean of all 64.
const DAY={
 jan:{label:'1월 1일, 첫날',time:'7:20',date:'1월 1일 금요일',now:'금',from:'금토일',rows:[[...WATER,''],[...WALK3,''],[...PASS]],total:0,area:[0,0,0,0,0,0,0,0],
  doing:[['몸','물 한 잔',0,''],['몸','산책 20분',0,''],['여행','여권 새로 만들기',0,'']],done:[]},
 jun:{label:'6월 30일, 반년',time:'21:10',date:'6월 30일 수요일',now:'수',rows:[[...WATER,'월화'],[...STR,'화'],[...WALK3,'월'],[...ENG,'월화']],total:8,area:[13,35,13,3,0,0,0,0],
  doing:[['여행','여행 적금 모으기',80,''],['몸','물 한 잔',40,'146일'],['몸','산책 20분',40,'62번'],['몸','스트레칭',20,'73일'],['영어','영어 한 문장',20,'52번']],done:[['여행','여권 새로 만들기'],['여행','숙소 예약'],['검진','치과 예약']]},
 dec:{label:'12월 29일, 연말',time:'20:30',date:'12월 29일 수요일',now:'수',rows:[[...WATER,'월화'],[...STR,'월'],[...WALK3,'월화'],[...ENG,'월']],total:18,area:[25,63,25,5,0,0,13,13],
  doing:[['몸','물 한 잔',82,'298일'],['몸','산책 20분',78,'121번'],['몸','스트레칭',41,'151일'],['영어','영어 한 문장',40,'104번']],done:[['여행','엄마와 제주도 다녀오기'],['여행','여행 적금 모으기'],['여행','여권 새로 만들기'],['여행','숙소 예약'],['여행','비행기표 알아보기'],['검진','치과 예약'],['검진','건강 검진 받기'],['돈','안 보는 구독 끊기'],['마음','사진첩 만들기']]}};
let day='jun',tab=0;const ticked=new Set();
const nav=n=>'<div class="tabs">'+[['오늘',I.today],['계획',I.plan]].map(([l,i],k)=>'<button data-tab="'+k+'" class="'+(n===k?'on':'')+'"'+(n===k?' aria-current="page"':'')+'>'+i+l+'</button>').join('')+'</div>';
const gear='<span class="tap" style="margin-right:-12px">'+I.gear+'</span>';
const week=(d,p,done)=>typeof p==='number'
 ?Array(Math.max(p,done.length)).fill(0).map((_,i)=>'<i data-mark class="'+(i<done.length?'on':'')+'">'+(i+1)+'</i>').join('')
 :[...D7].map(x=>'<i data-mark class="'+(done.includes(x)?'on':!p.includes(x)||(d.from&&!d.from.includes(x))?'off':x===d.now?'now':'')+'">'+x+'</i>').join('');
const habit=d=>([n,s,p,done],i)=>{const k=day+i,on=ticked.has(k);return '<div class="h"><button class="ck '+(on?'on':'')+'" data-i="'+k+'" aria-pressed="'+on+'" aria-label="'+n+(on?', 했어요':', 아직 안 했어요')+'"><i>'+(on?I.tick:faint)+'</i></button><div class="tx">'+n+'<small>'+s+'</small>'+(p?'<div class="w">'+week(d,p,done+(on?d.now:''))+'</div>':'')+'</div>'+go+'</div>'};
const todayView=d=>os(d.time)+'<div class="bd" style="padding-bottom:24px"><div class="hd1" style="margin-bottom:16px"><h1>'+d.date+'</h1>'+gear+'</div><div class="card">'+d.rows.map(habit(d)).join('')+'</div></div>'+nav(0);
const planView=d=>os(d.time)+'<div class="bd" style="padding-bottom:24px"><div class="hd1"><h1>2027년</h1>'+gear+'</div><p style="line-height:24px;color:var(--small)">'+WISH+'</p>'
 +'<div class="hd1" style="margin:12px 0 4px"><span class="tap" style="gap:4px">9칸 표'+I.down+'</span><span class="tap" style="justify-content:flex-end">인쇄</span></div>'
 +nine('<span>전체</span><b class="'+(d.total?'':'z0')+'">'+d.total+'%</b>',AREA.map((x,i)=>x+'<b class="'+(d.area[i]?'':'z0')+'">'+d.area[i]+'%</b>'),'mid')
 +'<p class="cap" style="margin-top:12px;text-align:center">아직 시작하지 않은 일도 함께 셌어요.</p>'
 +'<h2 style="margin:32px 0 12px">하고 있는 일</h2><div class="card">'+d.doing.map(([x,n,p,c])=>'<div class="it"><p class="cap">'+x+'</p><div class="l"><span>'+n+'</span><span class="r">'+(c?'<span class="cap" style="margin-right:8px">'+c+'</span>':'')+'<span class="'+(p?'acc':'sub')+'" style="font-weight:500">'+p+'%</span></span></div><div class="bar"><i style="width:'+p+'%"></i></div></div>').join('')+'</div>'
 +(d.done.length?'<h2 style="margin:32px 0 12px">끝낸 일</h2><div class="card">'+d.done.map(([x,n])=>'<div class="it"><p class="cap">'+x+'</p><div class="l"><span>'+n+'</span><span class="acc" style="font-weight:500">끝냄</span></div></div>').join('')+'</div>':'')+'</div>'+nav(1);
document.querySelector('main').innerHTML='<div class="top"><h1>계획 화면은 언제 나오나</h1><p>날짜를 고르고, 휴대폰 아래의 <b style="font-weight:500">오늘</b>과 <b style="font-weight:500">계획</b>을 눌러 보세요.</p></div>'
 +'<section style="padding-top:32px"><div class="days">'+Object.entries(DAY).map(([k,d])=>'<button data-day="'+k+'">'+d.label+'</button>').join('')+'</div><div class="demo"><figure><div class="ph" id="live"></div></figure><div class="side2"><h3 id="st" style="font-size:20px;line-height:28px"></h3><p id="sp" style="color:#454C59"></p>'
 +'<ul class="steps"><li><span>처음 한 번</span><span>한 줄 적기, 가입, 할 일 3개로 시작</span></li><li><span>날마다</span><span>앱을 열면 <b style="font-weight:500">오늘</b>이 나온다. 할 일을 하고 누른다</span></li><li><span>가끔</span><span>아래의 <b style="font-weight:500">계획</b>을 누른다. 얼마나 왔는지 보고, 할 일을 더한다</span></li><li><span>연말</span><span><b style="font-weight:500">계획</b>에서 한 해를 돌아보고, 이어 갈 것을 고른다</span></li></ul></div></div></section>';
const L=document.getElementById('live');
const SAY=[['지금 보는 것은 오늘 화면','앱을 열면 늘 이 화면이 먼저 나옵니다. 날마다 쓰는 곳이라 오늘 할 일만 있습니다.'],['지금 보는 것은 계획 화면','한 해가 궁금할 때 아래의 계획을 눌러서 봅니다. 맨 위는 계획의 기간이고, 처음에 적은 바람은 그 아래에 작게 있습니다. 아래로 내리면 할 일마다의 진행률이 나옵니다.']];
const draw=()=>{const s=L.querySelector('.bd');const y=s?s.scrollTop:0;L.innerHTML=(tab?planView:todayView)(DAY[day]);L.querySelector('.bd').scrollTop=y;document.getElementById('st').textContent=SAY[tab][0];document.getElementById('sp').textContent=SAY[tab][1];document.querySelectorAll('[data-day]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.day===day))};
draw();
document.addEventListener('click',e=>{const q=s=>e.target.closest(s);let b;
 if(b=q('[data-day]')){day=b.dataset.day;L.innerHTML='';draw()}
 else if(b=q('[data-tab]')){tab=+b.dataset.tab;L.innerHTML='';draw();L.querySelector('[data-tab="'+tab+'"]').focus({preventScroll:true})}
 else if(b=q('[data-i]')){const k=b.dataset.i;ticked.has(k)?ticked.delete(k):ticked.add(k);draw();L.querySelector('[data-i="'+k+'"]').focus({preventScroll:true})}});
`;
writeFileSync(join(here, 'plan.html'), `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>계획 화면은 언제 나오나</title>
<style>${cut('<style>', '</style>')}${page}</style>
</head>
<body>
<main></main>
<script>${cut('<script>', 'const ph=k=>')}${body}</script>
</body>
</html>
`);
