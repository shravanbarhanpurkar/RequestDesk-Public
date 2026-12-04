import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {triage, dueDate, csvCell} from '../triage.mjs';
import {createApp} from '../server.mjs';
const date=new Date('2026-12-04T09:00:00Z');
const message='From: rhea@example.com\nMy VPN access is blocked. Please restore VPN login by tomorrow.';
test('routes an IT request with a clear reason and due date',()=>{
  const t=triage(message,date);assert.equal(t.queue,'IT');assert.equal(t.priority,'High');assert.equal(t.due,'2026-12-05');assert.match(t.signal,/vpn/);assert.equal(t.status,'New');
});
test('does not invent missing information',()=>{
  const t=triage('Can you reimburse my urgent taxi expense?',date);assert.equal(t.queue,'Finance');assert.equal(t.status,'Needs details');assert.deepEqual(t.missing,['requester email','deadline']);
});
test('ambiguous routing stays in Intake',()=>{assert.equal(triage('VPN payment',date).queue,'Intake');});
test('invalid calendar date is not silently normalized',()=>{assert.equal(dueDate('by 2026-02-31',date),null);});
test('fingerprint ignores casing, whitespace and punctuation',()=>{assert.equal(triage('My VPN is blocked!',date).fingerprint,triage('  my vpn  is blocked. ',date).fingerprint);});
test('CSV escapes quotes and neutralizes formula prefixes',()=>{assert.equal(csvCell('=1+1'),'"\'=1+1"');assert.equal(csvCell('a"b'),'"a""b"');});
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'requestdesk-test-'));
 const srv=createApp({dataDir:dir,clock:()=>date});
 await new Promise((yes,no)=>{srv.on('error',no);srv.listen(0,'127.0.0.1',yes);});
 const base='http://127.0.0.1:'+srv.address().port;
 t.after(async()=>{await new Promise(resolve=>{srv.close(resolve);srv.closeAllConnections();});for(const f of ['store.json','store.json.tmp'])fs.rmSync(path.join(dir,f),{force:true});fs.rmdirSync(dir);});
 const call=(p,m='GET',b,headers={})=>fetch(base+p,{method:m,headers:{...(b?{'Content-Type':'application/json'}:{}),...headers},...(b?{body:JSON.stringify(b)}:{})});
 return {call,dir};
}
test('HTTP: creates persisted task, blocks duplicate, audits review and exports',async t=>{
 const {call,dir}=await fixture(t);
 const page=await call('/');assert.equal(page.status,200);assert.match(await page.text(),/Every request/);
 const create=await call('/api/intake','POST',{text:message});assert.equal(create.status,201);const {task}=await create.json();
 const duplicate=await call('/api/intake','POST',{text:message.toUpperCase()});assert.equal(duplicate.status,200);assert.equal((await duplicate.json()).task.id,task.id);
 const review=await call('/api/tasks/'+task.id,'PATCH',{status:'Done'});assert.equal(review.status,200);
 const ws=await (await call('/api/workspace')).json();assert.equal(ws.tasks.length,1);assert.deepEqual(ws.audit.map(x=>x.kind),['review','duplicate','intake']);
 const persisted=JSON.parse(fs.readFileSync(path.join(dir,'store.json'),'utf8'));assert.equal(persisted.tasks[0].status,'Done');
 const csv=await call('/api/export');assert.match(await csv.text(),/"Done"/);
});
test('HTTP: rejects foreign origins, invalid input and unresolved closure',async t=>{
 const {call}=await fixture(t);
 assert.equal((await call('/api/intake','POST',{text:'hi'})).status,400);
 assert.equal((await call('/api/intake','POST',{text:message},{Origin:'https://elsewhere.example'})).status,403);
 const before=(await (await call('/api/intake','POST',{text:'Can you reimburse my urgent taxi expense?'})).json()).task;
 assert.equal((await call('/api/tasks/'+before.id,'PATCH',{status:'Done'})).status,409);
 assert.equal((await call('/api/tasks/'+before.id,'PATCH',{status:'In progress',requester:'dev@example.com',due:'2026-12-06'})).status,200);
});
