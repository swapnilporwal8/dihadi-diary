'use strict';
// Run the same trusted, checked-in domain engine as the offline app. Never evaluate client code.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {randomBytes, webcrypto, scrypt, timingSafeEqual} = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const html = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
const start = html.indexOf('<script>') + 8, end = html.indexOf('// Keep drafts on this screen');
if (start < 8 || end < start) throw Error('Diary engine missing');
const window = {crypto:webcrypto};
vm.runInNewContext(html.slice(start,end)+'\n})();',{window, self:window, crypto:webcrypto, TextEncoder, TextDecoder, URLSearchParams, console, Date});
const {ledger} = window.__dihadi;
const empty = () => ({v:3,crewVersion:1,users:{},links:[],diaries:{},reminders:[],alerts:[]});
const profile = ({id,role,name,work,area,firm,code,phone,photo},own=false) =>
  ({id,role,name,work,area,firm,code,phone:own?phone:'******'+phone.slice(-4),photo});
const failure = (status,error) => ({status,body:{error}});
const validDate = d=>typeof d==='string' && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
function context(data,session,reviewers){
  let db=structuredClone(data);
  if(session?.role==='worker')db.diaries[session.id].state=session.draft||{mode:'idle'};
  const store=window.DihadiStore.createStore({getItem:()=>JSON.stringify(db),setItem:(_,text)=>{db=JSON.parse(text)}},{reviewers,scoped:true});
  return {store,get data(){return db}};
}
// Only the worker receives their complete diary. Reviewers see complained shifts only.
// Do not invent a new record seal for a filtered subset. Keep original event versions.
function project(data,s,admins){
  const result=empty(),id=s.id,admin=s.role==='admin',worker=s.role==='worker';
  result.reviewers=admins;
  const mine=x=>x.workerId===id||x.contractorId===id;
  result.links=data.links.filter(mine);
  result.reminders=data.reminders.filter(mine);
  result.alerts=(data.alerts||[]).filter(a=>a.recipient===id);
  const people=new Set([id,...result.links.flatMap(x=>[x.workerId,x.contractorId])]);
  if(worker)result.diaries[id]={...data.diaries[id],state:s.draft||{mode:'idle'}};
  else for(const [wid,w] of Object.entries(data.diaries)){
    const links=result.links.filter(l=>l.workerId===wid && l.status==='active');
    if(!admin&&!people.has(wid))continue;
    const claims=new Set(w.log.filter(x=>x.type==='claim').map(x=>x.entryId));
    const entries=w.entries.filter(e=>admin?claims.has(e.id):links.length&&e.contractorId===id);
    if(admin&&!entries.length)continue;
    people.add(wid);
    const ids=new Set(entries.map(e=>e.id));
    result.diaries[wid]={name:w.name,entries,notifications:[],historicDays:[],state:{mode:'idle'},
      shifts:(w.shifts||[]).filter(x=>links.some(l=>l.id===x.linkId)),
      log:w.log.filter(x=>ids.has(x.entryId)),verifiedByServer:ledger.verify(w)};
  }
  for(const uid of people){
    const u=data.users[uid];
    if(u)result.users[uid]=admin?{id:uid,name:u.name,role:u.role}:profile(u,uid===id);
  }
  return result;
}
function createScoped(dir,writeAtomic,limit){
  const file=path.join(dir,'accounts.json'),sessions=new Map(),locks=new Map();
  const admins=new Map(Object.entries(JSON.parse(process.env.DIARY_ADMINS||'{}')));
  for(const [id,secret] of admins){
    if(!/^[a-zA-Z][a-zA-Z0-9_-]{1,30}$/.test(id)||typeof secret!=='string'||secret.length<16)throw Error('Invalid reviewer configuration');
  }
  const reviewers=Array.from(admins.keys(),n=>'admin:'+n);
  let record=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{rev:0,data:empty()};
  if(record.data?.v!==3||!Number.isSafeInteger(record.rev)||!Object.values(record.data.diaries).every(w=>ledger.verify(w).ok))throw Error('Invalid account file. Restore from backup.');
  function commit(data){
    const next={rev:record.rev+1,data},text=JSON.stringify(next);
    if(Buffer.byteLength(text)>limit)return false;
    writeAtomic(file,text);record=next;return true;
  }
  const snapshot=s=>({rev:record.rev,data:project(record.data,s,reviewers)});
  function session(id,role){
    const token=randomBytes(32).toString('base64url'),s={id,role,expires:Date.now()+1800000};
    sessions.set(token,s);
    return {status:200,body:{token,id,role,...snapshot(s)}};
  }
  async function auth(op,[role,input,pin]){
    if(!['admin','worker','contractor'].includes(role)||typeof pin!=='string')return failure(400,'invalid');
    const admin=role==='admin',signup=op==='signup';
    const phone=signup?input?.phone:input;
    if(typeof phone!=='string'||(admin?(signup||pin.length>256||phone.length>32):(!/^[6-9]\d{9}$/.test(phone)||!/^\d{4}$/.test(pin))))return failure(400,'invalid');
    const key=admin?'admin:'+phone:phone,now=Date.now();
    let lock=locks.get(key);
    if(!lock||lock.until<=now){lock={n:0,until:now+60000};locks.set(key,lock)}
    if(++lock.n>5)return failure(429,'wait');
    if(admin){
      const secret=admins.get(phone);
      if(!secret||Buffer.byteLength(pin)!==Buffer.byteLength(secret)||!timingSafeEqual(Buffer.from(pin),Buffer.from(secret)))return failure(401,'login');
      locks.delete(key);return session(key,role);
    }
    const user=Object.values(record.data.users).find(u=>u.phone===phone);
    const salt=signup||!user?randomBytes(16).toString('hex'):user.pin.salt;
    const hash=await derive(pin,salt,32);
    if(signup){
      const ctx=context(record.data);
      const r=ctx.store.signup(role,{...input,work:typeof input.work==='string'?input.work.slice(0,40):null},pin);
      if(!r.user)return failure(400,'signup');
      ctx.data.users[r.user.id].pin={salt,hash:hash.toString('hex')};
      if(!commit(ctx.data))return failure(413,'full');
      locks.delete(key);return session(r.user.id,role);
    }
    if(!user||user.role!==role||!timingSafeEqual(hash,Buffer.from(user.pin.hash,'hex')))return failure(401,'login');
    locks.delete(key);return session(user.id,role);
  }
  return async function dispatch(token,{op,args=[],rev}){
    if(!Array.isArray(args)||typeof op!=='string')return failure(400,'invalid');
    for(const map of [sessions,locks])for(const [key,item] of map)if((item.expires||item.until)<=Date.now())map.delete(key);
    if(op==='login'||op==='signup')return auth(op,args);
    const s=sessions.get(token);
    if(!s)return failure(401,'session');
    if(op==='logout'){sessions.delete(token);return {status:200,body:{ok:true}}}
    if(op==='poll')return {status:200,body:rev===record.rev?{rev}:snapshot(s)};
    const {id,role}=s,worker=role==='worker',contractor=role==='contractor',admin=role==='admin';
    const permitted=worker?['manual','say','caseAction','collect','setPortrait','shift','remind','requestLink','workerAnswerLink','lookupCode','review','markRead']:
      contractor?['respond','caseAction','seeReminder','contractorRequest','answerLink','lookupCode','markRead']:['review','markRead'];
    if(!permitted.includes(op))return failure(403,'role');
    const ctx=context(record.data,s,reviewers),q=ctx.store;
    if(op==='lookupCode'){
      const target=worker?'contractor':'worker',r=q.lookupCode(args[0],target);
      if(!r.error)r[target]=profile(r[target]);
      return {status:200,body:{result:r}};
    }
    // The session supplies the actor. The client supplies only operation arguments.
    const [a,b,c,d,e]=args;
    if(op==='caseAction'&&((worker&&(a!==id||c==='proposal'))||(contractor&&c!=='proposal')))return failure(403,'role');
    if(op==='review'&&!admin&&(a!==id||!['escalate','reopen'].includes(c)))return failure(403,'role');
    if(op==='review'&&c==='assign'&&!reviewers.includes(d?.owner))return failure(400,'owner');
    if(op==='manual'&&(!validDate(a?.date)||a.date<'1900-01-01'||![a.agreed,a.paid,a.advance].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99999)||!a.agreed||a.paid+a.advance>a.agreed))return failure(400,'money');
    if(['requestLink','contractorRequest'].includes(op)&&(!validDate(d?.start)||!Number.isInteger(b)||!Number.isInteger(d.hours)||d.hours<4||d.hours>12||typeof c!=='string'||!c.trim()))return failure(400,'terms');
    if(op==='collect'&&q.caseFor(id,a)?.version!==c)return failure(409,'stale');
    if(['caseAction','review'].includes(op)&&(!e||typeof a!=='string'||!Object.hasOwn(ctx.data.diaries,a)))return failure(400,'invalid');
    if(['say','manual','requestLink','contractorRequest','answerLink','workerAnswerLink','shift','respond','setPortrait'].includes(op)&&rev!==record.rev)return failure(409,'stale');
    let result;
    if(op==='markRead')result=q.markRead(id,a);
    else if(op==='review')result=q.review(id,a,b,c,d,e,reviewers);
    else if(op==='collect')result=q.collect(id,a,b);
    else {
      try{result=q[op](id,...args)}catch{return failure(400,'invalid')}
    }
    if(result?.error)return {status:200,body:{result}};
    if(op==='requestLink'||op==='contractorRequest')result={link:result.link};
    const data=ctx.data;
    let draft;
    if(worker){
      const diary=data.diaries[id];draft=diary.state;diary.state={mode:'idle'};delete diary.links;
    }
    for(const w of Object.values(data.diaries)){
      delete w.links;
      if(!ledger.verify(w).ok)return failure(409,'integrity');
    }
    if(JSON.stringify(data)!==JSON.stringify(record.data)&&!commit(data))return failure(413,'full');
    s.draft=draft;s.expires=Date.now()+1800000;
    return {status:200,body:{...snapshot(s),result}};
  };
}
module.exports={createScoped};
