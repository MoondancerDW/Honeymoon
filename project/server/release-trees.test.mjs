import assert from 'node:assert/strict';
import {test} from 'node:test';
import {blockKey} from '../world/block-interactions.mjs';
import {releaseBlock} from '../world/vanilla-release.mjs';
import {boneMeal} from '../world/release-trees.mjs';
import * as geometry from '../world/geometry.mjs';
import {createGame} from './game.mjs';
import {createSurvival} from './survival.mjs';
import {openStore} from './store.mjs';

const stem=[5,1,5];
const sapling=species=>blockKey(releaseBlock.sapling,species);
const log=species=>blockKey(releaseBlock.log,species);
const leaves=species=>blockKey(releaseBlock.leaves,species);

function fixture(t,source,planted=[]) {
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const user=store.createPlayer().id;
  const dirt='legacy:3:0';
  const base={hash:'tree-test',catalog:new Set([dirt,...source.values()]),
    manifest:{spawn:[5.5,1,8.5],bounds:{minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15}},
    inBounds:(...coords)=>coords.every(value=>value>=0 && value<16),
    getCell(x,y,z) { return {key:source.get([x,y,z].join(',')) ?? (y===0?dirt:'air'),object:null}; }};
  for (const [x,y,z,cell] of planted) store.atomic(()=>store.writeEdit({x,y,z,cell,object:null,revision:store.nextRevision()},
    JSON.stringify(base.getCell(x,y,z)),user));
  let now=Date.now(), request=0;
  const survival=createSurvival(store,'creative');
  const game=createGame(base,store,geometry,{modules:[],allowRemoval:true,survival,clock:()=>now,
    creativeItems:new Map([[boneMeal,{id:351,damage:15}]])});
  game.session(user);
  const action=(type,body={})=>game.action(user,{type,x:stem[0],y:stem[1],z:stem[2],expectedRevision:0,
    requestId:`tree-use-${++request}`,...body});
  assert.equal(action('inventory_give',{key:boneMeal,slot:0,count:2}).status,200);
  survival.setMode(user,'game');
  return {store,user,action,advance(delta) {now+=delta;return game.advance();},
    itemCount:()=>game.session(user).inventory.slots[0]?.count};
}

test('bonemeal grows acacia in survival with one sapling and consumes one item',t=>{
  const {action,store,user}=fixture(t,new Map([['5,1,5',sapling(0)]]));
  const result=action('interact');
  assert.equal(result.status,200,JSON.stringify(result.output));
  assert.equal(result.output.inventory.slots[0].count,1);
  assert.equal(store.getEdit(...stem).cell,log(0));
  assert.equal(store.getEditOwner(...stem),user);
  assert.ok(result.output.changes.some(change=>change.cell===leaves(0)));
});

test('dark oak requires four saplings; blocked growth leaves materials and bonemeal intact',t=>{
  const map=new Map([['5,1,5',sapling(1)]]);
  const {action,store,itemCount}=fixture(t,map);
  assert.equal(action('interact').output.error,'dark_oak_needs_square');
  assert.equal(itemCount(),2);
  map.set('5,1,4',sapling(1));
  map.set('6,1,4',sapling(1));
  map.set('6,1,5',sapling(1));
  map.set('5,4,5','legacy:1:0');
  assert.equal(action('interact').output.error,'tree_obstructed');
  assert.equal(itemCount(),2);
  assert.equal(store.getEdit(...stem),undefined);
  map.delete('5,4,5');
  const result=action('interact');
  assert.equal(result.status,200,JSON.stringify(result.output));
  assert.equal(result.output.inventory.slots[0].count,1);
  for (const x of [5,6]) for (const z of [4,5]) assert.equal(store.getEdit(x,1,z).cell,log(1));
});

test('a planted release sapling grows on the periodic engine with a clear sky',t=>{
  const {advance,store,user}=fixture(t,new Map([['10,1,5','legacy:6:0']]),[[...stem,sapling(0)]]);
  advance(179_000);
  assert.equal(store.getEdit(...stem).cell,sapling(0));
  advance(1_000);
  assert.equal(store.getEdit(...stem).cell,log(0));
  assert.equal(store.getEditOwner(...stem),user);
  assert.equal(store.getEdit(10,1,5),undefined);
});
