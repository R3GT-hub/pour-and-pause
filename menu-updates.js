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
module.exports={applyBeveragesUpdate,VERSION};
