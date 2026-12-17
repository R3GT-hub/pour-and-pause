const {test}=require('node:test'),assert=require('node:assert/strict');
const {createLocationPolicy,distanceMeters}=require('../order-location');
const centre={latitude:27.5414925,longitude:76.6085013},now=1800000000000;
const policy=createLocationPolicy({...centre,counterPaymentRadiusMeters:300});
const point=(meters,extra={})=>({...centre,latitude:centre.latitude+meters/6371000*180/Math.PI,accuracy:10,timestamp:now,...extra});
test('customers can order from any distance, including beyond the former one kilometre limit',()=>{
 for(const meters of [0,500,999])assert.doesNotThrow(()=>policy.validate(point(meters),now));
 for(const meters of [1000,1001,5000,100000])assert.equal(policy.validate(point(meters),now).paymentMethod,'upi');
 assert(Math.abs(distanceMeters(centre,point(1000))-1000)<0.001);
});
test('location requires real numeric coordinates, fresh timestamps and acceptable accuracy',()=>{
 for(const location of [undefined,null,[],{},point(0,{latitude:'27.5'}),point(0,{longitude:181}),point(0,{latitude:91}),point(0,{accuracy:-1}),point(0,{accuracy:Infinity}),point(0,{timestamp:'1800000000000'})])assert.throws(()=>policy.validate(location,now));
 assert.throws(()=>policy.validate(point(0,{accuracy:251}),now),e=>e.code==='LOCATION_INACCURATE');
 assert.throws(()=>policy.validate(point(0,{timestamp:now-120001}),now),e=>e.code==='LOCATION_EXPIRED');
 assert.throws(()=>policy.validate(point(0,{timestamp:now+30001}),now),e=>e.code==='LOCATION_EXPIRED');
 assert.doesNotThrow(()=>policy.validate(point(0,{accuracy:250}),now));
});
test('invalid café configuration cannot silently change the payment boundary',()=>{
 for(const config of [{...centre,latitude:null,counterPaymentRadiusMeters:300},{...centre,counterPaymentRadiusMeters:0},{...centre,counterPaymentRadiusMeters:'300'}])assert.throws(()=>createLocationPolicy(config));
 assert.deepEqual(policy.info(),{required:true,counterPaymentRadiusMeters:300,maxAccuracyMeters:250});
});
