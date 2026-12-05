const fs = require('fs'), path = require('path'), crypto = require('crypto');
const {whatsappNumber} = require('./whatsapp-receipt');
function customerKey(order) {
  const name = String(order.name || '').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  const phone = whatsappNumber(order.phone) || String(order.phone || '').replace(/\D/g,'');
  return name && phone ? JSON.stringify([name,phone]) : null;
}
function createCustomerHistory(dir,orders) {
  const file = path.join(dir,'customer-history.json');
  let saved=[];
  try { saved=JSON.parse(fs.readFileSync(file,'utf8')); }
  catch(e) { if(e.code!=='ENOENT') throw new Error('Cannot read customer-history.json. Restore the history file before restarting.'); }
  if(!Array.isArray(saved)||saved.some(x=>!Array.isArray(x)||typeof x[0]!=='string'||!Number.isSafeInteger(x[1])||x[1]<1)) throw new Error('Invalid customer-history.json. Restore the history file before restarting.');
  const counts=new Map(saved); let changed=false;
  // Assign a stable lifetime position to legacy orders, oldest first. Array order breaks timestamp ties.
  for(const order of [...orders].sort((a,b)=>(Number(a.ts)||0)-(Number(b.ts)||0))) {
    const key=customerKey(order);if(!key)continue;
    if(!Number.isSafeInteger(order.customerOrderNumber)||order.customerOrderNumber<1) {
      order.customerOrderNumber=(counts.get(key)||0)+1;changed=true;
    }
    counts.set(key,Math.max(counts.get(key)||0,order.customerOrderNumber));
  }
  return {
    changed,
    customerId:order=>{const key=customerKey(order);return key?crypto.createHash('sha256').update(key).digest('hex'):null},
    count:order=>counts.get(customerKey(order))||0,
    assign(order) {
      const key=customerKey(order);
      if(!key) throw new Error('Customer name and phone are required.');
      const previous=counts.get(key)||0;
      if(!Number.isSafeInteger(previous+1))throw new Error('Customer order count is too large.');
      order.customerOrderNumber=previous+1;counts.set(key,previous+1);
      // Order persistence is synchronous; roll back the reservation if saving that order fails.
      return ()=>{if(previous)counts.set(key,previous);else counts.delete(key);delete order.customerOrderNumber};
    },
    preserve() {
      // Persist high-water counts BEFORE an order is deleted. A failed deletion may retain extra
      // history, but can never remove an order and lose its place in the customer's lifetime count.
      const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify([...counts]));fs.renameSync(tmp,file);
    }
  };
}
module.exports={customerKey,createCustomerHistory};
