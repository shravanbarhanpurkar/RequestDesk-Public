import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {createApp} from '../server.mjs';
const chrome=process.argv[2];
if(!chrome||!fs.existsSync(chrome))throw new Error('Pass the Chrome executable path.');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'requestdesk-browserqa-'));
const token=randomUUID();
const app=createApp({dataDir:path.join(root,'data'),clock:()=>new Date('2026-12-04T09:00:00Z')});
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const runner=fs.readFileSync(new URL('./browser-check.js',import.meta.url),'utf8');
let resolve;const report=new Promise(r=>resolve=r);
const real=app.listeners('request')[0];
app.removeAllListeners('request');
app.on('request',async(req,res)=>{
 const route=req.url;
 if(route==='/qa/'+token){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'"});
  return res.end(html.replace('</head>','<script type="module" src="/qa-runner/'+token+'"></script></head>'));
 }
 if(route==='/qa-runner/'+token){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});return res.end(runner);}
 if(req.method==='POST'&&route==='/qa-result/'+token){
  let body='';for await(const c of req){body+=c;if(body.length>16000){res.writeHead(413);return res.end();}}
  try{const j=JSON.parse(body);res.writeHead(204);res.end();resolve(j);}catch{res.writeHead(400);res.end();}
  return;
 }
 return real(req,res);
});
await new Promise((yes,no)=>{app.once('error',no);app.listen(0,'127.0.0.1',yes);});
const base='http://127.0.0.1:'+app.address().port;
const proc=spawn(chrome,['--headless','--disable-background-networking','--disable-extensions','--no-first-run','--no-default-browser-check','--no-proxy-server','--window-size=1280,900','--user-data-dir='+path.join(root,'chrome-profile'),base+'/qa/'+token],{windowsHide:true,stdio:'ignore'});
let timeout;
try{
 const fail=new Promise((_,reject)=>{proc.once('error',reject);proc.once('exit',code=>reject(new Error('Chrome exited before reporting: '+code)));timeout=setTimeout(()=>reject(new Error('Browser did not return a QA result in 28 seconds.')),28000);});
 const outcome=await Promise.race([report,fail]);
 console.log(JSON.stringify(outcome,null,2));
 if(!outcome.ok)process.exitCode=1;
}finally{
 clearTimeout(timeout);proc.kill();app.closeAllConnections();await new Promise(yes=>app.close(yes));
 // Leave the isolated temporary Chrome profile alone; it is not the user's profile.
}