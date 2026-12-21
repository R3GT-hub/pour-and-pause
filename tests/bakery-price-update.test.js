const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {applyBakeryPriceUpdate,BAKERY_PRICE_VERSION}=require('../menu-updates');
const expected={'Double Chocolate Muffin':39,'Banana Walnut Muffin':39,'white chocolate doughnut':49,'dark chocolate doughnut':49,'Chocolate Lava':59,'Jeera Cookie':120,'Butter Cookie':140,'Coconut Cookie':140,'Oatmeal Cookie':160,'Chocolate Chip Cookie':160,'Pistachio Cookie':220,'Coconut Chocolate':160,'Almond Chocolate':200,'Pistachio Chocolate':240,'Veg Puff':39,'Paneer Puff':59};
const fixture=fn=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-bakery-price-'));try{fn(dir)}finally{fs.rmSync(dir,{recursive:true,force:true})}};
test('bundled menu contains all sixteen requested bakery prices',()=>{
 const items=new Map(require('../menu.json').flatMap(g=>g.i).map(i=>[i[0],i]));for(const [name,price] of Object.entries(expected))assert.equal(items.get(name)?.[2],price,name);
});
test('saved menu gets requested prices while packs, availability, other products and past orders are preserved',()=>fixture(dir=>{
 const old=[{c:'Bakery',s:'bakery',i:[...Object.keys(expected).map(n=>[n,'original pack size',999,'original tag','cake',1]),['My Custom Cake','',321,'','cake',0]]},{c:'Drinks',s:'beverages',i:[['Espresso','',79,'','coffee',0]]}],before=structuredClone(old),file=path.join(dir,'menu.json');
 fs.writeFileSync(file,JSON.stringify(old));const history='[{"total":999,"items":[{"n":"Veg Puff","amt":999}]}]';fs.writeFileSync(path.join(dir,'orders.json'),history);
 const next=applyBakeryPriceUpdate(dir,old);for(const i of next[0].i){assert.equal(i[2],expected[i[0]]??321);if(i[0]!=='My Custom Cake')assert.deepEqual([i[1],...i.slice(3)],['original pack size','original tag','cake',1]);}
 assert.deepEqual(next[1],old[1]);assert.deepEqual(old,before);assert.deepEqual(JSON.parse(fs.readFileSync(file)),next);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+BAKERY_PRICE_VERSION)),before);assert.equal(fs.readFileSync(path.join(dir,'orders.json'),'utf8'),history);
 next[0].i[0][2]=45;fs.writeFileSync(file,JSON.stringify(next));assert.deepEqual(applyBakeryPriceUpdate(dir,JSON.parse(fs.readFileSync(file))),next);
}));
test('price update retry retains the original backup and does not restore removed products',()=>fixture(dir=>{
 const old=[{c:'Bakery',s:'bakery',i:[['veg puff','custom description',59,'','sandwich',1]]}],file=path.join(dir,'menu.json');fs.writeFileSync(file,JSON.stringify(old));
 fs.mkdirSync(path.join(dir,BAKERY_PRICE_VERSION+'.applied.tmp'));assert.throws(()=>applyBakeryPriceUpdate(dir,old));fs.rmdirSync(path.join(dir,BAKERY_PRICE_VERSION+'.applied.tmp'));
 const next=applyBakeryPriceUpdate(dir,JSON.parse(fs.readFileSync(file)));assert.equal(next[0].i[0][2],39);assert.equal(next[0].i.length,1);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+BAKERY_PRICE_VERSION)),old);
}));
test('corrupt price migration marker fails without overwriting the saved menu',()=>fixture(dir=>{
 const file=path.join(dir,'menu.json');fs.writeFileSync(file,'[]');fs.writeFileSync(path.join(dir,BAKERY_PRICE_VERSION+'.applied'),'invalid');assert.throws(()=>applyBakeryPriceUpdate(dir,[]),/Invalid bakery price update marker/);assert.equal(fs.readFileSync(file,'utf8'),'[]');
}));
