const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../public/owner.html'),'utf8');
function fixture(){
 const controls={'#q':{value:''},'#paymentMode':{value:'all'}};
 const orders=[{id:'upi',ts:4,name:'Alice',phone:'123',items:[{n:'Coffee'}],payment:{method:'upi'}},{id:'counter',ts:3,name:'Alice',phone:'456',items:[{n:'Cake'}],payment:{method:'counter'}},{id:'legacy',ts:2,name:'Bob',phone:'789',items:[{n:'Coffee'}]},{id:'hidden',ts:5,name:'Alice',items:[],hiddenFromOrderHistoryAt:1,payment:{method:'upi'}}];
 const ctx=vm.createContext({orders,$:s=>controls[s],inR:o=>!o.outOfRange});
 const start=html.indexOf('function visibleOrderHistory()'),end=html.indexOf('\nasync function clearOrderHistory()',start);vm.runInContext(html.slice(start,end),ctx);
 return {controls,orders,ids:()=>Array.from(vm.runInContext('visibleOrderHistory().map(o=>o.id)',ctx))};
}
test('payment filter includes legacy counter orders, combines search/date, and excludes hidden history',()=>{
 const {controls,orders,ids}=fixture();assert.deepEqual(ids(),['upi','counter','legacy']);
 controls['#paymentMode'].value='upi';assert.deepEqual(ids(),['upi']);
 controls['#paymentMode'].value='counter';assert.deepEqual(ids(),['counter','legacy']);
 controls['#q'].value='coffee';assert.deepEqual(ids(),['legacy']);
 orders.find(o=>o.id==='legacy').outOfRange=true;assert.deepEqual(ids(),[]);
 controls['#paymentMode'].value='all';assert.deepEqual(ids(),['upi']);
});
