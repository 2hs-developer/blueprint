/* global process */
// The server cannot be reached while the login has run out: a grey page at
// once, words and a way on after 8 seconds, and never the page of a guest.
// Both with and without NEXT_PUBLIC_START_FLOW: node apps/web/e2e/slow.mjs [folder]
// The app for it listens on this computer only (-H 127.0.0.1): see world.mjs.
import { wait } from './browser.mjs';
import { APP, open } from './world.mjs';

const { server, browser, check, shot, oldPlan, signIn, finish } = await open(process.argv[2]);
const { state } = server;
const expect = (value, what) => {
  if (!value) throw new Error(what);
};
/** The login in the cookie, an hour past its end, and nothing else kept here. */
const RUN_OUT = `(async()=>{
  const all=document.cookie.split('; ').map(c=>{const i=c.indexOf('=');return[c.slice(0,i),c.slice(i+1)]}).filter(([k])=>/^sb-.*-auth-token/.test(k)).sort();
  const raw=decodeURIComponent(all.map(([,v])=>v).join(''));
  const text=raw.startsWith('base64-')?new TextDecoder().decode(Uint8Array.from(atob(raw.slice(7).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))):raw;
  const login=JSON.parse(text);login.expires_at=Math.floor(Date.now()/1000)-3600;login.expires_in=-3600;
  for(const [k] of all)document.cookie=k+'=; Max-Age=0; path=/';
  const next='base64-'+btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(login)))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
  const name=all[0][0].replace(/\\.\\d+$/,'');
  if(next.length<3100)document.cookie=name+'='+next+'; path=/';
  else for(let i=0;i*3100<next.length;i++)document.cookie=name+'.'+i+'='+next.slice(i*3100,(i+1)*3100)+'; path=/';
})()`;
const forget = `(async()=>{for(const d of await indexedDB.databases())await new Promise(r=>{const q=indexedDB.deleteDatabase(d.name);q.onsuccess=q.onerror=q.onblocked=r});localStorage.clear()})()`;
/** How much of the page is a grey block that can be seen. */
const grey = `[...document.querySelectorAll('.skeleton')].filter(e=>{let o=1;for(let p=e;p;p=p.parentElement)o*=Number(getComputedStyle(p).opacity);return o>.3&&e.getBoundingClientRect().height>0}).length`;

for (const path of ['/', '/settings', '/new', 'plan'])
  await check(`the login ran out and the server is away: ${path}`, async () => {
    const user = await server.addUser(`slow${path.replace(/\W/g, '')}@example.test`);
    const { id } = await oldPlan(user);
    const person = await browser.person();
    await signIn(person, user);
    await person.sees('부엌 할 일 1');
    await wait(500);
    // A page of the app that reads nothing, so that nothing is written again.
    await person.go(`${APP}/logo-mark.png`);
    await person.run(forget);
    await person.run(RUN_OUT);
    state.cut = ['/auth/', '/rest/'];
    const began = Date.now();
    await person.go(`${APP}${path === 'plan' ? `/b/${id}` : path}`);
    await person.until(`${grey}>0`, 'the grey page', 1500);
    await wait(300);
    await shot(person, `slow-${path.replace(/\W/g, '')}-grey`);
    await person.sees('불러오지 못했어요', 12000);
    const after = Date.now() - began;
    expect(after > 6000 && after < 11000, `said after ${after} ms`);
    await shot(person, `slow-${path.replace(/\W/g, '')}-failed`);
    // Supabase gives up by itself after half a minute: still not a guest.
    if (path === '/') {
      await wait(45000);
      expect(await person.has('불러오지 못했어요'), 'it became another page');
    }
    state.cut = [];
    await person.press('다시 해 보기');
    await person.until(
      `!document.body.innerText.includes('불러오지 못했어요')&&!document.querySelector('.skeleton')`,
      'the page',
      12000,
    );
    expect((await person.run('location.pathname')) !== '/login', 'sent to the login');
  });
await check('a login that the server refuses leads to the login', async () => {
  const user = await server.addUser('refused@example.test');
  await oldPlan(user);
  const person = await browser.person();
  await signIn(person, user);
  await person.sees('부엌 할 일 1');
  await person.go(`${APP}/logo-mark.png`);
  await person.run(RUN_OUT);
  state.users.delete(user.email);
  await person.go(`${APP}/settings`);
  await person.until(`location.pathname==='/login'`, 'the login', 9000);
});
await finish();
