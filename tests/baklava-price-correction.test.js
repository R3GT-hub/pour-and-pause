const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {applyBaklavaPriceCorrection,BAKLAVA_CORRECTION_VERSION,VERSION}=require('../menu-revision-2026-12-22');
test('baklava correction updates an already-migrated saved menu without reapplying other price changes',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-baklava-correct-'));
 try{
  const old=[{c:'Baklava',s:'bakery',i:[['Turkish Pistachio Baklava','1 piece / Pistachio filling.',230,'tag','bun',1,''],['Custom Baklava','500 g',179,'','bun',0,'']]}],file=path.join(dir,'menu.json');
  fs.writeFileSync(file,JSON.stringify(old));fs.writeFileSync(path.join(dir,VERSION+'.applied'),VERSION);fs.writeFileSync(path.join(dir,'baklava-price-1230-2026-12-22.applied'),'baklava-price-1230-2026-12-22');const history='[{"total":230}]';fs.writeFileSync(path.join(dir,'orders.json'),history);
  const next=applyBaklavaPriceCorrection(dir,old);assert.equal(next[0].i[0][2],1230);assert.equal(next[0].i[0][1],'500 g / Pistachio filling.');assert.equal(next[0].i[0][5],1);assert.deepEqual(next[0].i[1],old[0].i[1]);assert.equal(old[0].i[0][2],230);
  assert.deepEqual(JSON.parse(fs.readFileSync(file+'.before-'+BAKLAVA_CORRECTION_VERSION)),old);assert.equal(fs.readFileSync(path.join(dir,'orders.json'),'utf8'),history);
  next[0].i[0][2]=1250;fs.writeFileSync(file,JSON.stringify(next));assert.deepEqual(applyBaklavaPriceCorrection(dir,next),next);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('baklava correction does not restore a removed product',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bnb-baklava-absent-'));try{const menu=[{c:'Custom',s:'bakery',i:[['Custom product','',80]]}];assert.deepEqual(applyBaklavaPriceCorrection(dir,menu),menu)}finally{fs.rmSync(dir,{recursive:true,force:true})}
});
