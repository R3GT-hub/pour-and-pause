class OrderStatusError extends Error{constructor(message,status=400){super(message);this.status=status}}
function transitionOrder(order,body,now=Date.now()){
 const target=body?.status;if(!['new','ready','delivered','cancelled'].includes(target))throw new OrderStatusError('Choose a valid order status.');
 if(target===order.status)return{order,changed:false};
 if(body.from!==undefined&&body.from!==order.status)throw new OrderStatusError('This order was updated by someone else. Refresh and check its current status.',409);
 if(!({new:['ready','cancelled'],ready:['new','delivered','cancelled'],delivered:['ready']}[order.status]||[]).includes(target))throw new OrderStatusError('This status change is not allowed. Only preparing or ready orders can be cancelled; mark an order ready before delivery.',409);
 if(target==='delivered'&&body.paymentReceived!==true)throw new OrderStatusError('Confirm that payment has been received before marking delivered.',409);
 const next={...order,status:target,revision:(order.revision||1)+1};
 if(target==='new'){delete next.readyAt;delete next.deliveredAt;delete next.paymentConfirmedAt}
 else if(target==='ready'){next.readyAt=order.readyAt||now;delete next.deliveredAt;delete next.paymentConfirmedAt}
 else if(target==='cancelled'){next.cancelledAt=now;delete next.deliveredAt;delete next.paymentConfirmedAt}
 else{next.deliveredAt=now;next.paymentConfirmedAt=now}
 return{order:next,changed:true};
}
module.exports={OrderStatusError,transitionOrder};
