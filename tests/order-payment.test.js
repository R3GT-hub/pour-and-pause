const {test}=require('node:test'),assert=require('node:assert/strict');
const {createLocationPolicy}=require('../order-location'),{editOrder}=require('../order-entry');
const centre=require('../location-policy.json'),policy=createLocationPolicy(centre),now=1800000000000;
const at=m=>({...centre,latitude:centre.latitude+m/6371000*180/Math.PI,accuracy:10,timestamp:now});
test('payment is counter below 300 m and UPI from 300 m without a distance limit',()=>{
 for(const m of [0,100,299.999])assert.equal(policy.validate(at(m),now).paymentMethod,'counter');
 for(const m of [300,300.001,301,750,999,1000,1001,5000,100000])assert.equal(policy.validate(at(m),now).paymentMethod,'upi');
 assert.equal(policy.validate({...at(0),latitude:-33.8688,longitude:151.2093},now).paymentMethod,'upi');
});
test('editing a UPI order switches to counter and preserves its reported payment for reconciliation',()=>{
 const order={id:'abcdef123456',status:'ready',revision:1,total:50,items:[{n:'Cake',q:1,amt:50}],payment:{method:'upi',customerSays:'paid',reportedAt:now-1},paymentConfirmedAt:now-1};
 const edited=editOrder(order,{name:'Guest',phone:'9876543210',items:[{n:'Cake',q:2}],revision:1},new Map([['Cake',['Cake','',50]]]),now);
 assert.equal(edited.total,100);assert.equal(edited.payment.method,'counter');assert.equal(edited.payment.reason,'order_edited');assert.equal(edited.payment.previousPayment.customerSays,'paid');assert.equal(edited.paymentConfirmedAt,undefined);assert.equal(order.payment.method,'upi');
});
