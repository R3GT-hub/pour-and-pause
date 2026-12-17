const {feedbackUrl}=require("./feedback");
// WhatsApp click-to-chat only: the owner must tap Send in their own WhatsApp account.
function whatsappNumber(phone) {
  let number = String(phone || '').replace(/\D/g, '');
  if (number.startsWith('00')) number = number.slice(2);
  if (number.length === 11 && number.startsWith('0')) number = number.slice(1);
  if (number.length === 10) number = '91' + number; // Local café numbers default to India.
  return /^[1-9]\d{10,14}$/.test(number) ? number : null;
}
function whatsappReceipt(order,siteUrl) {
  const phone = whatsappNumber(order.phone);
  if (!['ready','delivered'].includes(order.status) || !phone) return null;
  const money = n => '₹' + Number(n).toLocaleString('en-IN', {maximumFractionDigits:2});
  const date = new Date(order.ts).toLocaleString('en-IN', {timeZone:'Asia/Kolkata', dateStyle:'medium', timeStyle:'short'});
  const ready=order.status==='ready';
  const upi=order.payment?.method==='upi',upiPaid=upi&&(order.payment.customerSays==='paid'||!!order.paymentConfirmedAt);
  const collection=upiPaid?'Please collect your order.':upi?'Please complete your UPI payment and collect your order.':'Please collect your order and pay at the café counter.';
  const feedback=feedbackUrl(order,siteUrl);
  const feedbackLines=feedback?['','*How was your BnB experience today?*','😊 Loved it! · 🙂 Okay · 💬 Needs improvement','Share your feedback: '+feedback]:[];
  const text = ['*Bake n Bliss*', 'Moments u carry', '', ready?'*Your order is ready!*':'*Order receipt #' + order.no + '*',...(ready?['Order #'+order.no]:[]), 'Ref: ' + order.id.toUpperCase(), date + ' IST', '', 'Hi ' + order.name + ', thank you for your order!', '', ...order.items.map(i => i.q + ' × ' + i.n + ' — ' + (i.free?'FREE':money(i.baseAmt??i.amt))), '', ...(order.offer?['Offer: '+order.offer.title,'Subtotal: '+money(order.subtotal),...(order.discount?['Discount: −'+money(order.discount)]:[])]:[]), ...(!ready||!upiPaid?[(ready?'*Amount due: ':'*Total: ') + money(order.total) + '*']:[]),ready?'Status: Ready for collection':'Status: Delivered', '',ready?collection:order.paymentConfirmedAt?'Payment received. Thank you!':'This is your order receipt. Payment is handled at the café.', '', 'You made our day a little sweeter. We hope BnB made yours too! 🧡', '', 'With love,', 'Team Bake n Bliss', 'Moments u carry',...feedbackLines].join('\n');
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text);
}
module.exports = {whatsappNumber, whatsappReceipt};
