// AI STUDIO 작업실 - 로컬 실행 서버 (설치할 것 없음, Node.js만 있으면 됨)
// 실행: node server.js  →  브라우저에서 http://localhost:8787
// 하는 일: 1) index.html을 보여줌  2) 브라우저가 AI 회사에 직접 못 붙을 때(CORS) 대신 전달(프록시)
// API 키는 이 서버에 저장되지 않습니다. 브라우저가 보낸 요청을 그대로 AI 회사로 넘길 뿐입니다.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 8787;
const ROOT = __dirname;
const UPSTREAM = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  mistral: 'https://api.mistral.ai/v1',
  cerebras: 'https://api.cerebras.ai/v1',
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8' };

/* ===== 내 PC의 구독 AI (Claude Code, Codex) 부르기 =====
   - API 키 없이, 이 PC에 로그인된 Claude Pro / ChatGPT 구독으로 동작합니다.
   - 안전장치: 이 컴퓨터(localhost)에서 온 요청만 받습니다. 같은 와이파이의 휴대폰에서도 쓰려면
     ALLOW_LAN_AI=1 환경변수를 켜고 실행하세요. (다른 사람이 내 구독을 쓰지 못하게 기본은 꺼짐)
   - Claude는 웹 검색·웹페이지 열기만 허용하고, 파일 수정이나 명령 실행 도구는 주지 않습니다.
   - Codex는 읽기 전용 샌드박스, 빈 임시 폴더에서 실행합니다. */
const { spawn } = require('child_process');
const HOME = os.homedir();
const WORK = path.join(os.tmpdir(), 'ai-studio-farm-work');
try { fs.mkdirSync(WORK, { recursive: true }); } catch (e) {}

function findClaude() {
  const cands = [process.env.CLAUDE_BIN, path.join(HOME, '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')];
  for (const c of cands) if (c && fs.existsSync(c)) return { cmd: c, pre: [] };
  return { cmd: 'claude', pre: [] };
}
function findCodex() {
  const js = [process.env.CODEX_JS, process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js'), '/usr/local/lib/node_modules/@openai/codex/bin/codex.js'];
  for (const j of js) if (j && fs.existsSync(j)) return { cmd: process.execPath, pre: [j] };
  return { cmd: 'codex', pre: [] };
}

function runProc(bin, args, input, timeoutMs) {
  return new Promise((resolve) => {
    let out = '', err = '', done = false, p;
    try { p = spawn(bin.cmd, [...bin.pre, ...args], { cwd: WORK, windowsHide: true, env: process.env }); }
    catch (e) { return resolve({ code: -1, out: '', err: e.message }); }
    const timer = setTimeout(() => { if (!done) { err += '\n시간 초과'; try { p.kill(); } catch (e) {} } }, timeoutMs);
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => { err += e.message; });
    p.on('close', code => { done = true; clearTimeout(timer); resolve({ code, out, err }); });
    p.stdin.on('error', () => {});
    p.stdin.end(input == null ? '' : input);
  });
}

// 회사별로 한 번에 하나씩만 실행 (구독 한도 보호 + PC 부하 방지)
const queues = {};
function enqueue(key, fn) {
  const next = (queues[key] || Promise.resolve()).catch(() => {}).then(fn);
  queues[key] = next.catch(() => {});
  return next;
}

async function runClaude({ system, user, search, model }) {
  const args = ['-p', '--output-format', 'json', '--model', model || 'sonnet', '--strict-mcp-config',
    '--system-prompt', system || '', '--max-turns', search ? '12' : '2',
    '--tools', search ? 'WebSearch,WebFetch' : ''];
  if (search) args.push('--allowedTools', 'WebSearch', 'WebFetch');
  const r = await runProc(findClaude(), args, user || '', 300000);
  let j;
  try { j = JSON.parse(r.out.trim().split('\n').filter(Boolean).pop()); } catch (e) {}
  if (!j) throw Object.assign(new Error((r.err || r.out).trim().slice(-400) || 'Claude가 응답하지 않았습니다'), { status: /ENOENT/.test(r.err) ? 404 : 502 });
  if (j.is_error || !j.result) throw Object.assign(new Error(String(j.result || j.subtype || 'Claude 오류').slice(0, 400)), { status: /limit|usage/i.test(String(j.result)) ? 429 : 502 });
  const used = Object.keys(j.modelUsage || {}).filter(m => !/haiku/.test(m));
  const searches = Object.values(j.modelUsage || {}).reduce((n, u) => n + (u.webSearchRequests || 0), 0);
  return { text: j.result, model: used[0] || model || 'claude', searches };
}

async function runCodex({ system, user, model }) {
  const outFile = path.join(WORK, 'codex-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.txt');
  const args = ['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '--color', 'never', '-o', outFile];
  if (model) args.push('-m', model);
  args.push('-');
  const r = await runProc(findCodex(), args, `${system || ''}\n\n---\n\n${user || ''}`, 300000);
  let text = '';
  try { text = fs.readFileSync(outFile, 'utf8'); fs.unlinkSync(outFile); } catch (e) {}
  if (!text.trim()) {
    const msg = (r.err || r.out || '').trim().slice(-400);
    throw Object.assign(new Error(msg || 'Codex가 응답하지 않았습니다'), { status: /limit|usage|quota/i.test(msg) ? 429 : /login|auth/i.test(msg) ? 401 : 502 });
  }
  const m = (r.err + r.out).match(/^model:\s*(.+)$/m);
  return { text, model: (m && m[1].trim()) || model || 'codex' };
}

let statusCache = null, statusAt = 0;
async function localStatus() {
  if (statusCache && Date.now() - statusAt < 60000) return statusCache;
  const [c, x] = await Promise.all([
    runProc(findClaude(), ['auth', 'status'], null, 20000),
    runProc(findCodex(), ['login', 'status'], null, 20000),
  ]);
  let cl = false; try { cl = !!JSON.parse(c.out).loggedIn; } catch (e) {}
  // 클라우드(GitHub Actions): `claude setup-token`으로 만든 구독 토큰이 환경변수로 들어오면 설치만 확인
  if (!cl && process.env.CLAUDE_CODE_OAUTH_TOKEN && !(c.code === -1 || /ENOENT/.test(c.err))) cl = true;
  const missing = r => r.code === -1 || /ENOENT/.test(r.err);
  statusCache = {
    claude: { ready: cl, note: cl ? '로그인됨' : missing(c) ? 'Claude Code가 설치되어 있지 않아요' : '로그인이 필요해요 (검은 창에서 claude 실행 후 /login)' },
    codex: { ready: x.code === 0 && /logged in/i.test(x.out + x.err), note: x.code === 0 ? '로그인됨' : missing(x) ? 'Codex가 설치되어 있지 않아요' : '로그인이 필요해요 (검은 창에서 codex login)' },
  };
  statusAt = Date.now();
  return statusCache;
}

/* ===== 근거 후보 자동 확인: 링크를 직접 열어 글자만 뽑아 줌 =====
   - 리아가 올린 출처 링크가 진짜 열리는지, 인용문이 그 페이지에 정말 있는지 확인하는 데 씀
   - 안전장치: http/https만, 집·회사 안쪽 주소(공유기, 이 PC 등)는 열지 않음, 크기·시간 제한 */
const dns = require('dns').promises;
const net = require('net');
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const s = ip.toLowerCase();
  if (s.startsWith('::ffff:')) return privateIp(s.slice(7));
  return s === '::' || s === '::1' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80');
}
function decodeEntities(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', hellip: '…', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ndash: '–', mdash: '—' };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch (x) { return ' '; } }
    return named[e.toLowerCase()] ?? m;
  });
}
function htmlToText(html) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const metas = [...html.matchAll(/<meta[^>]+(?:name|property)=["'](?:description|og:description|og:title)["'][^>]*>/gi)]
    .map(m => (m[0].match(/content=["']([^"']*)["']/i) || [])[1] || '').filter(Boolean);
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const clean = s => decodeEntities(s).replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return { title: clean(title), text: clean([...metas, body].join('\n')) };
}
async function fetchPage(raw) {
  let u;
  try { u = new URL(raw); } catch (e) { return { ok: false, kind: 'bad', note: '주소 형식이 아니에요' }; }
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(u.protocol)) return { ok: false, kind: 'bad', note: 'http/https 주소만 확인할 수 있어요' };
    let addrs;
    try { addrs = await dns.lookup(u.hostname, { all: true }); } catch (e) { return { ok: false, kind: 'dead', note: '없는 사이트 주소예요' }; }
    if (!addrs.length || addrs.some(a => privateIp(a.address))) return { ok: false, kind: 'bad', note: '내부망 주소는 열지 않아요' };
    let r;
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 15000);
    try {
      r = await fetch(u, { redirect: 'manual', signal: ac.signal, headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', 'accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5', 'accept-language': 'ko,en;q=0.8' } });
    } catch (e) { clearTimeout(to); return { ok: false, kind: 'blocked', note: e.name === 'AbortError' ? '사이트 응답이 너무 느려요' : '사이트에 연결하지 못했어요' }; }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      clearTimeout(to); try { r.body && r.body.cancel(); } catch (e) {}
      u = new URL(r.headers.get('location'), u); continue;
    }
    try {
      if (r.status === 404 || r.status === 410) return { ok: false, kind: 'dead', status: r.status, note: '페이지가 없어요 (' + r.status + ')' };
      if (!r.ok) return { ok: false, kind: 'blocked', status: r.status, note: '사이트가 자동 확인을 막았어요 (' + r.status + ')' };
      const type = (r.headers.get('content-type') || '').toLowerCase();
      if (type && !/text\/|html|xml|json/.test(type)) return { ok: false, kind: 'blocked', note: '글이 아닌 파일이에요 (' + type.split(';')[0] + ')' };
      // 최대 2MB까지만 읽음
      const chunks = []; let size = 0;
      for await (const c of r.body) { chunks.push(c); size += c.length; if (size > 2e6) break; }
      const buf = Buffer.concat(chunks);
      let cs = (type.match(/charset=([\w-]+)/) || [])[1] || (buf.subarray(0, 4096).toString('latin1').match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
      let html; try { html = new TextDecoder(cs.toLowerCase()).decode(buf); } catch (e) { html = buf.toString('utf8'); }
      const { title, text } = /html|xml/.test(type) || /<html|<body|<p[\s>]/i.test(html.slice(0, 5000)) ? htmlToText(html) : { title: '', text: html.trim() };
      return { ok: true, status: r.status, url: u.href, title: title.slice(0, 300), text: text.slice(0, 80000) };
    } catch (e) {
      return { ok: false, kind: 'blocked', note: '페이지를 읽지 못했어요' };
    } finally { clearTimeout(to); }
  }
  return { ok: false, kind: 'blocked', note: '다른 주소로 너무 여러 번 넘어가요' };
}

function isLocalReq(req) {
  if (process.env.ALLOW_LAN_AI === '1') return true;
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

function send(res, code, body, type) {
  res.writeHead(code, { 'content-type': type || 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/proxy/ping') return send(res, 200, '{"ok":true,"local":true}');

  if (url.pathname.startsWith('/local/')) {
    // 다른 웹사이트가 몰래 부르지 못하게: 직접 만든 헤더가 있어야 하고(브라우저가 사전 확인 단계에서 막음), 이 PC에서 온 요청만 받음
    if (req.headers['x-studio'] !== '1') return send(res, 403, '{"error":{"message":"허용되지 않은 요청"}}');
    if (!isLocalReq(req)) return send(res, 403, '{"error":{"message":"내 구독 AI는 이 컴퓨터에서 연 작업실에서만 쓸 수 있어요 (휴대폰에서 쓰려면 ALLOW_LAN_AI=1)"}}');
    if (url.pathname === '/local/status') return send(res, 200, JSON.stringify(await localStatus()));
    if (url.pathname === '/local/page') return send(res, 200, JSON.stringify(await fetchPage(url.searchParams.get('url') || '')));
    if (url.pathname === '/local/run' && req.method === 'POST') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      let b;
      try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return send(res, 400, '{"error":{"message":"잘못된 요청"}}'); }
      const fn = b.who === 'claude' ? runClaude : b.who === 'codex' ? runCodex : null;
      if (!fn) return send(res, 404, '{"error":{"message":"알 수 없는 AI"}}');
      const model = typeof b.model === 'string' && /^[\w.\-:/]{0,60}$/.test(b.model) ? b.model : '';
      try {
        const out = await enqueue(b.who, () => fn({ system: String(b.system || ''), user: String(b.user || ''), search: !!b.search, model }));
        return send(res, 200, JSON.stringify(out));
      } catch (e) {
        return send(res, e.status || 502, JSON.stringify({ error: { message: e.message } }));
      }
    }
    return send(res, 404, '{"error":{"message":"없는 주소"}}');
  }

  const m = url.pathname.match(/^\/proxy\/([a-z]+)(\/.*)$/);
  if (m) {
    const base = UPSTREAM[m[1]];
    if (!base) return send(res, 404, '{"error":{"message":"알 수 없는 AI 회사"}}');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = {};
    for (const h of ['content-type', 'authorization', 'x-goog-api-key']) if (req.headers[h]) headers[h] = req.headers[h];
    try {
      const r = await fetch(base + m[2] + url.search, {
        method: req.method,
        headers,
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
      });
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
      return res.end(buf);
    } catch (e) {
      return send(res, 502, JSON.stringify({ error: { message: '프록시 연결 오류: ' + e.message } }));
    }
  }

  // 정적 파일
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden', 'text/plain');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'not found', 'text/plain');
    send(res, 200, data, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
});

// 쉬고 있는 연결을 서버가 먼저 끊어 버리면, 그 연결을 다시 쓰려던 요청이 "fetch failed"로 실패함 → 넉넉히 유지
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.listen(PORT, '0.0.0.0', () => {
  const lan = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  AI STUDIO 작업실이 열렸습니다!');
  console.log(`  - 이 컴퓨터:  http://localhost:${PORT}`);
  lan.forEach(ip => console.log(`  - 같은 와이파이의 휴대폰:  http://${ip}:${PORT}`));
  console.log('\n  끄려면 이 창을 닫거나 Ctrl + C 를 누르세요.\n');
});
