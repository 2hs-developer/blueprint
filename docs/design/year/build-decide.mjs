// Builds decide.html: the four open decisions as one self-contained page with live screens.
// node docs/design/year/build-decide.mjs   (screens come from year.html, fonts are embedded)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fonts = join(here, '../../../apps/web/node_modules/pretendard/dist/web/static/woff2-subset');
const source = readFileSync(join(here, 'year.html'), 'utf8');
const between = (a, b) => source.slice(source.indexOf(a) + a.length, source.indexOf(b));
const css = between('<style>', '</style>').replace(/@font-face\{[^}]*\}\s*/g, '');
const screens = between('<script>', "document.getElementById('single')");
const face = [[400, 'Regular'], [500, 'Medium'], [700, 'Bold']].map(([w, n]) =>
  `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(fonts, `Pretendard-${n}.subset.woff2`)).toString('base64')}) format("woff2")}`).join('\n');

const page = String.raw`
body{width:auto;padding:0;background:#E9ECF1}
main{max-width:1120px;margin:0 auto;padding:40px 24px 96px}
.top h1{font-size:28px;line-height:1.35}
.top p{margin-top:8px;color:#454C59}
.toc{margin-top:24px;background:#fff;border-radius:16px;overflow:hidden}
.toc a{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:center;min-height:56px;padding:12px 20px;color:var(--text);text-decoration:none}
.toc a+a{border-top:1px solid var(--border)}
.toc .n{color:var(--small)}
.toc .r{color:var(--accent);text-align:right}
section{padding-top:72px}
section>h2{font-size:24px;line-height:1.35}
section>p{margin-top:8px;color:#454C59;max-width:680px}
.opts{margin-top:24px;display:grid;gap:24px}
.opts.side{grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}
.opt{background:#DDE2EA;border-radius:24px;padding:24px 20px}
.opt h3{font-size:20px;line-height:1.4;font-weight:700}
.opt h3 em{font-style:normal;font-weight:400;color:var(--accent);margin-left:8px;font-size:16px;white-space:nowrap}
.opt dl{margin:12px 0 20px;display:grid;grid-template-columns:auto 1fr;gap:4px 12px}
.opt dt{color:#454C59}
.phones{display:flex;flex-wrap:wrap;gap:24px 20px}
.phones .ph{zoom:.77;border-radius:32px}
.weeks{width:100%}
figcaption{margin-top:10px;font-size:15px;color:var(--text)}
figcaption span{font-size:15px;color:#454C59}
.opt .card.big{zoom:1;width:100%;max-width:342px}
.wk{font-size:15px;margin:16px 0 8px;color:#454C59}
@media (max-width:480px){main{padding:24px 12px 72px}.opt{padding:20px 12px}.toc a{grid-template-columns:20px 1fr}.toc .r{grid-column:2;text-align:left}}
`;

const body = String.raw`
const ph=k=>'<div class="ph">'+S[k]+'</div>';
const fig=(k,m,d='')=>'<figure>'+ph(k)+'<figcaption>'+m+'<span>'+d+'</span></figcaption></figure>';
const wk=(k,v)=>'<div class="card big">'+[['물 한 잔',v[0],7,'일'],['스트레칭',v[1],7,'일'],['산책 20분',v[2],3,'번']].map(([n,on,g,u])=>'<div class="row"><span class="ck"><i></i></span><div class="nm">'+n+(k===2?'<div class="wd">'+[...'월화수목금토일'].map(d=>'<i class="'+(on.includes(d)?'on':'')+'"></i>').join('')+'</div>':'<p class="cap">'+(k?good(on.length+u):'이번 주 '+on.length+'/'+g)+'</p>')+'</div>'+go+'</div>').join('')+'</div>';
const low=['화목','화','수'],high=['월화수목금토','월화수목토','월수토'];
const weeks=k=>'<div class="weeks"><p class="wk">조금 한 주</p>'+wk(k,low)+'<p class="wk">많이 한 주</p>'+wk(k,high)+'</div>';
const opt=(l,name,rec,plus,minus,show)=>'<div class="opt"><h3>'+l+'. '+name+(rec?'<em>추천</em>':'')+'</h3><dl><dt>좋은 점</dt><dd>'+plus+'</dd><dt>아쉬운 점</dt><dd>'+minus+'</dd></dl><div class="phones">'+show+'</div></div>';
const Q=[
 ['처음에 몇 개로 시작할까요?','AI가 만든 계획에는 할 일이 64개까지 들어갑니다. 첫날 아침에 무엇이 보일지 정합니다.','가. AI가 고른 3개',0,[
  opt('가','AI가 고른 3개로 시작',1,'고민 없이 바로 시작하고, 첫날이 가볍다','의욕이 큰 사람은 계획이 줄었다고 느낄 수 있다',fig('s2','전날 밤, 계획이 만들어졌다')+fig('s3','다음 날 아침')),
  opt('나','내가 고른 만큼 시작',0,'처음부터 하고 싶은 만큼 할 수 있다','첫날 밤에 64개를 훑어야 하고, 많이 고르기 쉽다',fig('own','전날 밤, 직접 9개를 골랐다')+fig('own9','다음 날 아침'))]],
 ['이번 주에 한 것을 어떻게 보여 줄까요?','습관 이름 아래에 날마다 보이는 작은 글입니다. 거의 못 한 주에 어떻게 느껴지는지가 중요합니다.','나. 한 것만 글로',1,[
  opt('가','목표와 함께 숫자로',0,'얼마나 남았는지 바로 보인다','“1/7”은 못 한 6일이 먼저 보인다',weeks(0)),
  opt('나','한 것만 글로',1,'조금만 해도 한 것이 보인다','남은 횟수는 할 일을 눌러야 보인다',weeks(1)),
  opt('다','날마다 점으로',0,'무슨 요일에 했는지 보인다','빈 점이 많으면 못 한 날이 눈에 띈다',weeks(2))]],
 ['올해 전체 진행률을 보여 줄까요?','6월 말, 할 일 64개 중 7개를 시작해 꾸준히 한 사람의 화면입니다. 할 일 하나하나를 막대로 적는 것은 어느 쪽이든 그대로입니다. “다”는 전에 모든 목표를 숫자로 보자고 하신 것과 일부 다릅니다.','다. 보여 주지 않기',1,[
  opt('가','64개를 모두 세서 보여 주기',0,'계획 전체에서 어디쯤인지 안다','반년을 잘해도 7%다',fig('s7a','할 일을 하나 더 시작하면','7% 그대로')),
  opt('나','시작한 것만 세서 보여 주기',0,'한 만큼 숫자가 크다','새로 시작하면 숫자가 떨어진다',fig('s7','할 일을 하나 더 시작하면','60%에서 53%로 내려감')),
  opt('다','보여 주지 않고 한 것만 적기',1,'숫자 때문에 힘이 빠질 일이 없다','한눈에 보는 숫자 하나가 없다',fig('s7c','할 일을 하나 더 시작하면','바뀌는 숫자가 없음'))]],
 ['가입하기 전에 한 줄 적어 보게 할까요?','어느 쪽이든 내 계획은 가입한 뒤에 만들어집니다. 순서만 다릅니다.','가. 먼저 적고 가입',0,[
  opt('가','먼저 적고 가입',1,'하고 싶은 말을 먼저 해서 가입할 이유가 생긴다','적은 뒤에 가입하라고 해서 번거롭게 느낄 수 있다',fig('s1','1. 한 줄 적기')+fig('join1','2. 가입하기')+fig('s2','3. 내 계획 보기')),
  opt('나','먼저 가입하고 적기',0,'흔한 방식이라 단순하다','무엇을 얻는지 모르는 채 이메일부터 적는다',fig('join2','1. 가입하기')+fig('write2','2. 한 줄 적기')+fig('s2','3. 내 계획 보기'))]]];
const YEAR=[['s1','가입하기 전','12월 31일 밤'],['s2','계획을 처음 본다','12월 31일 밤'],['s2b','한 칸을 눌러 본다','12월 31일 밤'],['s3','첫 아침','1월 1일'],['item1','여권을 반쯤 했다','1월 5일'],['s4','보통날 아침','3월 10일'],['s5','거의 못 한 주','5월 16일 밤'],['s6','22일 만에 다시 열었다','6월 7일'],['s7','반년이 지났다','6월 30일'],['area','몸 칸을 열었다','6월 30일'],['item2','산책을 다시 본다','6월 30일'],['s8','한 해를 마치며','12월 29일']];
document.querySelector('main').innerHTML='<div class="top"><h1>정하실 것 네 가지</h1><p>번호마다 하나만 고르시면 됩니다. 파란 글씨가 제 추천입니다.</p></div><nav class="toc">'
 +Q.map((q,i)=>'<a href="#q'+(i+1)+'"><span class="n">'+(i+1)+'</span><span>'+q[0]+'</span><span class="r">'+q[2]+'</span></a>').join('')+'</nav>'
 +Q.map((q,i)=>'<section id="q'+(i+1)+'"><h2>'+(i+1)+'. '+q[0]+'</h2><p>'+q[1]+'</p><div class="opts '+(q[3]?'side':'')+'">'+q[4].join('')+'</div></section>').join('')
 +'<section id="year"><h2>참고: 하린이라는 사람이 1년을 쓰는 모습</h2><p>정하실 것은 아닙니다. 추천대로 했을 때의 흐름이 궁금하실 때 보세요.</p><div class="phones" style="margin-top:24px">'+YEAR.map(([k,m,d])=>fig(k==='s7'?'s7c':k,m,d)).join('')+'</div></section>';
`;
writeFileSync(join(here, 'decide.html'), `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>정하실 것 네 가지</title>
<style>
${face}
${css}${page}</style>
</head>
<body>
<main></main>
<script>
${screens.replace(/const ph=k=>.*\n/, '')}${body}</script>
</body>
</html>
`);
