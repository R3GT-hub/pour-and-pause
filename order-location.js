// Proximity deters remote orders; browser coordinates are not proof of physical presence.
class OrderLocationError extends Error {
 constructor(code,message,status=400){super(message);this.code=code;this.status=status;}
}
const finite=n=>typeof n==='number'&&Number.isFinite(n);
function distanceMeters(a,b){
 const rad=n=>n*Math.PI/180;
 const x=Math.sin(rad(b.latitude-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2;
 return 6371000*2*Math.atan2(Math.sqrt(Math.min(1,x)),Math.sqrt(Math.max(0,1-x)));
}
function createLocationPolicy(config){
 const {latitude,longitude,radiusMeters}=config;
 if(!finite(latitude)||Math.abs(latitude)>90||!finite(longitude)||Math.abs(longitude)>180||!finite(radiusMeters)||radiusMeters<=0||radiusMeters>10000)throw new Error('Invalid café location configuration.');
 const centre={latitude,longitude};
 return {
  info:()=>({required:true,radiusMeters,maxAccuracyMeters:250}),
  validate(location,now=Date.now()){
   if(!location||typeof location!=='object'||Array.isArray(location))throw new OrderLocationError('LOCATION_REQUIRED','Allow location access to place an order near the cart.');
   const {latitude,longitude,accuracy,timestamp}=location;
   if(!finite(latitude)||Math.abs(latitude)>90||!finite(longitude)||Math.abs(longitude)>180||!finite(accuracy)||accuracy<0||!finite(timestamp))throw new OrderLocationError('LOCATION_INVALID','Could not verify your location. Please try again or order at the counter.');
   if(now-timestamp>120000||timestamp-now>30000)throw new OrderLocationError('LOCATION_EXPIRED','Your location check expired. Please try placing your order again.');
   if(accuracy>250)throw new OrderLocationError('LOCATION_INACCURATE','Your location is not precise enough. Enable precise location and try again, or order at the counter.');
   if(distanceMeters(centre,location)>radiusMeters)throw new OrderLocationError('OUTSIDE_ORDER_AREA','Orders are available within '+(radiusMeters/1000)+' km of our cart. You can still browse the menu.',403);
  }
 };
}
module.exports={createLocationPolicy,distanceMeters,OrderLocationError};
