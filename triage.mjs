import {createHash, randomUUID} from 'node:crypto';
export const queues = ['IT','People','Finance','Operations','Intake'];
const rules = [
  ['IT', /\b(vpn|access|sso|login|password|laptop|account|jira|software|mfa)\b/gi],
  ['People', /\b(onboard(?:ing)?|offboard(?:ing)?|leave|payroll|benefits|employee|hr)\b/gi],
  ['Finance', /\b(invoice|reimburse(?:ment)?|expense|purchase order|vendor|payment|gst)\b/gi],
  ['Operations', /\b(shipment|courier|delivery|inventory|stock|warehouse|dispatch)\b/gi]
];
const normal = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').trim().replace(/\s+/g,' ');
const iso = date => date.toISOString().slice(0,10);
const emailPattern = /[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}/g;
const addresses = value => (value.match(emailPattern)??[]).map(s=>s.toLowerCase());
export function requestFingerprint(text) {
  // Preserve identity punctuation (+ and .) while ignoring ordinary message punctuation.
  return createHash('sha256').update(JSON.stringify([normal(text),addresses(text)])).digest('hex');
}
function requesterFrom(text) {
  const lines=text.split(/\r?\n/);
  for(const name of ['from','requester','email']){
    const re=new RegExp('^\\s*'+name+'\\s*:','i');
    const matches=[...new Set(lines.filter(line=>re.test(line)).flatMap(addresses))];
    if(matches.length) return matches.length===1?matches[0]:null;
  }
  const candidates=[...new Set(lines.filter(line=>!/^\s*(cc|bcc|to|reply-to)\s*:/i.test(line)).flatMap(addresses))];
  return candidates.length===1?candidates[0]:null;
}
export function dueDate(text, now) {
  // Transport headers describe the email, not the requested work.
  text = text.split(/\r?\n/).filter(line => !/^\s*(date|sent|from|requester|email|cc|bcc|to|reply-to)\s*:/i.test(line)).join('\n');
  const explicit = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (explicit) {
    const parsed = new Date(explicit[1] + 'T00:00:00.000Z');
    return !Number.isNaN(Number(parsed)) && iso(parsed) === explicit[1] ? explicit[1] : null;
  }
  const d = new Date(now);
  if (/\btomorrow\b/i.test(text)) d.setUTCDate(d.getUTCDate()+1);
  else if (!/\btoday\b/i.test(text)) return null;
  return iso(d);
}
export function triage(raw, now=new Date()) {
  if (typeof raw!=='string' || raw.trim().length<5 || raw.length>4000) throw Object.assign(new Error('Enter a request between 5 and 4,000 characters.'),{status:400});
  const text=raw.trim(), requester=requesterFrom(text);
  const ranked=rules.map(([q,re])=>({q,hits:[...new Set((text.match(re)??[]).map(x=>x.toLowerCase()))]})).sort((a,b)=>b.hits.length-a.hits.length);
  const top=ranked[0], runner=ranked[1];
  const queue=top.hits.length>runner.hits.length?top.q:'Intake';
  const due=dueDate(text,now), high=/\b(urgent|asap|critical|blocked|today)\b/i.test(text);
  const lines=text.split(/\r?\n/);
  const subject=lines.find(line=>/^\s*subject\s*:\s*\S/i.test(line));
  const body=lines.find(line=>/\S/.test(line)&&!/^\s*(from|requester|email|subject|cc|bcc|to|reply-to|date)\s*:/i.test(line));
  const title=(subject?.replace(/^\s*subject\s*:\s*/i,'')??body??'Untitled request').trim().slice(0,90);
  const missing=[...(!requester?['requester email']:[]),...(!due&&high?['deadline']:[]),...(queue==='Intake'?['owning team']:[])];
  const signal=queue==='Intake'?'No clear routing match':top.hits.join(', ');
  return {id:randomUUID(),title,text,requester,queue,due,priority:high?'High':'Normal',missing,signal,
    status:missing.length?'Needs details':'New',
    fingerprint:requestFingerprint(text),
    createdAt:now.toISOString()};
}
export function followup(task) {
  return task.missing.length?'Hi, could you confirm the '+task.missing.join(', ')+' for “'+task.title+'”? That will help us move this forward. Thanks!':null;
}
export function csvCell(value) {
  const s=String(value??'');
  return '"'+(/^[\s]*[=+\-@]|\t|\r/.test(s.charAt(0))||/^\s*[=+\-@]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';
}