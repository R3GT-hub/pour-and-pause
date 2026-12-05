class OrderHistoryError extends Error {constructor(message,status=400){super(message);this.status=status}}
function hideOrderHistory(orders,ids,now=Date.now()) {
  if(!Array.isArray(ids)||!ids.length||ids.length>10000||ids.some(id=>typeof id!=='string'||!/^[0-9a-f]{12}$/.test(id))) throw new OrderHistoryError('Select between 1 and 10000 valid order records.');
  const selected=new Set(ids),existing=new Set(orders.map(o=>o.id));
  if([...selected].some(id=>!existing.has(id))) throw new OrderHistoryError('An order could not be found. Refresh the list before trying again.',404);
  let hiddenCount=0;
  const next=orders.map(order=>{
    if(!selected.has(order.id)||order.hiddenFromOrderHistoryAt)return order;
    hiddenCount++;return {...order,hiddenFromOrderHistoryAt:now};
  });
  return {orders:next,hiddenCount};
}
module.exports={hideOrderHistory,OrderHistoryError};
