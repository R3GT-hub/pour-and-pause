const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),{once}=require('node:events');
test('real checkout prices offers securely, requires review, retains snapshots and protects owner management',{timeout:20000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-offer-server-')),root=path.join(__dirname,'..');let child;
 try{
 const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));const base='http://127.0.0.1:'+port;
 async function start(){child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,DATA_DIR:dir,PORT:String(port),OWNER_PASSWORD:'test-only-password',SITE_URL:base},stdio:['ignore','pipe','pipe']});await new Promise((ok,no)=>{child.stdout.once('data',ok);child.once('error',no);child.once('exit',c=>no(Error('Server exited '+c)))})}
 async function stop(){const done=once(child,'exit');child.kill();await done}
 await start();let ip=0;const send=(url,b,cookie,method='POST')=>fetch(base+url,{method,headers:{'Content-Type':'application/json','X-Forwarded-For':'192.0.2.'+(++ip),...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(b)});
 assert.equal((await fetch(base+'/api/owner/offers')).status,401);assert.equal((await send('/api/owner/offers',{})).status,401);
 const cookie=(await send('/api/login',{password:'test-only-password'})).headers.get('set-cookie').split(';')[0],menu=await(await fetch(base+'/api/menu')).json(),products=menu.flatMap(g=>g.i).filter(x=>x[2]!==null&&!x[5]),[a,gift]=products;
 const now=Date.now(),offer={title:'Test deal',description:'A scheduled treat',type:'discount',enabled:true,startsAt:now-1000,endsAt:now+3600000,scope:{kind:'all',values:[]},minSpend:0,minQty:0,discountType:'percent',value:10,cap:0,requirements:[],maxApplications:1,requestId:crypto.randomUUID()};
 const create=await send('/api/owner/offers',offer,cookie);assert.equal(create.status,201);let saved=await create.json();
 const body={name:'Offer guest',phone:'9876543210',items:[{n:a[0],q:2}],location:{...require('../location-policy.json'),accuracy:10,timestamp:Date.now()},total:1,discount:999};
 const quoted=await send('/api/quote',{items:body.items});assert.equal(quoted.status,200);const q=await quoted.json();assert.equal(q.total,Math.round(a[2]*180)/100);
 let r=await send('/api/orders',body);assert.equal(r.status,409);assert.equal((await r.json()).code,'PRICE_CHANGED');
 r=await send('/api/orders',{...body,quoteKey:q.quoteKey});assert.equal(r.status,201);const first=await r.json();
 let orders=await(await fetch(base+'/api/orders',{headers:{Cookie:cookie}})).json(),order=orders.find(x=>x.id===first.id);assert.equal(order.total,q.total);assert.equal(order.discount,Math.round(a[2]*20)/100);assert.equal(order.offer.title,'Test deal');assert.equal(Math.round(order.items.reduce((s,i)=>s+i.amt,0)*100),Math.round(order.total*100));
 r=await send('/api/quote',{orderId:first.id,items:body.items});assert.equal(r.status,401);
 const paused=await send('/api/owner/offers/'+saved.id,{revision:1,enabled:false},cookie,'PATCH');assert.equal(paused.status,200);assert.equal((await send('/api/orders',{...body,quoteKey:q.quoteKey})).status,409);assert.equal((await send('/api/owner/offers/'+saved.id,{revision:1,enabled:true},cookie,'PATCH')).status,409);
 const free={...offer,title:'Free little treat',type:'free',gift:{n:gift[0],q:1},requirements:[{n:a[0],q:1}],requestId:crypto.randomUUID()};r=await send('/api/owner/offers',free,cookie);assert.equal(r.status,201);saved=await r.json();
 const fq=await(await send('/api/quote',{items:body.items})).json();assert(fq.items.some(i=>i.free&&i.n===gift[0]));assert.equal(fq.total,a[2]*2);
 const requestId=crypto.randomUUID();r=await send('/api/orders/manual',{...body,requestId,quoteKey:fq.quoteKey},cookie);assert.equal(r.status,201);const manual=await r.json();assert.equal((await(await send('/api/orders/manual',{...body,requestId,quoteKey:fq.quoteKey},cookie)).json()).id,manual.id);
 r=await send('/api/owner/offers/'+saved.id,{revision:saved.revision},cookie,'DELETE');assert.equal(r.status,200);
 const editItems=[{n:a[0],q:1}],eq=await(await send('/api/quote',{orderId:manual.id,items:editItems},cookie)).json();r=await send('/api/orders/'+manual.id+'/details',{...body,items:editItems,revision:manual.revision,quoteKey:eq.quoteKey},cookie,'PUT');assert.equal(r.status,200);const edited=await r.json();assert.equal(edited.total,a[2]);assert.equal(edited.offer,null);assert(!edited.items.some(i=>i.free));
 await stop();await start();orders=await(await fetch(base+'/api/orders',{headers:{Cookie:(await send('/api/login',{password:'test-only-password'})).headers.get('set-cookie').split(';')[0]}})).json();assert.equal(orders.find(x=>x.id===first.id).offer.title,'Test deal');assert.equal(orders.length,2);
 assert.equal((await fetch(base+'/owner/offers')).status,200);assert.match((await fetch(base+'/offers-engine.js')).headers.get('content-type'),/javascript/);
 }finally{if(child&&child.exitCode===null){const done=once(child,'exit');child.kill();await done}fs.rmSync(dir,{recursive:true,force:true})}
});
