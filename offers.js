const fs=require('fs'),path=require('path'),crypto=require('crypto');
const engine=require('./offers-engine');
class OfferError extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=m=>{throw new OfferError(m)};
function money(v,label,zero=true){const s=String(v??'');if(!/^(0|[1-9]\d{0,6})(\.\d{1,2})?$/.test(s))fail('Enter a valid '+label+' with up to two decimal places.');const p=Math.round(Number(s)*100);if(!Number.isSafeInteger(p)||p>(1000000*100)||(!zero&&p===0))fail('Check '+label+'.');return p}
function cleanOffer(b,menu){
 if(!b||typeof b!=='object'||Array.isArray(b))fail('Provide offer details.');
 const text=(key,max)=>{if(typeof b[key]!=='string'||b[key].trim().length>max)fail('Check '+key+'.');return b[key].trim()};
 const title=text('title',80),description=text('description',300);if(!title)fail('Give the offer a name.');
 if(typeof b.enabled!=='boolean')fail('Choose whether the offer is enabled.');
 if(!['discount','combo','free'].includes(b.type))fail('Choose an offer type.');
 const startsAt=b.startsAt,endsAt=b.endsAt;if(!Number.isSafeInteger(startsAt)||!Number.isSafeInteger(endsAt)||startsAt<Date.UTC(2020,0,1)||endsAt>Date.UTC(2100,0,1)||endsAt<=startsAt)fail('Choose a valid start and end time. End must follow start.');
 const itemMap=new Map(menu.flatMap(g=>g.i).map(x=>[x[0],x]));const available=n=>{const i=itemMap.get(n);if(!i||i[2]===null||i[5])fail('Choose an available product: '+String(n).slice(0,60));return i};
 const scope=b.scope;if(!scope||!['all','section','category','items'].includes(scope.kind)||!Array.isArray(scope.values)||scope.values.length>100)fail('Choose eligible products.');
 const values=[...new Set(scope.values)];if(scope.kind!=='all'&&(!values.length||values.some(v=>typeof v!=='string')))fail('Choose at least one eligible group or product.');
 if(scope.kind==='section'&&values.some(v=>!['bakery','beverages'].includes(v)))fail('Invalid section.');if(scope.kind==='category'&&values.some(v=>!menu.some(g=>g.c===v)))fail('Category no longer exists.');if(scope.kind==='items')values.forEach(available);
 const minSpendPaise=money(b.minSpend??0,'minimum spend'),minQty=b.minQty??0;if(!Number.isInteger(minQty)||minQty<0||minQty>100)fail('Eligible quantity must be from 0 to 100.');
 const requirements=[];if(['combo','free'].includes(b.type)){
  if(!Array.isArray(b.requirements)||b.requirements.length>10)fail('Choose up to 10 required products.');const seen=new Set();for(const r of b.requirements){if(!r||typeof r.n!=='string'||seen.has(r.n)||!Number.isInteger(r.q)||r.q<1||r.q>20)fail('Required products need distinct names and quantities from 1 to 20.');available(r.n);seen.add(r.n);requirements.push({n:r.n,q:r.q})}
 }
 const out={title,description,enabled:b.enabled,type:b.type,startsAt,endsAt,scope:{kind:scope.kind,values:scope.kind==='all'?[]:values},minSpendPaise,minQty,requirements,maxApplications:1};
 if(b.type==='discount'){
  if(!['percent','fixed'].includes(b.discountType))fail('Choose percentage or rupee discount.');out.discountType=b.discountType;
  if(b.discountType==='percent'){const v=Number(b.value);if(!Number.isFinite(v)||v<=0||v>100||!/^\d+(\.\d{1,2})?$/.test(String(b.value)))fail('Percentage must be above 0 and at most 100.');out.value=v}else out.valuePaise=money(b.value,'discount',false);
  out.capPaise=money(b.cap??0,'maximum discount');
 }else{
  if(!Number.isInteger(b.maxApplications)||b.maxApplications<1||b.maxApplications>20)fail('Maximum uses per order must be from 1 to 20.');out.maxApplications=b.maxApplications;
  if(b.type==='combo'){if(!requirements.length)fail('Choose the products in the combo.');out.comboPricePaise=money(b.comboPrice,'combo price');const regular=requirements.reduce((s,r)=>s+Math.round(itemMap.get(r.n)[2]*100)*r.q,0);if(out.comboPricePaise>=regular)fail('Combo price must be lower than the regular total.');}
  else{const g=b.gift;if(!g||!Number.isInteger(g.q)||g.q<1||g.q>20||g.q*b.maxApplications>20)fail('Free quantity, including repeated uses, must be between 1 and 20.');available(g.n);out.gift={n:g.n,q:g.q};if(!requirements.length&&!minSpendPaise&&!minQty)fail('Add a minimum spend, eligible quantity or required purchase for a free product.');}
 }
 return out;
}
function validStored(o){
 const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 const product=x=>x&&typeof x.n==='string'&&x.n.length>0&&x.n.length<=60&&integer(x.q,1,20);
 if(!o||!/^[a-f0-9]{24}$/.test(o.id)||!integer(o.revision,1,Number.MAX_SAFE_INTEGER)||typeof o.title!=='string'||!o.title.trim()||o.title.length>80||typeof o.description!=='string'||o.description.length>300||!['discount','combo','free'].includes(o.type)||typeof o.enabled!=='boolean'||!integer(o.startsAt,Date.UTC(2020,0,1),Date.UTC(2100,0,1))||!integer(o.endsAt,o.startsAt+1,Date.UTC(2100,0,1))||!o.scope||!['all','section','category','items'].includes(o.scope.kind)||!Array.isArray(o.scope.values)||o.scope.values.some(x=>typeof x!=='string')||(o.scope.kind!=='all'&&!o.scope.values.length)||!Array.isArray(o.requirements)||o.requirements.length>10||!o.requirements.every(product)||new Set(o.requirements.map(x=>x.n)).size!==o.requirements.length||!integer(o.minSpendPaise,0,100000000)||!integer(o.minQty,0,100)||!integer(o.maxApplications,1,20))return false;
 if(o.type==='discount')return integer(o.capPaise,0,100000000)&&(o.discountType==='percent'?Number.isFinite(o.value)&&o.value>0&&o.value<=100:o.discountType==='fixed'&&integer(o.valuePaise,1,100000000));
 if(o.type==='combo')return o.requirements.length>0&&integer(o.comboPricePaise,0,100000000);
 return product(o.gift)&&o.gift.q*o.maxApplications<=20&&(o.requirements.length>0||o.minQty>0||o.minSpendPaise>0);
}
function createOfferStore(dir){
 const file=path.join(dir,'offers.json');let entries=[];
 try{entries=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(entries)||entries.length>200||!entries.every(validStored)||new Set(entries.map(x=>x.id)).size!==entries.length)throw Error('Invalid offers')}catch(e){if(e.code!=='ENOENT')throw Error('Cannot read offers.json; restore the file before restarting.')}
 const copy=x=>JSON.parse(JSON.stringify(x)),commit=next=>{fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file);entries=next};
 return{list:()=>copy(entries),add(b,menu){const clean=cleanOffer(b,menu);if(!/^[a-f0-9-]{36}$/.test(b.requestId||''))fail('Refresh and try saving again.');const prior=entries.find(o=>o.requestId===b.requestId);if(prior){if(JSON.stringify(clean)!==JSON.stringify(Object.fromEntries(Object.keys(clean).map(k=>[k,prior[k]]))))throw new OfferError('This save request has different details. Refresh the list.',409);return copy(prior)}if(entries.length>=200)fail('Remove an old offer before adding more.');const now=Date.now(),o={id:crypto.randomBytes(12).toString('hex'),...clean,requestId:b.requestId,revision:1,createdAt:now,updatedAt:now};commit([...entries,o]);return copy(o)},update(id,b,menu){const old=entries.find(o=>o.id===id);if(!old)throw new OfferError('Offer not found.',404);if(b.revision!==old.revision)throw new OfferError('This offer changed. Refresh before editing.',409);const o={...old,...cleanOffer(b,menu),revision:old.revision+1,updatedAt:Date.now()};commit(entries.map(x=>x.id===id?o:x));return copy(o)},toggle(id,enabled,revision){if(typeof enabled!=='boolean')fail('Choose whether the offer is enabled.');const old=entries.find(o=>o.id===id);if(!old)throw new OfferError('Offer not found.',404);if(revision!==old.revision)throw new OfferError('This offer changed. Refresh before editing.',409);const next={...old,enabled,revision:old.revision+1,updatedAt:Date.now()};commit(entries.map(x=>x.id===id?next:x));return copy(next)},remove(id,revision){const old=entries.find(o=>o.id===id);if(!old)throw new OfferError('Offer not found.',404);if(revision!==old.revision)throw new OfferError('This offer changed. Refresh before deleting.',409);commit(entries.filter(x=>x.id!==id))}};
}
function quote(details,menu,offers,now=Date.now()){
 const p=engine.price(details.items,menu,offers,now);const key=crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex');return{...p,quoteKey:key};
}
function requireQuote(body,priced){if((priced.offer||body.quoteKey!==undefined)&&body.quoteKey!==priced.quoteKey){const e=new OfferError('Your order total or offer changed. Review the updated total and place your order again.',409);e.code='PRICE_CHANGED';e.quote=priced;throw e}}
module.exports={OfferError,cleanOffer,createOfferStore,quote,requireQuote};
