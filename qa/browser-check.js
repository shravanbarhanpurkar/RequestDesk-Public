const results=[];
const $=id=>document.getElementById(id);
const wait=async (fn,label)=>{const end=Date.now()+5500;while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,35));}throw new Error('Timed out: '+label);};
const pass=(name,detail)=>results.push({name,detail});
const require=(x,m)=>{if(!x)throw new Error(m);};
const submit=async (text,result)=>{$('text').value=text;$('intake').requestSubmit();await wait(()=>$('feedback').textContent.includes(result),result);};
const snapshot=()=>[...document.querySelectorAll('#tasks details')];
const ID=location.pathname.split('/').at(-1);
try{
 await wait(()=>$('stats').children.length===4,'initial dashboard');pass('dashboard','Four dashboard counters render');
 $('sample').click();const first=$('text').value;require(first.includes('VPN'),'Load sample did not populate field');await submit(first,'Created in IT');require(snapshot().length===1,'IT card not rendered');pass('sample and intake','Sample VPN created a visible IT card');
 await submit(first,'Duplicate blocked');require(snapshot().length===1,'duplicate card inserted');pass('dedupe','Replayed request left exactly one card');
 await submit('Subject: Taxi expense\nPlease reimburse my urgent taxi expense.','Needs details');
 require(snapshot().length===2,'Finance card missing');
 const s=$('search');s.value='Taxi';s.dispatchEvent(new Event('input'));require(snapshot().length===1,'search did not filter');
 const st=$('status');st.value='Done';st.dispatchEvent(new Event('change'));require(snapshot().length===0,'status filter did not hide open task');
 st.value='Needs details';st.dispatchEvent(new Event('change'));require(snapshot().length===1,'status filter did not show matching task');pass('search and filters','Search and two status filters updated the displayed cards');
 const d=snapshot()[0];d.open=true;require(d.querySelector('.empty').textContent.includes('requester email'),'draft lacks missing details');
 let clipboard='';const fake={writeText:async text=>{clipboard=text;}};
 Object.defineProperty(navigator,'clipboard',{value:fake,configurable:true});
 d.querySelector('button.secondary').click();
 await wait(()=>clipboard.includes('requester email'),'copy draft');pass('follow-up draft','Missing data shown and Copy draft called the clipboard, no external send');
 const form=d.querySelector('form');form.querySelector('input[type=email]').value='qa@example.com';form.querySelector('input[type=date]').value='2026-12-06';form.querySelectorAll('select')[1].value='Done';s.value='';s.dispatchEvent(new Event('input'));st.value='';st.dispatchEvent(new Event('change'));
 // Re-rendered by the filter reset, so operate on the currently mounted form.
 const fresh=snapshot().find(e=>e.querySelector('summary').textContent==='Taxi expense');fresh.open=true;
 const f=fresh.querySelector('form');f.querySelector('input[type=email]').value='qa@example.com';f.querySelector('input[type=date]').value='2026-12-06';f.querySelectorAll('select')[1].value='Done';f.requestSubmit();
 await wait(()=>$('feedback').textContent.includes('Review saved'),'review');require($('audit').textContent.includes('REVIEW'),'no review audit entry');pass('review and audit','Completed request and verified its audit record');
 const exp=document.querySelector('a[href="/api/export"]');const r=await fetch(exp.href);require(r.ok&&/attachment/.test(r.headers.get('Content-Disposition')),'download route failed');const csv=await r.text();require(csv.includes('"Done"')&&csv.split('\r\n').length===3,'wrong CSV rows');pass('CSV export','Download endpoint returned two data rows including the completed request');
 await fetch('/qa-result/'+ID,{method:'POST',body:JSON.stringify({ok:true,results})});
}catch(e){await fetch('/qa-result/'+ID,{method:'POST',body:JSON.stringify({ok:false,error:e.message,results})});}
