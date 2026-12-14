const fs=require('fs'),path=require('path');
const {customerKey}=require('./customer-history');
const VERSION='test-data-2026-12-14';
// Owner confirmed that all customer orders and expenses present at this cutoff are tests.
const CUTOFF=1797237556640;
function applyTestDataCleanup(dir){
 const marker=path.join(dir,VERSION+'.json'),backup=path.join(dir,VERSION+'-recovery');
 const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
 const write=(file,value)=>{const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(value),{mode:0o600});fs.renameSync(temp,file)};
 if(fs.existsSync(marker)){const saved=read(marker);if(saved.version!==VERSION||saved.cutoff!==CUTOFF||saved.complete!==true)throw new Error('Invalid test-data cleanup marker.');return saved}
 fs.mkdirSync(backup,{recursive:true,mode:0o700});
 const planFile=path.join(backup,'plan.json');let plan;
 if(fs.existsSync(planFile)){
  plan=read(planFile);if(plan.version!==VERSION||plan.cutoff!==CUTOFF||!plan.files||!['orders.json','customer-history.json','expenses.json'].every(n=>Array.isArray(plan.files[n])))throw new Error('Invalid test-data cleanup recovery plan.');
 }else{
  // Finish the complete backup/plan before replacing any live data. Never overwrite a recovery copy.
  const originals={};
  for(const name of ['orders.json','customer-history.json','expenses.json']){
   const source=path.join(dir,name),copy=path.join(backup,name);
   if(!fs.existsSync(copy)){if(fs.existsSync(source))fs.copyFileSync(source,copy,fs.constants.COPYFILE_EXCL);else fs.writeFileSync(copy,'[]',{flag:'wx',mode:0o600});fs.chmodSync(copy,0o600)}
   originals[name]=read(copy);if(!Array.isArray(originals[name]))throw new Error('Invalid '+name+'; test cleanup stopped before changing live files.');
  }
  const orders=originals['orders.json'].filter(o=>Number.isFinite(o?.ts)&&o.ts>CUTOFF).map(o=>({...o}));
  const counts=new Map();for(const o of [...orders].sort((a,b)=>a.ts-b.ts)){const key=customerKey(o);if(!key)throw new Error('A retained order has no customer identity.');const n=(counts.get(key)||0)+1;counts.set(key,n);o.customerOrderNumber=n;o.customerIdentityVersion=2}
  const expenses=originals['expenses.json'].filter(e=>Number.isFinite(e?.createdAt)&&e.createdAt>CUTOFF);
  plan={version:VERSION,cutoff:CUTOFF,removedOrders:originals['orders.json'].length-orders.length,removedExpenses:originals['expenses.json'].length-expenses.length,files:{'orders.json':orders,'customer-history.json':[...counts],'expenses.json':expenses}};
  write(planFile,plan);
 }
 for(const [name,records] of Object.entries(plan.files)){if(!['orders.json','customer-history.json','expenses.json'].includes(name))throw new Error('Unexpected cleanup file.');write(path.join(dir,name),records)}
 const result={version:VERSION,cutoff:CUTOFF,complete:true,removedOrders:plan.removedOrders,removedExpenses:plan.removedExpenses};write(marker,result);return result;
}
module.exports={applyTestDataCleanup,VERSION,CUTOFF};
