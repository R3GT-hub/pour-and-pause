class OrderEntryError extends Error{constructor(message,status=400){super(message);this.status=status}}
function orderDetails(body,itemMap,existing=null){
 if(!body||typeof body!=='object'||Array.isArray(body))throw new OrderEntryError('Invalid order.');
 const name=String(body.name||'').trim(),phone=String(body.phone||'').replace(/[^\d+]/g,''),note=String(body.note||'').trim();
 if(!name||name.length>60)throw new OrderEntryError('Enter a customer name (up to 60 characters).');
 if(!/^\+?\d{10,15}$/.test(phone))throw new OrderEntryError('Enter a valid customer phone number.');
 if(note.length>300)throw new OrderEntryError('Keep the note to 300 characters.');
 if(!Array.isArray(body.items)||!body.items.length||body.items.length>30)throw new OrderEntryError('Choose 1 to 30 items.');
 const seen=new Set(),items=body.items.map(x=>{
  const n=x?.n,q=Number(x?.q),menu=itemMap.get(n),old=existing?.items.find(i=>i.n===n&&!i.free);
  if(typeof n!=='string'||seen.has(n)||!Number.isInteger(q)||q<1||q>20)throw new OrderEntryError('Choose different items with quantities from 1 to 20.');seen.add(n);
  if((!menu||menu[2]===null||menu[5])&&(!old||q>old.q))throw new OrderEntryError(n+' is unavailable. Remove it or keep its existing quantity.');
  const unit=old?(old.unitPrice??(old.baseAmt??old.amt)/old.q):menu[2];return{n,q,amt:Math.round(unit*q*100)/100};
 });
 return{name,phone,note,items,total:Math.round(items.reduce((s,i)=>s+i.amt,0)*100)/100};
}
function editOrder(order,body,itemMap,now=Date.now(),priceOrder=null){
 if(!body||typeof body!=='object'||Array.isArray(body))throw new OrderEntryError('Invalid order.');
 if(!['new','ready'].includes(order.status))throw new OrderEntryError('Only live orders can be edited.',409);
 if(body.revision!==(order.revision||1))throw new OrderEntryError('This order changed. Close the form and reopen Edit to review the latest details.',409);
 const details=orderDetails(body,itemMap,order);
 const next={...order,...details,...(priceOrder?priceOrder(details):{}),status:'new',revision:(order.revision||1)+1,updatedAt:now};
 if(order.payment?.method==='upi')next.payment={method:'counter',reason:'order_edited',switchedAt:now,previousPayment:{...order.payment}};
 delete next.readyAt;delete next.deliveredAt;delete next.paymentConfirmedAt;
 return next;
}
module.exports={OrderEntryError,orderDetails,editOrder};
