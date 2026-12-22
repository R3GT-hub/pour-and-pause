const fs=require('node:fs'),path=require('node:path');
const VERSION='berry-muffins-2026-12-22';
const MUFFINS=[['Blueberry Muffin','A golden muffin with juicy blueberries.',40,'','cake',0,''],['Strawberry Muffin','A soft golden muffin with strawberry pieces.',40,'','cake',0,'']];
function addBerryMuffins(current){
 const next=current.map(g=>({...g,i:g.i.map(i=>[...i])})),names=new Set(next.flatMap(g=>g.i).map(i=>String(i[0]).trim().toLowerCase()));
 const missing=MUFFINS.filter(i=>!names.has(i[0].toLowerCase())).map(i=>[...i]);
 if(missing.length){
  let group=next.find(g=>g.s==='bakery'&&g.c.trim().toLowerCase()==='muffins and cupcakes');
  if(group)group.i.push(...missing);
  else{group={c:'Muffins and Cupcakes',s:'bakery',tagline:'Little bakes, big smiles.',i:missing};const index=next.findIndex(g=>g.s==='beverages');next.splice(index<0?next.length:index,0,group);}
 }
 return next;
}
function applyBerryMuffins(dir,current){
 const file=path.join(dir,'menu.json'),marker=path.join(dir,VERSION+'.applied');
 try{if(fs.readFileSync(marker,'utf8')!==VERSION)throw Error('Invalid muffin update marker.');return current;}catch(e){if(e.code!=='ENOENT')throw e;}
 const next=addBerryMuffins(current),backup=file+'.before-'+VERSION;
 if(fs.existsSync(file)&&!fs.existsSync(backup))fs.copyFileSync(file,backup);
 fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file);
 fs.writeFileSync(marker+'.tmp',VERSION);fs.renameSync(marker+'.tmp',marker);return next;
}
module.exports={VERSION,MUFFINS,addBerryMuffins,applyBerryMuffins};
