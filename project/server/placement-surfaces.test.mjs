import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as geometry from '../world/geometry.mjs';
import {createGame} from './game.mjs';
import {openStore} from './store.mjs';

const stone='legacy:1:0', flower='legacy:37:0', gate='legacy:107:0', door='legacy:64:0';
const unsupportedMaterials=['legacy:51:0','legacy:9:0','legacy:11:0',flower];
const fixture=new Map([
  ['10,1,8',flower],
  ['8,1,12','legacy:44:0'],
  ['11,1,10',stone],
  ['11,2,10',stone],
  ['10,2,10',stone],
  ['12,0,9','legacy:20:0'],
  ['6,2,10','legacy:31:1'],
]);
const normalSurface={x:8,y:0,z:10}, noSurface={x:10,y:1,z:8};

function sandbox(t) {
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const base={
    hash:'placement-test',
    catalog:new Set([stone,flower,gate,door,...unsupportedMaterials]),
    manifest:{spawn:[8.5,1,8.5],bounds:{minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15}},
    inBounds:(x,y,z)=>[x,y,z].every(value=>value>=0&&value<=15),
    getCell:(x,y,z)=>({key:fixture.get(`${x},${y},${z}`) ?? (y===0?stone:'air'),object:null}),
  };
  const game=createGame(base,store,geometry,{allowRemoval:true,modules:[],creativeBlocks:base.catalog});
  const player=store.createPlayer().id;
  game.session(player);
  return (input)=>game.action(player,input);
}

test('new fire, water, lava and flowers require a solid floor but allow ordinary placement on one',async t=>{
  for(const [i,cell] of unsupportedMaterials.entries()) await t.test(cell,t=>{
    const action=sandbox(t);
    const attempt=(against,target,expectedRevision=0)=>action({type:'place',x:against.x,y:against.y+1,z:against.z,
      against,expectedRevision,cell,requestId:`surface-${i}-${target}`});
    const noFloor=attempt(noSurface,'unsupported');
    assert.equal(noFloor.status,409,JSON.stringify(noFloor.output));
    assert.equal(noFloor.output.error,'missing_support');
    const placed=attempt(normalSurface,'supported');
    assert.equal(placed.status,200,JSON.stringify(placed.output));
    assert.equal(placed.output.changes[0].cell,cell);
  });
});

test('partial blocks still accept explicitly targeted waterlogging and lavalogging',async t=>{
  for(const [i,cell] of ['legacy:9:0','legacy:11:0'].entries()) await t.test(cell,t=>{
    const action=sandbox(t);
    const result=action({type:'place_liquid',x:8,y:1,z:12,cell,creative:true,
      hit:{x:8.5,y:1.5,z:12.5},requestId:`pour-slab-${i}`,expectedRevision:0});
    assert.equal(result.status,200,JSON.stringify(result.output));
    assert.equal(result.output.changes[0].cell,'legacy:44:0');
    assert.equal(result.output.changes[0].fluid,i?'lava':'water');
  });
});

test('gate placement follows each cardinal facing and fence corners leave the diagonal open',async t=>{
  const directions=[[0,2],[Math.PI/2,1],[Math.PI,0],[-Math.PI/2,3]];
  for(const [yaw,expected] of directions) await t.test(`gate:${expected}`,t=>{
    const action=sandbox(t);
    const result=action({type:'place',x:8,y:1,z:10,against:normalSurface,expectedRevision:0,cell:gate,
      yaw,requestId:`oriented-gate-${expected}`});
    assert.equal(result.status,200,JSON.stringify(result.output));
    assert.equal(result.output.changes[0].cell,`legacy:107:${expected}`);
    assert.equal(geometry.collisionFor(`legacy:107:${expected|4}`).length,0);
  });
  const fence='legacy:85:0';
  const corners=geometry.collisionFor(fence,(dx,dy,dz)=>!dy&&(dx===1||dz===1)?fence:'air');
  assert.equal(corners.length,2);
  assert.ok(corners.every(box=>box.y1===1.5));
  const contains=(x,z)=>corners.some(box=>x>=box.x0&&x<=box.x1&&z>=box.z0&&z<=box.z1);
  assert.ok(contains(.5,.9)&&contains(.9,.5));
  assert.equal(contains(.9,.9),false);
});

test('adjacent doors face the player with their hinges on opposing outer edges',t=>{
  const action=sandbox(t);
  const place=x=>action({type:'place',x,y:1,z:10,against:{x,y:0,z:10},expectedRevision:0,cell:door,yaw:0,
    requestId:`adjacent-door-${x}`});
  for (const [x,hinge] of [[7,0],[8,1]]) {
    const result=place(x);
    assert.equal(result.status,200,JSON.stringify(result.output));
    const [lower,upper]=result.output.changes.map(cell=>cell.cell);
    assert.deepEqual([lower,upper],['legacy:64:3',`legacy:64:${8|hinge}`]);
    const [leaf]=geometry.collisionFor('legacy:64:7',()=>upper);
    assert.equal(hinge?leaf.x1:leaf.x0,hinge?1:0);
  }
});

test('doors require floor placement and adequate room and adopt the four native facings',async t=>{
  for (const [yaw,meta] of [[0,3],[Math.PI/2,2],[Math.PI,1],[-Math.PI/2,0]]) {
    await t.test(`orientation ${meta}`,t=>{
      const action=sandbox(t);
      const result=action({type:'place',x:8,y:1,z:10,against:normalSurface,expectedRevision:0,cell:door,yaw,
        requestId:`door-facing-${meta}`});
      assert.equal(result.status,200,JSON.stringify(result.output));
      assert.equal(result.output.changes[0].cell,`legacy:64:${meta}`);
    });
  }
  const action=sandbox(t);
  const place=(x,y,z,against,requestId)=>action({type:'place',x,y,z,against,expectedRevision:0,cell:door,yaw:0,requestId,
    hit:against.y<y?{x:x+.5,y:y===2?1.5:y,z:z+.5}:{x:against.x,y:y+.5,z:z+.5}});
  assert.equal(place(8,2,12,{x:8,y:1,z:12},'door-bottom-slab').output.error,'missing_support');
  assert.equal(place(12,1,9,{x:12,y:0,z:9},'door-glass-floor').output.error,'missing_support');
  assert.equal(place(10,1,10,{x:10,y:0,z:10},'door-no-headroom').output.error,'occupied');
  assert.equal(place(10,1,10,{x:11,y:1,z:10},'door-side-mount').output.error,'invalid_mount_face');
  const clearance=place(6,1,10,{x:6,y:0,z:10},'door-soft-headroom');
  assert.equal(clearance.status,200,JSON.stringify(clearance.output));
  assert.deepEqual(clearance.output.changes.map(change=>change.cell),['legacy:64:3','legacy:64:8']);
});

test('placing toward a solid jamb puts the door hinge against it',t=>{
  const action=sandbox(t);
  const result=action({type:'place',x:11,y:1,z:9,against:{x:11,y:0,z:9},expectedRevision:0,cell:door,
    yaw:Math.PI/2,hit:{x:11.5,y:1,z:9.5},requestId:'door-solid-jamb'});
  assert.equal(result.status,200,JSON.stringify(result.output));
  assert.deepEqual(result.output.changes.map(cell=>cell.cell),['legacy:64:2','legacy:64:8']);
  const [leaf]=geometry.collisionFor('legacy:64:6',()=>result.output.changes[1].cell);
  assert.equal(leaf.z1,1);
});
