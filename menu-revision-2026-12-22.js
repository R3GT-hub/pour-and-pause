const fs=require('node:fs'),path=require('node:path');
const VERSION='menu-revision-2026-12-22';
const REMOVED=new Set(['white chocolate doughnut','dark chocolate doughnut','fresh fruit pastry','pistachio caramelised nuts brownie','fruit tart','apple crumble','chocolate tart','mango mousse','banana walnut muffin']);
const key=s=>String(s).trim().toLowerCase();
function reviseMenu(current){
 const next=current.map(group=>({...group,i:group.i.filter(i=>group.s!=='bakery'||!REMOVED.has(key(i[0]))).map(item=>{
  const i=[...item],name=key(i[0]);
  if(group.s==='bakery'){
   if(name==='turkish pistachio baklava'){i[1]='1 piece / Golden filo layers with a pistachio filling.';i[2]=1230;}
   if(name==='chocolate pistachio kunafa'||name==='dubai pistachio kunafa'){i[0]='Dubai Pistachio Kunafa';i[4]='jar';i[6]='Jars';}
   if(name==='lotus cheesecake'){i[4]='jar';i[6]='Jars';}
   const price={'coconut chocolate':140,'almond chocolate':160,'pistachio chocolate':200,'assorted chocolates':180}[name];
   if(price!==undefined)i[2]=price;
   if(name==='assorted chocolates')i[1]='Pack of 6 / A mix of coconut, almond and pistachio chocolates.';
  }
  if(Number.isFinite(i[2])&&i[2]%10===9)i[2]+=1;
  return i;
 })})).filter(g=>g.i.length);
 if(!next.some(g=>g.i.some(i=>key(i[0])==='assorted chocolates'))){
  let chocolates=next.find(g=>g.s==='bakery'&&key(g.c)==='chocolates');
  if(!chocolates){chocolates={c:'Chocolates',s:'bakery',tagline:'Little bites. Big chocolate bliss.',i:[]};next.push(chocolates);}
  chocolates.i.push(['Assorted Chocolates','Pack of 6 / A mix of coconut, almond and pistachio chocolates.',180,'','brownie',0,'']);
 }
 return next;
}
function applyMenuRevision(dir,current){
 const file=path.join(dir,'menu.json'),marker=path.join(dir,VERSION+'.applied');
 try{if(fs.readFileSync(marker,'utf8')!==VERSION)throw Error('Invalid menu revision marker.');return current;}catch(e){if(e.code!=='ENOENT')throw e;}
 const next=reviseMenu(current),backup=file+'.before-'+VERSION;
 if(fs.existsSync(file)&&!fs.existsSync(backup))fs.copyFileSync(file,backup);
 fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file);
 fs.writeFileSync(marker+'.tmp',VERSION);fs.renameSync(marker+'.tmp',marker);return next;
}
const BAKLAVA_CORRECTION_VERSION='baklava-price-1230-2026-12-22';
function applyBaklavaPriceCorrection(dir,current){
 const file=path.join(dir,'menu.json'),marker=path.join(dir,BAKLAVA_CORRECTION_VERSION+'.applied');
 try{if(fs.readFileSync(marker,'utf8')!==BAKLAVA_CORRECTION_VERSION)throw Error('Invalid baklava price correction marker.');return current;}catch(e){if(e.code!=='ENOENT')throw e;}
 const next=current.map(g=>({...g,i:g.i.map(item=>g.s==='bakery'&&key(item[0])==='turkish pistachio baklava'?[item[0],'1 piece / '+String(item[1]||'Golden filo layers with a pistachio filling.').replace(/^(?:500\s*g|1\s*piece)\s*\/\s*/i,''),1230,...item.slice(3)]:[...item])}));
 const backup=file+'.before-'+BAKLAVA_CORRECTION_VERSION;
 if(fs.existsSync(file)&&!fs.existsSync(backup))fs.copyFileSync(file,backup);
 fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file);
 fs.writeFileSync(marker+'.tmp',BAKLAVA_CORRECTION_VERSION);fs.renameSync(marker+'.tmp',marker);return next;
}
module.exports={VERSION,REMOVED,reviseMenu,applyMenuRevision,BAKLAVA_CORRECTION_VERSION,applyBaklavaPriceCorrection};
