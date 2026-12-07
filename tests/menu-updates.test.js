const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const {applyBeveragesUpdate,VERSION}=require('../menu-updates');
const template=require('../menu.json');
const fixture=fn=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-menu-update-'));try{fn(dir)}finally{fs.rmSync(dir,{recursive:true,force:true})}};
test('confirmed menu contains all drinks, individually orderable flavour choices and unavailable Matcha',()=>{
 const expected={'Espresso':79,'Americano':79,'Cappuccino':99,'Hazelnut Latte':119,'Caramel Latte':119,'Vanilla Latte':119,'Spanish Latte':119,'Classic Cold Coffee':89,'Nutella Cold Coffee':149,'Blended Mocha':119,'Strawberry Cloud Coffee':119,'Cranberry Cloud Coffee':119,'Chocolate Espresso':89,'Choco Chip Frappe':99,'Chocolate Caramel Frappe':119,'Irish Mocha Frappe':119,'Blueberry Frappe':119,'Brownie Frappe':119,'Hazelnut Frappe':119,'Biscoff Frappe':149,'Iced Latte':89,'Nutella Iced Latte':99,'Peanut Butter Iced Latte':99,'Iced Honey Latte':119,'Iced Caramel Latte':119,'Salted Spanish Caramel Latte':149,'Salted Caramel Vanilla Latte':149,'Coconut Iced Coffee':159,'Orange Espresso Tonic':159,'Vietnamese Iced Coffee':159,'Cinnamon Cold Brew':159,'Ginger Espresso':159};
 const drinks=template.filter(g=>g.s==='beverages').flatMap(g=>g.i);assert.equal(drinks.length,33);assert.equal(new Set(drinks.map(x=>x[0])).size,33);
 for(const [name,price] of Object.entries(expected)){const i=drinks.find(x=>x[0]===name);assert(i,name);assert.equal(i[2],price,name);assert.equal(i[5],0,name);assert(i[1]);}
 const matcha=drinks.find(x=>x[0]==='Matcha');assert.equal(matcha[2],null);assert.equal(matcha[5],1);
 for(const stale of ['Masala Chai','Lemon Tea','Hot Chocolate','Fresh Lime Soda','Cold Brew','Iced Coffee','Cafe Latte'])assert(!drinks.some(x=>x[0]===stale));
});
test('saved sample drinks are replaced while custom bakery and historical orders are retained',()=>fixture(dir=>{
 const bakery={c:'Custom Bakery',s:'bakery',i:[['My Toast','',321,'','toast',0]]},old=[bakery,{c:'Coffee',s:'beverages',i:[['Espresso','',80]]},{c:'Cold Drinks',s:'beverages',i:[['Fresh Lime Soda','',90]]}];const file=path.join(dir,'menu.json');fs.writeFileSync(file,JSON.stringify(old));fs.writeFileSync(path.join(dir,'orders.json'),'[{"total":80,"items":[{"n":"Espresso","amt":80}]}]');
 const next=applyBeveragesUpdate(dir,old,template);assert.deepEqual(next[0],bakery);assert.deepEqual(JSON.parse(fs.readFileSync(file)),next);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+VERSION)),old);assert.equal(fs.readFileSync(path.join(dir,'orders.json'),'utf8'),'[{"total":80,"items":[{"n":"Espresso","amt":80}]}]');assert.equal(next.filter(g=>g.s==='beverages').flatMap(g=>g.i).length,33);
}));
test('subsequent starts retain owner changes rather than resetting prices and availability',()=>fixture(dir=>{
 const next=applyBeveragesUpdate(dir,template,template);const edited=structuredClone(next);edited.find(g=>g.s==='beverages').i[0][2]=85;edited.find(g=>g.s==='beverages').i[1][5]=1;fs.writeFileSync(path.join(dir,'menu.json'),JSON.stringify(edited));assert.deepEqual(applyBeveragesUpdate(dir,edited,template),edited);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'menu.json'))),edited);
}));
test('interrupted marker write can be retried without losing the original menu backup',()=>fixture(dir=>{
 const old=[{c:'Bakery',s:'bakery',i:[]},{c:'Coffee',s:'beverages',i:[]}];const file=path.join(dir,'menu.json');fs.writeFileSync(file,JSON.stringify(old));fs.mkdirSync(path.join(dir,VERSION+'.applied.tmp'));assert.throws(()=>applyBeveragesUpdate(dir,old,template));fs.rmdirSync(path.join(dir,VERSION+'.applied.tmp'));const next=applyBeveragesUpdate(dir,JSON.parse(fs.readFileSync(file)),template);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+VERSION)),old);assert.equal(next.filter(g=>g.s==='bakery').length,1);assert.equal(next.filter(g=>g.s==='beverages').length,6);
}));
test('invalid marker is not silently treated as an unapplied update',()=>fixture(dir=>{fs.writeFileSync(path.join(dir,VERSION+'.applied'),'invalid');assert.throws(()=>applyBeveragesUpdate(dir,template,template),/Invalid/)}));
