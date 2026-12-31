// 출처 종류·전 세계 검색 시험 (인터넷·AI를 부르지 않음). 실행: node cloud/test-sources.mjs
import fs from 'node:fs'; import vm from 'node:vm';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
function stub(){const f=function(){};return new Proxy(f,{get(t,k){if(k===Symbol.toPrimitive)return()=>'';if(k===Symbol.iterator)return function*(){};if(k==='then')return;if(k==='length')return 0;if(['matches','disabled','hidden','checked'].includes(k))return false;if(['value','textContent','innerHTML'].includes(k))return '';if(k==='contains')return()=>false;if(k==='dataset'||k==='style')return{};return stub()},set(){return true},apply(){return stub()}})}

const ARTICLE = '동네 가게 소식. 2026년 조사에 따르면 소상공인의 42%가 생성형 AI로 리뷰 답글을 작성한다고 답했다. 나머지는 직접 쓴다고 했다. '.repeat(3);
const PAGES = {
  'https://news.example/ok': { ok: true, status: 200, url: 'https://news.example/ok', title: '소상공인 AI 조사', text: ARTICLE },
  'https://news.example/gone': { ok: false, kind: 'dead', note: '페이지가 없어요 (404)' },
  'https://news.example/blocked': { ok: false, kind: 'blocked', note: '사이트가 자동 확인을 막았어요 (403)' },
};
const st = new Map();
const ctx = { console, performance, structuredClone, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame() {},
  fetch: async u => { const m = String(u).match(/^\/local\/page\?url=(.*)$/); const body = m ? PAGES[decodeURIComponent(m[1])] : null; return { ok: !!body, json: async () => body || {} }; },
  URL, TextEncoder, TextDecoder, atob, btoa, crypto: globalThis.crypto, localStorage: { getItem: k => st.get(k) ?? null, setItem: (k, v) => st.set(k, v) },
  document: stub(), navigator: {}, location: { protocol: 'file:', hostname: '', pathname: '/' }, matchMedia: () => ({ matches: true, addEventListener() {} }), getComputedStyle: () => stub(), __CLOUD__: true };
ctx.window = ctx; vm.createContext(ctx); vm.runInContext(code, ctx); const ev = ctx.__ev;


let ok = 0, bad = 0; const check = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const kind = (u, g) => ev(`srcKind(${JSON.stringify(u)},${JSON.stringify(g ?? null)})`);
check('레딧·X·스레드·깃허브 이슈 → 커뮤니티 (AI가 뉴스라고 해도)', ['https://www.reddit.com/r/a/1', 'https://x.com/a/status/1', 'https://www.threads.com/@a/post/1', 'https://github.com/a/b/issues/3'].every(u => kind(u, 'news') === 'community'));
check('비슷한 이름의 다른 사이트는 X로 착각하지 않음', kind('https://netflix.com/a', 'price') === 'price' && kind('https://notx.com/a', 'news') === 'news');
check('모르는 사이트는 AI가 적은 종류, 엉뚱한 값·예전 근거는 종류 모름', kind('https://a.com', 'stats') === 'stats' && kind('https://a.com', 'zzz') === '' && kind('https://a.com') === '');
check('주소가 아닌 출처(대표 인터뷰)는 딱지 없음', ev(`kindChip('사장님 인터뷰')`) === '');
const step = ev(`stepGuide('researcher',proj(),true)`), scout = ev('SCOUT_GUIDE_WEB');
check('회의·새 아이디어 찾기 둘 다 전 세계 기준, 한국 우선 없음', [step, scout].every(g => g.includes('전 세계에서 찾아라') && !g.includes('한국 자료를 우선') && ['github.com', 'threads.com', 'x.com', '레딧'].every(w => g.includes(w))));
ev(`S.settings.demo=false;proxyOK=true;localOK={claude:{ready:true},codex:{ready:true}};
  callSmart=async()=>({text:'{"verdict":"supported","reason":"시험"}',model:'t'});S.settings.providers.gemini.key='x'`);
const add = c => ev(`addCandidate(${JSON.stringify({ level: 'OBSERVED', ...c })},proj(),'researcher','claude')`);
add({ text: '42%가 쓴다', url: 'https://news.example/ok', quote: '소상공인의 42%가 생성형 AI로 리뷰 답글을 작성한다고', kind: 'news' });
add({ text: 'X 글', url: 'https://x.com/a/status/1', quote: 'some quote here', kind: 'news' });
await ev('verifyChain');
const A = ev(`JSON.parse(JSON.stringify(proj().approvals.filter(a=>a.type==='evidence')))`), E = ev('JSON.parse(JSON.stringify(proj().evidence))');
check('자동 등록된 근거에 종류가 남음', E.length === 1 && E[0].kind === 'news');
check('X 글은 자동 등록하지 않고 대표 확인으로', A[1].status === 'pending' && A[1].auto.state === 'human' && A[1].kind === 'community');
const L = k => JSON.stringify(k.map((x, i) => ({ src: 'https://a.com/' + i, kind: x })));
check('종류 요약과 뉴스 쏠림 표시', ev(`kindSummary(${L(['news', 'news', 'price'])})`) === '뉴스 2 · 가격표 1' && ev(`newsHeavy(${L(['news', 'news', 'news', 'price'])})`) === true && ev(`newsHeavy(${L(['news', 'news', 'stats', 'price'])})`) === false);
check('레딧 업무는 대표 확인, 나머지는 리아', ev(`onlyCeo({title:'[근거 수집] x (레딧 r/a)'})`) && !ev(`onlyCeo({title:'[근거 수집] x (GitHub)'})`));
const mig = c => { st.set('aistudio.farm.v1', JSON.stringify({ ...JSON.parse(ev('JSON.stringify(S)')), scout: { inbox: [], seen: [], cons: c }, settings: { ...JSON.parse(ev('JSON.stringify(S.settings)')), _modelVer: 6 } })); const c2 = { ...ctx, document: stub() }; c2.window = c2; vm.createContext(c2); vm.runInContext(code, c2); return c2.__ev('S.scout.cons'); };
check('예전 기본 조건만 전 세계로, 직접 쓴 조건은 유지', mig('혼자 운영 가능, 초기 비용 작게, 한국 시장').includes('전 세계') && mig('부산만') === '부산만');
const W = o => JSON.parse(ev(`JSON.stringify(fixWorld(${JSON.stringify(o)}))`));
const w1 = W({ projects: [{ id: 'a', cons: '혼자 운영 가능, 한국 시장', stage: 2 }, { id: 'b', cons: '부산만' }, { id: 'c', cons: '한국 시장', w: 1 }], scout: { cons: '부산만' } });
check('기존 프로젝트 조건 → 전 세계 시장 (다른 조건·새로 직접 쓴 것은 유지)', w1.projects.map(p => p.cons).join('|') === '혼자 운영 가능, 전 세계 시장|부산만|한국 시장' && w1.projects[0].stage === 2 && w1.scout.cons === '부산만');
ev(`window.oldR={projects:[{id:'z',name:'옛것',cons:'한국 시장',log:[{id:'l',t:9e15}],tasks:[],evidence:[],approvals:[]}],ideas:[]}`);
check('금고에서 옛 기록을 받아와도 전 세계 시장', ev(`mergeState(S,oldR).projects.find(p=>p.id==='z').cons`) === '전 세계 시장');
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
