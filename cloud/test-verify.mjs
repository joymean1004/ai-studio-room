// 근거 후보 자동 교차검증 시험 (인터넷·AI를 부르지 않음: 가짜 페이지와 가짜 AI 사용). 실행: node cloud/test-verify.mjs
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

// 가짜 AI: 주장에 "42%"가 있으면 뒷받침, "90%"면 틀림. 누가 불렸는지 기록
ev(`S.settings.demo=false;proxyOK=true;localOK={claude:{ready:true},codex:{ready:true}};S.settings.providers.gemini.key='x';
  window.calls=[];
  callSmart=async(pid,sys,user)=>{calls.push(pid);const v=/42%/.test(user.split('[찾은 직원')[0])?'supported':/90%/.test(user.split('[찾은 직원')[0])?'unsupported':'unclear';return {text:JSON.stringify({verdict:v,reason:'시험 판단'}),model:'test-'+pid}};`);

let ok = 0, bad = 0; const check = (n, c) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const add = (text, url, quote) => ev(`addCandidate(${JSON.stringify({ text, url, quote, level: 'OBSERVED' })},proj(),'researcher','claude')`);
add('소상공인의 42%가 생성형 AI로 리뷰 답글을 쓴다', 'https://news.example/ok', '소상공인의 42%가 생성형 AI로 리뷰 답글을 작성한다고');
add('소상공인의 90%가 AI로 답글을 쓴다', 'https://news.example/ok', '소상공인의 42%가 생성형 AI로 리뷰 답글을 작성한다고');
add('소상공인의 42%가 AI를 쓴다 (지어낸 인용)', 'https://news.example/ok', '대부분의 사장님이 AI 없이는 일을 못 한다고 말했다');
add('없는 페이지', 'https://news.example/gone', '아무 문장');
add('막힌 사이트', 'https://news.example/blocked', '아무 문장');
await ev('verifyChain');
const A = ev(`JSON.parse(JSON.stringify(proj().approvals.filter(a=>a.type==='evidence')))`);
const E = ev(`JSON.parse(JSON.stringify(proj().evidence))`);
const calls = ev('calls');

check('맞는 주장 + 인용문 확인 → 자동 등록', A[0].status === 'done' && /자동 등록/.test(A[0].answer) && E.length === 1 && E[0].by === 'ai-cross');
check('자동 등록 근거는 "AI 교차검증" 표시 + 검토한 AI 기록', E[0].verify && E[0].verify.checker && E[0].verify.checker !== 'claude');
check('찾은 AI(Claude)는 자기 주장을 검토하지 않음', calls.length > 0 && !calls.includes('claude'));
check('페이지와 다른 주장 → 자동 버림', A[1].status === 'done' && /자동 버림/.test(A[1].answer));
check('지어낸 인용문 → 승인함에 남김 (AI 호출 없이)', A[2].status === 'pending' && A[2].auto.state === 'human' && /인용문/.test(A[2].auto.note));
check('없는 페이지(404) → 자동 버림', A[3].status === 'done' && /링크가 열리지 않아요/.test(A[3].answer));
check('자동 확인을 막는 사이트 → 승인함에 남김', A[4].status === 'pending' && /막았어요/.test(A[4].auto.note));
check('AI 호출은 내용 검토가 필요한 2건만', calls.length === 2);
check('확인 끝나면 대기 0', ev('verifying') === 0);
check('AI에게 넘기는 근거 목록에 "대표 확인 전" 표시', /AI 교차검증만 됨/.test(ev(`context(proj(),'researcher')`)));

// 다른 회사 AI가 하나도 없으면 등록하지 않고 남김
ev(`S.settings.providers.gemini.key='';localOK={claude:{ready:true}};`);
add('소상공인의 42%가 생성형 AI로 답글 (두번째)', 'https://news.example/ok', '소상공인의 42%가 생성형 AI로 리뷰 답글을 작성한다고');
await ev('verifyChain');
const last = ev(`JSON.parse(JSON.stringify(proj().approvals.filter(a=>a.type==='evidence').pop()))`);
check('다른 회사 AI가 없으면 승인함에 남김', last.status === 'pending' && /다른 회사 AI가 없어서/.test(last.auto.note));

// 설정에서 끄면 예전처럼 아무것도 안 함
ev(`S.settings.autoVerify=false;S.settings.providers.gemini.key='x';`);
add('끈 상태 후보', 'https://news.example/ok', '소상공인의 42%');
await ev('verifyChain');
const off = ev(`JSON.parse(JSON.stringify(proj().approvals.filter(a=>a.type==='evidence').pop()))`);
check('설정에서 끄면 자동 확인 안 함', off.status === 'pending' && !off.auto);

console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
