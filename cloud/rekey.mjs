// 기록 비밀번호 바꾸기: 지금 비밀번호(STUDIO_PASSWORD)로 기록을 열어 새 비밀번호(STUDIO_PASSWORD_NEW)로 다시 잠급니다.
// 지금 비밀번호를 잊어버렸어도 GitHub 비밀 금고에는 남아 있으니, GitHub Actions에서 돌리면 기록을 잃지 않고 바꿀 수 있어요.
// 회의 내용이나 비밀번호는 로그에 남기지 않습니다. 실행: STUDIO_PASSWORD=옛것 STUDIO_PASSWORD_NEW=새것 node cloud/rekey.mjs
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data', 'studio.enc.json');
const OLD = process.env.STUDIO_PASSWORD || '', NEW = process.env.STUDIO_PASSWORD_NEW || '';
const fail = (m, c) => { console.error('[rekey] ' + m); process.exit(c); };
if (!OLD) fail('STUDIO_PASSWORD가 없어요.', 2);
if (!NEW) fail('STUDIO_PASSWORD_NEW가 없어요. 새 비밀번호를 비밀 금고에 먼저 넣어 주세요.', 2);
if (NEW.length < 8) fail('새 비밀번호가 너무 짧아요 (8글자 이상).', 2);
if (!fs.existsSync(DATA)) fail('기록 파일(data/studio.enc.json)이 없어요.', 3);

// 작업실 화면(index.html)의 잠금 함수를 그대로 씀 (같은 형식 보장)
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
function stub() { const f = function () {}; return new Proxy(f, { get(t, k) { if (k === Symbol.toPrimitive) return () => ''; if (k === Symbol.iterator) return function* () {}; if (k === 'then') return; if (k === 'length') return 0; if (['matches', 'disabled', 'hidden', 'checked'].includes(k)) return false; if (['value', 'textContent', 'innerHTML'].includes(k)) return ''; if (k === 'contains') return () => false; if (k === 'dataset' || k === 'style') return {}; return stub(); }, set() { return true; }, apply() { return stub(); } }); }
const st = new Map();
const ctx = { console, performance, structuredClone, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame() {}, fetch: async () => ({ ok: false }), URL, TextEncoder, TextDecoder, atob, btoa, crypto: globalThis.crypto, localStorage: { getItem: k => st.get(k) ?? null, setItem: (k, v) => st.set(k, v) }, document: stub(), navigator: {}, location: { protocol: 'file:', hostname: '', pathname: '/' }, matchMedia: () => ({ matches: true, addEventListener() {} }), getComputedStyle: () => stub(), __CLOUD__: true };
ctx.window = ctx; vm.createContext(ctx); vm.runInContext(code, ctx);
ctx.__file = JSON.parse(fs.readFileSync(DATA, 'utf8')); ctx.__old = OLD; ctx.__new = NEW;

let plain;
try { plain = await ctx.__ev('studioDecrypt(__file,__old)'); } catch (e) { fail('지금 비밀번호로 기록이 열리지 않아요.', 4); }
ctx.__plain = plain;
const enc = await ctx.__ev('studioEncrypt(__plain,__new)');
ctx.__enc = enc;
// 새 비밀번호로 다시 열어 보고, 내용이 똑같은지 확인한 뒤에만 저장
let back;
try { back = await ctx.__ev('studioDecrypt(__enc,__new)'); } catch (e) { fail('새 비밀번호로 다시 여는 시험에 실패했어요. 저장하지 않았어요.', 5); }
if (JSON.stringify(back) !== JSON.stringify(plain)) fail('다시 연 내용이 달라요. 저장하지 않았어요.', 5);
fs.writeFileSync(DATA, JSON.stringify(enc));
console.log(`[rekey] 완료: 프로젝트 ${(plain.projects || []).length}개 기록을 새 비밀번호로 다시 잠갔어요.`);
