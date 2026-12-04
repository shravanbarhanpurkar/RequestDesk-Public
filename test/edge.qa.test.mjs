import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createApp} from '../server.mjs';
import {triage} from '../triage.mjs';

const now=new Date('2026-12-04T10:00:00Z');
test('email sent date is not a deadline; real deadline is read',()=>{
  const msg='From: qa@example.com\nDate: 2026-12-03\nSubject: Urgent VPN access\nPlease restore VPN access.';
  assert.equal(triage(msg,now).due,null);
  assert.equal(triage(msg,now).status,'Needs details');
  assert.equal(triage(msg+'\nPlease finish by 2026-12-08.',now).due,'2026-12-08');
  assert.equal(triage(msg+'\nPlease finish tomorrow.',now).due,'2026-12-05');
});

test('invalid inputs, review validation, concurrent duplicate, persisted workspace and audit',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'requestdesk-edge-'));
  let server, base;
  const stop=async()=>{if(server?.listening)await new Promise((yes,no)=>server.close(e=>e?no(e):yes()));};
  const start=async()=>{
    server=createApp({dataDir,clock:()=>new Date(now)});
    await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});
    base='http://127.0.0.1:'+server.address().port;
  };
  t.after(async()=>{await stop();for(const file of ['store.json','store.json.tmp'])fs.rmSync(path.join(dataDir,file),{force:true});fs.rmdirSync(dataDir);});
  const call=(route,method='GET',payload)=>fetch(base+route,{method,...(payload!==undefined?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});
  const read=async()=>await (await call('/api/workspace')).json();
  await start();
  for(const text of ['', '   ', 'four','a'.repeat(4001),123]){
    assert.equal((await call('/api/intake','POST',{text})).status,400);
  }
  assert.equal((await read()).tasks.length,0);
  const payload={text:'From: qa@example.com\nSubject: Urgent VPN access\nRestore access by 2026-12-05.'};
  const responses=await Promise.all(Array.from({length:6},()=>call('/api/intake','POST',payload)));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,200,200,200,200,201]);
  const records=await Promise.all(responses.map(r=>r.json()));
  const id=records[0].task.id;
  assert.ok(records.every(r=>r.task.id===id));
  const route='/api/tasks/'+id;
  for(const edit of [{due:'2026-02-30'},{requester:'no-at-sign'},{queue:'Unknown'},{status:'Unknown'}]){
    assert.equal((await call(route,'PATCH',edit)).status,400);
  }
  assert.equal((await read()).audit.length,6);
  assert.equal((await call(route,'PATCH',{status:'Done'})).status,200);
  const before=await read();
  assert.equal(before.tasks.length,1);
  assert.equal(before.tasks[0].status,'Done');
  assert.equal(before.audit.length,7);
  await stop();
  await start();
  assert.deepEqual(await read(),before);
  const duplicate=await call('/api/intake','POST',payload);
  assert.equal(duplicate.status,200);
  assert.equal((await duplicate.json()).task.id,id);
  console.log('EDGE: five invalid inputs and four invalid edits rejected; six simultaneous submissions made one task; restart preserved task, status, audit and duplicate recognition.');
});

