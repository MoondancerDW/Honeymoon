import assert from 'node:assert/strict';
import {test} from 'node:test';
import {releaseBlock} from '../world/vanilla-release.mjs';
import {shapeFor} from '../world/geometry.mjs';
import {seedPlant} from '../world/seed-plants.mjs';
import {harvestRule} from '../world/survival-tools.mjs';
import {isPlantTickCell,knownPlantSupport,markLeavesForDecay,planBoneMeal,planPlantTick} from './plant-ticks.mjs';

const origin={x:0,y:8,z:0};
const key=({x,y,z})=>[x,y,z].join(',');
const block=(id,meta=0)=>`legacy:${id}:${meta}`;
function field(entries,properties={}) {
  const values=new Map(entries);
  const read=(x,y,z)=>({x,y,z,cell:values.get(`${x},${y},${z}`)??null});
  const options={read,random:()=>0,...properties};
  const apply=changes=>{for (const edit of changes) values.set(key(edit),edit.cell);return changes;};
  return {values,read,options,apply,step:()=>apply(planPlantTick(origin,options)),
    feed:()=>apply(planBoneMeal(origin,options))};
}

test('farmland hydrates diagonally, dries one stage at a time, and keeps planted ripe crops',()=>{
  const crops=field([['0,8,0',block(60)],['4,9,4',block(9)]]);
  assert.equal(crops.step()[0].cell,block(60,7));
  crops.values.set('4,9,4',block(4095));
  assert.equal(crops.step()[0].cell,block(60,6));
  crops.values.set('0,8,0',block(60));
  crops.values.set('0,9,0',block(59,7));
  assert.deepEqual(crops.step(),[]);
  crops.values.delete('0,9,0');
  assert.equal(crops.step()[0].cell,block(3));
  assert.equal(field([['0,8,0',block(60)]],{rain:()=>true}).step()[0].cell,block(60,7));
});

test('light and hydrated soil affect random crops, while fertilizer advances a single stage in darkness',()=>{
  const wheat=block(59,1);
  const ready=field([['0,8,0',wheat],['0,7,0',block(60,7)]],{random:()=>.1});
  assert.equal(ready.step()[0].cell,block(59,2));
  const dry=field([['0,8,0',wheat],['0,7,0',block(60)]],{random:()=>.1});
  assert.deepEqual(dry.step(),[]);
  const dark=field([['0,8,0',wheat],['0,7,0',block(60,7)]],{light:()=>0});
  assert.deepEqual(dark.step(),[]);
  assert.equal(dark.feed()[0].cell,block(59,2));
  assert.notEqual(shapeFor(wheat)[0].faces[0],shapeFor(block(59,2))[0].faces[0]);
});

test('a ripe stem creates adjacent fruit only on compatible ground and fertilizer cannot force fruit',()=>{
  const crops=field([['0,8,0',block(104,7)],['0,7,0',block(60,7)],['1,7,0',block(3)]]);
  assert.deepEqual(crops.feed(),[]);
  const [pumpkin]=crops.step();
  assert.deepEqual([pumpkin.x,pumpkin.y,pumpkin.z,pumpkin.cell],[1,8,0,block(86)]);
  assert.deepEqual(crops.step(),[]);
});

test('all vanilla saplings go through the stage flag and dark oak waits for its square',()=>{
  for (const [id,meta] of [[6,0],[6,1],[6,2],[6,3],[6,4],[releaseBlock.sapling,0]]) {
    const tree=field([[key(origin),block(id,meta)],['0,7,0',block(3)]]);
    assert.equal(tree.feed()[0].cell,block(id,meta|8));
    const grown=tree.feed();
    assert.ok(grown.length>6);
    assert.ok(grown.some(edit=>key(edit)===key(origin) && edit.cell!==block(id,meta|8)));
  }
  const dark=field([['0,8,0',block(releaseBlock.sapling,9)],['0,7,0',block(3)]]);
  assert.deepEqual(dark.feed(),[]);
  for (const [x,z] of [[1,0],[0,1],[1,1]]) {
    dark.values.set(`${x},8,${z}`,block(releaseBlock.sapling,1));
    dark.values.set(`${x},7,${z}`,block(3));
  }
  assert.equal(dark.feed().filter(({y,cell})=>y===8&&cell===block(releaseBlock.log,1)).length,4);
});

test('trees preserve obstructing edits and a ready imported mod sapling yields its own fruit',()=>{
  const blocked=field([['0,8,0',block(6,8)],['0,7,0',block(3)],['0,9,0','voxel:hidden']]);
  assert.deepEqual(blocked.feed(),[]);
  const orchard=field([['0,8,0',block(3954)],['0,7,0',block(2)]]);
  assert.equal(orchard.feed()[0].cell,block(3954,8));
  assert.ok(orchard.feed().some(edit=>edit.cell===block(3953)));
  const twilight=field([['0,8,0',block(2175,9)],['0,7,0',block(3)]]);
  assert.equal(twilight.feed()[0].cell,block(2175,25));
  assert.ok(twilight.feed().some(edit=>edit.cell===block(2164,3)));
});

test('cocoa, cactus, cane, flax, HarvestCraft crops, and fruit use their own growth stages',()=>{
  const cocoa=field([['0,8,0',block(127,1)],['-1,8,0',block(17,3)]]);
  assert.equal(cocoa.feed()[0].cell,block(127,5));
  assert.equal(cocoa.feed()[0].cell,block(127,9));
  assert.deepEqual(cocoa.feed(),[]);
  const cane=field([['0,8,0',block(83,15)],['0,7,0',block(3)],['1,7,0',block(9)]]);
  assert.ok(cane.step().some(edit=>edit.y===9&&edit.cell===block(83)));
  assert.equal(knownPlantSupport(cane.read(0,9,0),0,9,0,cane.read),true);
  const cactus=field([['0,8,0',block(81)],['0,7,0',block(12)]]);
  assert.ok(cactus.feed().some(edit=>edit.y===9&&edit.cell===block(81)));
  for (const [id,next,beneath] of [[246,1,60],[115,1,88],[4020,4,60],[3953,4,0]]) {
    const patch=field([['0,8,0',block(id)],['0,7,0',block(beneath)],['0,9,0',block(18)]]);
    assert.equal(patch.feed()[0].cell,block(id,next));
    assert.equal(isPlantTickCell(block(id)),true);
  }
  assert.deepEqual(seedPlant('creative:15457:0'),{cell:block(4020),soil:60});
});

test('leaf decay follows paths to logs and preserves physically placed leaves',()=>{
  const leaves=field([['0,8,0',block(18)],['1,8,0',block(18,4)],['-1,8,0',block(18,1)],['-2,8,0',block(17)]]);
  const marked=leaves.apply(markLeavesForDecay(origin,leaves.options));
  assert.equal(marked.length,2);
  assert.equal(leaves.read(1,8,0).cell,block(18,4));
  assert.equal(leaves.step()[0].cell,block(18));
  leaves.values.delete('-2,8,0');
  leaves.apply(markLeavesForDecay(origin,leaves.options));
  assert.equal(leaves.step()[0].cell,null);
});

test('early wheat and Pam crops drop plantable seeds while ripe plants yield their produce',()=>{
  assert.equal(harvestRule(block(59,0)).drops[0].key,'creative:295:0');
  assert.ok(harvestRule(block(59,7)).drops.some(drop=>drop.key==='creative:296:0'));
  assert.equal(harvestRule(block(4020,0)).drops[0].key,'creative:15457:0');
  assert.ok(harvestRule(block(4020,7)).drops.some(drop=>drop.key==='creative:15456:0'));
});
