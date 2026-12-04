import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createApp} from '../server.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'rd-capture-'));
const profile=path.join(root,'profile');
const output=process.argv[2];
fs.mkdirSync(output,{recursive:true});
const app=createApp({dataDir:path.join(root,'data'),clock:()=>new Date('2026-12-04T09:00:00Z')});
const original=app.listeners('request')[0];
app.removeAllListeners('request');
let base;
app.on('request',async(req,res)=>{
 if(req.url==='/qa-export-preview'){
   const csv=await (await fetch(base+'/api/export')).text();
   const safe=csv.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
   return res.end('<!doctype html><meta charset=utf-8><title>RequestDesk CSV preview</title><h1>RequestDesk: exported CSV</h1><p>Actual export, synthetic data</p><pre>'+safe+'</pre>');
 }
 return original(req,res);
});
await new Promise(y=>app.listen(0,'127.0.0.1',y));
base='http://127.0.0.1:'+app.address().port;
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--disable-background-networking','--disable-extensions','--no-first-run','--no-default-browser-check','--no-proxy-server','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
try{
 const delay=(n)=>new Promise(y=>setTimeout(y,n));
 const portFile=path.join(profile,'DevToolsActivePort');
 for(let i=0;i<80&&!fs.existsSync(portFile);i++)await delay(100);
 const [port]=fs.readFileSync(portFile,'utf8').split(/\r?\n/);
 const [tab]=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const ws=new WebSocket(tab.webSocketDebuggerUrl);
 await new Promise((yes,no)=>{ws.onopen=yes;ws.onerror=no;});
 try{
 const requests=new Map();let seq=0;
 ws.onmessage=e=>{const o=JSON.parse(e.data);const c=requests.get(o.id);if(c){requests.delete(o.id);o.error?c.reject(o.error):c.resolve(o.result);}};
 const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const js=async expression=>{const r=await cmd('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=async expression=>{for(let i=0;i<75;i++){try{if(await js(expression))return;}catch{}await delay(75);}throw new Error('No page state: '+expression);};
 const shot=async(name,full=false)=>{
   const {data}=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:full,...(full?{clip:{x:0,y:0,width:1440,height:Math.min(1700,await js('document.documentElement.scrollHeight')),scale:1}}:{})});
   const bytes=Buffer.from(data,'base64');if(bytes.length<10000)throw new Error('Unexpectedly small image '+name);
   fs.writeFileSync(path.join(output,name+'.png'),bytes);console.log(name+' '+bytes.length);
 };
 const feedback=s=>'document.querySelector("#feedback")?.textContent.includes('+JSON.stringify(s)+')';
 const submit=async(s,result)=>{
   await js('document.querySelector("#feedback").textContent="";document.querySelector("#text").value='+JSON.stringify(s)+';document.querySelector("#intake").requestSubmit()');
   await wait(feedback(result));
 };
 const nav=async(route,ready)=>{await cmd('Page.navigate',{url:base+route});await wait(ready);};
 await cmd('Page.enable');
 await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 await nav('/','document.querySelector("#stats")?.children.length===4');
 await js('document.querySelector("#sample").click()');
 const sample=await js('document.querySelector("#text").value');
 await shot('01-Dashboard-and-sample-intake',true);
 await submit(sample,'Created in IT');
 await shot('02-Automatic-routing-and-priority',true);
 await submit(sample,'Duplicate blocked');
 await shot('03-Duplicate-request-blocked',true);
 await submit('Subject: Taxi expense\nPlease reimburse my urgent taxi expense.','Needs details');
 await js('const s=document.getElementById("search");s.value="Taxi";s.dispatchEvent(new Event("input"));const st=document.getElementById("status");st.value="Needs details";st.dispatchEvent(new Event("change"));document.querySelector("#tasks details").open=true;document.querySelector(".workspace").scrollIntoView()');
 await shot('04-Search-status-filter-and-follow-up');
 await js('const f=document.querySelector("#tasks details form");f.querySelector("input[type=email]").value="qa@example.com";f.querySelector("input[type=date]").value="2026-12-06";f.querySelectorAll("select")[1].value="Done";f.requestSubmit()');
 await wait(feedback('Review saved'));
 await js('const st2=document.getElementById("status");st2.value="Done";st2.dispatchEvent(new Event("change"));document.querySelector("#tasks details").open=true;window.scrollTo(0,0)');
 await shot('05-Review-done-and-audit-history',true);
 await nav('/qa-export-preview','document.querySelector("pre")?.textContent.includes("Done")');
 await shot('06-Actual-CSV-export-preview');
 }finally{ws.close();}
}finally{chrome.kill();app.closeAllConnections();await new Promise(y=>app.close(y));}

