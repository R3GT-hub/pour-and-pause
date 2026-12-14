const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {applyTestDataCleanup,VERSION,CUTOFF}=require('../test-data-cleanup');
const fixture=()=>fs.mkdtempSync(path.join(os.tmpdir(),'bnb-test-reset-'));
const put=(dir,name,data)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(data));
const read=(dir,name)=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
const order=(id,ts)=>({id,ts,name:'Fixture',phone:'9876543210',customerOrderNumber:20,customerIdentityVersion:2,feedback:{rating:'loved'},status:'delivered',no:8});
test('clears every old order, customer history, feedback and expense; preserves menu and settings',()=>{const dir=fixture();try{
 const orders=[order('old',CUTOFF)],expenses=[{id:'old-expense',createdAt:CUTOFF}];put(dir,'orders.json',orders);put(dir,'expenses.json',expenses);put(dir,'customer-history.json',[['phone:919876543210',99]]);put(dir,'menu.json',[{c:'Keep menu'}]);put(dir,'settings.json',{acceptingOrders:false});
 const result=applyTestDataCleanup(dir);for(const file of ['orders.json','expenses.json','customer-history.json'])assert.deepEqual(read(dir,file),[]);assert.equal(result.removedOrders,1);assert.equal(result.removedExpenses,1);assert.deepEqual(read(dir,'menu.json'),[{c:'Keep menu'}]);assert.equal(read(dir,'settings.json').acceptingOrders,false);assert.deepEqual(read(path.join(dir,VERSION+'-recovery'),'orders.json'),orders);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}});
test('preserves newer records and resets their lifetime counts without test history offsets',()=>{const dir=fixture();try{
 put(dir,'orders.json',[order('test',CUTOFF),order('new-2',CUTOFF+20),order('new-1',CUTOFF+10)]);put(dir,'customer-history.json',[['phone:919876543210',99]]);put(dir,'expenses.json',[{createdAt:CUTOFF,date:'2026-12-14'},{createdAt:CUTOFF+1,date:'2025-01-01'}]);applyTestDataCleanup(dir);const records=read(dir,'orders.json');assert.equal(records.length,2);assert.equal(records.find(o=>o.id==='new-1').customerOrderNumber,1);assert.equal(records.find(o=>o.id==='new-2').customerOrderNumber,2);assert.deepEqual(read(dir,'customer-history.json'),[['phone:919876543210',2]]);assert.equal(read(dir,'expenses.json').length,1);
 put(dir,'orders.json',[...records,order('later',CUTOFF+100)]);put(dir,'expenses.json',[{id:'later'}]);applyTestDataCleanup(dir);assert.equal(read(dir,'orders.json').length,3);assert.deepEqual(read(dir,'expenses.json'),[{id:'later'}]);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}});
test('interrupted cleanup resumes from complete recovery plan without overwriting originals',()=>{const dir=fixture(),rename=fs.renameSync;try{
 const original=[order('test',CUTOFF),order('new',CUTOFF+1)];put(dir,'orders.json',original);put(dir,'customer-history.json',[]);put(dir,'expenses.json',[{createdAt:CUTOFF}]);
 fs.renameSync=(a,b)=>{if(b===path.join(dir,'customer-history.json'))throw new Error('Simulated write failure');return rename(a,b)};assert.throws(()=>applyTestDataCleanup(dir),/Simulated/);fs.renameSync=rename;applyTestDataCleanup(dir);assert.equal(read(dir,'orders.json').length,1);assert.deepEqual(read(dir,'expenses.json'),[]);assert.deepEqual(read(path.join(dir,VERSION+'-recovery'),'orders.json'),original);
 }finally{fs.renameSync=rename;fs.rmSync(dir,{recursive:true,force:true})}});
test('corrupt data or completion marker fails before silently clearing data',()=>{for(const broken of ['source','marker']){const dir=fixture();try{
 const records=[order('test',CUTOFF)];put(dir,'orders.json',records);if(broken==='source')put(dir,'expenses.json',{wrong:'shape'});else put(dir,VERSION+'.json',{version:VERSION,complete:false,cutoff:CUTOFF});assert.throws(()=>applyTestDataCleanup(dir));assert.deepEqual(read(dir,'orders.json'),records);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}}});

test('startup cleanup reaches owner APIs; retained orders keep unique daily numbers', {timeout:15000},async()=>{
 const {spawn}=require('node:child_process'),{once}=require('node:events'),net=require('node:net');const dir=fixture();let child;
 try{
 const now=Math.max(Date.now(),CUTOFF+1),item={n:'Fixture item',q:1,amt:99};
 put(dir,'orders.json',[{...order('aaaaaaaaaaaa',CUTOFF),items:[item],total:99},{...order('bbbbbbbbbbbb',now),no:17,items:[item],total:99}]);put(dir,'customer-history.json',[['phone:919876543210',99]]);put(dir,'expenses.json',[{createdAt:CUTOFF}]);
 const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,DATA_DIR:dir,PORT:String(port),OWNER_PASSWORD:'test-only-password',SITE_URL:'http://127.0.0.1:'+port},stdio:['ignore','pipe','pipe']});
 await new Promise((ok,no)=>{child.stdout.once('data',ok);child.once('error',no);child.once('exit',c=>no(Error('Server exited '+c)))});const base='http://127.0.0.1:'+port;
 assert.equal((await(await fetch(base+'/health')).json()).testDataCleanup,VERSION);
 const login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'test-only-password'})}),cookie=login.headers.get('set-cookie').split(';')[0];
 const records=await(await fetch(base+'/api/orders',{headers:{Cookie:cookie}})).json();assert.equal(records.length,1);assert.equal(records[0].id,'bbbbbbbbbbbb');assert.equal(records[0].lifetimeOrderCount,1);assert.equal(records[0].customerOrderNumber,1);
 assert.deepEqual((await(await fetch(base+'/api/expenses',{headers:{Cookie:cookie}})).json()).expenses,[]);
 const menu=await(await fetch(base+'/api/menu')).json(),available=menu.flatMap(g=>g.i).find(x=>x[2]!==null&&!x[5]);
 const added=await fetch(base+'/api/orders/manual',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({name:'Later customer',phone:'9876543210',items:[{n:available[0],q:1}],requestId:require('node:crypto').randomUUID()})});assert.equal(added.status,201);const newOrder=await added.json();assert.notEqual(newOrder.no,17);assert.equal(newOrder.customerOrderNumber,2);
 }finally{if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}fs.rmSync(dir,{recursive:true,force:true})}
});
