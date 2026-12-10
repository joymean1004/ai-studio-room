// 기록 합치기·비밀번호 잠금 자동 시험 (AI를 부르지 않음). 실행: node cloud/test-sync.mjs
import fs from 'node:fs'; import vm from 'node:vm';
const html=fs.readFileSync(process.argv[2]||new URL("../index.html",import.meta.url),"utf8");const code=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
function stub(){const f=function(){};return new Proxy(f,{get(t,k){if(k===Symbol.toPrimitive)return()=>'';if(k===Symbol.iterator)return function*(){};if(k==='then')return;if(k==='length')return 0;if(['matches','disabled','hidden','checked'].includes(k))return false;if(['value','textContent','innerHTML'].includes(k))return '';if(k==='contains')return()=>false;if(k==='dataset'||k==='style')return{};return stub()},set(){return true},apply(){return stub()}})}
const st=new Map();const ctx={console,performance,structuredClone,setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},requestAnimationFrame(){},fetch:async()=>({ok:false}),URL,TextEncoder,TextDecoder,atob,btoa,crypto:globalThis.crypto,localStorage:{getItem:k=>st.get(k)??null,setItem:(k,v)=>st.set(k,v)},document:stub(),navigator:{},location:{protocol:'file:',hostname:'',pathname:'/'},matchMedia:()=>({matches:true,addEventListener(){}}),getComputedStyle:()=>stub(),__CLOUD__:true};
ctx.window=ctx;vm.createContext(ctx);vm.runInContext(code,ctx);const ev=ctx.__ev;
let ok=0,bad=0;const check=(n,c)=>{c?ok++:bad++;console.log((c?'PASS ':'FAIL ')+n)};
ev(`window.base=JSON.parse(JSON.stringify(shared(S)));window.p0=base.projects[0];p0.approvals=[{id:'a1',type:'stage',status:'pending',t:1}];p0.status='waiting';p0.log=[{id:'l1',t:10,kind:'sys',text:'x'}];
window.phone=JSON.parse(JSON.stringify(base));window.cloud=JSON.parse(JSON.stringify(base));
phone.projects[0].approvals[0].status='done';phone.projects[0].approvals[0].t=50;phone.projects[0].log.push({id:'lp',t:50,kind:'sys',text:'대표 승인'});
cloud.projects[0].log.push({id:'lc',t:40,kind:'msg',text:'클라우드 회의'});cloud.projects.push({...newProject('새것','',''),id:'pNew'});
cloud.scout.inbox=[{id:'s1',status:'pending',title:'A',t:30}];phone.scout.inbox=[{id:'s1',status:'done',title:'A',t:60}];
window.m=mergeState(phone,cloud);`);
check('승인 결정이 살아남음', ev(`m.projects[0].approvals[0].status`)==='done');
check('대기 상태 풀림', ev(`m.projects[0].status`)!=='waiting');
check('양쪽 회의 기록 모두 남음', ev(`m.projects[0].log.map(l=>l.id).join()`)==='l1,lc,lp');
check('클라우드 새 프로젝트 추가', ev(`m.projects.length`)===2);
check('후보 결재 반영', ev(`m.scout.inbox[0].status`)==='done');
check('반대 순서로 합쳐도 같음', ev(`JSON.stringify(mergeState(cloud,phone).projects[0].approvals)===JSON.stringify(m.projects[0].approvals)`));
const enc=await ev(`studioEncrypt({hello:'안녕'},'pw')`);
check('암호 파일에 평문 없음', !JSON.stringify(enc).includes('안녕')&&!JSON.stringify(enc).includes('hello'));
check('같은 비밀번호로 풀림', (await ev(`studioDecrypt(${JSON.stringify(enc)},'pw')`)).hello==='안녕');
let err='';try{await ev(`studioDecrypt(${JSON.stringify(enc)},'nope')`)}catch(e){err=e.message}
check('틀린 비밀번호 거부', /비밀번호/.test(err));
check('공유 데이터에 API 키 없음', !('settings' in ev(`shared(S)`)));
console.log(`${ok} passed, ${bad} failed`);process.exit(bad?1:0);
