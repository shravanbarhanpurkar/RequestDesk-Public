import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {triage, followup, queues, csvCell, requestFingerprint} from './triage.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const assets=new Map([['/',['index.html','text/html; charset=utf-8']],['/styles.css',['styles.css','text/css; charset=utf-8']],['/app.js',['app.js','text/javascript; charset=utf-8']]]);
const statuses=['New','Needs details','In progress','Done'];
const err=(status,message)=>Object.assign(new Error(message),{status});
async function body(req) {
  if (!(req.headers['content-type']??'').startsWith('application/json')) throw err(415,'Use application/json.');
  let size=0; const parts=[];
  for await(const c of req) {
    size+=c.length;
    if(size>32*1024) throw err(413,'Request too large.');
    parts.push(c);
  }
  try { const b=JSON.parse(Buffer.concat(parts).toString('utf8')); if(!b||typeof b!=='object'||Array.isArray(b))throw 0; return b; }
  catch { throw err(400,'Invalid JSON body.'); }
}
export function createApp({dataDir=path.join(root,'data'), clock=()=>new Date()}={}) {
  fs.mkdirSync(dataDir,{recursive:true});
  const db=path.join(dataDir,'store.json');
  let state=fs.existsSync(db)?JSON.parse(fs.readFileSync(db,'utf8')):{version:1,tasks:[],audit:[]};
  if (state.version!==1||!Array.isArray(state.tasks)||!Array.isArray(state.audit)) throw new Error('Unsupported local data file.');
  const commit=(tasks,event)=>{const updated={version:1,tasks,audit:[event,...state.audit]};const tmp=db+'.tmp';fs.writeFileSync(tmp,JSON.stringify(updated,null,2));fs.renameSync(tmp,db);state=updated;};
  return http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('Cache-Control','no-store');
    const out=(code,data,type='application/json; charset=utf-8')=>{res.writeHead(code,{'Content-Type':type});res.end(type.startsWith('application/json')?JSON.stringify(data):data);};
    try {
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host??'')) throw err(403,'Local access only.');
      if (req.headers.origin&&req.headers.origin!=='http://'+req.headers.host) throw err(403,'Same-origin requests only.');
      const route=new URL(req.url,'http://localhost').pathname, verb=req.method;
      if(verb==='GET'&&assets.has(route)){const [file,type]=assets.get(route);return out(200,fs.readFileSync(path.join(root,'public',file)),type);}
      if(verb==='GET'&&route==='/api/health')return out(200,{ok:true,app:'RequestDesk'});
      if(verb==='GET'&&route==='/api/workspace')return out(200,{tasks:state.tasks.map(t=>({...t,followup:followup(t)})),audit:state.audit});
      if(verb==='GET'&&route==='/api/export'){
        const header=['id','title','requester','queue','priority','due','status','createdAt'];
        res.setHeader('Content-Disposition','attachment; filename="requestdesk.csv"');
        return out(200,[header.join(','),...state.tasks.map(t=>header.map(k=>csvCell(t[k])).join(','))].join('\r\n'),'text/csv; charset=utf-8');
      }
      if(verb==='POST'&&route==='/api/intake'){
        const b=await body(req), task=triage(b.text,clock()), existing=state.tasks.find(x=>requestFingerprint(x.text)===task.fingerprint);
        if(existing){commit(state.tasks,{at:clock().toISOString(),kind:'duplicate',id:existing.id,title:existing.title,detail:'Matched an existing request; no second task created.'});return out(200,{duplicate:true,task:existing});}
        commit([task,...state.tasks],{at:task.createdAt,kind:'intake',id:task.id,title:task.title,detail:'Routed to '+task.queue+' · '+task.status});
        return out(201,{duplicate:false,task});
      }
      const hit=route.match(/^\/api\/tasks\/([a-f0-9-]{36})$/i);
      if(verb==='PATCH'&&hit){
        const b=await body(req), item=state.tasks.find(x=>x.id===hit[1]);
        if(!item)throw err(404,'Request not found.');
        if(!['status','queue','requester','due'].some(k=>Object.hasOwn(b,k)))throw err(400,'Provide at least one editable field.');
        if(Object.hasOwn(b,'status')&&!statuses.includes(b.status))throw err(400,'Unknown status.');
        if(Object.hasOwn(b,'queue')&&!queues.includes(b.queue))throw err(400,'Unknown team.');
        if(Object.hasOwn(b,'requester')&&b.requester!==null&&(typeof b.requester!=='string'||!/^[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(b.requester)||b.requester.length>254))throw err(400,'Enter a valid requester email.');
        if(Object.hasOwn(b,'due')&&b.due!==null&&(typeof b.due!=='string'||!/^20\d\d-\d\d-\d\d$/.test(b.due)||!Number.isFinite(Date.parse(b.due))||new Date(b.due).toISOString().slice(0,10)!==b.due))throw err(400,'Enter a valid due date.');
        const next={...item};for(const k of ['status','queue','requester','due'])if(Object.hasOwn(b,k))next[k]=b[k];
        next.missing=[...(!next.requester?['requester email']:[]),...(!next.due&&next.priority==='High'?['deadline']:[]),...(next.queue==='Intake'?['owning team']:[])];
        if(next.missing.length && next.status==='New')next.status='Needs details';
        if(next.missing.length && ['Done','In progress'].includes(next.status))throw err(409,'Resolve the missing details before progressing.');
        if(!next.missing.length&&next.status==='Needs details')next.status='New';
        commit(state.tasks.map(t=>t.id===next.id?next:t),{at:clock().toISOString(),kind:'review',id:next.id,title:next.title,detail:next.queue+' · '+next.status});
        return out(200,{task:next});
      }
      return out(404,{error:'Not found.'});
    }catch(e){if(!res.headersSent)out(e.status??500,{error:e.status?e.message:'Could not complete this request.'});}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const port=Number(process.env.PORT??8787);
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PORT.');
  createApp().listen(port,'127.0.0.1',()=>console.log('RequestDesk ready at http://127.0.0.1:'+port+'/'));
}