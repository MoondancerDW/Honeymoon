import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mailboxId,mailboxKey,mailboxName,mailboxRecipe,mailboxSlots,mailboxType} from '../world/mailbox.mjs';
import {containerSpec} from '../world/containers.mjs';
import {matchWorkbench} from '../world/workbench-recipes.mjs';
import {workbenchGuideRecipes} from '../world/workbench-guide.mjs';
import * as geometry from '../world/geometry.mjs';
import {intersectSelection} from '../world/selection.mjs';
import {readCreativeCatalog} from './creative-catalog.mjs';
import {createGame} from './game.mjs';
import {openStore} from './store.mjs';

const box=[2,1,3], clone=[-2,1,3];
const stone='legacy:1:0', bookKey='creative:387:0';
const book={key:bookKey,count:1,nbt:{title:'Частное письмо',author:'Пони',pages:['Секрет'],display:{Name:'Конверт'}},
  legacyNbt:{CustomLegacy:7}};
const cover={key:'copy:part',count:1,copied:true,name:'Автограф',part:{slot:0,shape:0,material:2},
  pattern:[[0,0,0,8,1,8]],nbt:{display:{Lore:['Личное вложение']},custom:{bytes:[12,24]}}};
const slot=(side,slot)=>({side,slot});

function makeFixture(t) {
  const bounds={minX:-8,minY:0,minZ:0,maxX:8,maxY:8,maxZ:12};
  const base={hash:'mailbox-fixture',manifest:{bounds,spawn:[.5,1,6.5],compositions:{}},catalog:new Set([stone]),
    inBounds:(x,y,z)=>x>=-8&&x<=8&&y>=0&&y<=8&&z>=0&&z<=12,
    getCell:(_x,y,_z)=>({key:y===0?stone:'air',object:null})};
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const start=()=>createGame(base,store,geometry,{allowRemoval:true,modules:[],creativeBlocks:new Set([mailboxKey]),
    creativeItems:new Map([[bookKey,{id:387}]])});
  let game=start(), sequence=0;
  function addPlayer(items=[]) {
    const {id}=store.createPlayer();
    game.session(id);
    if (items.length) {
      const slots=Array(36).fill(null);
      slots.splice(9,items.length,...items);
      store.putState('inventory',id,'slots',3,{slots,selected:0});
    }
    const action=(type,fields={},[x,y,z]=box)=>game.action(id,{type,x,y,z,expectedRevision:store.getEdit(x,y,z)?.revision??0,
      requestId:`mailbox-${++sequence}`,...fields});
    const place=([x,y,z],yaw,creative=true)=>action('place',{cell:mailboxKey,creative,yaw,against:{x,y:y-1,z},
      hit:{x:x+.5,y,z:z+.5}},[x,y,z]);
    return {id,action,place,slots:()=>game.snapshot(id).inventory.slots};
  }
  return {store,addPlayer,restart(){game=start();}};
}

function ok(result) {
  assert.equal(result.status,200,JSON.stringify(result.output));
  return result.output;
}

test('mailbox is a single craftable creative block with eight slots and four directional footprints',()=>{
  const catalog=readCreativeCatalog('missing-mailbox-fixture-generated');
  assert.equal(catalog.placeable.has(mailboxKey),true);
  assert.deepEqual(catalog.catalog.entries.filter(row=>row.id===mailboxId).map(row=>[row.key,row.name]),[[mailboxKey,mailboxName]]);
  assert.equal(containerSpec(mailboxKey).size,8);
  assert.ok(workbenchGuideRecipes.includes(mailboxRecipe));
  const ingredients=mailboxRecipe.inputs.map(key=>key&&{key,count:1});
  assert.deepEqual(matchWorkbench(ingredients).output,{key:mailboxKey,cell:mailboxKey,count:1});
  const front=Array.from({length:4},(_,Rot)=>geometry.shapeFor({key:mailboxKey,object:{data:{Rot}}})
    .find(piece=>!piece.solid));
  const trimCenter=48.5/64;
  assert.deepEqual(front.map(({x0,z0,x1,z1})=>[(x0+x1)/2,(z0+z1)/2]),[
    [.5,trimCenter],[trimCenter,.5],[.5,1-trimCenter],[1-trimCenter,.5],
  ]);
  const collision=geometry.collisionFor({key:mailboxKey});
  assert.ok(collision.every(piece=>piece.y0>=0&&piece.y1<=1));
  assert.ok(collision.some(piece=>piece.y0===0&&piece.x1-piece.x0<.25));
  function hitDistance(y) {
    return Math.min(...collision.map(piece=>intersectSelection([.5,y,2],[0,0,-1],piece,0,0,0,3)?.length??Infinity));
  }
  assert.equal(hitDistance(25/32),2-10/32,'the slit reaches the inner back panel');
  assert.equal(hitDistance(28/32),2-24/32,'the board above the slit covers the chamber');
});

test('mailbox hides private contents, accepts atomic arbitrary deposits and lets only the owner retrieve them',t=>{
  const {store,addPlayer,restart}=makeFixture(t);
  const replacement={key:bookKey,count:1,nbt:{display:{Name:'Квитанция'}}};
  const owner=addPlayer([replacement]), guest=addPlayer([book,cover]), other=addPlayer([book]);
  const placed=ok(owner.place(box,Math.PI/2));
  assert.deepEqual(placed.changes[0].object,{type:mailboxType,key:'tile:2:1:3',position:box,data:{Rot:1}});
  assert.equal(store.getEditOwner(...box),owner.id);
  const blank=ok(guest.action('container_open',{containerView:'summary'})).container;
  assert.equal(blank.depositOnly,true);
  assert.deepEqual(blank.counts,Array(mailboxSlots).fill(null));
  assert.deepEqual(blank.blockedSlots,[]);
  const move=(actor,version,from,to,requestId)=>actor.action('container_move',{
    containerView:'details',version,from,to,...(requestId&&{requestId,expectedRevision:0}),
  });
  const first=move(guest,blank.version,slot('inventory',9),slot('storage',0),'mailbox-book-deposit');
  const deposited=ok(first);
  assert.deepEqual(deposited.container.blockedSlots,[0]);
  assert.deepEqual(deposited.container.slots,Array(mailboxSlots).fill(null));
  assert.equal(deposited.inventory.slots[9],null);
  assert.deepEqual(deposited.changes[0].object.data,{Rot:1});
  assert.equal(move(guest,blank.version,slot('inventory',9),slot('storage',0),'mailbox-book-deposit').replay,true);
  assert.equal(store.getEdit(...box).object.data.Mail.length,1);
  const stale=move(other,blank.version,slot('inventory',9),slot('storage',1));
  assert.equal(stale.output.error,'stale_container');
  assert.deepEqual(stale.output.container.blockedSlots,[0]);
  assert.deepEqual(stale.output.container.slots,Array(mailboxSlots).fill(null));
  assert.deepEqual(other.slots()[9],book);
  const blocked=move(guest,deposited.container.version,slot('inventory',10),slot('storage',0));
  assert.equal(blocked.output.error,'mailbox_slot_occupied');
  assert.deepEqual(guest.slots()[10],cover);
  const received=ok(move(guest,deposited.container.version,slot('inventory',10),slot('storage',7)));
  assert.deepEqual(received.container.blockedSlots,[0,7]);
  assert.equal(received.inventory.slots[10],null);

  const details=ok(guest.action('container_read',{containerView:'details'})).container;
  assert.deepEqual(details.slots,Array(mailboxSlots).fill(null));
  assert.doesNotMatch(JSON.stringify(details),/Секрет|Частное письмо|Личное вложение/);
  assert.equal(move(guest,details.version,slot('storage',0),slot('inventory',9)).output.error,'mailbox_deposit_only');
  assert.equal(move(guest,details.version,slot('storage',0),slot('storage',2)).output.error,'mailbox_deposit_only');
  assert.equal(guest.action('remove').output.error,'mailbox_owner_required');
  assert.equal(owner.action('remove').output.error,'mailbox_not_empty');

  restart();
  const ownerView=ok(owner.action('container_read',{containerView:'details'})).container;
  assert.deepEqual([ownerView.slots[0],ownerView.slots[7]],[book,cover]);
  const swapped=ok(move(owner,ownerView.version,slot('inventory',9),slot('storage',0)));
  assert.deepEqual(swapped.inventory.slots[9],book);
  const redacted=ok(guest.action('container_read',{containerView:'details'})).container;
  assert.equal(redacted.contentVersion,details.contentVersion);
  assert.notEqual(redacted.version,details.version);
  const firstTake=ok(move(owner,swapped.container.version,slot('storage',7),slot('inventory',10)));
  assert.deepEqual(firstTake.inventory.slots[10],cover);
  const finalTake=ok(move(owner,firstTake.container.version,slot('storage',0),slot('inventory',11)));
  assert.deepEqual(finalTake.inventory.slots[11],replacement);
  assert.equal(ok(owner.action('remove')).changes[0].cell,null);
});

test('a copied mailbox starts empty with the new placer as its owner and follows their heading',t=>{
  const {store,addPlayer}=makeFixture(t);
  const owner=addPlayer([book]), guest=addPlayer();
  ok(owner.place(box,Math.PI));
  const source=ok(owner.action('container_open')).container;
  ok(owner.action('container_move',{version:source.version,from:slot('inventory',9),to:slot('storage',0)}));
  const copied=ok(guest.action('copy'));
  assert.equal(copied.inventory.slots[copied.inventory.selected].object.data.Mail,undefined);
  const placed=ok(guest.place(clone,-Math.PI/2,false));
  assert.deepEqual(placed.changes[0].object.data,{Rot:3});
  assert.equal(store.getEditOwner(...clone),guest.id);
  assert.deepEqual(ok(guest.action('container_open',{},clone)).container.slots,Array(mailboxSlots).fill(null));
  assert.equal(ok(owner.action('container_open',{},clone)).container.depositOnly,true);
  assert.deepEqual(ok(owner.action('container_open')).container.slots[0],book);
});
