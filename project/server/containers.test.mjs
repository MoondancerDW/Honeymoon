import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {gzipSync} from 'node:zlib';
import * as geometry from '../world/geometry.mjs';
import {containerSpec} from '../world/containers.mjs';
import {DETAIL_HEADER_SIZE,DETAIL_INDEX_OFFSET} from '../world/full-detail.mjs';
import {loadBase} from './base.mjs';
import {createGame} from './game.mjs';
import {openStore} from './store.mjs';

const empty = {key:'air',object:null};
const itemKey = 'creative:387:0';
const originalTag = {
  title:'Справочник',author:'Лилия',pages:['Оригинальная страница'],
  display:{Name:'§5Книга',Lore:['§lЧитать']},
  modData:{int64:{$nbt:'long',value:'11892379324890'},bytes:{type:'Buffer',data:[3,2,1]}},
};
const [a,b,c,d] = [[-5,1,4],[-4,1,4],[-3,1,4],[-2,1,4]];
const [potionShelf,genericShelf,cupboard,buffer] = [[-3,1,8],[-4,1,8],[-5,1,8],[-2,1,8]];
const potionKey='creative:373:8197', splashPotion='creative:373:16389', bottleKey='creative:374:0';
const at = (position,type,cell,data = {}) => ({key:cell,object:{type,position,key:'tile:'+position.join(':'),data}});
const fixture = () => {
  const cells = new Map([
    [a.toString(),at(a,'Chest','legacy:54:3',{Items:[{id:387,Damage:0,Slot:7,Count:1,tag:originalTag,Extra:7}]})],
    [b.toString(),at(b,'Chest','legacy:54:3',{Items:[{id:1,Damage:0,Slot:13,Count:20}]})],
    [c.toString(),at(c,'BookcaseTile','legacy:2250:0',{Inventory:[{id:387,Damage:0,Slot:3,Count:1,tag:originalTag}]})],
    [d.toString(),at(d,'EnderChest','legacy:130:3')],
    [potionShelf.toString(),at(potionShelf,'PotionShelfTile','legacy:2252:0',{PotionInventory:[{id:373,Damage:8197,Slot:5,Count:1}]})],
    [genericShelf.toString(),at(genericShelf,'GenericShelfTile','legacy:2254:0')],
    [cupboard.toString(),at(cupboard,'TileEntityWoodBlocksTwo','legacy:201:0')],
    [buffer.toString(),at(buffer,'RPBuffer','legacy:751:2')],
  ]);
  const bounds = {minX:-16,minY:0,minZ:0,maxX:15,maxY:15,maxZ:15};
  return {
    hash:'storage-fixture',
    manifest:{bounds,spawn:[-3.5,1,6.5],compositions:{}},
    catalog:new Set(['legacy:1:0',...Array.from(cells.values(),cell=>cell.key)]),
    inBounds:(x,y,z)=>x>=-16&&x<16&&[y,z].every(k=>k>=0&&k<16),
    getCell:(x,y,z)=>cells.get([x,y,z].join(',')) ?? (y===0 ? {key:'legacy:1:0',object:null} : empty),
  };
};

const slot = (side,slot) => ({side,slot});

function clients(t) {
  const base = fixture();
  const store = openStore(':memory:');
  t.after(()=>store.close());
  const start = () => createGame(base,store,geometry,{
    allowRemoval:true,modules:[],creativeBlocks:new Set(['legacy:1:0','legacy:54:3']),
    creativeItems:new Map([[itemKey,{id:387}],[potionKey,{id:373}],[splashPotion,{id:373}],[bottleKey,{id:374}]]),
  });
  let game = start();
  let sequence = 0;
  const add = () => {
    const player=store.createPlayer().id;
    game.session(player);
    const action=(type,[x,y,z]=a,rest={})=>game.action(player,{type,x,y,z,expectedRevision:0,
      requestId:'container-'+(++sequence),...rest});
    action.teleport=position=>game.teleport(player,position);
    action.drops=()=>game.droppedItemSnapshot(player);
    action.player=player;
    return action;
  };
  return {add,base,store,restart(){game=start();}};
}

test('double chest preserves original slots, NBT, optimistic transfers and persistent edits',t=>{
  const {add,restart,store} = clients(t);
  const first = add(),second = add();
  const opened = first('container_open',a).output;
  assert.equal(opened.container.title,'Двойной сундук');
  assert.equal(opened.container.slots.length,54);
  assert.equal(opened.container.slots[7].key,itemKey);
  assert.equal(opened.container.slots[27+13].count,20);
  assert.ok(opened.changes.every(change=>change.object.data.open && !change.object.data.Items));
  const move = {version:opened.container.version,from:slot('storage',7),to:slot('inventory',9)};
  const withdrawn = first('container_move',a,move);
  assert.equal(withdrawn.status,200);
  assert.deepEqual(withdrawn.output.inventory.slots[9].nbt,originalTag);
  assert.deepEqual(withdrawn.output.inventory.slots[9].legacyNbt,{Extra:7});
  assert.equal(withdrawn.output.container.slots[7],null);
  const stale=second('container_move',b,move);
  assert.equal(stale.status,409);
  assert.equal(stale.output.error,'stale_container');
  assert.equal(stale.output.container.slots[7],null);
  restart();
  const read=first('container_read',b).output;
  const deposited=first('container_move',b,{version:read.container.version,from:slot('inventory',9),to:slot('storage',31)});
  assert.equal(deposited.status,200);
  assert.equal(deposited.output.inventory.slots[9],null);
  assert.deepEqual(store.getEdit(...b).object.data.Items.find(item=>item.Slot===4),{
    id:387,Damage:0,Count:1,Slot:4,tag:originalTag,Extra:7,
  });
  assert.deepEqual(second('container_read',a).output.container.slots[31].nbt,originalTag);
});

test('open chests support inventory-only movement, splitting, stacking and swapping without touching storage',t=>{
  const {add}=clients(t);
  const player=add();
  const opened=player('container_open',a,{containerView:'summary'}).output.container;
  const move=(version,from,to,count)=>player('container_move',a,{containerView:'details',version,from,to,count});
  const withdrawal=move(opened.version,slot('storage',40),slot('inventory',9));
  assert.equal(withdrawal.status,200);
  const {version,contentVersion}=withdrawal.output.container;
  const split=move(version,slot('inventory',9),slot('inventory',10),7);
  assert.equal(split.status,200);
  assert.deepEqual(split.output.inventory.slots.slice(9,11).map(stack=>stack.count),[13,7]);
  const merged=move(version,slot('inventory',9),slot('inventory',10));
  assert.equal(merged.status,200);
  assert.equal(merged.output.inventory.slots[9],null);
  assert.equal(merged.output.inventory.slots[10].count,20);
  assert.equal(merged.output.container.version,version);
  assert.equal(merged.output.container.contentVersion,contentVersion);
  assert.deepEqual(merged.output.changes,[]);
  const book=move(version,slot('storage',7),slot('inventory',9));
  assert.equal(book.status,200);
  const swap=move(book.output.container.version,slot('inventory',9),slot('inventory',10));
  assert.equal(swap.status,200);
  assert.equal(swap.output.inventory.slots[9].count,20);
  assert.deepEqual(swap.output.inventory.slots[10].nbt,originalTag);
  assert.deepEqual(swap.output.inventory.slots[10].legacyNbt,{Extra:7});
});

test('staged chest responses send counts first and keep a content version across lid changes',t=>{
  const {add}=clients(t);
  const first=add();
  const open=first('container_open',a,{containerView:'summary'}).output;
  assert.equal(open.container.counts.length,54);
  assert.equal(open.container.counts[7],1);
  assert.equal(open.container.counts[40],20);
  assert.equal(open.container.counts[0],null);
  assert.equal(open.container.slots,undefined);
  assert.equal(open.inventory,undefined);
  assert.doesNotMatch(JSON.stringify(open),/Оригинальная страница/);

  const close=first('container_close',a,{containerView:'summary'}).output.container;
  assert.notEqual(open.container.version,close.version);
  assert.equal(open.container.contentVersion,close.contentVersion);
  const details=first('container_read',a,{containerView:'details'}).output;
  assert.equal(details.container.contentVersion,close.contentVersion);
  assert.deepEqual(details.container.slots[7].nbt,originalTag);
  assert.equal(details.inventory,undefined);

  const moved=first('container_move',a,{containerView:'details',version:close.version,
    from:slot('storage',7),to:slot('inventory',9)}).output;
  assert.notEqual(moved.container.contentVersion,close.contentVersion);
  assert.deepEqual(moved.inventory.slots[9].nbt,originalTag);
  assert.equal(first('container_read',a,{containerView:'summary'}).output.container.counts[7],null);
});

test('independent ender inventories and original modded shelf write back their exact fields',t=>{
  const {add,store}=clients(t);
  const first=add(),second=add();
  const shelf=first('container_open',c).output;
  assert.equal(shelf.container.slots[3].key,itemKey);
  const take=first('container_move',c,{version:shelf.container.version,from:slot('storage',3),to:slot('inventory',0)});
  assert.equal(take.status,200);
  assert.deepEqual(store.getEdit(...c).object.data.Inventory,[]);
  assert.equal(store.getEdit(...c).object.data.filledTopSlots,0);
  const {container}=first('container_open',d).output;
  assert.equal(container.title,'Сундук Края');
  assert.equal(first('container_move',d,{version:container.version,from:slot('inventory',0),to:slot('storage',8)}).status,200);
  assert.deepEqual(first('container_read',d).output.container.slots[8].nbt,originalTag);
  assert.equal(second('container_read',d).output.container.slots[8],null);
});

test('shelves accept potions and blocks and publish the exact icons and slots',t=>{
  const {add,restart,store}=clients(t);
  const player=add();
  const stone='legacy:1:0';
  for (const [index,key] of [stone,potionKey,splashPotion,bottleKey].entries()) {
    assert.equal(player('inventory_give',a,{slot:index,key,count:index===0?12:1}).status,200);
  }
  const transfer=(cell,version,from,to,count)=>player('container_move',cell,{version,from,to,count});
  for (const shelf of [c,potionShelf,genericShelf]) {
    let {container}=player('container_open',shelf).output;
    for (const [index,key] of [[1,potionKey],[2,splashPotion]]) {
      const added=transfer(shelf,container.version,slot('inventory',index),slot('storage',index));
      assert.equal(added.status,200);
      assert.equal(added.output.container.slots[index].key,key);
      const data=added.output.changes[0].object.data;
      const field=containerSpec(store.getEdit(...shelf)).field;
      assert.deepEqual(data[field].find(item=>item.Slot===index),{id:373,Damage:Number(key.split(':')[2]),Slot:index});
      container=transfer(shelf,added.output.container.version,slot('storage',index),slot('inventory',index)).output.container;
    }
    const placed=transfer(shelf,container.version,slot('inventory',0),slot('storage',0),1);
    assert.equal(placed.status,200);
    assert.deepEqual(placed.output.container.slots[0],{key:stone,cell:stone,count:1});
  }
  const opened=player('container_open',potionShelf).output.container;
  assert.equal(opened.slots[5].key,potionKey);
  const take=transfer(potionShelf,opened.version,slot('storage',5),slot('inventory',4));
  assert.equal(take.status,200);
  assert.equal(take.output.inventory.slots[4].key,potionKey);
  const bottle=transfer(potionShelf,take.output.container.version,slot('inventory',3),slot('storage',5));
  assert.equal(bottle.status,200);
  assert.equal(bottle.output.container.slots[5].key,bottleKey);
  assert.equal(store.getEdit(...potionShelf).object.data.PotionInventory.find(item=>item.Slot===5).id,374);
  restart();
  assert.equal(player('container_read',potionShelf).output.container.slots[5].key,bottleKey);
});

test('chests and Jammy and RedPower drawers accept potions and mixed stacks',t=>{
  const {add}=clients(t);
  const player=add();
  assert.equal(player('inventory_give',a,{slot:0,key:potionKey,count:1}).status,200);
  assert.equal(player('inventory_give',a,{slot:1,key:'legacy:1:0',count:12}).status,200);
  for (const cell of [a,d,cupboard,buffer]) {
    const opened=player('container_open',cell).output.container;
    const deposit=player('container_move',cell,{version:opened.version,from:slot('inventory',0),to:slot('storage',0)});
    assert.equal(deposit.status,200);
    assert.equal(deposit.output.container.slots[0].key,potionKey);
    const blocks=player('container_move',cell,{version:deposit.output.container.version,from:slot('inventory',1),
      to:slot('storage',1),count:2});
    assert.equal(blocks.status,200);
    assert.equal(blocks.output.container.slots[1].count,2);
    const take=player('container_move',cell,{version:blocks.output.container.version,from:slot('storage',0),to:slot('inventory',0)});
    assert.equal(take.status,200);
    assert.equal(take.output.inventory.slots[0].key,potionKey);
  }
});

test('Jammy and RedPower slots follow their native slot counts and storage metadata',()=>{
  assert.equal(containerSpec('legacy:200:4').size,6);
  assert.equal(containerSpec('legacy:201:6').size,9);
  assert.equal(containerSpec('legacy:201:13'),undefined);
  assert.equal(containerSpec('legacy:205:5').field,'FriFreItems');
  assert.equal(containerSpec('legacy:206:5').field,'wmItems');
  assert.equal(containerSpec('legacy:751:2').size,20);
  assert.equal(containerSpec('legacy:763:10').size,27);
  assert.equal(containerSpec('legacy:2250:0').size,16);
});

test('an old lid edit recovers original storage while breaking a chest keeps item NBT in its drops',t=>{
  const {add,base,store}=clients(t);
  const player=add();
  const source=base.getCell(...a);
  const [x,y,z]=a;
  const revision=store.nextRevision();
  store.writeEdit({x,y,z,cell:source.key,revision,object:{...source.object,data:{open:true}}},source.key);
  assert.deepEqual(player('container_read',a).output.container.slots[7].nbt,originalTag);

  player.teleport({x:x+.5,y,z:z+1.35});
  assert.equal(player('remove',a,{expectedRevision:revision}).status,200);
  assert.equal(player.drops().length,1);
  const {display,title,author}=originalTag;
  assert.deepEqual(player.drops()[0].item.nbt,{display,title,author});
  const pickup=player('pickup_item',a);
  assert.equal(pickup.status,200);
  assert.equal(pickup.output.inventory.slots[0].key,itemKey);
  assert.deepEqual(pickup.output.inventory.slots[0].nbt,originalTag);
  assert.deepEqual(pickup.output.inventory.slots[0].legacyNbt,{Extra:7});
  assert.deepEqual(player.drops(),[]);
  assert.equal(player('container_read',b).output.container.slots[13].count,20);
});

test('a newly placed chest starts empty and persists inventory added by a player',t=>{
  const {add,restart}=clients(t);
  const player=add(), other=add();
  const lower=[-1,1,5];
  const opened=player('container_open',a).output;
  assert.equal(player('container_move',a,{version:opened.container.version,
    from:slot('storage',7),to:slot('inventory',0)}).status,200);
  player.teleport({x:-.5,y:1,z:6.5});
  const placed=player('place',lower,{cell:'legacy:54:3',creative:true,
    against:{x:-1,y:0,z:5},hit:{x:-.5,y:1,z:5.5}});
  assert.equal(placed.status,200,JSON.stringify(placed.output));
  const fresh=player('container_open',lower).output.container;
  assert.equal(fresh.slots.length,27);
  assert.ok(fresh.slots.every(item=>item===null));
  assert.equal(player('container_move',lower,{version:fresh.version,
    from:slot('inventory',0),to:slot('storage',17)}).status,200);
  restart();
  assert.deepEqual(other('container_read',lower).output.container.slots[17].nbt,originalTag);
});

test('audit records exact movements at each chest half and keeps successive containers distinct',t=>{
  const {add,restart,store}=clients(t);
  const player=add();
  const other=add();
  const at=[-1,1,5];
  const input={cell:'legacy:54:3',creative:true,against:{x:-1,y:0,z:5},hit:{x:-.5,y:1,z:5.5}};
  const started=player('container_open',a).output.container;
  const move=(version,from,to,extras={})=>player('container_move',a,{version,from,to,...extras});
  const crossHalf=move(started.version,slot('storage',7),slot('storage',27+4),{requestId:'audit-cross-half'});
  assert.equal(crossHalf.status,200);
  assert.equal(move(started.version,slot('storage',7),slot('storage',27+4),{requestId:'audit-cross-half'}).replay,true);
  assert.equal(other('container_move',a,{version:started.version,from:slot('storage',7),to:slot('inventory',0)}).status,409);
  const fromOther=move(crossHalf.output.container.version,slot('storage',27+4),slot('inventory',0));
  assert.equal(fromOther.status,200);
  const [first]=store.audit.read(a).entries;
  assert.deepEqual(store.audit.read(a).entries.map(row=>row.kind),['withdraw']);
  assert.deepEqual(store.audit.read(b).entries.map(row=>[row.kind,row.slot]),[['deposit',4],['withdraw',4]]);
  assert.deepEqual(first.item.nbt,originalTag);
  assert.deepEqual(first.item.legacyNbt,{Extra:7});
  assert.equal(first.item.name,'§5Книга');
  assert.equal(first.player.uid,player.player);
  assert.equal(first.item.count,1);

  player.teleport({x:-.5,y:1,z:6.5});
  const placed=player('place',at,input);
  assert.equal(placed.status,200,JSON.stringify(placed.output));
  let box=player('container_read',at).output.container;
  const put=player('container_move',at,{version:box.version,from:slot('inventory',0),to:slot('storage',5)});
  assert.equal(put.status,200);
  const take=player('container_move',at,{version:put.output.container.version,from:slot('storage',5),to:slot('inventory',0)});
  assert.equal(take.status,200);
  const removed=player('remove',at,{expectedRevision:take.output.worldRevision});
  assert.equal(removed.status,200,JSON.stringify(removed.output));
  const replaced=player('place',at,{...input,expectedRevision:removed.output.worldRevision});
  assert.equal(replaced.status,200,JSON.stringify(replaced.output));
  restart();
  const entries=store.audit.read(at).entries;
  assert.deepEqual(entries.map(row=>row.kind),['place','deposit','withdraw','break','place']);
  assert.ok(entries.slice(0,4).every(row=>row.container.id===entries[0].container.id && row.ownerUid===player.player));
  assert.notEqual(entries[4].container.id,entries[0].container.id);
  const latest=store.audit.read(at,{limit:2});
  assert.deepEqual(latest.entries,entries.slice(3));
  assert.deepEqual(store.audit.read(at,{before:latest.nextBefore}).entries,entries.slice(0,3));
});

test('staged chunks recover original inventories and publish only item frame tooltip text',t=>{
  const root=mkdtempSync(join(tmpdir(),'honeymoon-storage-fixture-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const world=join(root,'world'), detail=join(root,'full-world');
  mkdirSync(join(world,'chunks'),{recursive:true});
  mkdirSync(detail);
  const sourceHash='a'.repeat(64), mask=Buffer.alloc(128);
  mask[0]=1;
  const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
  writeFileSync(join(world,'world.json'),JSON.stringify({schemaVersion:1,chunkPalettes:true,palette:['air'],
    spawn:[.5,1,.5],contentHash:sourceHash,bounds,chunks:[[0,0]]}));
  writeFileSync(join(detail,'manifest.json'),JSON.stringify({version:1,sourceHash,hash:'b'.repeat(64),
    bounds:[0,0,0,0],regions:[[0,0,mask.toString('base64')]]}));
  const pos=[4,1,4];
  const sourceCell=fixture().getCell(...a);
  const original={...sourceCell,object:{...sourceCell.object,position:pos,key:'tile:4:1:4'}};
  const frame={key:'frame',type:'ItemFrame',position:[4.5,1.5,4.4375],
    data:{TileX:4,TileY:1,TileZ:4,Direction:2,Item:{id:387,Damage:0}}};
  const rawFrame={...frame,data:{...frame.data,Item:{...frame.data.Item,tag:originalTag}}};
  const local={x:0,z:0,palette:['air',original.key],entities:[frame],compositions:{}};
  const indices=Buffer.alloc(8192);
  indices.writeUInt16LE(1,(pos[0]+pos[2]*16+pos[1]*256)*2);
  local.sections=[{y:0,indices:indices.toString('base64')}];
  writeFileSync(join(world,'chunks','0.0.json'),JSON.stringify({...local,objects:[{...original.object,data:{}}]}));
  const payload=gzipSync(JSON.stringify({...local,objects:[original.object],entities:[rawFrame]}));
  const header=Buffer.alloc(DETAIL_HEADER_SIZE);
  header.write('HDTL');
  header.writeUInt16LE(1,4);
  header.writeUInt32LE(header.length,DETAIL_INDEX_OFFSET);
  header.writeUInt32LE(payload.length,DETAIL_INDEX_OFFSET+4);
  writeFileSync(join(detail,'0.0.bin'),Buffer.concat([header,payload]));

  const base=loadBase(world);
  assert.deepEqual(base.getCell(...pos),original);
  const published=base.publicChunk(0,0);
  assert.deepEqual(published.objects[0].data,{});
  assert.equal(published.frameItemText,true);
  const {display,title,author}=originalTag;
  assert.deepEqual(published.entities[0].data.Item,{id:387,Damage:0,tag:{display,title,author}});
  assert.deepEqual(base.getEntity(4.5,4.4375,'frame'),rawFrame);
});
