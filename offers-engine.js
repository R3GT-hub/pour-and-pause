(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.BnBOffers=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const paise=n=>Math.round(Number(n)*100),rupees=n=>n/100;
 function matches(name,scope,menu){const group=menu.find(g=>g.i.some(x=>x[0]===name));return scope.kind==='all'||scope.kind==='section'&&scope.values.includes(group?.s)||scope.kind==='category'&&scope.values.includes(group?.c)||scope.kind==='items'&&scope.values.includes(name)}
 function usable(offer,menu,now){const items=new Map(menu.flatMap(g=>g.i).map(x=>[x[0],x]));const available=n=>{const x=items.get(n);return x&&x[2]!==null&&!x[5]};return offer.enabled&&now>=offer.startsAt&&now<offer.endsAt&&(offer.requirements||[]).every(x=>available(x.n))&&(offer.type!=='free'||available(offer.gift.n))&&(offer.scope.kind==='all'||offer.scope.kind==='section'&&menu.some(g=>offer.scope.values.includes(g.s))||offer.scope.kind==='category'&&menu.some(g=>offer.scope.values.includes(g.c))||offer.scope.kind==='items'&&offer.scope.values.some(available))}
 function price(lines,menu,offers=[],now=Date.now()){
  const base=lines.filter(x=>!x.free).map(x=>({n:x.n,q:x.q,amt:rupees(paise(x.amt)),baseAmt:rupees(paise(x.amt)),unitPrice:rupees(paise(x.amt/x.q))}));
  const subtotal=base.reduce((n,x)=>n+paise(x.amt),0),quantities=new Map(base.map(x=>[x.n,x.q]));let best=null;
  for(const o of offers){
   if(!usable(o,menu,now)||subtotal<o.minSpendPaise)continue;
   const eligible=base.filter(x=>matches(x.n,o.scope,menu)),eligibleQty=eligible.reduce((n,x)=>n+x.q,0);if(eligibleQty<o.minQty)continue;
   let applications=1,discount=0,gift=null,indices=[];
   if(o.type==='discount'){
    const amount=eligible.reduce((n,x)=>n+paise(x.amt),0);discount=o.discountType==='percent'?Math.floor(amount*Math.round(o.value*100)/10000):Math.min(amount,o.valuePaise);if(o.capPaise)discount=Math.min(discount,o.capPaise);indices=base.map((x,i)=>matches(x.n,o.scope,menu)?i:-1).filter(i=>i>=0);
   }else{
    applications=o.requirements.length?Math.min(...o.requirements.map(x=>Math.floor((quantities.get(x.n)||0)/x.q))):o.maxApplications;
    if(o.minQty)applications=Math.min(applications,Math.floor(eligibleQty/o.minQty));
    if(o.minSpendPaise)applications=Math.min(applications,Math.floor(subtotal/o.minSpendPaise));
    applications=Math.min(applications,o.maxApplications);if(applications<1)continue;
    if(o.type==='combo'){
     const bundle=o.requirements.reduce((n,r)=>n+paise(base.find(x=>x.n===r.n).unitPrice)*r.q,0);discount=Math.max(0,bundle-o.comboPricePaise)*applications;indices=base.map((x,i)=>o.requirements.some(r=>r.n===x.n)?i:-1).filter(i=>i>=0);
    }else{const item=menu.flatMap(g=>g.i).find(x=>x[0]===o.gift.n);const q=o.gift.q*applications;gift={n:item[0],q,amt:0,baseAmt:0,unitPrice:0,free:true,retailValue:rupees(paise(item[2])*q)};}
   }
   const saving=discount+(gift?paise(gift.retailValue):0);if(saving<=0)continue;
   if(!best||saving>best.saving||saving===best.saving&&o.id<best.rule.id)best={rule:o,discount,gift,indices,applications,saving};
  }
  const result={items:base,subtotal:rupees(subtotal),discount:0,total:rupees(subtotal),offer:null,savings:0};
  if(best){
   const {rule,discount,gift,indices,applications}=best;const weights=indices.map(i=>paise(base[i].amt)),weight=weights.reduce((n,x)=>n+x,0),shares=weights.map(x=>weight?Number(BigInt(discount)*BigInt(x)/BigInt(weight)):0);let remainder=discount-shares.reduce((n,x)=>n+x,0);
   for(let i=0;remainder>0&&i<shares.length;i++,remainder--)shares[i]++;
   indices.forEach((index,i)=>result.items[index].amt=rupees(paise(base[index].baseAmt)-shares[i]));if(gift)result.items.push(gift);
   result.discount=rupees(discount);result.total=rupees(subtotal-discount);result.savings=rupees(best.saving);result.offer={id:rule.id,revision:rule.revision,title:rule.title,description:rule.description,type:rule.type,applications};
  }
  return result;
 }
 return{price,matches,usable};
});
