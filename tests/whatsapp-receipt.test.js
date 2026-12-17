const {test}=require('node:test'),assert=require('node:assert/strict');
const {whatsappNumber,whatsappReceipt}=require('../whatsapp-receipt');
const order={id:'abcdef123456',no:4,ts:Date.now(),name:'Sam & family',phone:'9876543210',status:'delivered',items:[{n:'Butter Croissant',q:2,amt:138},{n:'Tea & Toast',q:1,amt:99}],total:237};
test('local and international WhatsApp recipients normalize correctly',()=>{for(const [input,result] of [['9876543210','919876543210'],['09876543210','919876543210'],['+91 98765 43210','919876543210'],['00919876543210','919876543210'],['+44 7911 123456','447911123456']])assert.equal(whatsappNumber(input),result);for(const v of ['',null,'1234','000000000000000000'])assert.equal(whatsappNumber(v),null)});
test('receipt preserves saved amounts, quantities and special characters',()=>{const url=new URL(whatsappReceipt(order));assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/919876543210');const text=url.searchParams.get('text');assert.match(text,/2 × Butter Croissant — ₹138/);assert.match(text,/Tea & Toast/);assert.match(text,/Sam & family/);assert.match(text,/Total: ₹237/);assert.match(text,/ABCDEF123456/);assert.match(text,/You made our day a little sweeter\. We hope BnB made yours too! 🧡/);assert.match(text,/Team Bake n Bliss/);assert.doesNotMatch(text,/paid|payment received/i)});
test('preparing orders and invalid recipients do not expose receipt links',()=>{assert.equal(whatsappReceipt({...order,status:'new'}),null);assert.equal(whatsappReceipt({...order,phone:'invalid'}),null)});

test('ready messages request collection and payment without claiming delivery',()=>{const text=new URL(whatsappReceipt({...order,status:'ready'})).searchParams.get('text');assert.match(text,/Your order is ready/);assert.match(text,/Amount due: ₹237/);assert.match(text,/collect your order and pay/);assert.doesNotMatch(text,/Status: Delivered|Payment received/i)});
test('delivered receipts show payment received only when confirmed by the owner',()=>{const text=new URL(whatsappReceipt({...order,paymentConfirmedAt:1234})).searchParams.get('text');assert.match(text,/Status: Delivered/);assert.match(text,/Payment received/)});

test('ready UPI orders reported paid request collection only without an amount due or claiming verified receipt',()=>{
 for(const paymentState of [{payment:{method:'upi',customerSays:'paid'}},{payment:{method:'upi'},paymentConfirmedAt:1234}]){
  const text=new URL(whatsappReceipt({...order,status:'ready',...paymentState})).searchParams.get('text');
  assert.match(text,/Please collect your order\./);assert.doesNotMatch(text,/Amount due|pay at|complete your UPI payment|Payment received/i);assert.match(text,/2 × Butter Croissant — ₹138/);
 }
});
test('unpaid UPI orders retain amount due and ask for UPI payment rather than counter payment',()=>{
 for(const customerSays of [undefined,'unpaid']){
  const text=new URL(whatsappReceipt({...order,status:'ready',payment:{method:'upi',customerSays}})).searchParams.get('text');
  assert.match(text,/Amount due: ₹237/);assert.match(text,/complete your UPI payment and collect your order/);assert.doesNotMatch(text,/pay at the café counter/);
 }
});
test('edited UPI orders switched to counter keep the counter payment instructions',()=>{
 const text=new URL(whatsappReceipt({...order,status:'ready',payment:{method:'counter',reason:'order_edited',previousPayment:{method:'upi',customerSays:'paid'}}})).searchParams.get('text');
 assert.match(text,/Amount due: ₹237/);assert.match(text,/collect your order and pay at the café counter/);
});
