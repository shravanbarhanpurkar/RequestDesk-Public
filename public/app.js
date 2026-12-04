const by=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const samples=[
  'From: rhea@example.com\nMy VPN access is blocked. Please restore my VPN login by tomorrow.',
  'Can you reimburse my urgent taxi expense? I have the receipt.',
  'From: dev@example.com\nPlease check inventory and dispatch the shipment by tomorrow.'
];
let workspace={tasks:[],audit:[]}, sampleIndex=0;
const msg=t=>by('feedback').textContent=t;
async function api(url,method='GET',data){
  const r=await fetch(url,{method,...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
  const j=await r.json();if(!r.ok)throw new Error(j.error??'Request failed.');return j;
}
async function refresh(){workspace=await api('/api/workspace');render();}
const date=t=>new Date(t).toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
function control(title,tag,value,options=[]){
  const l=el('label',title), i=el(tag);
  if(tag==='select')for(const v of options){const o=el('option',v);o.value=v;i.append(o);}
  i.value=value??'';l.append(i);return [l,i];
}
function card(t){
  const d=el('details',undefined,'task');
  d.append(el('summary',t.title));
  const chips=el('div',undefined,'chips');
  for(const [v,c] of [[t.queue,'chip'],[t.status,'chip'],[t.priority,'chip'+(t.priority==='High'?' urgent':'')],...(t.due?[[t.due,'chip']]:[])])chips.append(el('span',v,c));
  d.append(chips,el('p','Routing signals: '+t.signal),el('p',t.text));
  if(t.followup){
    const draft=el('p',t.followup,'empty');
    const copy=el('button','Copy follow-up draft','secondary');
    copy.type='button';
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(t.followup);msg('Follow-up draft copied. Nothing was sent.');}catch{msg('Copy manually from the draft shown under the request.');}};
    d.append(draft,copy);
  }
  const f=el('form');
  const [ql,q]=control('Owning team','select',t.queue,['IT','People','Finance','Operations','Intake']);
  const [sl,s]=control('Status','select',t.status,['New','Needs details','In progress','Done']);
  const [rl,r]=control('Requester email','input',t.requester);r.type='email';
  const [pl,p]=control('Due date','input',t.due);p.type='date';
  const save=el('button','Save review','primary');save.type='submit';
  const result=el('p');result.setAttribute('role','status');
  f.append(ql,sl,rl,pl,save,result);
  f.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await api('/api/tasks/'+t.id,'PATCH',{queue:q.value,status:s.value,requester:r.value.trim()||null,due:p.value||null});await refresh();msg('Review saved and recorded in the audit trail.');}catch(e){result.textContent=e.message;}finally{save.disabled=false;}};
  d.append(f);return d;
}
function render(){
  const k=by('search').value.trim().toLowerCase(), status=by('status').value;
  const stats=[['Requests',workspace.tasks.length],['Needs details',workspace.tasks.filter(x=>x.status==='Needs details').length],['Completed',workspace.tasks.filter(x=>x.status==='Done').length],['Duplicates blocked',workspace.audit.filter(x=>x.kind==='duplicate').length]];
  by('stats').replaceChildren(...stats.map(([name,n])=>{const d=el('div',undefined,'stat');d.append(el('strong',n),el('span',name));return d;}));
  const tasks=workspace.tasks.filter(t=>(!status||t.status===status)&&(!k||[t.title,t.queue,t.requester??''].some(s=>s.toLowerCase().includes(k))));
  by('tasks').replaceChildren(...(tasks.length?tasks.map(card):[el('p','No matching requests. Paste a request or start with a sample.','empty')]));
  by('audit').replaceChildren(...(workspace.audit.length?workspace.audit.slice(0,12).map(a=>el('li',date(a.at)+' · '+a.kind.toUpperCase()+' · '+a.title+' · '+a.detail)):[el('li','No decisions recorded yet.')]));
}
by('sample').onclick=()=>{by('text').value=samples[(sampleIndex++)%samples.length];by('text').focus();};
by('intake').onsubmit=async e=>{e.preventDefault();const b=e.currentTarget.querySelector('[type=submit]');b.disabled=true;try{const r=await api('/api/intake','POST',{text:by('text').value});await refresh();msg(r.duplicate?'Duplicate blocked. The existing task was kept.':'Created in '+r.task.queue+' · '+r.task.status+'.');if(!r.duplicate)by('text').value='';}catch(e){msg(e.message);}finally{b.disabled=false;}};
by('search').oninput=render;by('status').onchange=render;refresh().catch(e=>msg('Cannot load workspace: '+e.message));
