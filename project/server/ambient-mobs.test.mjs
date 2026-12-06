import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAmbientMobs} from './ambient-mobs.mjs';
import {createNpcActors} from './npc-actors.mjs';
import {openStore} from './store.mjs';

const player={id:'viewer',position:{x:50.5,y:65,z:50.5}};
const grass=(x,y,z)=>({cell:y<=64?'legacy:2:0':null});
const section=new Map([[4,true]]);
const base={hash:'ambient-mob-test',inBounds:(x,y,z)=>y>=0&&y<=127,
  loadedTickSections:()=>section.keys(),manifest:{spawn:[0,65,0],bounds:{minY:0,maxY:127}}};

function fixture(t,{models=['Cow','Zombie'],tick=6000,level=15,store}={}) {
  let now=0;
  if (!store) {
    store=openStore(':memory:');
    t.after(()=>store.close());
  }
  const ambient=createAmbientMobs({base,read:grass,store,now:()=>now,random:()=>.1,worldTime:{snapshot:()=>({tick})},
    supported:new Set(models),walk:(_from,target)=>target,lightAt:()=>level,skyExposed:()=>true});
  const actors=createNpcActors({definitions:ambient.definitions,shared:{factions:[]},now:()=>now,
    walk:(_from,target)=>target,visibility:()=>true,damagePlayer:()=>{},random:()=>.1});
  return {store,ambient,actors,step(elapsed,players=[player]) {
    now+=elapsed;
    ambient.prepare(players,actors);
    actors.tick(players);
  }};
}

test('native passive mobs spawn on lit grass outside the exclusion radius and persist separately',t=>{
  const first=fixture(t);
  first.step(2000);
  const [cow]=first.actors.snapshot(player.position);
  assert.equal(first.ambient.definitions.size,1);
  assert.equal(cow.model,'Cow');
  assert.equal(cow.ambient,true);
  assert.ok(Math.hypot(cow.position.x-player.position.x,cow.position.z-player.position.z)>=24);
  const restored=fixture(t,{store:first.store});
  assert.equal(restored.actors.snapshot(player.position)[0]?.id,cow.id);
});

test('hostile mobs spawn in darkness only around active players and despawn when distant',t=>{
  const {step,ambient,actors}=fixture(t,{tick:18000,level:4});
  step(2000,[{...player,spectator:true}]);
  assert.equal(ambient.definitions.size,0);
  step(1000);
  const [zombie]=actors.snapshot(player.position);
  assert.equal(zombie.model,'Zombie');
  step(2000,[{...player,position:{x:600,y:65,z:600}}]);
  assert.equal(ambient.definitions.has(zombie.id),false);
  assert.equal(ambient.definitions.size,1);
});
