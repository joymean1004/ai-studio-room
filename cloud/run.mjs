// AI STUDIO 클라우드 회의 실행기 (GitHub Actions에서 하루 2번 실행)
// - 작업실 화면(index.html)의 회의 엔진을 그대로 불러와, 화면 없이 회의를 돌립니다.
// - 기록은 data/studio.enc.json 하나에 비밀번호로 잠가서 저장합니다 (STUDIO_PASSWORD).
// - 설치할 것 없음: Node.js 20 이상만 있으면 됩니다.
//
// 환경변수
//   STUDIO_PASSWORD   기록 비밀번호 (필수)
//   GEMINI_API_KEY    Gemini 무료 키 (권장)
//   OPENROUTER_API_KEY, GROQ_API_KEY, MISTRAL_API_KEY  (선택)
//   CLAUDE_CODE_OAUTH_TOKEN  Claude 구독 토큰 (선택, `claude setup-token`으로 발급) — 리아가 웹 검색
//   ROUNDS_PER_PROJECT  프로젝트마다 이번에 할 회의 수 (기본 2)
//   SCOUT             1이면 신호 탐색도 함 (기본 1)
//   DRY_RUN           1이면 AI를 부르지 않고 데모 대사로만 돌림 (테스트용)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data', 'studio.enc.json');
const PORT = 8790;
const env = process.env;
const DRY = env.DRY_RUN === '1';
const ROUNDS = Math.max(0, Math.min(6, Number(env.ROUNDS_PER_PROJECT ?? 2)));
const log = (...a) => console.log('[studio]', ...a);

if (!env.STUDIO_PASSWORD) { console.error('STUDIO_PASSWORD가 없습니다. 저장소 Settings → Secrets에 등록해 주세요.'); process.exit(2); }

/* ---- 1) 구독 AI(Claude)를 쓰기 위해 server.js를 잠깐 켬 (이 컴퓨터 안에서만 접속 가능) ---- */
const server = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', d => process.stderr.write(d));
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('server.js가 켜지지 않았어요')), 15000);
  server.stdout.on('data', d => { if (String(d).includes(String(PORT))) { clearTimeout(t); res(); } });
  server.on('exit', c => rej(new Error('server.js 종료 ' + c)));
});
const base = `http://127.0.0.1:${PORT}`;
process.on('exit', () => { try { server.kill(); } catch (e) {} });
process.on('unhandledRejection', e => { console.error('[studio] 실패:', e && e.message || e); process.exit(1); });

/* ---- 2) 화면 없는 브라우저 흉내 ---- */
// 어떤 속성을 읽어도, 함수처럼 불러도 조용히 넘어가는 가짜 화면 요소
function stub() {
  const f = function () {};
  return new Proxy(f, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'matches' || k === 'disabled' || k === 'hidden' || k === 'checked') return false;
      if (k === 'value' || k === 'textContent' || k === 'innerHTML') return '';
      if (k === 'contains') return () => false;
      if (k === 'dataset' || k === 'style') return {};
      return stub();
    },
    set() { return true; },
    apply() { return stub(); },
  });
}
const store = new Map();
const localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const document = stub();
const ctx = {
  console, performance, structuredClone, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame() {},
  fetch: (u, o) => fetch(new URL(String(u), base), o), URL, TextEncoder, TextDecoder, atob, btoa, crypto: globalThis.crypto,
  AbortController, AbortSignal, Blob, localStorage, document, navigator: { clipboard: stub(), userAgent: 'cloud' },
  location: { protocol: 'http:', hostname: 'localhost', pathname: '/', href: base + '/' },
  matchMedia: () => ({ matches: true, addEventListener() {} }), getComputedStyle: () => stub(), Image: function () { return stub(); },
  __CLOUD__: true,
};
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);

/* ---- 3) 기록 불러오기: 비밀번호로 풀어서 작업실 저장소에 넣음 ---- */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
// 엔진을 먼저 한 번 띄워 암호 풀기 함수를 얻음
vm.runInContext(code, ctx, { filename: 'index.html' });
const run = s => ctx.__ev(s);
ctx.__file = fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : null;
ctx.__pass = env.STUDIO_PASSWORD;
if (ctx.__file) {
  try { await run(`(async()=>{const r=await studioDecrypt(__file,__pass);Object.assign(S,mergeState(S,r));S.projects=r.projects;S.scout=r.scout;fixWorld(S);S.ideas=r.ideas||[];S.upd=r.upd;if(!S.projects.some(p=>p.id===S.active))S.active=S.projects[0].id})()`); }
  catch (e) { console.error('[studio] 기록을 열 수 없어요:', e.message, '— STUDIO_PASSWORD가 처음 정한 비밀번호와 같은지 확인해 주세요.'); await finish(4); }
  log('기록 불러옴:', run('S.projects.length'), '개 프로젝트');
} else log('기록 파일이 없어 새로 시작합니다');

/* ---- 4) 클라우드용 설정: 키는 환경변수에서만 (파일에 저장하지 않음) ---- */
ctx.__keys = { gemini: env.GEMINI_API_KEY || '', openrouter: env.OPENROUTER_API_KEY || '', groq: env.GROQ_API_KEY || '', mistral: env.MISTRAL_API_KEY || '' };
ctx.__dry = DRY; ctx.__codex = env.ALLOW_CODEX === '1'; // 클라우드에는 ChatGPT 로그인이 없어 기본은 끔 (PC 시험용)
run(`for(const k in __keys)if(S.settings.providers[k])S.settings.providers[k].key=__keys[k];
  S.settings.demo=__dry;S.settings.useProxy=true;proxyOK=true;S.settings.delay=2;S.settings.operator=true;`);
if (!DRY) {
  // Claude 구독 상태 확인 (토큰이 있으면 리아가 웹 검색)
  await run(`fetch('/local/status',{headers:{'x-studio':'1'}}).then(r=>r.ok?r.json():{}).then(j=>{localOK=j||{};if(localOK.codex&&!__codex)localOK.codex.ready=false})`);
  const st = run('JSON.stringify(localOK)');
  log('구독 AI 상태:', st);
  if (!run('anyKey()')) { console.error('쓸 수 있는 AI가 없어요. GEMINI_API_KEY 등을 Secrets에 등록해 주세요.'); await finish(3); }
}

/* ---- 5) 회의 진행 ---- */
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(expr, maxMs) { const t0 = Date.now(); while (run(expr)) { if (Date.now() - t0 > maxMs) throw new Error('시간 초과: ' + expr); await wait(500); } }
const started = Date.now();
run(`sysMsg('— ☁ 클라우드 자동 회의 시작 (PC가 꺼져 있어도 진행) —')`);

if (env.SCOUT !== '0') {
  const pendingScout = run(`S.scout.inbox.filter(x=>x.status==='pending').length`);
  if (pendingScout < 6) {
    log('신호 탐색 시작');
    run('runScout()'); await wait(300); await until('scouting', 12 * 60e3);
  } else log('승인함에 새 프로젝트 후보가 이미', pendingScout, '개 있어 탐색은 건너뜁니다');
}

const ids = JSON.parse(run(`JSON.stringify(S.projects.filter(p=>!['killed','hold','waiting'].includes(p.status)).map(p=>p.id))`));
for (const id of ids) {
  ctx.__id = id; run('S.active=__id');
  for (let i = 0; i < ROUNDS; i++) {
    if (Date.now() - started > 40 * 60e3) { log('시간이 오래 걸려 이번 실행은 여기서 멈춤'); break; }
    if (run(`proj().status==='waiting'||proj().status==='killed'||proj().status==='hold'`)) break;
    log(run('proj().name'), '회의', i + 1);
    ctx.__t0 = Date.now();
    run('roundsThisRun=0;runRound()'); await wait(300); await until('busy', 15 * 60e3);
    // 회의가 어떻게 끝났는지만 남김 (회의 내용은 공개 로그에 남기지 않음: 발언 수와 오류 종류만)
    const r = JSON.parse(run(`JSON.stringify((()=>{const L=proj().log.filter(l=>l.t>=__t0);return {said:L.filter(l=>l.kind==='msg').length,errs:L.filter(l=>l.err).map(l=>l.text.replace(/^회의 중단: /,'').replace(/ — 인터넷 연결을 확인하거나 start 파일\(프록시 모드\)로 실행해 보세요/,'').slice(0,160)),wait:proj().status==='waiting'}})())`));
    log(`  → 발언 ${r.said}번${r.wait ? ' · 대표 결재 대기로 멈춤' : ''}${r.errs.length ? ' · 오류: ' + r.errs.join(' / ') : ''}`);
  }
}
// 근거 후보 교차검증이 남아 있으면 끝날 때까지 기다림 (최대 10분)
run('verifyBacklog()'); await wait(300);
try { await until('verifying>0', 10 * 60e3); } catch (e) { log('근거 교차검증이 오래 걸려 남은 것은 다음 실행에서 이어서 합니다'); }
run(`sysMsg('— ☁ 클라우드 자동 회의 끝. 결재할 일은 승인함을 확인해 주세요 —')`);

/* ---- 6) 저장: 같은 비밀번호로 잠가서 파일로 ---- */
// 회의하는 동안 PC·휴대폰에서 올린 기록(승인 등)이 있으면 먼저 합침
if (env.GITHUB_REPOSITORY) {
  try {
    const h = { Accept: 'application/vnd.github+json' }; if (env.GITHUB_TOKEN) h.Authorization = 'Bearer ' + env.GITHUB_TOKEN;
    const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/contents/data/studio.enc.json?ref=${env.GITHUB_REF_NAME || 'main'}`, { headers: h });
    if (r.ok) {
      const j = await r.json(); ctx.__file = JSON.parse(Buffer.from(j.content, 'base64').toString('utf8'));
      await run(`(async()=>{Object.assign(S,mergeState(S,await studioDecrypt(__file,__pass)))})()`);
      log('그 사이 올라온 기록과 합침');
    }
  } catch (e) { log('최신 기록 합치기 건너뜀:', e.message); }
}
const enc = await run(`(async()=>JSON.stringify(await studioEncrypt(shared(S),__pass)))()`);
fs.mkdirSync(path.dirname(DATA), { recursive: true });
fs.writeFileSync(DATA, JSON.stringify(JSON.parse(enc)) + '\n');
log('저장 완료:', DATA, '· 오늘 호출', run('JSON.stringify(S.usage.n)'));
await finish(0);

async function finish(code) { try { server.kill(); } catch (e) {} process.exit(code); }
