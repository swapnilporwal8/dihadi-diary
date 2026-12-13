'use strict';
const {test,before,after} = require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {randomBytes}=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'diary-private-'));
const pass=randomBytes(20).toString('hex');
process.env.DATA_DIR=dir;
process.env.DIARY_ADMINS=JSON.stringify({Asha:pass,Neha:pass});
delete process.env.DEMO_SHARED;
const {server}=require('../server');
const {createScoped}=require('../src/scoped');
let root;
before(()=>new Promise(ok=>server.listen(0,'127.0.0.1',()=>{root='http://127.0.0.1:'+server.address().port;ok()})));
after(()=>new Promise(ok=>server.close(()=>{fs.rmSync(dir,{recursive:true,force:true});ok()})));
const users={};
async function call(actor,op,args=[],want=200) {
 const u=users[actor]??={};
 const res=await fetch(root+'/api/diary',{method:'POST',headers:{'Content-Type':'application/json',...(u.token?{Authorization:'Bearer '+u.token}:{})},body:JSON.stringify({op,args,rev:u.rev})});
 const x=await res.json();
 assert.equal(res.status,want,actor+' '+op+' '+res.status+' '+x.error);
 if(x.data){
  Object.assign(u,x);
  assert.doesNotMatch(JSON.stringify(x),/"(?:pin|salt|tries)"\s*:/);
 }
 return x.result??x;
}
const now=new Date(Date.now()+19800000).toISOString().slice(0,10);
const refresh=(name)=>call(name,'poll');
const row=(name)=>users[name].data.diaries[users.worker.id];
const version=name=>row(name).log.at(-1).hash;
const login=(name)=>call(name,'login',['admin',name,pass]);
let w,c,entry;
test('server mode is the default, with the obsolete data routes disabled',async()=>{
 const html=await (await fetch(root)).text();assert.match(html,/data-server data-scoped/);
 for(const p of ['/api/book','/api/state','/v1'])assert.equal((await fetch(root+p)).status,404);
 await call('guest','poll',[],401);
 const f=await fetch(root+'/dihadi-diary-v6.html');assert.equal(f.status,200);assert.match(f.headers.get('content-disposition'),/^attachment/);
 assert.doesNotMatch(await f.text(),/data-server data-scoped/);
});
test('different accounts receive isolated views and cannot register as administrators',async()=>{
 await call('guest','signup',['admin',{phone:'9000011111'},'1234'],400);
 await call('worker','signup',['worker',{phone:'9000001111',name:'Test Worker',work:'loading'},'1234']);
 await call('boss','signup',['contractor',{phone:'9000001112',name:'Test Builder'},'2345']);
 await call('other','signup',['worker',{phone:'9000001113',name:'Other'},'1234']);
 await call('outsider','signup',['contractor',{phone:'9000001114',name:'Another Builder'},'2456']);
 await login('Asha');await login('Neha');
 w=users.worker.id;c=users.boss.id;
 await refresh('worker');
 assert.deepEqual(Object.keys(users.worker.data.users),[w]);
 assert.deepEqual(Object.keys(users.Asha.data.diaries),[]);
 assert.deepEqual(Object.keys(users.boss.data.diaries),[]);
 await call('worker','collect',['missing',5,null],409);
 await call('boss','manual',[],403);await call('Asha','collect',[],403);
 await call('other','reset',[],403);await call('worker','resetPin',[],403);
 await call('guest','login',['contractor','9000001111','1234'],401);
});
test('agreement, start and end shift, worker saves a ₹500 balance and contractor confirms',async()=>{
 const sign={via:'tap',said:'हाँ'};
 const code=users.boss.data.users[c].code;
 const lookup=await call('worker','lookupCode',[code]);assert.ok(lookup.contractor);assert.ok(lookup.contractor.phone.startsWith('******'));
 const req=await call('worker','requestLink',[code,700,'QA Site',{work:'loading',start:now,hours:8,sign}]);
 await refresh('boss');
 assert.equal(row('boss').entries.length,0);
 assert.ok((await call('boss','answerLink',[req.link.id,true,sign])).ok);
 await refresh('worker');
 const shift=await call('worker','shift',[req.link.id,'start',now,null]);assert.ok(shift.ok);
 assert.ok((await call('worker','shift',[req.link.id,'end',now,shift.item.id])).ok);
 const note={date:now,contractor:'Test Builder',work:'loading',site:'QA Site',agreed:700,paid:200,advance:0};
 await call('worker','manual',[{...note,paid:-10}],400);
 await call('worker','manual',[note]);assert.equal(row('worker').state.mode,'confirm');
 await call('worker','say',['हाँ']);entry=row('worker').entries[0].id;
 await refresh('boss');assert.equal(row('boss').entries[0].id,entry);
 const answer=await call('boss','respond',[w,entry,'हाँ सही है']);assert.equal(answer.status,'verified');
 await refresh('worker');assert.ok(row('worker').notifications.length);
 await refresh('Asha');assert.deepEqual(Object.keys(users.Asha.data.diaries),[]);
});
test('linked claim, notifications, role separation and reviewer ownership',async()=>{
 const claim=await call('worker','caseAction',[w,entry,'claim',{text:'QA unpaid'},version('worker')]);assert.equal(claim.remaining,500);
 for(const name of ['Asha','Neha','boss','other','outsider'])await refresh(name);
 for(const name of ['Asha','Neha','boss']){
  assert.equal(row(name).log.at(-1).type,'claim');
  assert.ok(users[name].data.alerts.some(n=>n.entryId===entry));
 }
 for(const name of ['other','outsider']){assert.equal(row(name),undefined);assert.equal(users[name].data.alerts.length,0)}
 await call('other','caseAction',[w,entry,'claim',{text:'Test'},version('worker')],403);
 await call('worker','review',[w,entry,'assign',{owner:'admin:Asha'},version('worker')],403);
 await call('boss','review',[w,entry,'assign',{owner:'admin:Asha'},version('worker')],403);
 assert.equal((await call('outsider','caseAction',[w,entry,'proposal',{date:now,amount:50},version('worker')])).error,'actor');
 assert.ok((await call('Asha','review',[w,entry,'assign',{owner:'admin:Asha'},version('Asha')])).ok);
 await refresh('Neha');
 assert.equal((await call('Neha','review',[w,entry,'recommend',{text:'not assigned'},version('Neha')])).error,'resolution');
 assert.equal((await call('worker','review',[w,entry,'escalate',{text:'test'},version('worker')])).error,'stale');
});
test('escalation, transfer, proposal, return to review and worker confirmation',async()=>{
 const review=async(actor,type,fields)=>{
  await refresh(actor);
  const action=await call(actor,'review',[w,entry,type,fields,version(actor)]);assert.ok(action.ok,JSON.stringify(action));
 };
 await review('worker','escalate',{text:'Need review'});
 await review('Neha','assign',{owner:'admin:Neha'});
 await review('Neha','recommend',{text:'Confirm only after payment'});
 await review('worker','reopen',{text:'Still unpaid'});
 await review('Asha','assign',{owner:'admin:Asha'});
 await review('Asha','recommend',{text:'Payment arranged'});
 await refresh('boss');
 assert.equal((await call('boss','caseAction',[w,entry,'proposal',{date:now,amount:500},version('boss')])).stage,'offered');
 await refresh('worker');
 assert.equal((await call('worker','caseAction',[w,entry,'acceptPlan',{},version('worker')])).remaining,500);
 const stale=version('worker');
 assert.equal((await call('worker','collect',[entry,200,stale])).remaining,300);
 await call('worker','collect',[entry,200,stale],409);
 assert.equal((await call('worker','collect',[entry,300,version('worker')])).remaining,0);
 for(const name of ['boss','Neha','Asha','worker']){
   await refresh(name);assert.equal(row(name).entries[0].collected,500);
   assert.equal(row(name).log.at(-1).data.remaining,0);
 }
});
test('notifications persist through logout, acknowledge explicitly, and survive process reconstruction',async()=>{
 const old=users.worker.token;
 await call('worker','logout');await call('worker','poll',[],401);
 await call('worker','login',['worker','9000001111','1234']);
 assert.notEqual(users.worker.token,old);
 const notes=users.worker.data.alerts;
 assert.ok(notes.some(n=>!n.readAt));await call('worker','markRead',[notes.map(a=>a.id)]);
 const restart=createScoped(dir,()=>{throw Error('unexpected write')},4000000);
 const x=await restart('',{op:'login',args:['worker','9000001111','1234']});
 assert.equal(x.body.data.diaries[w].entries[0].collected,500);
 assert.ok(x.body.data.alerts.every(n=>n.readAt));
 assert.equal((await restart(users.worker.token,{op:'poll'})).status,401);
});
test('refuse corrupted files and do not advertise an unwritten revision',async()=>{
 const tmp=fs.mkdtempSync(path.join(dir,'disk-'));
 const fail=createScoped(tmp,()=>{throw Error('disk full')},4000000);
 await assert.rejects(fail('',{op:'signup',args:['worker',{name:'QA',phone:'9000001234'},'1234']}),/disk full/);
 assert.equal((await fail('',{op:'login',args:['worker','9000001234','1234']})).status,401);
 fs.writeFileSync(path.join(tmp,'accounts.json'),'{');
 assert.throws(()=>createScoped(tmp,()=>{},4000000),SyntaxError);
});

test('server refuses a sixth sign-in after five incorrect synthetic PINs',async()=>{
 for(let i=0;i<5;i++)await call('locked','login',['worker','9000001113','0000'],401);
 await call('locked','login',['worker','9000001113','1234'],429);
});
test('one-day-old unlinked work stays private after a new link',async()=>{
 const phone='9000001115';
 await call('extra','signup',['worker',{phone,name:'QA Extra'},'1234']);
 const date=new Date(Date.now()+19800000-86400000).toISOString().slice(0,10);
 await call('extra','manual',[{date,contractor:'Test Builder',work:'loading',site:'Prior site',agreed:700,paid:400,advance:0}]);
 await call('extra','say',['हाँ']);
 const worker=users.extra.id;
 assert.equal(users.extra.data.diaries[worker].entries.length,1);
 const sign={via:'tap',said:'हाँ'};
 const req=await call('extra','requestLink',[users.boss.data.users[c].code,700,'New site',{work:'loading',start:now,hours:8,sign}]);
 await refresh('boss');await call('boss','answerLink',[req.link.id,true,sign]);
 assert.deepEqual(users.boss.data.diaries[worker].entries,[]);
 assert.deepEqual(users.boss.data.diaries[worker].log,[]);
});
