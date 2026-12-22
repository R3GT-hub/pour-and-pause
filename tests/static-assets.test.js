const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const {once}=require('node:events');

test('real server serves all homepage, beverage and bakery photos through explicit safe routes', {timeout:15000},async()=>{
 const root=path.join(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-static-assets-'));
 let child;
 try{
  const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;await new Promise((resolve,reject)=>probe.close(e=>e?reject(e):resolve()));
  child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,PORT:String(port),DATA_DIR:dir,OWNER_PASSWORD:'local-test-password',SITE_URL:'http://127.0.0.1:'+port},stdio:['ignore','pipe','pipe']});
  let stderr='';child.stderr.on('data',s=>stderr+=s);
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server did not start')),5000);child.stdout.once('data',()=>{clearTimeout(timer);resolve()});child.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exited '+code+': '+stderr))});child.once('error',e=>{clearTimeout(timer);reject(e)})});
  const base='http://127.0.0.1:'+port;
  const homepage=await fetch(base);assert.equal(homepage.status,200);
  const html=await homepage.text();
  const assets=new Set([...html.matchAll(/src=["'](\/[^"']+\.png(?:\?[^"']*)?)["']/g)].map(m=>m[1]));
  for(const image of ['/hero-bnb.png','/hero-bakery.png','/hero-beverages.png'])assert(assets.has(image),image);
  for(const asset of assets){
   const response=await fetch(base+asset);assert.equal(response.status,200,asset);
   assert.equal(response.headers.get('content-type'),'image/png',asset);
   assert.deepEqual(Buffer.from(await response.arrayBuffer()),fs.readFileSync(path.join(root,'public',asset.split('?')[0].slice(1))),asset);
  }
  const menu=require('../menu.json');
  for(const [mapName,section,count] of [['BEVERAGE_PHOTOS','beverages',33],['BAKERY_PHOTOS','bakery',53]]){
   const photoMatch=html.match(new RegExp('const '+mapName+'=(\\{[^\\n]+\\});'));assert(photoMatch,mapName+' missing');
   const photos=JSON.parse(photoMatch[1]),items=menu.filter(g=>g.s===section).flatMap(g=>g.i);
   assert.equal(items.length,count);assert.equal(new Set(Object.values(photos)).size,items.length-(section==='bakery'?1:0),'Each item needs its own photo; assorted chocolates use a three-photo composition');
   const lookup=new Map(Object.entries(photos).map(([n,src])=>[n.toLowerCase(),src]));
   for(const item of items){
    if(item[0]==='Assorted Chocolates'){assert.match(html,/chocolate-assortment/);continue;}
    const asset=lookup.get(item[0].toLowerCase());assert(asset,'Photo missing for '+item[0]);const response=await fetch(base+asset);assert.equal(response.status,200,asset);assert.equal(response.headers.get('content-type'),'image/jpeg');assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(Buffer.from(await response.arrayBuffer()),fs.readFileSync(path.join(root,'public',asset.slice(1))));
   }
   assert.equal((await fetch(base+Object.values(photos)[0],{method:'POST'})).status,404);
  }
  for(const asset of ['/beverage-unlisted-v1.jpg','/bakery-unlisted-v1.jpg'])assert.equal((await fetch(base+asset)).status,404);
  const hero=await fetch(base+'/hero-bnb.png?v=regression');assert.equal(hero.status,200);assert.equal(hero.headers.get('x-content-type-options'),'nosniff');
  assert.equal((await fetch(base+'/server.js')).status,404);
  assert.equal((await fetch(base+'/hero-bnb.png',{method:'POST'})).status,404);
 }finally{
  if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
