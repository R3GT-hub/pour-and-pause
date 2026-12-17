const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process'),{once}=require('node:events');
async function fixture(t,vpa){
 const root=path.join(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-payment-'));
 const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 const base='http://127.0.0.1:'+port,child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,PORT:String(port),DATA_DIR:dir,OWNER_PASSWORD:'test-only-password',SITE_URL:base,UPI_VPA:vpa,UPI_NAME:'Test Cafe'},stdio:['ignore','pipe','pipe']});
 t.after(async()=>{if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}fs.rmSync(dir,{recursive:true,force:true})});
 let stderr='';child.stderr.on('data',s=>stderr+=s);
 await new Promise((ok,no)=>{child.stdout.once('data',ok);child.once('error',no);child.once('exit',c=>no(Error('Server exited '+c+stderr)))});
 let ip=0;const request=(route,body,method='POST',cookie)=>fetch(base+route,{method,headers:{'Content-Type':'application/json','X-Forwarded-For':'192.0.2.'+(++ip),...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const menu=await(await fetch(base+'/api/menu')).json(),item=menu.flatMap(g=>g.i).find(x=>x[2]>0&&!x[5]),body={name:'Payment test',phone:'9876543210',items:[{n:item[0],q:1}]},centre=require('../location-policy.json');
 const location=m=>({...centre,latitude:centre.latitude+m/6371000*180/Math.PI,accuracy:10,timestamp:Date.now()});
 const login=await request('/api/login',{password:'test-only-password'}),cookie=login.headers.get('set-cookie').split(';')[0];
 return {base,request,body,location,cookie,dir};
}
test('server enforces payment by distance, generates local QR, and invalidates online payment on edit',{timeout:15000},async t=>{
 const {base,request,body,location,cookie,dir}=await fixture(t,'testmerchant@upi');
 const near=await request('/api/orders',{...body,paymentMethod:'upi',location:location(299)});assert.equal(near.status,201);const counter=await near.json();assert.equal(counter.paymentMethod,'counter');assert.equal(counter.upiUrl,undefined);assert.equal((await fetch(base+'/api/orders/'+counter.id+'/payment-qr?revision=1')).status,409);
 const far=await request('/api/orders',{...body,paymentMethod:'counter',total:1,location:location(5000)});assert.equal(far.status,201);const upi=await far.json();assert.equal(upi.paymentMethod,'upi');
 const query=new URL(upi.upiUrl).searchParams;assert.equal(query.get('pa'),'testmerchant@upi');assert.equal(query.get('am'),upi.total.toFixed(2));assert.equal(query.get('cu'),'INR');assert.equal(query.get('pn'),'Test Cafe');assert.equal(new URL(upi.upiUrl).protocol,'upi:');assert.equal(new URL(upi.upiUrl).hostname,'pay');
 const qr=await fetch(base+'/api/orders/'+upi.id+'/payment-qr?revision=1');assert.equal(qr.status,200);assert.equal(qr.headers.get('content-type'),'image/svg+xml');assert.equal(qr.headers.get('cache-control'),'no-store');assert.match(await qr.text(),/<svg/);
 assert.equal((await request('/api/orders/'+upi.id+'/payment',{outcome:'counter',revision:1})).status,400);
 const reported=await request('/api/orders/'+upi.id+'/payment',{outcome:'paid',revision:1});assert.equal(reported.status,200);
 let owned=await(await request('/api/orders',null,'GET',cookie)).json();assert.equal(owned.find(o=>o.id===upi.id).payment.customerSays,'paid');assert.equal(owned.find(o=>o.id===upi.id).paymentConfirmedAt,undefined);
 assert.equal((await request('/api/orders/'+upi.id+'/details',{...body,revision:1,items:[{n:body.items[0].n,q:2}]},'PUT')).status,401);
 const edited=await request('/api/orders/'+upi.id+'/details',{...body,revision:1,items:[{n:body.items[0].n,q:2}]},'PUT',cookie);assert.equal(edited.status,200);const change=await edited.json();assert.equal(change.payment.method,'counter');assert.equal(change.payment.previousPayment.customerSays,'paid');
 const status=await(await fetch(base+'/api/orders/'+upi.id+'/status')).json();assert.equal(status.paymentMethod,'counter');assert.equal(status.upiUrl,undefined);assert.equal(status.total,upi.total*2);assert.equal(status.edited,true);assert.equal(status.previousCustomerSays,'paid');
 assert.equal((await fetch(base+'/api/orders/'+upi.id+'/payment-qr?revision=1')).status,409);assert.equal((await request('/api/orders/'+upi.id+'/payment',{outcome:'paid',revision:1})).status,409);
 const manual=await request('/api/orders/manual',{...body,requestId:require('node:crypto').randomUUID()},'POST',cookie);assert.equal((await manual.json()).payment.method,'counter');
 const boundary=await request('/api/orders',{...body,location:location(300)});assert.equal(boundary.status,201);assert.equal((await boundary.json()).paymentMethod,'upi');
 const worldwide=await request('/api/orders',{...body,location:{...location(0),latitude:-33.8688,longitude:151.2093}});assert.equal(worldwide.status,201);assert.equal((await worldwide.json()).paymentMethod,'upi');
 const pending=await(await request('/api/orders',{...body,location:location(700)})).json();const cancelled=await request('/api/orders/'+pending.id,{status:'cancelled',from:'new',revision:1},'PATCH',cookie);assert.equal(cancelled.status,200);assert.equal((await fetch(base+'/api/orders/'+pending.id+'/payment-qr?revision=1')).status,409);
 assert(JSON.parse(fs.readFileSync(path.join(dir,'orders.json'))).every(o=>!Object.hasOwn(o,'location')));
});
test('without a merchant UPI ID nearby orders work and distant orders cannot bypass UPI',{timeout:15000},async t=>{
 const {request,body,location}=await fixture(t,'');assert.equal((await request('/api/orders',{...body,location:location(0)})).status,201);
 const r=await request('/api/orders',{...body,location:location(301),paymentMethod:'counter'});assert.equal(r.status,503);assert.equal((await r.json()).code,'UPI_UNAVAILABLE');
});

test('saved café payment configuration supplies the default UPI destination',{timeout:15000},async t=>{
 const {request,body,location}=await fixture(t,undefined);
 const response=await request('/api/orders',{...body,location:location(500)});assert.equal(response.status,201);
 const order=await response.json(),query=new URL(order.upiUrl).searchParams;
 assert.equal(query.get('pa'),require('../payment-config.json').upiVpa);assert.equal(query.get('am'),order.total.toFixed(2));
});
