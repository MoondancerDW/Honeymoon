import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGame} from './game.mjs';
import {openStore} from './store.mjs';
import {registerMechanics} from './mechanics.mjs';
import * as geometry from '../world/geometry.mjs';
import {blockKey} from '../world/block-interactions.mjs';
import {releaseBlock,vanillaReleaseItems} from '../world/vanilla-release.mjs';

const point=(x,y,z)=>({x,y,z});
const stone='legacy:1:0';
const chest='legacy:54:3';
const sourceItem={id:1,Damage:0,Count:2,Slot:0};
const tile=(key,type,...items)=>({key,object:{type,data:{Items:items}}});

function fixture(t,placements) {
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const beds=new Map(placements.map(([x,y,z,cell])=>[[x,y,z].join(','),cell]));
  const getCell=(x,y,z)=>beds.get([x,y,z].join(','))??{key:y===0?stone:'air',object:null};
  const catalog=new Set([stone,chest,blockKey(releaseBlock.hopper,0),...placements.map(([, , ,cell])=>cell.key)]);
  const base={hash:'vanilla-release-storage',catalog,getCell,manifest:{
    spawn:[5.5,1,4.5],bounds:{minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15},compositions:{},
  },inBounds:(...coords)=>coords.every(value=>value>=0&&value<=15)};
  let time=0;
  const game=createGame(base,store,geometry,{allowRemoval:true,creativeBlocks:catalog,clock:()=>time,
    creativeItems:new Map(vanillaReleaseItems.map(item=>[item.key,item])),
    modules:registerMechanics(base,store,geometry).filter(module=>module.id!=='diagnostic')});
  const player=store.createPlayer().id;
  game.session(player);
  let serial=0;
  const action=(type,target,fields)=>game.action(player,{type,...target,requestId:`release-storage-${++serial}`,
    expectedRevision:store.getEdit(target.x,target.y,target.z)?.revision??0,...fields});
  const advance=now=>{time=now;return game.advance();};
  const contents=(x,y,z)=>store.getEdit(x,y,z)?.object?.data?.Items??getCell(x,y,z).object?.data?.Items;
  return {action,advance,contents,game,player,store};
}

test('hopper pulls and pushes one stack unit per cooldown and locks on a signal',t=>{
  const {action,advance,contents,store}=fixture(t,[[5,1,7,tile(chest,'Chest')],[5,3,7,tile(chest,'Chest',sourceItem)],
    [6,2,7,{key:'legacy:69:5'}]]);
  const put=action('place',point(5,2,7),{cell:blockKey(releaseBlock.hopper,0),against:point(5,1,7),yaw:0});
  assert.equal(put.status,200,JSON.stringify(put.output));
  assert.equal(put.output.changes[0].cell,blockKey(releaseBlock.hopper,0));
  advance(0);
  assert.equal(contents(5,2,7)[0].Count,1);
  assert.equal(contents(5,3,7)[0].Count,1);
  assert.equal(advance(399),null);
  advance(400);
  assert.equal(contents(5,1,7)[0].Count,1);
  assert.equal(contents(5,2,7)[0].Count,1);
  assert.deepEqual(contents(5,3,7),[]);
  assert.equal(action('interact',point(6,2,7)).status,200);
  assert.equal(store.getEdit(5,2,7).cell,blockKey(releaseBlock.hopper,8));
  advance(800);
  assert.equal(contents(5,2,7)[0].Count,1);
  assert.equal(contents(5,1,7)[0].Count,1);
});

test('dropper uses a rising signal to insert one item into the facing chest',t=>{
  const dropper=blockKey(releaseBlock.dropper,5);
  const {action,advance,contents}=fixture(t,[[7,1,6,tile(dropper,'Dropper',sourceItem)],
    [8,1,6,tile(chest,'Chest')],[7,2,6,{key:'legacy:69:5'}]]);
  assert.equal(action('interact',point(7,2,6)).status,200);
  assert.equal(advance(199),null);
  advance(200);
  assert.equal(contents(7,1,6)[0].Count,1);
  assert.equal(contents(8,1,6)[0].Count,1);
  advance(700);
  assert.equal(contents(7,1,6)[0].Count,1);
});

test('dropper preserves an item as a world drop when the facing cell has no inventory',t=>{
  const dropper=blockKey(releaseBlock.dropper,5);
  const {action,advance,game,player,contents}=fixture(t,[[7,1,6,tile(dropper,'Dropper',sourceItem)],
    [7,2,6,{key:'legacy:69:5'}]]);
  assert.equal(action('interact',point(7,2,6)).status,200);
  advance(200);
  assert.equal(contents(7,1,6)[0].Count,1);
  const [emitted]=game.droppedItemSnapshot(player);
  assert.equal(emitted.item.key,stone);
  assert.equal(emitted.item.count,1);
});

test('new wooden door item places both halves with the matching material and opens by hand',t=>{
  const {action}=fixture(t,[]);
  const place=action('place',point(5,1,7),{cell:'legacy:196:0',creativeItem:'creative:430:0',yaw:0,
    against:point(5,0,7),hit:point(5.5,1,7.5)});
  assert.equal(place.status,200,JSON.stringify(place.output));
  assert.deepEqual(place.output.changes.map(cell=>cell.cell),['legacy:196:3','legacy:196:8']);
  const open=action('interact',point(5,2,7));
  assert.equal(open.status,200,JSON.stringify(open.output));
  assert.deepEqual(open.output.changes.map(cell=>cell.cell),['legacy:196:7','legacy:196:8']);
});

test('a double-height plant has one lower identity and breaks from either half',t=>{
  const {action}=fixture(t,[[5,0,7,{key:'legacy:2:0',object:null}]]);
  const place=action('place',point(5,1,7),{cell:blockKey(releaseBlock.tallPlant,5),yaw:0,
    against:point(5,0,7),hit:point(5.5,1,7.5)});
  assert.equal(place.status,200,JSON.stringify(place.output));
  assert.deepEqual(place.output.changes.map(cell=>cell.cell),['legacy:175:5','legacy:175:8']);
  const remove=action('remove',point(5,2,7));
  assert.equal(remove.status,200,JSON.stringify(remove.output));
  assert.deepEqual(remove.output.changes.map(cell=>[cell.y,cell.cell]),[[2,null],[1,null]]);
});

test('a matching new slab merges at its exposed half-face into the original material',t=>{
  const cell=blockKey(releaseBlock.woodSlab,1);
  const {action}=fixture(t,[[5,1,7,{key:cell,object:null}]]);
  const result=action('place',point(5,1,7),{cell,yaw:0,against:point(5,1,7),hit:point(5.5,1.5,7.5)});
  assert.equal(result.status,200,JSON.stringify(result.output));
  assert.equal(result.output.changes[0].cell,blockKey(releaseBlock.doubleWoodSlab,1));
});

test('unsupported red sand settles to the first solid floor as a persistent block',t=>{
  const cell=blockKey(releaseBlock.redSand,0);
  const {action,advance,store}=fixture(t,[[6,3,7,{key:stone,object:null}]]);
  const placed=action('place',point(5,3,7),{cell,yaw:0,against:point(6,3,7),hit:point(6,3.5,7.5)});
  assert.equal(placed.status,200,JSON.stringify(placed.output));
  assert.equal(advance(99),null);
  const departed=advance(100);
  assert.deepEqual(departed.changes.map(change=>[change.y,change.cell]),[[3,null]]);
  const flight=departed.effects.find(effect=>effect.type==='falling-block');
  assert.equal(flight.toY,1);
  assert.ok(flight.duration>0);
  assert.equal(advance(100+flight.duration-1),null);
  const settled=advance(100+flight.duration);
  assert.deepEqual(settled.changes.map(change=>[change.y,change.cell]),[[1,cell]]);
  assert.equal(store.getEdit(5,1,7).cell,cell);
});
