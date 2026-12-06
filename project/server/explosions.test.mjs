import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTntSimulation,explosionDamage,isTnt} from './explosions.mjs';

function fixture(entries,canWrite=()=>true) {
  const values=new Map(entries);
  const read=(x,y,z)=>({cell:values.get([x,y,z].join(','))??null});
  const apply=({cells})=>{
    for (const {x,y,z,cell} of cells) values.set([x,y,z].join(','),cell);
  };
  return {read,apply,simulation:createTntSimulation({read,canWrite,random:()=>.1})};
}

test('primed TNT waits four seconds, chains nearby TNT, and leaves guarded cells intact',()=>{
  const {read,apply,simulation}=fixture([
    ['0,5,0','legacy:46:0'],['1,5,0','legacy:46:0'],['-1,5,0','legacy:5:0'],
    ['0,5,1','legacy:5:0'],['0,5,-1','legacy:49:0'],['0,4,0','legacy:9:0'],
  ],(_x,_y,z)=>z!==1);
  assert.equal(isTnt(read(0,5,0)),true);
  const ignition=simulation.prime([0,5,0],'builder',1000);
  assert.equal(ignition.pending.at,5000);
  assert.equal(ignition.effects[0].duration,4000);
  apply(ignition);
  assert.equal(read(0,5,0).cell,null);
  assert.equal(simulation.explode(ignition.pending,4999),undefined);
  const blast=simulation.explode(JSON.parse(JSON.stringify(ignition.pending)),5000);
  assert.equal(blast.chained.length,1);
  assert.ok(blast.chained[0].at>=5500 && blast.chained[0].at<=6450);
  assert.equal(blast.chained[0].owner,'builder');
  apply(blast);
  assert.equal(read(1,5,0).cell,null);
  assert.equal(read(-1,5,0).cell,null);
  assert.equal(read(0,5,1).cell,'legacy:5:0');
  assert.equal(read(0,5,-1).cell,'legacy:49:0');
  assert.equal(read(0,4,0).cell,'legacy:9:0');
  assert.equal(blast.drops.some(drop=>drop.position.join(',')==='-1,5,0'),true);
});

test('protected TNT cannot prime and exposure gates damage outside the blast',()=>{
  const {simulation}=fixture([['0,5,0','legacy:46:0']],()=>false);
  assert.equal(simulation.prime([0,5,0],'builder',1000),undefined);
  const blast={position:[0,5,0],radius:8};
  assert.equal(explosionDamage(blast,{x:8,y:5,z:0}),0);
  assert.equal(explosionDamage(blast,{x:0,y:5,z:0},0),0);
  assert.ok(explosionDamage(blast,{x:0,y:5,z:0},1)>explosionDamage(blast,{x:0,y:5,z:0},.5));
});
