const fs = require('fs'), path = require('path'), crypto = require('crypto');
const {whatsappNumber} = require('./whatsapp-receipt');
const normalizePhone = value => whatsappNumber(value) || String(value || '').replace(/\D/g,'');
const normalizeName = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
function customerKey(order) {const phone=normalizePhone(order.phone);return phone?'phone:'+phone:null}
function createCustomerHistory(dir,orders) {
  const file=path.join(dir,'customer-history.json');let saved=[];
  try{saved=JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw new Error('Cannot read customer-history.json. Restore the history file before restarting.')}
  if(!Array.isArray(saved)||saved.some(x=>!Array.isArray(x)||typeof x[0]!=='string'||!Number.isSafeInteger(x[1])||x[1]<1))throw new Error('Invalid customer-history.json. Restore the history file before restarting.');
  const counts=new Map(),legacy=new Map(),groups=new Map();let changed=false;
  // Old counters used [name,phone]. Merge those separate identities without losing known deleted history.
  for(const [key,count] of saved){
    if(key.startsWith('phone:')){const phone=normalizePhone(key.slice(6));if(!phone)throw new Error('Invalid phone in customer-history.json.');const k='phone:'+phone;counts.set(k,Math.max(counts.get(k)||0,count))}
    else{let parts;try{parts=JSON.parse(key)}catch(_){throw new Error('Invalid legacy customer-history.json.')}
      if(!Array.isArray(parts)||parts.length!==2||!normalizePhone(parts[1]))throw new Error('Invalid legacy customer-history.json.');
      const k=JSON.stringify([normalizeName(parts[0]),normalizePhone(parts[1])]);legacy.set(k,Math.max(legacy.get(k)||0,count));
    }
  }
  const observedLegacy=new Map();
  for(const order of [...orders].sort((a,b)=>(Number(a.ts)||0)-(Number(b.ts)||0))){
    const key=customerKey(order);if(!key)continue;
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(order);
    if(order.customerIdentityVersion!==2){const oldKey=JSON.stringify([normalizeName(order.name),normalizePhone(order.phone)]),old=observedLegacy.get(oldKey)||{n:0,max:0};old.n++;if(Number.isSafeInteger(order.customerOrderNumber)&&order.customerOrderNumber>0)old.max=Math.max(old.max,order.customerOrderNumber);observedLegacy.set(oldKey,old)}
  }
  for(const [key,value] of observedLegacy)legacy.set(key,Math.max(legacy.get(key)||0,value.n,value.max));
  const oldTotals=new Map();for(const [key,count] of legacy){const phone=JSON.parse(key)[1],k='phone:'+phone;const total=(oldTotals.get(k)||0)+count;if(!Number.isSafeInteger(total))throw new Error('Customer history count is too large.');oldTotals.set(k,total)}
  for(const [key,count] of oldTotals)counts.set(key,Math.max(counts.get(key)||0,count));
  for(const [key,group] of groups){
    const needsMigration=group.some(o=>o.customerIdentityVersion!==2||!Number.isSafeInteger(o.customerOrderNumber)||o.customerOrderNumber<1);
    let high=Math.max(counts.get(key)||0,group.length);for(const o of group)if(o.customerIdentityVersion===2&&Number.isSafeInteger(o.customerOrderNumber))high=Math.max(high,o.customerOrderNumber);
    if(needsMigration){let position=high-group.length;for(const o of group){o.customerOrderNumber=++position;o.customerIdentityVersion=2}changed=true}
    counts.set(key,high);
  }
  return {
    changed,
    customerId:order=>{const key=customerKey(order);return key?crypto.createHash('sha256').update(key).digest('hex'):null},
    count:order=>counts.get(customerKey(order))||0,
    assign(order){const key=customerKey(order);if(!key)throw new Error('Customer phone number is required.');const previous=counts.get(key)||0;if(!Number.isSafeInteger(previous+1))throw new Error('Customer order count is too large.');order.customerOrderNumber=previous+1;order.customerIdentityVersion=2;counts.set(key,previous+1);return()=>{if(previous)counts.set(key,previous);else counts.delete(key);delete order.customerOrderNumber;delete order.customerIdentityVersion}},
    preserve(){const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify([...counts]));fs.renameSync(tmp,file)}
  };
}
module.exports={customerKey,createCustomerHistory};
