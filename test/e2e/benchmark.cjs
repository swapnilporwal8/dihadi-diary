// Reproduce case dashboard data preparation independently of network and rendering.
const fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const file=process.argv[2]||'app/index.html', window={};
const script=fs.readFileSync(file,'utf8').split('<script>')[1].split('// Keep drafts')[0]+'})();';
vm.runInNewContext(script,{window,self:window,crypto:webcrypto,TextEncoder,TextDecoder,console});
let book;
const q=window.DihadiStore.createStore({getItem:()=>book,setItem:(_,v)=>book=v});
const d=JSON.parse(book), w=d.diaries.w2, sample=w.entries[1];
w.entries=Array.from({length:250},(_,i)=>({...sample,id:'test-'+i}));
delete w.log;window.__dihadi.ledger.ensure(w);book=JSON.stringify(d);
const measure=()=>{
 const start=performance.now();
 const cases=q.caseIndex?q.caseIndex():null;
 const total=w.entries.reduce((a,e)=>a+(cases?cases.get('w2').get(e.id):q.caseFor('w2',e.id)).remaining,0);
 if(total!==125000)throw Error('wrong total');
 return +(performance.now()-start).toFixed(2)
};
measure();const times=Array.from({length:5},measure);
console.log(JSON.stringify({node:process.version,entries:250,ledgerEvents:w.log.length,totalINR:125000,elapsedMs:times,medianMs:times.slice().sort((a,b)=>a-b)[2]}));
