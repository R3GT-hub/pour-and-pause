const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {VERSION,REMOVED,reviseMenu,applyMenuRevision}=require('../menu-revision-2026-12-22');
const fixture=fn=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-menu-revision-'));try{fn(dir)}finally{fs.rmSync(dir,{recursive:true,force:true})}};
const oldMenu=()=>[{c:'Bakery',s:'bakery',i:[...Array.from(REMOVED,n=>[n,'',49,'','cake',0,'']),['Chocolate Pistachio Kunafa','custom',119,'','cake',1,''],['Lotus Cheesecake','custom lotus',119,'','cake',0,''],['Turkish Pistachio Baklava','500 g / Original',1130,'','bun',0,''],...['Coconut','Almond','Pistachio'].map(n=>[n+' Chocolate','Pack of 6',240,'','brownie',0,'']),['Custom Cake','keep description',79,'tag','cake',1,'']]},{c:'Drinks',s:'beverages',i:[['Coffee','',109,'','coffee',0,''],['Matcha','Coming soon',null,'','cold',1,'']]}];
test('removes retired products, moves renamed kunafa and Lotus to jars, and rounds all remaining prices ending in nine',()=>{
 const old=oldMenu(),snapshot=structuredClone(old),next=reviseMenu(old),items=new Map(next.flatMap(g=>g.i).map(i=>[i[0],i]));
 for(const n of REMOVED)assert(!items.has(n),n);assert(!items.has('Chocolate Pistachio Kunafa'));
 for(const n of ['Dubai Pistachio Kunafa','Lotus Cheesecake']){assert.equal(items.get(n)[4],'jar');assert.equal(items.get(n)[6],'Jars');assert.equal(items.get(n)[2],120);}
 assert.equal(items.get('Dubai Pistachio Kunafa')[5],1);assert.equal(items.get('Turkish Pistachio Baklava')[2],1230);assert.match(items.get('Turkish Pistachio Baklava')[1],/^1 piece/);
 for(const [n,p] of [['Coconut Chocolate',140],['Almond Chocolate',160],['Pistachio Chocolate',200],['Assorted Chocolates',180]])assert.equal(items.get(n)[2],p);
 assert.match(items.get('Assorted Chocolates')[1],/coconut, almond and pistachio/);assert.equal(items.get('Coffee')[2],110);assert.equal(items.get('Custom Cake')[2],80);assert.equal(items.get('Custom Cake')[5],1);assert.equal(items.get('Matcha')[2],null);
 assert.deepEqual(old,snapshot);assert.deepEqual(reviseMenu(next),next);
});
test('bundled menu has the final products, packs and prices and no price ending in nine',()=>{
 const menu=require('../menu.json'),items=new Map(menu.flatMap(g=>g.i).map(i=>[i[0],i]));assert.equal(items.size,84);
 for(const n of REMOVED)assert(!Array.from(items.keys()).some(k=>k.toLowerCase()===n));
 for(const i of items.values())assert(i[2]===null||i[2]%10!==9,i[0]);
 for(const [n,p] of [['Double Chocolate Muffin',40],['Chocolate Lava',60],['Veg Puff',40],['Paneer Puff',60],['Espresso',80],['Turkish Pistachio Baklava',1230],['Assorted Chocolates',180]])assert.equal(items.get(n)[2],p,n);
 assert(menu.every(g=>g.i.length));assert.equal(items.get('Dubai Pistachio Kunafa')[6],'Jars');assert.equal(items.get('Lotus Cheesecake')[6],'Jars');
});
test('migration backs up saved menu, leaves orders unchanged and preserves later owner edits on restart',()=>fixture(dir=>{
 const old=oldMenu(),file=path.join(dir,'menu.json');fs.writeFileSync(file,JSON.stringify(old));const history='[{"items":[{"n":"Chocolate Pistachio Kunafa","amt":119}],"total":119}]';fs.writeFileSync(path.join(dir,'orders.json'),history);
 const next=applyMenuRevision(dir,old);assert.deepEqual(JSON.parse(fs.readFileSync(file)),next);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+VERSION)),old);assert.equal(fs.readFileSync(path.join(dir,'orders.json'),'utf8'),history);
 next[0].i[0][2]=129;fs.writeFileSync(file,JSON.stringify(next));assert.deepEqual(applyMenuRevision(dir,JSON.parse(fs.readFileSync(file))),next);
}));
test('interrupted migration is safely retryable with no duplicate assortment and no lost original backup',()=>fixture(dir=>{
 const old=oldMenu(),file=path.join(dir,'menu.json');fs.writeFileSync(file,JSON.stringify(old));fs.mkdirSync(path.join(dir,VERSION+'.applied.tmp'));assert.throws(()=>applyMenuRevision(dir,old));fs.rmdirSync(path.join(dir,VERSION+'.applied.tmp'));
 const next=applyMenuRevision(dir,JSON.parse(fs.readFileSync(file)));assert.equal(next.flatMap(g=>g.i).filter(i=>i[0]==='Assorted Chocolates').length,1);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+VERSION)),old);
}));
test('corrupt marker rejects migration without changing the saved menu',()=>fixture(dir=>{
 const file=path.join(dir,'menu.json');fs.writeFileSync(file,'[]');fs.writeFileSync(path.join(dir,VERSION+'.applied'),'corrupt');assert.throws(()=>applyMenuRevision(dir,[]),/Invalid menu revision/);assert.equal(fs.readFileSync(file,'utf8'),'[]');
}));
