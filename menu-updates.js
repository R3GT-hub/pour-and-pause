const fs=require('fs'),path=require('path');
const VERSION='beverages-2026-12-07';
function applyBeveragesUpdate(dir,current,template){
 const marker=path.join(dir,VERSION+'.applied'),file=path.join(dir,'menu.json');
 try{if(fs.readFileSync(marker,'utf8')!==VERSION)throw new Error('Invalid beverages update marker.');return current}catch(e){if(e.code!=='ENOENT')throw e}
 const drinks=template.filter(g=>g.s==='beverages');if(!drinks.length)throw new Error('The updated beverages menu is missing.');
 const next=[...current.filter(g=>g.s!=='beverages'),...drinks];
 const backup=file+'.before-'+VERSION;
 if(fs.existsSync(file)&&!fs.existsSync(backup))fs.copyFileSync(file,backup);
 fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file);
 fs.writeFileSync(marker+'.tmp',VERSION);fs.renameSync(marker+'.tmp',marker);
 return next;
}
function separateCookiesAndChocolates(menu){
 return menu.flatMap(g=>{
  if(!g||g.c!=='Cookies and Chocolates'||!Array.isArray(g.i))return [g];
  const chocolates=g.i.filter(i=>Array.isArray(i)&&/\bchocolate$/i.test(String(i[0]).trim()));
  const cookies=g.i.filter(i=>!chocolates.includes(i));
  return [
   {...g,c:'Cookies',tagline:'A little crunch. A lot of comfort.',i:cookies},
   {...g,c:'Chocolates',tagline:'Little bites. Big chocolate bliss.',i:chocolates}
  ].filter(group=>group.i.length);
 });
}
const BAKLAVA_VERSION='baklava-2026-12-08';
function applyBaklavaUpdate(dir,current,template){
 const marker=path.join(dir,BAKLAVA_VERSION+'.applied'),file=path.join(dir,'menu.json');
 try{if(fs.readFileSync(marker,'utf8')!==BAKLAVA_VERSION)throw new Error('Invalid baklava update marker.');return current}catch(e){if(e.code!=='ENOENT')throw e}
 const group=template.find(g=>g.s==='bakery'&&g.c==='Baklava');
 if(!group||group.i.length!==3)throw new Error('The baklava menu is missing.');
 const names=new Set(current.flatMap(g=>g.i).map(i=>i[0].toLowerCase()));
 const missing=group.i.filter(i=>!names.has(i[0].toLowerCase()));
 const next=current.map(g=>({...g,i:[...g.i]}));
 if(missing.length){
  const existing=next.find(g=>g.s==='bakery'&&g.c==='Baklava');
  if(existing)existing.i.push(...missing);
  else{const index=next.findIndex(g=>g.s==='beverages');next.splice(index<0?next.length:index,0,{...group,i:missing});}
 }
 const backup=file+'.before-'+BAKLAVA_VERSION;
 if(fs.existsSync(file)&&!fs.existsSync(backup))fs.copyFileSync(file,backup);
 fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file);
 fs.writeFileSync(marker+'.tmp',BAKLAVA_VERSION);fs.renameSync(marker+'.tmp',marker);
 return next;
}
const BAKERY_PRICE_VERSION='bakery-prices-2026-12-21';
const BAKERY_PRICES={"Double Chocolate Muffin":39,"Banana Walnut Muffin":39,"white chocolate doughnut":49,"dark chocolate doughnut":49,"Chocolate Lava":59,"Jeera Cookie":120,"Butter Cookie":140,"Coconut Cookie":140,"Oatmeal Cookie":160,"Chocolate Chip Cookie":160,"Pistachio Cookie":220,"Coconut Chocolate":160,"Almond Chocolate":200,"Pistachio Chocolate":240,"Veg Puff":39,"Paneer Puff":59};
function applyBakeryPriceUpdate(dir,current){
 const file=path.join(dir,'menu.json'),marker=path.join(dir,BAKERY_PRICE_VERSION+'.applied');
 try{if(fs.readFileSync(marker,'utf8')!==BAKERY_PRICE_VERSION)throw new Error('Invalid bakery price update marker.');return current}catch(e){if(e.code!=='ENOENT')throw e}
 const prices=new Map(Object.entries(BAKERY_PRICES).map(([name,price])=>[name.toLowerCase(),price]));
 const next=current.map(g=>({...g,i:g.i.map(item=>{
  const price=g.s==='bakery'?prices.get(String(item[0]).trim().toLowerCase()):undefined;
  if(price===undefined)return [...item];
  const updated=[...item];updated[2]=price;return updated;
 })}));
 const backup=file+'.before-'+BAKERY_PRICE_VERSION;
 if(fs.existsSync(file)&&!fs.existsSync(backup))fs.copyFileSync(file,backup);
 fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file);
 fs.writeFileSync(marker+'.tmp',BAKERY_PRICE_VERSION);fs.renameSync(marker+'.tmp',marker);
 return next;
}
module.exports={applyBeveragesUpdate,separateCookiesAndChocolates,applyBaklavaUpdate,applyBakeryPriceUpdate,BAKERY_PRICES,BAKERY_PRICE_VERSION,BAKLAVA_VERSION,VERSION};
