const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'public/index.html'),'utf8');
function client(){
 const elements={'#trackedOrder':{dataset:{id:'abcdef123456'}},'#st':{},'#progressCopy':{},'#paymentBox':{dataset:{},innerHTML:''}},memory=new Map([['bnb-pay','old'],['bnb-paying','1']]);
 const context=vm.createContext({$:s=>elements[s],money:n=>'₹'+n,esc:s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;'),clearInterval(){},sessionStorage:{setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k),removeItem:k=>memory.delete(k)}});
 vm.runInContext(html.slice(html.indexOf('let poll=null,'),html.indexOf('async function refreshReceived')),context);
 return {context,elements,memory};
}
const upi={id:'abcdef123456',no:1,status:'new',revision:1,total:80,paymentMethod:'upi',upiUrl:'upi://pay?pa=test@upi&am=80'};
test('receipt removes UPI links and QR when an edited order becomes counter payment',()=>{
 const {context,elements}=client();context.order=upi;vm.runInContext('renderReceived(order)',context);assert.match(elements['#paymentBox'].innerHTML,/payment-qr/);assert.match(elements['#paymentBox'].innerHTML,/Open UPI app/);
 context.order={...upi,revision:2,total:160,paymentMethod:'counter',upiUrl:undefined,edited:true,previousCustomerSays:'paid'};
 vm.runInContext('renderReceived(order)',context);assert.doesNotMatch(elements['#paymentBox'].innerHTML,/payment-qr|Open UPI app|reportPaid/);assert.match(elements['#paymentBox'].innerHTML,/Pay at counter/);assert.match(elements['#paymentBox'].innerHTML,/before paying again/);
});
test('UPI ready copy does not ask for another counter payment and reported payments hide the pay controls',()=>{
 const {context,elements}=client();context.order={...upi,status:'ready',customerSays:'paid'};vm.runInContext('renderReceived(order)',context);
 assert.doesNotMatch(elements['#progressCopy'].textContent,/pay at the counter/);assert.match(elements['#paymentBox'].innerHTML,/staff will confirm/);assert.doesNotMatch(elements['#paymentBox'].innerHTML,/payment-qr|id="payUpi"/);
});
test('a new tracked order replaces the old one and clears legacy payment state',()=>{
 const {context,memory}=client();vm.runInContext("rememberOrder('111111111111');rememberOrder('222222222222')",context);assert.equal(memory.get('bnb-order'),'222222222222');assert.equal(memory.has('bnb-paying'),false);assert.equal(memory.has('bnb-pay'),false);
});
test('owner tags distinguish payment route without claiming self-reported UPI is verified',()=>{
 const owner=fs.readFileSync(path.join(root,'public/owner.html'),'utf8'),a=owner.indexOf('function paymentBadge('),b=owner.indexOf('\nfunction render()',a),ctx=vm.createContext({});vm.runInContext(owner.slice(a,b),ctx);
 ctx.order={payment:{method:'upi',customerSays:'paid'}};assert.match(vm.runInContext('paymentBadge(order)',ctx),/UPI Payment/);assert.match(vm.runInContext('paymentBadge(order)',ctx),/verify receipt/);
 ctx.order={};assert.match(vm.runInContext('paymentBadge(order)',ctx),/Counter payment/);
});
test('all inline scripts remain syntactically valid',()=>{
 for(const file of ['index.html','owner.html'])for(const match of fs.readFileSync(path.join(root,'public',file),'utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(match[1],{filename:file});
});
