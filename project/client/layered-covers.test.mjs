import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {test} from 'node:test';
import {pick} from './movement.mjs';
import {physics} from '../server/physics.mjs';
import * as geometry from '../world/geometry.mjs';
import {layeredCoverVolume} from '../world/layered-covers.mjs';
import {voxelFaces,voxelIndex,writeVoxel} from '../world/voxel-chisel.mjs';

const host={x:0,y:1,z:0,key:'legacy:750:0'};
const boxBounds=box=>[box.x0,box.y0,box.z0,box.x1,box.y1,box.z1];
const part=(slot,material,layer,bounds)=>({slot,sourceSlot:6,shape:0,material,layer,bounds:[bounds]});
const oneEighth=[0,0,0,1,1,1];
const stone='legacy:1:0';
const water='legacy:9:0';
const voxel=(index,material,layer)=>({...writeVoxel(null,index,material),layers:[[layer,index]]});

function hitBoth(cell,x) {
  const cellAt=(xx,yy,zz)=>xx===0 && yy===1 && zz===0 ? cell : null;
  const player={x,y:1.0625,z:-1,eye:0};
  const selected=pick({cellAt},[x,player.y,player.z],[0,0,1],true);
  const validated=physics({manifest:{}},geometry,cellAt).targetAtHit(player,0,1,0,selected.hit,true);
  assert.ok(validated);
  assert.equal(validated.partSlot,selected.partSlot);
  assert.equal(validated.voxel,selected.voxel);
  return selected;
}

const visibleFaces=cell=>voxelFaces(cell.voxels,undefined,undefined,layeredCoverVolume(cell));

test('a later RedPower part wins at a coincident surface and removal reveals the earlier one',()=>{
  const earlier=part(6,1,90,oneEighth);
  const later=part(29,2,91,oneEighth);
  const cell={...host,parts:[later,earlier]};
  assert.equal(geometry.coverBoxes(cell.parts).length,2);
  assert.deepEqual(geometry.selectionFor(cell).map(box=>box.partSlot),[29]);
  assert.equal(hitBoth(cell,.0625).partSlot,29);
  assert.equal(visibleFaces(cell).length,6);
  assert.ok(visibleFaces(cell).every(({box})=>box.material===2));
  const revealed={...host,parts:[earlier]};
  assert.equal(hitBoth(revealed,.0625).partSlot,6);
  assert.ok(visibleFaces(revealed).every(({box})=>box.material===1));
});

test('a later Chisel eighth can cover the same region while an older solid still collides',()=>{
  const earlier=part(6,1,1,oneEighth);
  const cell={...host,parts:[earlier],voxels:voxel(0,water,2)};
  assert.equal(hitBoth(cell,.0625).voxel,0);
  assert.equal(visibleFaces(cell).length,6);
  assert.ok(visibleFaces(cell).every(({box})=>box.fluid==='water'));
  assert.deepEqual(geometry.collisionFor(cell).map(boxBounds),[[0,0,0,.125,.125,.125]]);
  const reversed={...cell,parts:[{...earlier,layer:3}]};
  assert.equal(hitBoth(reversed,.0625).partSlot,6);
  assert.ok(visibleFaces(reversed).every(({box})=>box.material===1));
});

test('touching part and voxel faces disappear and the exact edge selects by placement order',()=>{
  const neighbor=voxelIndex(1,0,0);
  const piece=part(6,1,2,oneEighth);
  const cell={...host,parts:[piece],voxels:voxel(neighbor,stone,3)};
  const faces=visibleFaces(cell);
  const sharedEdge=faces.filter(({box,face})=>face<2 && box.x0===.125 && box.x1===.125);
  assert.deepEqual(sharedEdge,[]);
  assert.equal(hitBoth(cell,.125).voxel,neighbor);
  const reversed={...cell,parts:[{...piece,layer:4}]};
  assert.equal(hitBoth(reversed,.125).partSlot,6);
});

test('overlapping cover selection preserves imported slot geometry and uses explicit placement for new parts',()=>{
  const imported={slot:3,shape:0,material:1};
  const placed=part(2,2,1,[3,3,7,4,4,8]);
  const cell={...host,parts:[imported,placed]};
  const raw=geometry.coverBoxes(cell.parts);
  assert.deepEqual(raw.map(boxBounds),[[0,0,.875,1,1,1],[.375,.375,.875,.5,.5,1]]);
  assert.deepEqual(geometry.collisionFor(cell).map(boxBounds),[[0,0,.875,1,1,1]]);
  assert.equal(geometry.selectionFor(cell).find(box=>box.partSlot===2).x0,.375);
});

test('contact between layered cells retains only the newer transparent face',()=>{
  const a={...host,parts:[part(6,7,4,[7,0,0,8,1,1])]};
  const b={...host,voxels:voxel(0,water,5)};
  const stateA=layeredCoverVolume(a), stateB=layeredCoverVolume(b);
  const facesA=voxelFaces(undefined,undefined,undefined,stateA,face=>face===1?stateB:undefined);
  const facesB=voxelFaces(b.voxels,undefined,undefined,stateB,face=>face===0?stateA:undefined);
  assert.equal(facesA.some(({face,box})=>face===1 && box.x1===1),false);
  assert.equal(facesB.some(({face,box})=>face===0 && box.x0===0),true);
});

test('a ray exiting a newer water eighth still selects the visible adjacent opaque face',()=>{
  const support=part(6,1,1,[1,0,0,2,1,1]);
  const cell={...host,parts:[support],voxels:voxel(0,water,2)};
  const cellAt=(x,y,z)=>x===0 && y===1 && z===0 ? cell : null;
  const origin=[.0625,1.0625,.0625];
  const selected=pick({cellAt},origin,[1,0,0],true);
  const position={x:origin[0],y:origin[1],z:origin[2],eye:0};
  const validated=physics({manifest:{}},geometry,cellAt).targetAtHit(position,0,1,0,selected.hit,true);
  assert.equal(selected.partSlot,6);
  assert.equal(validated?.partSlot,6);
  const boundary=visibleFaces(cell).filter(({box,face})=>face<2 && box.x0===.125 && box.x1===.125);
  assert.equal(boundary.length,1);
  assert.equal(boundary[0].box.partSlot,6);
});

test('the chunk worker emits one surface at an overlap and omits shared solid faces',async()=>{
  const root=new URL('../',import.meta.url);
  const hook=registerHooks({resolve(specifier,context,next) {
    return next(specifier.startsWith('/world/') ? new URL('.'+specifier,root).href : specifier,context);
  }});
  const original=globalThis.self;
  let result;
  globalThis.self={postMessage:value=>{result=value;}};
  try {
    await import('./mesh-worker.mjs');
    const palette=['air',host.key,'voxel:chisel'];
    self.onmessage({data:{type:'init',palette,compositions:{}}});
    const offset=343;
    function countFaces(microblocks,sculpted) {
      const indices=new Uint16Array(18**3);
      for (const [at] of sculpted) indices[at]=2;
      for (const [at] of microblocks) indices[at]=1;
      self.onmessage({data:{type:'precise',indices,light:new Uint8Array(18**3).fill(240),objects:[],microblocks,sculpted}});
      assert.equal(result.error,undefined);
      return result.layers.opaque.indices.length/6;
    }
    const older=part(6,1,1,oneEighth), newer=part(29,2,2,oneEighth);
    assert.equal(countFaces([[offset,[older,newer]]],[]),6);
    const side=part(6,1,1,[7,0,0,8,1,1]);
    assert.equal(countFaces([[offset,[side]]],[[offset+1,voxel(0,stone,3)]]),10);
  } finally {
    hook.deregister();
    globalThis.self=original;
  }
});
