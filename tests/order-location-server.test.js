const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),{once}=require('node:events');
test('real server blocks bypasses before saving orders; manual owner orders still work', {timeout:15000},async()=>{
 const root=path.join(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-location-'));let child;
 try{
 const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,PORT:String(port),DATA_DIR:dir,OWNER_PASSWORD:'test-only-password',SITE_URL:'http://127.0.0.1:'+port},stdio:['ignore','pipe','pipe']});
 await new Promise((ok,no)=>{child.stdout.once('data',ok);child.once('error',no);child.once('exit',c=>no(Error('Server exited '+c)))});
 const base='http://127.0.0.1:'+port,menu=await(await fetch(base+'/api/menu')).json(),item=menu.flatMap(g=>g.i).find(x=>x[2]!==null&&!x[5]),body={name:'Nearby test',phone:'9876543210',items:[{n:item[0],q:1}]},centre=require('../location-policy.json');let ip=0;
 const post=(route,b,cookie)=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':'192.0.2.'+(++ip),...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(b)});
 assert.equal((await fetch(base+'/bakery')).status,200);assert.equal((await fetch(base+'/api/order-location')).status,200);
 const location={latitude:centre.latitude,longitude:centre.longitude,accuracy:10,timestamp:Date.now()};
 for(const [locationValue,code] of [[undefined,'LOCATION_REQUIRED'],[{...location,latitude:28.6},'OUTSIDE_ORDER_AREA'],[{...location,accuracy:1000},'LOCATION_INACCURATE'],[{...location,timestamp:Date.now()-180000},'LOCATION_EXPIRED']]){const r=await post('/api/orders',{...body,location:locationValue});assert.equal((await r.json()).code,code)}
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'orders.json'),'utf8')),[]);
 const accepted=await post('/api/orders',{...body,location:{...location,timestamp:Date.now()}});assert.equal(accepted.status,201);const first=await accepted.json();assert.equal(first.no,1);
 const login=await post('/api/login',{password:'test-only-password'}),cookie=login.headers.get('set-cookie').split(';')[0];
 const pause=await fetch(base+'/api/ordering',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({acceptingOrders:false})});assert.equal(pause.status,200);
 const paused=await post('/api/orders',{...body,location});assert.equal((await paused.json()).code,'ORDERS_PAUSED');
 const manual=await post('/api/orders/manual',{...body,requestId:require('node:crypto').randomUUID()},cookie);assert.equal(manual.status,201);
 const saved=JSON.parse(fs.readFileSync(path.join(dir,'orders.json'),'utf8'));assert.equal(saved.length,2);assert(saved.every(o=>!Object.hasOwn(o,'location')));
 }finally{if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}fs.rmSync(dir,{recursive:true,force:true})}
});
