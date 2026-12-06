import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame} from './game.mjs';
import {openStore} from './store.mjs';
import {createSurvival} from './survival.mjs';
import * as geometry from '../world/geometry.mjs';
import {creativeMicroblock} from '../world/creative-items.mjs';
import {stackRevision} from '../world/item-text.mjs';
import {decorationContents} from '../world/decorative-blocks.mjs';
import {releaseBlock} from '../world/vanilla-release.mjs';

const releasePlantKeys=[`legacy:${releaseBlock.flower}:4`,`legacy:${releaseBlock.sapling}:0`,
  `legacy:${releaseBlock.sapling}:1`];
const tallPlant=`legacy:${releaseBlock.tallPlant}:0`;

function fixture(t) {
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const survival=createSurvival(store,'creative');
  const {id}=store.createPlayer();
  const cells=new Map([['4,1,4','legacy:58:0'],['5,1,4','legacy:2168:0']]);
  const catalog=new Set(['legacy:1:0','legacy:58:0','legacy:2168:0','legacy:54:0','legacy:37:0','legacy:5:0',
    ...releasePlantKeys,tallPlant]);
  const base={hash:'world-use',catalog,manifest:{spawn:[4.5,1,7.5],bounds:{minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15}},
    inBounds:(...point)=>point.every(n=>n>=0&&n<=15),
    getCell(x,y,z) {return {key:cells.get([x,y,z].join(','))??(y===0?'legacy:1:0':'air'),object:null};}};
  const creativeItems=new Map([['creative:354:0',{id:354,damage:0,blockKey:'legacy:92:0'}],
    ['creative:390:0',{id:390,damage:0,blockKey:'legacy:140:0'}],['creative:357:0',{id:357,damage:0}]]);
  const slab={kind:'microblock',blockKey:'legacy:750:0',coverData:262658};
  creativeItems.set('creative:750:4354',{...slab,part:creativeMicroblock(slab)});
  const game=createGame(base,store,geometry,{allowRemoval:true,modules:[],creativeBlocks:catalog,creativeItems,survival});
  game.session(id);
  let sequence=0;
  const call=body=>game.action(id,{requestId:`objects-${++sequence}`,expectedRevision:0,...body});
  const action=body=>{
    const result=call(body);
    assert.equal(result.status,200,JSON.stringify(result.output));
    return result.output;
  };
  const give=(key,count=1)=>action({type:'inventory_give',key,count,slot:0});
  return {game,survival,id,call,action,give,store};
}

test('placing a pot item and planting a flower writes one ground-level block and spends the flower',t=>{
  const {action,give,survival,id,store}=fixture(t);
  give('creative:390:0');
  const position={x:3,y:1,z:5};
  const placed=action({type:'place',...position,creativeItem:'creative:390:0',cell:'legacy:140:0',yaw:0,
    against:{...position,y:0}}).changes[0];
  give('legacy:37:0',2);
  survival.setMode(id,'game');
  const planted=action({type:'interact',...position,expectedRevision:placed.revision});
  assert.equal(planted.changes.length,1);
  assert.equal(planted.changes[0].y,position.y);
  assert.equal(planted.changes[0].cell,'legacy:140:2');
  assert.equal(planted.inventory.slots[0].count,1);
  assert.ok(geometry.shapeFor('legacy:140:2').some(box=>box.kind==='cross'));
  const [placement,deposit]=store.audit.read([position.x,position.y,position.z]).entries;
  assert.equal(deposit.kind,'deposit');
  assert.equal(deposit.container.id,placement.container.id);
  assert.equal(deposit.item.key,'legacy:37:0');
});

test('new short flowers and saplings fit old pots and retain their identity on withdrawal or break',async t=>{
  for (const [index,key] of releasePlantKeys.entries()) await t.test(key,t=>{
    const {action,call,give,survival,id,store,game}=fixture(t);
    const position={x:3,y:1,z:5};
    give('creative:390:0');
    const placed=action({type:'place',...position,creativeItem:'creative:390:0',cell:'legacy:140:0',
      against:{...position,y:0}}).changes[0];
    give(tallPlant);
    assert.equal(call({type:'interact',...position,expectedRevision:placed.revision}).output.error,'invalid_decoration');
    give(key);
    survival.setMode(id,'game');
    const put=action({type:'interact',...position,expectedRevision:placed.revision});
    const [planted]=put.changes;
    assert.equal(planted.cell,'legacy:140:0');
    assert.equal(planted.object.data.pottedPlant,key);
    assert.equal(put.inventory.slots[0],null);
    assert.equal(store.getEdit(3,1,5).object.data.pottedPlant,key);
    const sprite=geometry.shapeFor({key:planted.cell,object:planted.object}).find(box=>box.kind==='cross');
    assert.equal(sprite.tint,geometry.shapeFor(key)[0].tint);
    assert.ok(sprite.y0>=.31 && sprite.y1<=1);
    assert.equal(geometry.shapeFor('legacy:140:0').length,1);
    const removal=action({type:index===0?'interact':'remove',...position,expectedRevision:planted.revision});
    assert.equal(removal.changes[0].cell,index===0?'legacy:140:0':null);
    assert.equal(decorationContents(removal.changes[0]),null);
    const recovered=game.droppedItemSnapshot(id).filter(drop=>drop.item.key===key);
    assert.deepEqual(recovered.map(drop=>drop.item.count),[1]);
    const audit=store.audit.read([3,1,5]).entries;
    assert.ok(audit.some(entry=>entry.kind==='deposit' && entry.item.key===key));
    if (index===0) assert.ok(audit.some(entry=>entry.kind==='withdraw' && entry.item.key===key));
  });
});

test('jar stores and shows a cookie and cake heals two health for each of six slices',t=>{
  const {action,give,survival,id,store}=fixture(t);
  give('creative:357:0');
  const filled=action({type:'interact',x:5,y:1,z:4}).changes[0];
  assert.equal(filled.object.data.jarContent,'cookie');
  assert.ok(geometry.shapeFor({key:filled.cell,object:filled.object}).length>2);
  assert.deepEqual(store.audit.read([5,1,4]).entries.map(event=>[event.kind,event.item.key,event.item.count]),
    [['deposit','creative:357:0',1]]);

  give('creative:354:0');
  const position={x:3,y:1,z:5};
  let cake=action({type:'place',...position,creativeItem:'creative:354:0',cell:'legacy:92:0',against:{...position,y:0}}).changes[0];
  survival.setMode(id,'game');
  for (let slice=1;slice<=6;slice++) {
    survival.damage(id,3,{x:4.5,y:1,z:7.5},1);
    const before=survival.status(id).health;
    cake=action({type:'interact',...position,expectedRevision:cake.revision}).changes[0];
    assert.equal(survival.status(id).health,before+2);
    assert.equal(cake.cell,slice===6?null:`legacy:92:${slice}`);
  }
});

test('workbench crafting validates the visible table and existing chests face the player',t=>{
  const {action,give,game,id}=fixture(t);
  give('legacy:5:0',8);
  assert.throws(()=>game.craft(id,'chest'),{code:'workbench_required'});
  assert.throws(()=>game.craft(id,'chest',{x:4,y:1,z:4,expectedRevision:1}),{code:'stale_cell'});
  const state=game.craft(id,'chest',{x:4,y:1,z:4,expectedRevision:0});
  assert.equal(state.slots.find(stack=>stack?.key==='legacy:54:0')?.count,1);
  const position={x:3,y:1,z:5};
  let result=action({type:'place',...position,against:{...position,y:0},cell:'legacy:54:0',yaw:Math.PI/2});
  assert.equal(result.changes[0].cell,'legacy:54:5');
  result=action({type:'remove',...position,expectedRevision:result.changes[0].revision});
  assert.ok(result.effects.some(effect=>effect.type==='break'&&effect.sound==='block.break'));
});

test('RedPower grid crafts from server inventory and preserves remaining saw wear atomically',t=>{
  const {game,id,store,survival}=fixture(t);
  const station={x:4,y:1,z:4,expectedRevision:0};
  const key='creative:9261:0', plank='legacy:5:0';
  const saw={key,count:1,damage:0,nbt:{display:{Name:'Моя пила'}}};
  const lumber={key:plank,cell:plank,count:2};
  const slots=Array(36).fill(null);
  slots[4]=saw;
  slots[10]=lumber;
  const seed=slots=>store.putState('inventory',id,'slots',3,{slots,selected:4});
  const stored=()=>store.getState('inventory',id,'slots').value.slots;
  const ref=(slot,stack)=>({slot,revision:stackRevision(stack)});
  const grid=Array(9).fill(null);
  grid[1]=ref(4,saw);
  grid[4]=ref(10,lumber);
  seed(slots);
  survival.setMode(id,'game');

  assert.throws(()=>game.craft(id,undefined,undefined,grid),{code:'workbench_required'});
  assert.throws(()=>game.craft(id,undefined,{...station,expectedRevision:1},grid),{code:'stale_cell'});
  const invalid=[...grid];
  invalid[5]=invalid[4];
  invalid[4]=null;
  assert.throws(()=>game.craft(id,undefined,station,invalid),{code:'invalid_craft_grid'});
  assert.deepEqual(stored(),slots);

  const filler={key:'creative:280:0',count:64};
  const full=slots.map(stack=>stack??filler);
  seed(full);
  assert.throws(()=>game.craft(id,undefined,station,grid),{code:'inventory_full'});
  assert.deepEqual(stored(),full);

  seed(slots);
  const result=game.craft(id,undefined,station,grid);
  const returned={...saw,key:'creative:9261:1',damage:1};
  assert.deepEqual(result.inventory.slots[4],returned);
  assert.equal(result.inventory.slots[10].count,1);
  const parts=result.inventory.slots.find(stack=>stack?.key==='creative:750:4354');
  assert.equal(parts.count,2);
  assert.equal(parts.part.material,2);
  assert.ok(parts.pattern);
  assert.deepEqual(result.grid[1],ref(4,returned));
  assert.throws(()=>game.craft(id,undefined,station,grid),{code:'stale_inventory_item'});

  const spent={...saw,key:'creative:9261:320',damage:320};
  const worn=[...slots];
  worn[4]=spent;
  seed(worn);
  grid[1]=ref(4,spent);
  const finished=game.craft(id,undefined,station,grid);
  assert.equal(finished.inventory.slots[4],null);
  assert.equal(finished.grid[1],null);
});

test('normal crafting retains matching ingredients and Shift crafting safely repeats the same recipe',t=>{
  const {game,id,store,survival}=fixture(t);
  const slots=Array(36).fill(null);
  const plank='legacy:5:0';
  slots[4]={key:plank,cell:plank,count:6};
  store.putState('inventory',id,'slots',3,{slots,selected:4});
  survival.setMode(id,'game');
  const ref={slot:4,revision:stackRevision(slots[4])};
  const grid=[ref,null,ref,null];

  assert.throws(()=>game.craft(id,undefined,undefined,grid,{repeat:8}),{code:'invalid_craft_grid'});
  const first=game.craft(id,undefined,undefined,grid,{retain:true});
  assert.equal(first.crafted,1);
  const left=first.inventory.slots[4];
  assert.equal(left.count,4);
  assert.deepEqual(first.grid,[{slot:4,revision:stackRevision(left)},null,{slot:4,revision:stackRevision(left)},null]);
  assert.throws(()=>game.craft(id,undefined,undefined,grid,{repeat:true}),{code:'stale_inventory_item'});
  const batch=game.craft(id,undefined,undefined,first.grid,{repeat:true});
  assert.equal(batch.crafted,2);
  assert.equal(batch.inventory.slots[4],null);
  assert.equal(batch.inventory.slots.find(stack=>stack?.key==='creative:280:0').count,12);
  assert.deepEqual(batch.grid,[null,null,null,null]);
});

test('bulk crafting keeps completed crafts and rolls back an individual craft when output cannot fit',t=>{
  const {game,id,store,survival}=fixture(t);
  const plank='legacy:5:0', stick='creative:280:0';
  const slots=Array(36).fill({key:'creative:265:0',count:64});
  slots[4]={key:plank,cell:plank,count:16};
  slots[6]={key:stick,count:60};
  store.putState('inventory',id,'slots',3,{slots,selected:4});
  survival.setMode(id,'game');
  const ref={slot:4,revision:stackRevision(slots[4])};
  const batch=game.craft(id,undefined,undefined,[null,ref,null,ref],{repeat:true});
  assert.equal(batch.crafted,1);
  assert.equal(batch.inventory.slots[4].count,14);
  assert.equal(batch.inventory.slots[6].count,64);
  assert.deepEqual(batch.grid.map(cell=>cell?.slot??null),[null,4,null,4]);
  assert.deepEqual(store.getState('inventory',id,'slots').value.slots,batch.inventory.slots);
});

test('bulk RedPower cutting stops when the worn saw breaks and leaves unused lumber',t=>{
  const {game,id,store,survival}=fixture(t);
  const station={x:4,y:1,z:4,expectedRevision:0};
  const slots=Array(36).fill(null);
  slots[4]={key:'creative:9261:319',count:1};
  slots[5]={key:'legacy:5:0',cell:'legacy:5:0',count:3};
  store.putState('inventory',id,'slots',3,{slots,selected:4});
  survival.setMode(id,'game');
  const grid=Array(9).fill(null);
  grid[0]={slot:4,revision:stackRevision(slots[4])};
  grid[3]={slot:5,revision:stackRevision(slots[5])};
  const batch=game.craft(id,undefined,station,grid,{repeat:true});
  assert.equal(batch.crafted,2);
  assert.equal(batch.inventory.slots[4],null);
  assert.equal(batch.inventory.slots[5].count,1);
  assert.equal(batch.inventory.slots.find(stack=>stack?.key==='creative:750:4354').count,4);
  assert.equal(batch.grid[0],null);
  assert.equal(batch.grid[3].slot,5);
});

test('the 2-by-2 inventory grid consumes one unit per reference without using a table',t=>{
  const {game,id,give}=fixture(t);
  const state=give('legacy:5:0',4).inventory;
  const slot=state.slots.findIndex(stack=>stack?.key==='legacy:5:0');
  const reference={slot,revision:stackRevision(state.slots[slot])};
  const grid=Array(4).fill(reference);
  assert.throws(()=>game.craft(id,undefined,{x:4,y:1,z:4,expectedRevision:0},grid),{code:'invalid_craft_grid'});
  const made=game.craft(id,undefined,undefined,grid);
  assert.deepEqual(made.grid,Array(4).fill(null));
  assert.deepEqual(made.inventory.slots.filter(Boolean),[{key:'legacy:58:0',cell:'legacy:58:0',count:1}]);
  assert.throws(()=>game.craft(id,undefined,undefined,grid),{code:'stale_inventory_item'});
});

test('the table grid preserves the native cake item and returns empty milk buckets',t=>{
  const {game,id,store}=fixture(t);
  const station={x:4,y:1,z:4,expectedRevision:0};
  const items=[
    ['creative:335:0',3],['creative:353:0',2],['creative:344:0',1],['creative:296:0',3],
  ].map(([key,count])=>({key,count}));
  const slots=[...items,...Array(32).fill(null)];
  store.putState('inventory',id,'slots',3,{slots,selected:0});
  const grid=[0,0,0,1,2,1,3,3,3].map(slot=>({slot,revision:stackRevision(slots[slot])}));
  const made=game.craft(id,undefined,station,grid);
  assert.deepEqual(made.grid,Array(9).fill(null));
  assert.deepEqual(made.inventory.slots.filter(Boolean),[
    {key:'creative:325:0',count:3},{key:'creative:354:0',cell:'legacy:92:0',count:1},
  ]);
});
