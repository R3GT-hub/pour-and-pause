const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {VERSION,addBerryMuffins,applyBerryMuffins}=require('../muffin-update');
test('adds blueberry and strawberry muffins at 40 without restoring banana or overwriting existing berry variants',()=>{
 const old=[{c:'Muffins and Cupcakes',s:'bakery',i:[['Double Chocolate Muffin','',40,'','cake',0,''],['blueberry muffin','Owner description',55,'','cake',1,'']]}],before=structuredClone(old),next=addBerryMuffins(old);
 assert.deepEqual(old,before);assert.deepEqual(next[0].i[1],old[0].i[1]);assert.equal(next[0].i.find(i=>i[0]==='Strawberry Muffin')[2],40);assert(!next[0].i.some(i=>i[0]==='Banana Walnut Muffin'));assert.deepEqual(addBerryMuffins(next),next);
 const bundled=require('../menu.json').flatMap(g=>g.i);for(const name of ['Blueberry Muffin','Strawberry Muffin'])assert.equal(bundled.find(i=>i[0]===name)[2],40);
});
test('saved menu gains muffins once, with original backup and historical orders preserved',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-berry-muffins-'));try{
  const old=[{c:'Hot Coffee',s:'beverages',i:[['Espresso','',80]]}],file=path.join(dir,'menu.json');fs.writeFileSync(file,JSON.stringify(old));fs.writeFileSync(path.join(dir,'orders.json'),'[]');
  const next=applyBerryMuffins(dir,old);assert.equal(next[0].c,'Muffins and Cupcakes');assert.equal(next[0].i.length,2);assert.deepEqual(next[1],old[0]);assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+VERSION)),old);assert.equal(fs.readFileSync(path.join(dir,'orders.json'),'utf8'),'[]');
  next[0].i[0][2]=50;fs.writeFileSync(file,JSON.stringify(next));assert.deepEqual(applyBerryMuffins(dir,JSON.parse(fs.readFileSync(file))),next);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
