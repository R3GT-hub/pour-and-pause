class OrderStatusError extends Error{constructor(message,status=400){super(message);this.status=status}}
function transitionOrder(order,body,now=Date.now()){
 const target=body?.status;if(!['new','ready','delivered'].includes(target))throw new OrderStatusError('Choose a valid order status.');
 if(target===order.status)return{order,changed:false};
 if(body.from!==undefined&&body.from!==order.status)throw new OrderStatusError('This order was updated by someone else. Refresh and check its current status.',409);
 if(!({new:['ready'],ready:['new','delivered'],delivered:['ready']}[order.status]||[]).includes(target))throw new OrderStatusError('Mark the order ready before marking it delivered.',409);
 if(target==='delivered'&&body.paymentReceived!==true)throw new OrderStatusError('Confirm that payment has been received before marking delivered.',409);
 const next={...order,status:target};
 if(target==='new'){delete next.readyAt;delete next.deliveredAt;delete next.paymentConfirmedAt}
 else if(target==='ready'){next.readyAt=order.readyAt||now;delete next.deliveredAt;delete next.paymentConfirmedAt}
 else{next.deliveredAt=now;next.paymentConfirmedAt=now}
 return{order:next,changed:true};
}
module.exports={OrderStatusError,transitionOrder};
