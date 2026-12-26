// Builds week.html: designs for the week marks, and the screens changed by D-52 to D-55.
// node docs/design/year/build-week.mjs   (shares styles and screens with year.html and decide.html)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const decide = readFileSync(join(here, 'decide.html'), 'utf8');
const cut = (a, b) => decide.slice(decide.indexOf(a) + a.length, decide.indexOf(b));
const css = cut('<style>', '</style>');
const screens = cut('<script>', 'const ph=k=>');

const page = String.raw`
.toc a.done .r{color:var(--small)}
.opts.two{grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}
.show{display:flex;flex-wrap:wrap;gap:8px 24px}
.show .wkc{width:342px;max-width:100%}
.key{padding-top:44px;display:grid;gap:8px;align-content:start}
.key p{display:flex;align-items:center;gap:8px;line-height:24px}
.key p>span:first-child{width:28px;display:flex;justify-content:center;flex:none}
.wkc .row,.wr{height:auto;min-height:64px;padding-top:10px;padding-bottom:10px}
.wkc button,.ph button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:left}
button.ck,button.row{padding:0}
.ph button.btn{width:100%;color:#fff;background:var(--accent);text-align:center}
.ph button.btn:disabled{background:#DDE1E8;color:var(--small)}
button:focus-visible{outline:3px solid var(--accent);outline-offset:2px;border-radius:12px}
.nm small{font-size:13px;color:var(--small);margin-left:8px}
.m{display:flex;gap:6px;margin-top:4px;min-height:24px;align-items:center}
.o{width:22px;height:22px;border-radius:50%;font-size:13px;line-height:1;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--outline);color:var(--small);flex:none}
.o.now:not(.on),.s.now:not(.on){border:2px solid var(--text);color:var(--text);font-weight:700}
.o.on{background:var(--accent);border-color:var(--accent);color:#fff}
.o.off{border-color:transparent}
.b .m{gap:8px}
.s{width:14px;height:14px;border-radius:50%;border:1.5px solid var(--outline);flex:none}
.s.on{background:var(--accent);border-color:var(--accent)}
.s.off{width:5px;height:5px;margin:0 4.5px;border:0;background:#8A93A3}
.d .head,.d .cols7{display:grid;grid-template-columns:repeat(7,18px);gap:2px;justify-items:center;align-items:center}
.d .head{justify-content:end;padding:0 12px 6px 0;font-size:13px;color:var(--small)}
.d .cols7{margin-left:8px;flex:none}
.d .nm small{display:block;margin:0;line-height:20px}
.d .row{padding-right:12px}
.scr{overflow-y:auto;scrollbar-width:thin}
.pick .row{width:100%;height:48px;padding:0 8px 0 16px}
.add{height:56px;width:100%;display:flex;align-items:center;justify-content:center;gap:8px;color:var(--accent)!important;border-top:1px solid var(--border)!important}
.pct2{font-size:13px;color:var(--accent);line-height:20px}
.nine.mid div{height:84px}.nine.mid .c{font-size:16px;line-height:1.4}
.full{height:auto!important}
.it{padding:12px 16px}
.it+.it{border-top:1px solid var(--border)}
.it div:first-child{display:flex;justify-content:space-between}
.it .bar{height:6px;margin-top:6px}.it .bar i{height:6px}

.saved{background:var(--alt);border-radius:16px;padding:12px 16px;margin-top:20px}
.sk div{background:#E3E6EB}.sk .c{background:var(--soft)}
.note{margin-top:16px;color:#454C59}
@media (max-width:480px){.key{padding-top:8px}}
`;

const body = String.raw`
const D7='월화수목금토일';
// kind: d = every day, w = chosen weekdays, n = times a week on any day
const HAB=[['물 한 잔','매일','d','월화수목금토일'],['근력 운동 10분','월, 수, 금','w','월수금'],['산책 20분','일주일에 3번','n',3]];
const WEEKS=[['조금 한 주, 금요일 아침',['화목','수','화']],['많이 한 주, 금요일 아침',['월화수목','월수','월목']]];
const ticked={};
const marks=(style,kind,plan,done)=>{
 const on=d=>done.includes(d);
 if(style==='d')return '<div class="cols7">'+[...D7].map(d=>on(d)?'<i class="s on"></i>':(kind!=='n'&&plan.includes(d))?'<i class="s'+(d==='금'?' now':'')+'"></i>':'<i></i>').join('')+'</div>';
 const c=style==='b'?'s':'o';
 if(kind==='n')return '<div class="m">'+Array(Math.max(plan,done.length)).fill(0).map((_,i)=>'<i class="'+c+(i<done.length?' on':'')+'" style="font-style:normal">'+(c==='o'?i+1:'')+'</i>').join('')+'</div>';
 return '<div class="m">'+[...D7].map(d=>{
  const st=on(d)?' on':plan.includes(d)?(d==='금'?' now':''):' off';
  if(style==='a'&&st===' off')return '';
  return '<i class="'+c+st+'" style="font-style:normal">'+(c==='o'?d:'')+'</i>';}).join('')+'</div>'};
const said=(name,rule,done)=>name+', '+rule+', 이번 주 '+(done.length?done.length+'번 했어요':'아직 안 했어요');
const week=(style,w)=>'<p class="wk">'+WEEKS[w][0]+'</p>'+(style==='d'?'<div class="head">'+[...D7].map(d=>'<span>'+d+'</span>').join('')+'</div>':'')
 +'<div class="card">'+HAB.map(([n,r,k,p],i)=>{const t=ticked[w+'-'+i];const done=WEEKS[w][1][i]+(t?'금':'');const m=marks(style,k,p,done);
  return '<div class="row"><button class="ck '+(t?'on':'')+'" data-t="'+w+'-'+i+'" aria-pressed="'+!!t+'" aria-label="'+said(n,r,done)+'"><i>'+(t?I.tick:'')+'</i></button><div class="nm">'+n+'<small>'+r+'</small>'+(style==='d'?'':m)+'</div>'+(style==='d'?m:'')+'</div>'}).join('')+'</div>';
const DES=[
 ['a','가','하는 날만 보이기',0,'오늘 표시를 빼면 모양이 두 가지뿐이다. 쉬는 날은 아예 보이지 않는다','쉬는 날에 운동하면 동그라미가 하나 끼어들어 줄이 밀린다',[['<i class="o on" style="font-style:normal">월</i>','한 날'],['<i class="o" style="font-style:normal">월</i>','안 한 날']]],
 ['c','나','쉬는 날은 글자만',1,'동그라미가 없는 날은 쉬는 날이라 바로 구분된다. 요일이 늘 같은 자리에 있어 쉬는 날에 해도 그 자리가 찬다','모양이 세 가지다. 오늘 표시까지 넣으면 넷이다',[['<i class="o on" style="font-style:normal">월</i>','한 날'],['<i class="o" style="font-style:normal">월</i>','안 한 날'],['<i class="o off" style="font-style:normal">월</i>','쉬는 날']]],
 ['b','다','쉬는 날은 아주 작은 점',0,'가장 가볍고 조용하다','무슨 요일인지 자리를 세어야 안다. 쉬는 날 점이 작아 눈이 나쁘면 잘 안 보인다',[['<i class="s on"></i>','한 날'],['<i class="s"></i>','안 한 날'],['<i class="s off"></i>','쉬는 날']]],
 ['d','라','요일을 위에 한 번만, 쉬는 날은 빈칸',0,'표처럼 줄이 맞고, 오늘 표시를 빼면 모양이 두 가지뿐이다','이름 쓸 자리가 좁고, 목록이 길면 맨 위 요일이 멀어진다. 요일을 안 정한 습관은 몇 번 남았는지 안 보인다',[['<i class="s on"></i>','한 날'],['<i class="s"></i>','안 한 날']]]];
const opt=(l,name,rec,plus,minus,show)=>'<div class="opt"><h3>'+l+'. '+name+(rec?'<em>추천</em>':'')+'</h3><dl><dt>좋은 점</dt><dd>'+plus+'</dd><dt>아쉬운 점</dt><dd>'+minus+'</dd></dl>'+show+'</div>';
const phone=(h,m,id='')=>'<figure><div class="ph"'+(id?' id="'+id+'"':'')+'>'+h+'</div><figcaption>'+m+'</figcaption></figure>';
const drawWeeks=()=>DES.map(([s,l,n,rec,p,m,key])=>opt(l,n,rec,p,m,'<div class="show '+s+'"><div class="wkc">'+week(s,0)+week(s,1)+'</div><div class="key">'+[...key,[s==='a'||s==='c'?'<i class="o now" style="font-style:normal">금</i>':'<i class="s now"></i>','오늘']].map(([i,t])=>'<p><span>'+i+'</span><span>'+t+'</span></p>').join('')+'</div></div>')).join('');

// 2. Where each item's percent goes. (40+20+40)/8, (100+100+80)/8, 100/8, 20/8; 500/64 = 8%.
const total='<div class="prog" style="height:auto;margin:16px 0 20px"><p>올해 진행률<span class="pct">8%</span><span class="cap">64개를 모두 셌어요</span></p><div class="bar"><i style="width:8%"></i></div></div>';
const AR=['몸','여행','검진','영어','식사','잠','돈','마음'],AP=[13,35,13,3,0,0,0,0];
const planA=planTop('9칸 표')+total+nine('몸을 챙기고<br>엄마와<br>여행 가기',AR.map((a,i)=>a+'<span class="pct2"'+(AP[i]?'':' style="color:var(--small)"')+'>'+AP[i]+'%</span>'),'mid')+'</div>'+tabs(1);
const IT=[['여행 적금 모으기',80,''],['물 한 잔',40,'146일'],['산책 20분',40,'62번'],['스트레칭',20,'73일'],['영어 한 문장',20,'52번']];
const planB=planTop('9칸 표').replace('class="bd"','class="bd scr"')+total+nine('몸을 챙기고<br>엄마와<br>여행 가기',AR,'mid')
 +'<h2 style="margin:24px 0 8px">하고 있는 일</h2><div class="card">'+IT.map(([n,p,c])=>'<div class="it"><div><span>'+n+(c?'<small class="cap" style="margin-left:8px">'+c+'</small>':'')+'</span><span class="acc">'+p+'%</span></div><div class="bar"><i style="width:'+p+'%"></i></div></div>').join('')+'</div>'
 +'<h2 style="margin:24px 0 8px">끝낸 일</h2>'+plain([['여권 새로 만들기','','<span class="acc" style="margin-right:4px">끝냄</span>'],['숙소 예약','','<span class="acc" style="margin-right:4px">끝냄</span>'],['치과 예약','','<span class="acc" style="margin-right:4px">끝냄</span>']],'s56')+'<div style="height:16px;flex:none"></div></div>'+tabs(1);

// 3. Start with three, choose more on the spot.
const AI3=['물 한 잔','산책 20분','여권 새로 만들기'];
const POOL={몸:['물 한 잔','산책 20분','스트레칭','물병 들고 다니기','계단으로 올라가기','점심 먹고 10분 걷기','근력 운동 10분','주말에 뒷산 오르기'],여행:['여권 새로 만들기','가고 싶은 곳 세 곳 적기','엄마에게 쉬는 날 묻기','여행 적금 모으기','숙소 예약','비행기표 알아보기','여행 가방 정리하기','사진첩 만들기'],검진:['건강 검진 날짜 잡기','치과 예약','안경 도수 확인하기','예방 주사 맞기','먹는 약 정리하기','혈압 재기','엄마 검진 함께 가기','검진 결과 모아 두기'],영어:['영어 한 문장','여행 영어 책 고르기','단어 5개 외우기','노래 한 곡 따라 부르기','영어 영상 10분 보기','공항에서 쓸 말 적기','길 묻는 연습','식당에서 주문하는 연습'],식사:['아침밥 먹기','채소 한 접시','커피는 한 잔만','저녁 8시 전에 먹기','도시락 싸기','간식 줄이기','장보기 목록 쓰기','새 요리 하나 배우기'],잠:['11시 30분에 눕기','휴대폰 멀리 두기','같은 시각에 일어나기','이불 정리하기','낮잠 20분만 자기','침실 불 낮추기','베개 바꾸기','자기 전에 씻기'],돈:['쓴 돈 적기','안 보는 구독 끊기','비상금 만들기','보험 살펴보기','적금 하나 고르기','한 달 예산 세우기','영수증 모으기','중고로 팔기'],마음:['일기 세 줄 쓰기','고마운 일 적기','혼자 걷는 시간 갖기','친구에게 연락하기','책 10쪽 읽기','하루 5분 쉬기','사진 한 장 찍기','취미 하나 찾기']};
const DAILY=['물 한 잔','스트레칭','물병 들고 다니기','계단으로 올라가기','점심 먹고 10분 걷기','영어 한 문장','단어 5개 외우기','아침밥 먹기','채소 한 접시','커피는 한 잔만','저녁 8시 전에 먹기','11시 30분에 눕기','휴대폰 멀리 두기','같은 시각에 일어나기','이불 정리하기','쓴 돈 적기','일기 세 줄 쓰기','고마운 일 적기','책 10쪽 읽기','하루 5분 쉬기'];
const sel=new Set(AI3.slice());
const plus='<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 4v12M4 10h12"/></svg>';
const firstB=first.replace('내일 아침부터 이 3개만 해요','내일 아침부터 이 3개로 시작해요').replace('나머지 61개는 나중에 하나씩 시작해요.','AI가 먼저 하기 좋은 것으로 골랐어요.').replace(/<\/div><\/div><div class="foot">/,'<button class="add" data-more>'+plus+'더 고르기</button></div></div><div class="foot">');
const ruleOf=n=>n==='산책 20분'?'일주일에 3번':n==='근력 운동 10분'?'월, 수, 금':n==='주말에 뒷산 오르기'?'토':n==='여권 새로 만들기'?'1월 8일까지':DAILY.includes(n)?'매일':'';
const pickRow=n=>'<button class="row p" data-p="'+n+'" role="checkbox" aria-checked="'+sel.has(n)+'"><span class="nm">'+n+(ruleOf(n)?'<small>'+ruleOf(n)+'</small>':'')+'</span><span class="ck sq '+(sel.has(n)?'on':'')+'"><i>'+(sel.has(n)?I.tick:'')+'</i></span></button>';
const pick=()=>os('9:01')+back()+'<div class="bd scr pick"><h1>더 하고 싶은 걸 골라요</h1><p class="sub" style="margin-top:4px">고르지 않은 것은 계획에 그대로 있어요.</p><p class="cap gt">AI가 고른 3개</p><div class="card">'+AI3.map(pickRow).join('')+'</div>'
 +Object.entries(POOL).map(([a,l])=>'<p class="cap gt">'+a+'</p><div class="card">'+l.filter(n=>!AI3.includes(n)).map(pickRow).join('')+'</div>').join('')+'<div style="height:16px;flex:none"></div></div><div class="foot" style="padding-top:12px"><button class="btn" '+(sel.size?'':'disabled')+'>'+(sel.size?sel.size+'개로 시작하기':'하나 이상 골라 주세요')+'</button></div>';
const morning=()=>{const l=[...sel].filter(n=>ruleOf(n)!=='토');const row=n=>{const m=DAILY.includes(n)?marks('c','d','금토일',''):n==='산책 20분'?marks('c','n',3,''):n==='근력 운동 10분'?marks('c','w','금',''):'';const s=ruleOf(n);
  return '<div class="row wr"><span class="ck"><i></i></span><div class="nm">'+n+(s?'<small>'+s+'</small>':'')+m+'</div>'+go+'</div>'};
 return os('7:20')+'<div class="hd"><span class="sub">'+WISH+'</span><span class="tap">'+I.gear+'</span></div><div class="bd scr" style="padding-top:8px"><h1 style="margin-bottom:24px">1월 1일 금요일</h1>'+(l.length?'<div class="card">'+l.map(row).join('')+'</div>':'')+'<p class="under">나머지 '+(64-sel.size)+'개는 계획에 있어요.</p></div>'+tabs(0)};

// 4. One line before signing up; the app remembers it.
const LINE='내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어';
const w1=write('8:50',0).replace('적은 글은 아직 이 휴대폰에만 있어요.','가입하거나 로그인하면 계정에 저장하고,<br>바로 계획으로 만들어 드려요.');
const w2=signup('8:52',0).replace('가입하면 적은 글로 계획을 만들어요.','적어 둔 글은 잘 가지고 있어요.').replace('<p class="cap lb">이메일 주소','<div class="saved">'+LINE+'</div><p class="cap lb">이메일 주소');
const wm=os('8:53')+'<div class="hd"></div><div class="bd"><h1>메일을 확인해 주세요</h1><p class="sub" style="margin-top:4px">메일의 버튼을 누르면 바로 계획을 만들어요.</p><div class="saved">'+LINE+'</div><p class="cap" style="margin-top:8px">harin@example.com으로 보냈어요.</p></div><div class="foot"><div class="link">메일 다시 보내기</div></div>';
const w3=os('8:55')+'<div class="hd"></div><div class="bd"><h1>적어 둔 글로<br>계획을 만들고 있어요</h1><div class="saved" style="margin-bottom:24px">'+LINE+'</div>'+nine('2027년',Array(8).fill(''),'sk')+'</div>';

const TOC=[['q1','1','요일을 어떤 모양으로 보여 줄까요?','나. 쉬는 날은 글자만'],['q2','2','항목마다 진행률을 어디에 적을까요?','나. 할 일마다'],['q3','','고친 화면: 3개로 시작하고 더 고르기','보기만'],['q4','','고친 화면: 가입 전에 한 줄 적기','보기만']];
document.querySelector('main').innerHTML='<div class="top"><h1>고르실 것 두 가지</h1><p>1번과 2번만 고르시면 됩니다. 파란 글씨가 제 추천입니다. 아래 두 화면은 말씀대로 고친 것입니다.</p></div><nav class="toc">'
 +TOC.map(([h,n,t,r])=>'<a href="#'+h+'" class="'+(n?'':'done')+'"><span class="n">'+n+'</span><span>'+t+'</span><span class="r">'+r+'</span></a>').join('')+'</nav>'
 +'<section id="q1"><h2>1. 요일을 어떤 모양으로 보여 줄까요?</h2><p>습관은 세 가지로 정할 수 있습니다. 매일, 요일을 정해서, 요일 없이 일주일에 몇 번. 요일을 안 정한 습관은 정한 횟수만큼 동그라미가 있고, 할 때마다 하나씩 찹니다. 왼쪽 동그라미를 눌러 보세요. 오늘(금요일)이 채워집니다.</p><div class="opts two" id="weeks"></div></section>'
 +'<section id="q2"><h2>2. 항목마다 진행률을 어디에 적을까요?</h2><p>전체 진행률은 말씀대로 64개를 모두 셉니다. 6월 말, 8개를 시작한 사람의 화면입니다.</p><div class="opts two">'
 +opt('가','아홉 칸 안에 영역마다',0,'한 화면에서 전체가 다 보인다','영역도 할 일 8개의 평균이라 숫자가 낮다. 무엇을 다 해 가는지는 안 보인다','<div class="phones">'+phone(planA,'칸마다 %')+'</div>')
 +opt('나','표 아래에 할 일마다',1,'다 해 가는 일이 맨 위에 보인다. 끝낸 일도 쌓인다','시작한 8개만 나온다. 습관은 1년 기준이라 하루도 안 빠져도 6월 말에 50%쯤이다. 그래서 한 날도 함께 적었다','<div class="phones">'+phone(planB,'아래로 내리면 이어지는 부분까지 편 모습').replace('class="ph"','class="ph full"')+'</div>')+'</div></section>'
 +'<section id="q3"><h2>고친 화면: 3개로 시작하고 더 고르기</h2><p>AI가 3개를 골라 두고, 더 하고 싶으면 그 자리에서 고릅니다. 가운데 화면에서 네모를 눌러 보세요. 다음 날 아침 화면이 함께 바뀝니다. 첫 주는 시작한 날부터만 셉니다.</p><div class="opts"><div class="opt"><div class="phones">'+phone(firstB,'1. AI가 고른 3개')+phone('','2. 더 고르기를 누르면','pick')+phone('','3. 다음 날 아침','morning')+'</div></div></div></section>'
 +'<section id="q4"><h2>고친 화면: 가입 전에 한 줄 적기</h2><p>적은 글을 앱이 기억합니다. 가입하고 메일을 확인하거나 로그인하면, 다시 묻지 않고 바로 계획을 만듭니다.</p><div class="opts"><div class="opt"><div class="phones p4">'+phone(w1,'1. 한 줄 적기')+phone(w2,'2. 가입하기')+phone(wm,'3. 메일 확인하기')+phone(w3,'4. 바로 만들기')+'</div></div></div></section>';
const redraw=(el,h)=>{const s=el.querySelector('.scr');const y=s?s.scrollTop:0;el.innerHTML=h;const t=el.querySelector('.scr');if(t)t.scrollTop=y};
const W=document.getElementById('weeks'),P=document.getElementById('pick'),M=document.getElementById('morning');
const all=()=>{W.innerHTML=drawWeeks();redraw(P,pick());redraw(M,morning())};
all();
document.addEventListener('click',e=>{
 if(e.target.closest('[data-more]'))P.scrollIntoView({behavior:'smooth',block:'center'});
 const t=e.target.closest('[data-t]'),p=e.target.closest('[data-p]');
 if(t){const all4=[...document.querySelectorAll('[data-t]')],i=all4.indexOf(t);ticked[t.dataset.t]=!ticked[t.dataset.t];W.innerHTML=drawWeeks();document.querySelectorAll('[data-t]')[i].focus({preventScroll:true})}
 if(p){const n=p.dataset.p;sel.has(n)?sel.delete(n):sel.add(n);redraw(P,pick());redraw(M,morning());P.querySelector('[data-p="'+n+'"]').focus({preventScroll:true})}
});
`;
writeFileSync(join(here, 'week.html'), `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>고르실 것 두 가지</title>
<style>${css}${page}</style>
</head>
<body>
<main></main>
<script>${screens}${body}</script>
</body>
</html>
`);
