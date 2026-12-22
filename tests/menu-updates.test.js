const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const {applyBeveragesUpdate,VERSION}=require('../menu-updates');
const template=require('../menu.json');
const fixture=fn=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-menu-update-'));try{fn(dir)}finally{fs.rmSync(dir,{recursive:true,force:true})}};
test('confirmed menu contains all drinks, individually orderable flavour choices and unavailable Matcha',()=>{
 const expected={'Espresso':79,'Americano':79,'Cappuccino':89,'Hazelnut Latte':109,'Caramel Latte':109,'Vanilla Latte':109,'Spanish Latte':109,'Classic Cold Coffee':79,'Nutella Cold Coffee':129,'Blended Mocha':109,'Strawberry Cloud Coffee':109,'Cranberry Cloud Coffee':109,'Chocolate Espresso':89,'Choco Chip Frappe':99,'Chocolate Caramel Frappe':109,'Irish Mocha Frappe':109,'Blueberry Frappe':99,'Brownie Frappe':119,'Hazelnut Frappe':129,'Biscoff Frappe':129,'Iced Latte':89,'Nutella Iced Latte':99,'Peanut Butter Iced Latte':99,'Iced Honey Latte':109,'Iced Caramel Latte':109,'Salted Spanish Caramel Latte':129,'Salted Caramel Vanilla Latte':129,'Coconut Iced Coffee':149,'Orange Espresso Tonic':149,'Vietnamese Iced Coffee':149,'Cinnamon Cold Brew':149,'Ginger Espresso':149};
 const drinks=template.filter(g=>g.s==='beverages').flatMap(g=>g.i);assert.equal(drinks.length,33);assert.equal(new Set(drinks.map(x=>x[0])).size,33);
 for(const [name,price] of Object.entries(expected)){const i=drinks.find(x=>x[0]===name);assert(i,name);assert.equal(i[2],price%10===9?price+1:price,name);assert.equal(i[5],0,name);assert(i[1]);}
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

test('live bakery additions, current selling prices and pack sizes replace the retired menu',()=>{
 const bakery=template.filter(g=>g.s==='bakery').flatMap(g=>g.i),items=new Map(bakery.map(i=>[i[0],i]));assert.equal(bakery.length,51);
 for(const [n,p] of [['Butter Croissant',80],['Chocolate Croissant',90],['Double Chocolate Muffin',40],['Banana Walnut Loaf',180],['Marble Loaf',160],['Plum Loaf',240],['Cheese Garlic Toast',110],['Almond Chocolate',160],['Pistachio Chocolate',200],['Assorted Chocolates',180]])assert.equal(items.get(n)?.[2],p,n);
 for(const n of ['Chocolate Chip Cookie','Oatmeal Cookie','Butter Cookie','Coconut Cookie','Jeera Cookie','Pistachio Cookie'])assert.equal(items.get(n)[1],'250 g pack');
 for(const n of ['Avocado Toast','Jumbo Bread','Brown Bread','Multigrain Bread','Focaccia Bread'])assert(!items.has(n));
 assert.equal(items.get('Veg Puff')[1],'veg roll');assert.equal(items.get('Veg Puff')[3],'bestseller');
});
test('combined saved cookies and chocolates split without changing owner prices or item identities',()=>{
 const {separateCookiesAndChocolates}=require('../menu-updates');
 const combined={c:'Cookies and Chocolates',s:'bakery',i:[['Chocolate Chip Cookie','250 g',247],['Almond Chocolate','6 pack',223],['Butter Cookie','250 g',181]]};
 const original=JSON.stringify(combined),before={c:'Toast',s:'bakery',i:[]},after={c:'Brownies',s:'bakery',i:[]};
 const result=separateCookiesAndChocolates([before,combined,after]);
 assert.deepEqual(result.map(g=>g.c),['Toast','Cookies','Chocolates','Brownies']);
 assert.deepEqual(result[1].i,[combined.i[0],combined.i[2]]);assert.deepEqual(result[2].i,[combined.i[1]]);
 assert.equal(JSON.stringify(combined),original);assert.deepEqual(separateCookiesAndChocolates(result),result);
 assert.equal(template.find(g=>g.c==='Cookies').i.length,6);assert.equal(template.find(g=>g.c==='Chocolates').i.length,4);
});
test('baklava is added to existing saved menus once without replacing owner changes',()=>fixture(dir=>{
 const {applyBaklavaUpdate,BAKLAVA_VERSION}=require('../menu-updates');
 const old=[{c:'My Coffee',s:'beverages',i:[['Custom Coffee','',123,'','coffee',0]]}];
 const file=path.join(dir,'menu.json');fs.writeFileSync(file,JSON.stringify(old));
 const next=applyBaklavaUpdate(dir,old,template),baklava=next.find(g=>g.c==='Baklava');
 assert.deepEqual(baklava.i.map(i=>[i[0],i[2]]),[['Turkish Pistachio Baklava',1230],['Nutella Dry Fruit Baklava',950],['Mix Nuts Baklava',780]]);
 assert(baklava.i[0][1].startsWith('1 piece / '));assert(baklava.i.slice(1).every(i=>i[1].startsWith('500 g / ')));
 assert.deepEqual(next[1],old[0]);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+BAKLAVA_VERSION)),old);
 baklava.i[0][2]=1190;baklava.i[1][5]=1;baklava.i.pop();
 fs.writeFileSync(file,JSON.stringify(next));
 assert.deepEqual(applyBaklavaUpdate(dir,JSON.parse(fs.readFileSync(file)),template),next);
}));
test('baklava update retries preserve existing products and original backup, and reject corrupt markers',()=>fixture(dir=>{
 const {applyBaklavaUpdate,BAKLAVA_VERSION}=require('../menu-updates');
 const group=template.find(g=>g.c==='Baklava'),saved=[{...group,i:[[...group.i[0]]]}];saved[0].i[0][2]=1200;
 const file=path.join(dir,'menu.json');fs.writeFileSync(file,JSON.stringify(saved));
 const next=applyBaklavaUpdate(dir,saved,template);assert.equal(next[0].i.length,3);assert.equal(next[0].i[0][2],1200);
 fs.unlinkSync(path.join(dir,BAKLAVA_VERSION+'.applied'));
 const retry=applyBaklavaUpdate(dir,next,template);assert.deepEqual(retry,next);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+BAKLAVA_VERSION)),saved);
 fs.writeFileSync(path.join(dir,BAKLAVA_VERSION+'.applied'),'corrupt');
 assert.throws(()=>applyBaklavaUpdate(dir,retry,template),/Invalid baklava update marker/);
}));
