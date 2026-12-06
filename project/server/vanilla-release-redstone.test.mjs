import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as geometry from '../world/geometry.mjs';
import {blockKey,blockState} from '../world/block-interactions.mjs';
import {railFor} from '../world/rails.mjs';
import {cellAddress} from './base.mjs';
import {createGame} from './game.mjs';
import {registerMechanics} from './mechanics.mjs';
import {openStore} from './store.mjs';

const stone='legacy:1:0';
const bounds={minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15};
function fixture(t, rows, {spawn=[4.5,1,4.5]}={}) {
  const cells=new Map();
  const put=([x,y,z,id,meta=0,object=null])=>cells.set(cellAddress(x,y,z),{key:blockKey(id,meta),object});
  rows.forEach(put);
  const catalog=new Set([stone,...[55,123,146,147,148,149,151,152,157].map(id=>blockKey(id,0))]);
  const base={manifest:{bounds,spawn,compositions:{}},hash:'vanilla-release-power',catalog,
    inBounds:(x,y,z)=>[x,y,z].every(axis=>axis>=0&&axis<16),
    getCell:(x,y,z)=>cells.get(cellAddress(x,y,z))??{key:y===0?stone:'air',object:null}};
  const store=openStore(':memory:');
  t.after(()=>store.close());
  let now=0, daylight={tick:6000,weather:'clear'}, entities=[];
  const start=()=>createGame(base,store,geometry,{allowRemoval:true,clock:()=>now,daylight:()=>daylight,
    creativeBlocks:new Set([stone]),npcPlateEntities:()=>entities,
    modules:registerMechanics(base,store,geometry).filter(module=>module.id!=='diagnostic')});
  let game=start(),sequence=0;
  function addPlayer() {
    const {id}=store.createPlayer();
    game.session(id);
    const action=(type,[x,y,z],input={})=>game.action(id,{type,x,y,z,requestId:`release-signal-${++sequence}`,
      expectedRevision:store.getEdit(x,y,z)?.revision??0,...input});
    const place=([x,y,z],key)=>action('place',[x,y,z],{cell:key,yaw:0,against:{x,y:y-1,z},hit:{x:x+.5,y,z:z+.5}});
    return {id,action,place,teleport:position=>game.teleport(id,position)};
  }
  const read=(...point)=>store.getEdit(...point)??base.getCell(...point);
  return {read,put,addPlayer,restart(){game=start();},game:()=>game,
    after(ms){now+=ms;game.advanceDroppedItems();return game.advance();},
    setDaylight(value){daylight=value;},setEntities(value){entities=value;}};
}

function ok(result) {
  assert.equal(result.status,200,JSON.stringify(result.output));
  return result.output;
}

test('a redstone block powers dust and matching activator rails without accelerating minecarts',t=>{
  const source=[5,1,5], first=[6,1,5], second=[6,1,6], poweredTrack=[6,1,7], wire=[4,1,5], lamp=[3,1,5];
  const {read,addPlayer,after}=fixture(t,[[...first,157],[...second,157],[...poweredTrack,27],[...wire,55],[...lamp,123]],
    {spawn:[5.5,1,3.5]});
  const user=addPlayer();
  ok(user.place(source,blockKey(152,0)));
  assert.deepEqual(blockState(read(...wire)),[55,15]);
  assert.deepEqual(blockState(read(...lamp)),[124,0]);
  for (const point of [first,second]) {
    assert.equal(railFor(read(...point)).active,true);
    assert.equal(railFor(read(...point)).powered,false);
  }
  assert.equal(railFor(read(...poweredTrack)).powered,false);
  ok(user.action('remove',source));
  after(200);
  assert.deepEqual(blockState(read(...wire)),[55,0]);
  assert.deepEqual(blockState(read(...lamp)),[123,0]);
  assert.equal(railFor(read(...first)).active,false);
  assert.equal(railFor(read(...second)).active,false);
});

test('weighted plates count entities and propagate their analog thresholds to dust',t=>{
  const light=[6,1,6], heavy=[9,1,6], lightDust=[6,1,7], lightFar=[6,1,8], heavyDust=[9,1,7];
  const {read,addPlayer,setEntities,after}=fixture(t,[[...light,147],[...heavy,148],[...lightDust,55],[...lightFar,55],[...heavyDust,55]]);
  const user=addPlayer();
  user.teleport({x:6.5,y:1,z:6.5});
  const group=(x,count)=>Array.from({length:count},()=>({x,y:1,z:6.5,body:{halfWidth:.1,height:.2}}));
  setEntities([...group(6.5,4),...group(9.5,11)]);
  after(1);
  assert.deepEqual(blockState(read(...light)),[147,5]);
  assert.deepEqual(blockState(read(...lightDust)),[55,5]);
  assert.deepEqual(blockState(read(...lightFar)),[55,4]);
  assert.deepEqual(blockState(read(...heavy)),[148,2]);
  assert.deepEqual(blockState(read(...heavyDust)),[55,2]);
  setEntities([...group(6.5,20),...group(9.5,151)]);
  after(500);
  assert.deepEqual(blockState(read(...light)),[147,15]);
  assert.deepEqual(blockState(read(...heavy)),[148,15]);
  setEntities([]);
  user.teleport({x:4.5,y:1,z:4.5});
  after(500);
  assert.deepEqual(blockState(read(...light)),[147,0]);
  assert.deepEqual(blockState(read(...heavy)),[148,0]);
  assert.deepEqual(blockState(read(...heavyDust)),[55,0]);
});

test('one dropped 64-item stack sends power one on a light plate',t=>{
  const plate=[6,1,6], wire=[6,1,5], lamp=[6,1,4];
  const {read,addPlayer,after,game}=fixture(t,[[...plate,147],[...wire,55],[...lamp,123]],{spawn:[6.5,1,7.8]});
  const user=addPlayer();
  ok(user.action('inventory_give',plate,{slot:9,key:stone,count:64}));
  ok(user.action('drop_item',plate,{slot:9,yaw:0,all:true}));
  for (let tick=0;tick<36;tick++) after(40);
  const [item]=game().droppedItemSnapshot(user.id);
  assert.equal(item.item.count,64);
  assert.deepEqual(blockState(read(...plate)),[147,1],JSON.stringify(item.position));
  assert.deepEqual(blockState(read(...wire)),[55,1]);
  assert.deepEqual(blockState(read(...lamp)),[124,0]);
});

test('a daylight detector adjusts its real downstream power by time, roof and precipitation',t=>{
  const source=[6,1,6], wire=[6,1,7], lamp=[6,1,8];
  const {read,put,addPlayer,after,setDaylight}=fixture(t,[[...wire,55],[...lamp,123]],{spawn:[6.5,1,4.5]});
  const user=addPlayer();
  ok(user.place(source,blockKey(151,0)));
  assert.deepEqual(blockState(read(...source)),[151,15]);
  assert.deepEqual(blockState(read(...wire)),[55,15]);
  assert.deepEqual(blockState(read(...lamp)),[124,0]);
  setDaylight({tick:6000,weather:'rain'});
  after(1000);
  assert.deepEqual(blockState(read(...wire)),[55,12]);
  setDaylight({tick:18000,weather:'clear'});
  after(1000);after(200);
  assert.deepEqual(blockState(read(...source)),[151,0]);
  assert.deepEqual(blockState(read(...wire)),[55,0]);
  assert.deepEqual(blockState(read(...lamp)),[123,0]);
  setDaylight({tick:6000,weather:'clear'});
  put([6,3,6,1]);
  after(1000);
  assert.deepEqual(blockState(read(...source)),[151,0]);
  put([6,3,6,20]);
  after(1000);
  assert.deepEqual(blockState(read(...source)),[151,15]);
});

test('container transfers schedule comparator strength, and side input distinguishes compare and subtract',t=>{
  const chest=[6,1,6], cmp=[6,1,5], side=[7,1,5], wire=[6,1,4], lamp=[6,1,3];
  const {read,addPlayer,after}=fixture(t,[[...chest,54,3],[...cmp,149],[...side,147,1],[...wire,55],[...lamp,123]],
    {spawn:[4.5,1,6.5]});
  const user=addPlayer();
  ok(user.action('inventory_give',chest,{slot:0,key:stone,count:64}));
  const opened=ok(user.action('container_open',chest)).container;
  ok(user.action('container_move',chest,{version:opened.version,from:{side:'inventory',slot:0},to:{side:'storage',slot:0}}));
  assert.deepEqual(blockState(read(...wire)),[55,0]);
  after(100);
  assert.equal(read(...cmp).object?.data?.OutputSignal,1);
  assert.deepEqual(blockState(read(...wire)),[55,1]);
  assert.deepEqual(blockState(read(...lamp)),[124,0]);
  ok(user.action('interact',cmp));
  assert.deepEqual(blockState(read(...cmp)),[149,4]);
  assert.deepEqual(blockState(read(...wire)),[55,0]);
  after(200);
  assert.deepEqual(blockState(read(...lamp)),[123,0]);
  ok(user.action('interact',cmp));
  assert.deepEqual(blockState(read(...cmp)),[149,8]);
  assert.deepEqual(blockState(read(...wire)),[55,1]);
});

test('each viewer powers both halves of a trapped chest and disconnects or restart clear the signal',t=>{
  const a=[6,1,6], b=[6,1,7], wire=[7,1,6], lamp=[8,1,6];
  const {read,addPlayer,after,game,restart}=fixture(t,[[...a,146,5],[...b,146,5],[...wire,55],[...lamp,123]],
    {spawn:[4.5,1,6.5]});
  const first=addPlayer(), second=addPlayer();
  second.teleport({x:4.5,y:1,z:7.5});
  ok(first.action('container_open',a));
  assert.deepEqual(blockState(read(...wire)),[55,1]);
  assert.deepEqual(blockState(read(...lamp)),[124,0]);
  ok(second.action('container_open',b));
  assert.deepEqual(blockState(read(...wire)),[55,2]);
  assert.equal(read(...a).object.data.TrappedPower,2);
  assert.equal(read(...b).object.data.TrappedPower,2);
  ok(first.action('container_close',a));
  assert.equal(read(...b).object.data.open,true);
  assert.deepEqual(blockState(read(...wire)),[55,1]);
  game().releaseTrappedViewer(second.id);
  after(1);after(200);
  assert.equal(read(...a).object.data.open,false);
  assert.deepEqual(blockState(read(...wire)),[55,0]);
  assert.deepEqual(blockState(read(...lamp)),[123,0]);
  ok(first.action('container_open',a));
  restart();
  after(1);after(200);
  assert.equal(read(...b).object.data.TrappedPower,0);
  assert.deepEqual(blockState(read(...wire)),[55,0]);
});
