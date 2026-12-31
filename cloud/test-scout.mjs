// 버린 후보가 다시 안 나오는지 시험 (인터넷·AI를 부르지 않음). 실행: node cloud/test-scout.mjs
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
const J = x => JSON.parse(ev(`JSON.stringify(${x})`));
// 가짜 리아·세오: 받은 글을 기록하고 정해 둔 답을 돌려줌
ev(`S.settings.demo=false;S.settings.delay=0;proxyOK=true;localOK={claude:{ready:true},codex:{ready:true}};gather=()=>{};disperse=()=>{};
  window.asked=[];window.lia=[];window.seo=[];
  askAI=async(who,sys,user)=>{asked.push({who,sys:typeof sys==='function'?sys('claude'):sys,user});return {pid:who==='researcher'?'claude':'codex',model:'t',text:JSON.stringify(who==='researcher'?{say:'찾음',signals:lia}:{say:'검토',verdicts:typeof seo==='function'?seo(user):seo})}}`);
const sig = (title, change = '변화') => ({ title, change, who: '사장님', pain: '불편', why_now: '지금', evidence: [] });
const run = async (lia, seo) => { ev(`asked=[];lia=${JSON.stringify(lia)};seo=${typeof seo === 'string' ? seo : JSON.stringify(seo)}`); await ev('runScout()'); };
const pend = () => J(`S.scout.inbox.filter(x=>x.status==='pending').map(x=>x.title)`);
const num = title => `(u=>(u.match(new RegExp('(P\\\\d+) \\\\[[^\\\\]]*\\\\] ${title}'))||[])[1])(user)`;

// 1) 예전 방식으로 이미 버린 후보(past 없음) + 새로 버린 것
ev(`S.projects[0].name='진행중 프로젝트';S.scout.inbox=[{...${JSON.stringify(sig('무료 혜택 축소', 'AI 도구 무료 구간이 줄어듦'))},id:'d1',status:'done',answer:'버림',t:1}];S.scout.seen=['무료 혜택 축소',...Array.from({length:60},(_,i)=>'옛제목'+i)]`);
await run([sig('무료 혜택  축소!'), sig('AI 요금 인상'), sig('새 배달 규제')], `user=>[{n:1,verdict:'promising',reason:'r',same_as:${num('무료 혜택 축소')},new_change:null},{n:2,verdict:'promising',reason:'r',same_as:null}]`);
const A = J('asked');
check('리아에게 버린 후보의 내용까지 알려줌 (예전에 버린 것 포함)', A[0].user.includes('무료 혜택 축소 — AI 도구 무료 구간이 줄어듦'));
check('이미 본 제목이 60개 넘어도 진행 중 프로젝트는 목록에 있음', A[0].user.includes('[진행 중] 진행중 프로젝트'));
check('제목이 같으면(띄어쓰기·기호만 다름) 세오에게 가기 전에 뺌', !A[1].user.includes('무료 혜택  축소!'));
check('이름만 바꾼 후보는 세오가 걸러 승인함에 안 올라옴', JSON.stringify(pend()) === '["새 배달 규제"]');
// 2) 정말 달라진 경우
await run([sig('무료 구간 폐지')], `user=>[{n:1,verdict:'promising',reason:'r',same_as:${num('무료 혜택 축소')},new_change:'1월부터 완전히 유료'}]`);
const ag = J(`S.scout.inbox.find(x=>x.title==='무료 구간 폐지')||null`);
check('정말 달라졌으면 "전에 버린 것과 비슷" 표시와 함께 올라옴', ag && ag.again && ag.again.title === '무료 혜택 축소' && ag.again.change === '1월부터 완전히 유료');
// 3) 진행 중 프로젝트와 같으면 달라진 점이 있어도 뺌, 엉뚱한 번호·"없음"은 안전하게
const sc = (v, k) => J(`sameCheck(${JSON.stringify(v)},${JSON.stringify(k)})`), K = [{ n: 'P1', kind: '진행 중', title: 'a' }, { n: 'P2', kind: '대표가 버림', title: 'b', old: 1 }];
check('진행 중 프로젝트와 같으면 뺌', sc({ same_as: 'P1', new_change: '달라짐' }, K).same === 'a');
check('번호가 없거나 엉뚱하면 빼지 않음', !Object.keys(sc({ same_as: 'P9' }, K)).length && !Object.keys(sc({ same_as: 'null' }, K)).length && !Object.keys(sc({}, K)).length);
check('"없음"은 달라진 점으로 치지 않음', sc({ same_as: 'P2', new_change: '없음' }, K).same === 'b');
check('의견 속 P번호는 후보 이름으로 바뀜', ev(`nameP('P2와 같은 문제, P20은 그대로',${JSON.stringify(K)})`) === '“b”와 같은 문제, P20은 그대로');
// 4) 세오가 거른 유행도 내용까지 기억, 전부 이미 본 것이면 오류 없이 끝남
await run([sig('반짝 유행', '잠깐 뜬 것')], [{ n: 1, verdict: 'fad', reason: 'r' }]);
check('세오가 거른 유행도 내용까지 기억', J('pastIdeas(S.scout)').some(x => x.title === '반짝 유행' && x.memo.includes('잠깐 뜬 것') && x.why === '유행/포화'));
const before = J('S.scout.inbox.length'); await run([sig('반짝유행')], []);
check('모두 본 것이면 세오를 부르지 않고 조용히 끝남', J('asked.length') === 1 && J('S.scout.inbox.length') === before && !J('busy') && !J('scouting') && !J('proj().log.slice(-3)').some(m => /중단/.test(m.text || '')));
// 5) 다른 기기에서 버린 것도 합쳐지고, 순서와 상관없음
ev(`window.mL=JSON.parse(JSON.stringify(shared(S)));window.mR=JSON.parse(JSON.stringify(shared(S)));mR.scout.past=[{id:'zz',title:'폰에서 버림',memo:'m',why:'대표가 버림',t:5}];mR.scout.inbox=[]`);
const m1 = J('mergeState(mL,mR).scout.past.map(x=>x.title).sort()'), m2 = J('mergeState(mR,mL).scout.past.map(x=>x.title).sort()');
check('다른 기기에서 버린 것도 기억하고 내 것도 안 잃음', m1.includes('폰에서 버림') && m1.includes('반짝 유행') && m1.includes('무료 혜택 축소') && JSON.stringify(m1) === JSON.stringify(m2));
check('예전 버전 기록(past 없음)과 합쳐도 괜찮음', J(`mergeState(mL,{projects:[],ideas:[],scout:{inbox:[],seen:[]}}).scout.past.length`) === J('pastIdeas(mL.scout).length'));
check('기억은 최대 120개', J(`pastIdeas({past:Array.from({length:300},(_,i)=>({id:'q'+i,title:'t'+i,t:i}))}).length`) === 120);
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
