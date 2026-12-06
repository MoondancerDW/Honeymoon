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
const sapling=(species,ready=false)=>blockKey(releaseBlock.sapling,species|(ready?8:0));
const log=species=>blockKey(releaseBlock.log,species);
const leaves=species=>blockKey(releaseBlock.leaves,species);
const point=([x,y,z])=>({x,y,z});

function fixture(t,source) {
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const user=store.createPlayer().id;
  const dirt='legacy:3:0';
  const base={hash:'tree-test',catalog:new Set([dirt,sapling(0),sapling(1),...source.values()]),
    manifest:{spawn:[5.5,1,8.5],bounds:{minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15}},
    inBounds:(...coords)=>coords.every(value=>value>=0 && value<16),
    getCell(x,y,z) { return {key:source.get([x,y,z].join(',')) ?? (y===0?dirt:'air'),object:null}; }};
  let now=Date.now(), request=0, ticks=0, frozen=false;
  const survival=createSurvival(store,'creative',{now:()=>now});
  const game=createGame(base,store,geometry,{modules:[],allowRemoval:true,survival,clock:()=>now,
    daylight:()=>({tick:6000,frozen,weather:'clear'}),growthTicks:()=>ticks,randomWorld:()=>0,
    creativeItems:new Map([[boneMeal,{id:351,damage:15}]])});
  game.session(user);
  const action=(type,body={})=>{
    const location={...point(stem),...body};
    const result=game.action(user,{type,...location,expectedRevision:game.worldEdit.read(location).revision,
      requestId:`tree-use-${++request}`});
    if (result.status===200) game.didCommit(result.output);
    return result;
  };
  assert.equal(action('inventory_give',{key:boneMeal,slot:0,count:2}).status,200);
  survival.setMode(user,'game');
  return {store,user,action,
    creative(){survival.setMode(user,'creative');},
    freeze(value){frozen=value;},
    advance(delta) {ticks+=delta;now+=Math.max(1,delta)*100;return game.advance();},
    itemCount:()=>game.session(user).inventory.slots[0]?.count??0};
}

test('two successful bonemeal actions mark the acacia before growing it and consume one item each',t=>{
  const {action,store,user,itemCount}=fixture(t,new Map([['5,1,5',sapling(0)]]));
  const first=action('interact');
  assert.equal(first.status,200,JSON.stringify(first.output));
  assert.equal(itemCount(),1);
  assert.equal(store.getEdit(...stem).cell,sapling(0,true));
  assert.equal(first.output.changes.length,1);
  const next=action('interact');
  assert.equal(next.status,200,JSON.stringify(next.output));
  assert.equal(itemCount(),0);
  assert.equal(store.getEdit(...stem).cell,log(0));
  assert.equal(store.getEditOwner(...stem),user);
  assert.ok(next.output.changes.some(change=>change.cell===leaves(0)));
});

test('a ready dark oak needs four saplings; obstructed growth consumes no meal and leaves existing blocks',t=>{
  const map=new Map([['5,1,5',sapling(1,true)]]);
  const {action,store,itemCount}=fixture(t,map);
  assert.equal(action('interact').output.error,'cannot_fertilize');
  assert.equal(itemCount(),2);
  map.set('5,1,4',sapling(1));
  map.set('6,1,4',sapling(1));
  map.set('6,1,5',sapling(1));
  map.set('5,4,5','legacy:1:0');
  assert.equal(action('interact').output.error,'cannot_fertilize');
  assert.equal(itemCount(),2);
  assert.equal(store.getEdit(...stem),undefined);
  map.delete('5,4,5');
  const result=action('interact');
  assert.equal(result.status,200,JSON.stringify(result.output));
  assert.equal(result.output.inventory.slots[0].count,1);
  for (const x of [5,6]) for (const z of [4,5]) assert.equal(store.getEdit(x,1,z).cell,log(1));
});

test('a placed sapling grows on successive random ticks and stays at its current stage while time is frozen',t=>{
  const {advance,store,user,action,creative,freeze}=fixture(t,new Map());
  creative();
  const placed=action('place',{cell:sapling(0),against:{x:5,y:0,z:5},hit:{x:5.5,y:1,z:5.5}});
  assert.equal(placed.status,200,JSON.stringify(placed.output));
  assert.equal(store.getEdit(...stem).cell,sapling(0));
  advance(0);
  assert.equal(store.getEdit(...stem).cell,sapling(0));
  advance(1);
  assert.equal(store.getEdit(...stem).cell,sapling(0,true));
  freeze(true);
  advance(2000);
  assert.equal(store.getEdit(...stem).cell,sapling(0,true));
  freeze(false);
  advance(1);
  assert.equal(store.getEdit(...stem).cell,log(0));
  assert.equal(store.getEditOwner(...stem),user);
});
