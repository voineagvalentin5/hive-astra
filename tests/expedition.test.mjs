import assert from 'node:assert/strict';
import M from '../magnetosphere-model.js';
import fs from 'node:fs';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const markup=read('index.html'),adapter=read('expedition.js');
for(const [,id] of adapter.matchAll(/\bid\('([\w-]+)'\)/g))assert.ok((markup+adapter).includes('id="'+id+'"'),id);
for(const n of [1,5,25])for(const bz of [-16,0,16]){
 let last=Infinity;
 for(let v=250;v<=900;v+=10){
  const {r0,alpha}=M.shue(n,v,bz);
  assert.ok(r0>0&&r0<last);
  assert.equal(M.rShue(r0,alpha,0),r0);
  last=r0;
 }
}
for(const [,id] of adapter.matchAll(/lesson\('([a-z-]+)'\)/g))assert.ok(read('lessons.js').includes("id:'"+id+"'"));
for(const [,id] of adapter.matchAll(/mission\('([a-z0-9]+)'\)/g))assert.ok(read('observatory.js').includes("id:'"+id+"'"));
console.log('PASS journal anchors, lesson/mission IDs and 594 pressure-model states');
