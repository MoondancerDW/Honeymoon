import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {furnaceFuelTicks} from '../world/furnace-rules.mjs';
import * as geometry from '../world/geometry.mjs';
import {createContainers} from './containers.mjs';
import {createGame} from './game.mjs';
import {openStore} from './store.mjs';

const clay='legacy:82:0',terracotta='legacy:172:0',quartzOre='legacy:153:0',quartz='creative:406:0';
const charcoal='creative:263:1',lava='creative:327:0',bucket='creative:325:0';
const position={x:4,y:1,z:4};
const raw=(id,Slot,Count,extra={})=>({id,Damage:0,Slot,Count,...extra});
const endpoint=(side,slot)=>({side,slot});

function fixture(t,items=[],persistent=false) {
  const dir=persistent && mkdtempSync(join(tmpdir(),'honeymoon-furnace-'));
  const filename=dir ? join(dir,'state.sqlite') : ':memory:';
  let store=openStore(filename);
  t.after(()=>{
    store.close();
    if (dir) rmSync(dir,{recursive:true,force:true});
  });
  let now=Date.now(), request=0;
  const catalog=new Set(['legacy:1:0','legacy:61:3','legacy:61:0',clay,terracotta,quartzOre]);
  const creativeItems=new Map([
    [charcoal,{id:263,damage:1}],[lava,{id:327,damage:0}],[bucket,{id:325,damage:0}],[quartz,{id:406,damage:0}],
  ]);
  const furnace={type:'Furnace',key:'tile:4:1:4',position:[4,1,4],data:{CustomName:'Плавильня',Items:items}};
  const bounds={minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15};
  const base={catalog,hash:'furnace-test',manifest:{bounds,spawn:[4.5,1,7.5]},
    inBounds:(x,y,z)=>[x,y,z].every(number=>number>=0&&number<16),
    getCell(x,y,z) {
      if (x===4 && y===1 && z===4) return {key:'legacy:61:3',object:furnace};
      return {key:y===0?'legacy:1:0':'air',object:null};
    }};
  const player=store.createPlayer().id;
  const create=()=>{
    const game=createGame(base,store,geometry,{allowRemoval:true,modules:[],creativeBlocks:catalog,creativeItems,clock:()=>now});
    game.session(player);
    return game;
  };
  let game=create();
  function action(type,fields={}) {
    const result=game.action(player,{type,...position,expectedRevision:0,requestId:`furnace-${++request}`,...fields});
    assert.equal(result.status,200,JSON.stringify(result.output));
    return result.output;
  }
  const inspect=()=>action('container_read').container;
  const transfer=(from,to,count)=>action('container_move',{version:inspect().version,from,to,count});
  return {
    action,inspect,transfer,
    edit:()=>store.getEdit(4,1,4),
    checkpoint:()=>store.getState('vanilla-furnace','','4,1,4')?.value,
    advance(duration) {
      for (let elapsed=50;elapsed<=duration;elapsed+=50) {
        now+=50;
        game.advance();
      }
    },
    restart() {
      store.close();
      store=openStore(filename);
      now+=86400_000;
      game=create();
    },
  };
}

test('player loads a furnace, receives terracotta on time and preserves facing, title and unrelated data',t=>{
  const {action,inspect,transfer,edit,advance,checkpoint}=fixture(t,[raw(268,7,1,{tag:{legacy:'keep'}})]);
  action('container_open');
  action('inventory_give',{key:clay,count:2,slot:0});
  transfer(endpoint('inventory',0),endpoint('storage',0));
  action('inventory_give',{key:charcoal,count:1,slot:1});
  transfer(endpoint('inventory',1),endpoint('storage',1));
  advance(50);
  assert.equal(edit().cell,'legacy:62:3');
  assert.equal(checkpoint().burn,1600);
  const version=inspect().version;
  advance(9750);
  assert.equal(inspect().version,version);
  assert.equal(inspect().slots[2],null);
  advance(250);
  assert.deepEqual(inspect().slots[2],{key:terracotta,cell:terracotta,count:1});
  assert.equal(inspect().slots[0].count,1);
  advance(10_000);
  assert.equal(inspect().slots[0],null);
  assert.equal(inspect().slots[2].count,2);
  const result=transfer(endpoint('storage',2),endpoint('inventory',4));
  assert.equal(result.inventory.slots[4].key,terracotta);
  assert.equal(result.inventory.slots[4].count,2);
  advance(61_000);
  assert.equal(edit().cell,'legacy:61:3');
  assert.equal(edit().object.data.CustomName,'Плавильня');
  assert.deepEqual(edit().object.data.Items,[raw(268,7,1,{tag:{legacy:'keep'}})]);
  assert.equal(checkpoint(),undefined);
});

test('quartz smelting returns a lava bucket, persists progress, and resumes without advancing offline',t=>{
  const {action,inspect,advance,checkpoint,restart,edit}=fixture(t,[raw(153,0,1),raw(327,1,1)],true);
  action('container_open');
  advance(5_050);
  const before=checkpoint();
  assert.equal(inspect().slots[1].key,bucket);
  assert.equal(inspect().slots[2],null);
  restart();
  assert.deepEqual(checkpoint(),before);
  assert.equal(edit().cell,'legacy:62:3');
  advance(4_750);
  assert.equal(inspect().slots[2],null);
  advance(300);
  assert.deepEqual(inspect().slots[2],{key:quartz,count:1});
  assert.equal(inspect().slots[1].count,1);
  assert.equal(inspect().slots[0],null);
});

test('blocked output and unsupported legacy inputs do not consume fuel or silently replace slots',t=>{
  for (const items of [
    [raw(82,0,1),raw(327,1,1),raw(172,2,64)],
    [raw(82,0,1),raw(327,1,1),raw(172,2,1,{tag:{display:{Name:'Метка'}}})],
    [raw(14,0,3),raw(327,1,1)],
  ]) {
    const {action,advance,edit,checkpoint}=fixture(t,items);
    const before=action('container_open').container;
    advance(20_000);
    assert.deepEqual(action('container_read').container,before);
    assert.equal(edit(),undefined);
    assert.equal(checkpoint(),undefined);
  }
});

test('breaking a lit furnace ends its progress and replacing it starts a new batch',t=>{
  const {action,edit,inspect,transfer,advance,checkpoint}=fixture(t,[raw(82,0,1),raw(327,1,1)]);
  action('container_open');
  advance(7_050);
  assert.ok(checkpoint().cook>100);
  const removed=action('remove',{expectedRevision:edit().revision}).changes[0];
  assert.equal(checkpoint(),undefined);
  action('place',{cell:'legacy:61:0',creative:true,against:{...position,y:0},
    hit:{x:4.5,y:1,z:4.5},expectedRevision:removed.revision});
  action('inventory_give',{key:clay,count:1,slot:0});
  transfer(endpoint('inventory',0),endpoint('storage',0));
  advance(20_000);
  assert.equal(inspect().slots[2],null);
  assert.equal(inspect().slots[0].count,1);
  assert.equal(checkpoint(),undefined);
});

test('automation accepts recipe input from above, fuel from a side and extracts outputs and empty buckets below',t=>{
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const cell={...position,cell:'legacy:61:3',object:{type:'Furnace',data:{Items:[raw(327,1,1)]}}};
  const devices=createContainers({store,inventory:{},getCell:()=>cell,creativeBlocks:new Set([clay]),
    creativeItems:new Map([[lava,{id:327}],[bucket,{id:325}]])});
  const view=devices.deviceView(cell);
  assert.deepEqual(devices.deviceSlots(view,0,true),[2]);
  assert.equal(devices.insertDevice(view,{key:clay,count:1},2),null);
  assert.equal(devices.insertDevice(view,{key:charcoal,count:1},1),null);
  const loaded=devices.insertDevice(view,{key:clay,count:1},1).cell;
  assert.equal(devices.deviceView(loaded).slots[0].key,clay);
  const used=devices.furnaceChange(view,[null,{key:bucket,count:1},null],true);
  const extracted=devices.extractDevice(devices.deviceView(used),1);
  assert.deepEqual(extracted.stack,{key:bucket,count:1});
  assert.deepEqual(devices.deviceSlots(devices.deviceView(used),0,true),[2,1]);
});

test('legacy fuels have native burn durations and empty buckets are reusable',()=>{
  const ticks=key=>furnaceFuelTicks({key,count:1});
  assert.deepEqual([charcoal,lava,bucket,'legacy:173:0','legacy:126:0','legacy:5:0','legacy:6:0',
    'creative:268:0','creative:280:0','creative:369:0'].map(ticks),[1600,20000,0,16000,150,300,100,200,100,2400]);
});
