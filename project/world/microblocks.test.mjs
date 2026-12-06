import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as geometry from './geometry.mjs';
import { guidedMicroblock, guidedMicroblockHitKey, isMicroPart, microblockAddition, microblockKey, microblockPattern,
  microblockPlacement, microblockRemoval, microblockRestoration } from './microblocks.mjs';
import { voxelIndex, writeVoxel } from './voxel-chisel.mjs';
import { physics } from '../server/physics.mjs';

const part = (slot, shape = 0, material = 2) => ({slot, shape, material});
const multipart = parts => ({key: microblockKey, parts});

test('the guided preview updates at half-eighth boundaries, matching the placement bounds',()=>{
  const pattern=[[0,0,0,2,2,2]];
  const held={slot:6,shape:1,material:3};
  const aim=x=>({x:8,y:0,z:10,hit:{x,y:1,z:10.4},offset:[0,1,0]});
  const bounds=x=>guidedMicroblock(aim(x),held,pattern,0).part.bounds;
  assert.equal(Math.floor(8.4*8),Math.floor(8.47*8));
  assert.notEqual(guidedMicroblockHitKey(aim(8.4)),guidedMicroblockHitKey(aim(8.47)));
  assert.deepEqual(bounds(8.4),[[2,0,2,4,2,4]]);
  assert.deepEqual(bounds(8.47),[[3,0,2,5,2,4]]);
  assert.equal(guidedMicroblockHitKey(aim(8.4375-1e-9)),guidedMicroblockHitKey(aim(8.4375+1e-9)));
  assert.deepEqual(bounds(8.4375-1e-9),bounds(8.4375+1e-9));
});
const origin = {x: .125, y: .25 - 1.62, z: -2};

test('hollow bars share one slot and target rays must reach the exact part', () => {
  const layout = multipart([part(2, 3), part(3)]);
  const boxes = geometry.shapeFor(layout);
  assert.equal(boxes.filter(box => box.partSlot === 2).length, 4);
  assert.equal(boxes.filter(box => box.partSlot === 3).length, 1);
  const body = physics({manifest:{}}, geometry, (x, y, z) => x === 0 && y === 0 && z === 0 ? layout : null);
  const first = {x:.125, y:.25, z:0};
  assert.deepEqual(body.targetAtHit(origin, 0, 0, 0, first)?.face, [0, 0, -1]);
  assert.equal(body.visiblePart(origin, 0, 0, 0, 2, first), true);
  assert.equal(body.visiblePart(origin, 0, 0, 0, 3, first), false);
  assert.equal(body.visiblePart(origin, 0, 0, 0, 3, {...first,z:.875}), false);
  assert.equal(body.visiblePart(origin, 0, 0, 0, 2), false);
  const openRay = {x:.5,y:.5,z:.875};
  const centeredEye = {x:.5,y:.5 - 1.62,z:-2};
  assert.equal(body.visiblePart(centeredEye, 0, 0, 0, 3, openRay), true);
});

test('overlapping parts keep their full shape and independent slot', () => {
  const original = [part(0)];
  const side = microblockAddition(original, part(2));
  assert.deepEqual(side.placed.bounds, [[0,0,0,8,8,1]]);
  assert.equal(side.boxes.find(box=>box.partSlot===0).y1,.125);
  assert.equal(microblockRestoration(original, part(2)), null, 'map repair avoids intersecting builds');
  const hollow = microblockAddition(original, part(0, 3));
  assert.equal(hollow.placed.slot, 29);
  assert.equal(hollow.placed.sourceSlot, 0);
  assert.equal(hollow.placed.bounds.length, 4);
  const post = microblockAddition(original, part(26));
  assert.deepEqual(post.placed.bounds, [[3,0,3,5,8,5]]);
  const withTop = microblockAddition(original, part(13));
  const withMiddle = microblockAddition(withTop.parts, part(27));
  assert.deepEqual(withMiddle.parts.map(item => item.slot), [0, 13, 27]);
  assert.deepEqual(microblockRemoval(withMiddle.parts, 13).parts.map(item => item.slot), [0, 27]);
  assert.equal(microblockRemoval([part(0), part(2)], 0), null, 'a touching legacy plate would grow');
  assert.equal(microblockRemoval([part(0), part(2)], 0, {mayReshape:slot => slot === 2}).reshaped, true);
  assert.deepEqual(original, [part(0)]);
  assert.equal(isMicroPart(part(29)), false);
  assert.equal(isMicroPart(part(27, 3)), false);
  assert.equal(isMicroPart(part(6, 13)), false);
  assert.equal(isMicroPart(part(0, 3, 200)), false);
});

test('preview chooses valid same-cell slots or the clicked neighboring cube', () => {
  const cell = multipart([part(0)]);
  const world = {cellAt: (x, y, z) => x === 0 && y === 0 && z === 0 ? cell : null};
  const target = {x:0,y:0,z:0,cell,partSlot:0,offset:[0,1,0],hit:{x:.5,y:.125,z:.5}};
  const within = microblockPlacement(world, target, part(0));
  assert.deepEqual([within.x, within.y, within.z, within.part.slot], [0, 0, 0, 0]);
  assert.deepEqual(within.against, {x:0,y:0,z:0,partSlot:0});
  assert.ok(within.boxes.every(box => box.partSlot === 29));
  const next = microblockPlacement(world, target, part(0), {adjacent: true});
  assert.deepEqual([next.x, next.y, next.z, next.part.slot], [0, 1, 0, 0]);
  assert.equal(microblockPlacement({...world, hasChunk:()=>false}, target, part(0)), null);
});

test('copied patterns stack and follow the hit without changing other pieces', () => {
  const held = part(0,0,5);
  held.pattern = microblockPattern(geometry.coverBoxes([held]));
  const bottom = part(0,0,2);
  const target = {x:0,y:0,z:0,partSlot:0,offset:[0,1,0],hit:{x:.4,y:.125,z:.6}};
  let cell = multipart([bottom]);
  const world = {cellAt: (x,y,z) => x === 0 && y === 0 && z === 0 ? cell : null};
  const second = microblockPlacement(world, {...target,cell}, held);
  assert.deepEqual(second.part, {slot:29, sourceSlot:0, shape:0, material:5,bounds:[[0,1,0,8,2,8]]});
  cell = multipart([bottom,second.part]);
  const third = microblockPlacement(world, {...target,cell,partSlot:29,hit:{...target.hit,y:.25}}, held);
  assert.deepEqual(third.part.bounds, [[0,2,0,8,3,8]]);
  assert.equal(third.part.slot,30);
  const packed = microblockAddition(cell.parts, third.part);
  assert.deepEqual(microblockRemoval(packed.parts, 29).parts,[bottom,third.part]);

  const peg = part(6,0,1);
  peg.pattern = microblockPattern(geometry.coverBoxes([peg]));
  const otherAim = microblockPlacement(world,{...target,cell,partSlot:29,hit:{x:.7,y:.25,z:.2}},peg);
  assert.deepEqual(otherAim.part.bounds, [[5,2,1,6,3,2]]);
  const sculpted = writeVoxel(null,voxelIndex(5,2,1),'legacy:20:0');
  assert.ok(microblockAddition(cell.parts, otherAim.part));
  assert.equal(microblockRestoration(cell.parts, otherAim.part, sculpted), null);
  assert.ok(microblockRestoration(cell.parts, otherAim.part, writeVoxel(null,voxelIndex(4,2,1),'legacy:89:0')));
});
