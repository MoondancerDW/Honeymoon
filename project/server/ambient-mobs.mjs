import {randomUUID} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {blockState} from '../world/block-interactions.mjs';
import {createEnvironmentLight} from './environment-ticks.mjs';
import {RequestError} from './errors.mjs';

const pasture=[
  ['Cow','Корова',10,1.65,[[363,1,2],[334,0,2]]],
  ['Pig','Свинья',10,1.75,[[319,1,3]]],
  ['Sheep','Овца',8,1.55,[[35,1,1]]],
  ['Chicken','Курица',4,1.85,[[365,1,1],[288,0,2]]],
];
const hostile=[
  ['Zombie','Зомби',20,2.2,[[367,0,2]]],
  ['Spider','Паук',16,2.65,[[287,0,2],[375,0,1]]],
];
const ambientId=/^ambient-[a-f0-9-]+$/;
const byModel=new Map([...pasture,...hostile].map(spec=>[spec[0],spec]));
const pastureIds=new Set(pasture.map(([model])=>model));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const open=cell=>!(cell?.cell??cell?.key) || (cell.cell??cell.key)==='air';
const randomIndex=(choices,random)=>Math.min(choices.length-1,Math.floor(random()*choices.length));
const hasSections=sections=>!sections[Symbol.iterator]().next().done;

export function loadAmbientModels(generated) {
  if (!generated) return new Set();
  try {
    const directory=join(generated,'npcs');
    const {catalog,textures}=JSON.parse(readFileSync(join(directory,'models.json'),'utf8'));
    const available=new Set(textures);
    return new Set(catalog.filter(({id,capture,defaultTexture})=>byModel.has(id) && capture==='native' &&
      available.has(defaultTexture) && /^\/mob\/[a-z0-9_]+\.png$/i.test(defaultTexture) &&
      existsSync(join(directory,id+'.json')) && existsSync(join(directory,'skins',defaultTexture.slice(1)))).map(({id})=>id));
  } catch (error) {
    if (error.code!=='ENOENT') throw error;
    return new Set();
  }
}

export function createAmbientMobs({base,read,store,now,random,worldTime,walk,
  supported,prepareLoot,canSpawnFor=()=>true,lightAt,skyExposed}) {
  const definitions=new Map();
  const supportedPasture=pasture.filter(([model])=>supported.has(model));
  const supportedHostile=hostile.filter(([model])=>supported.has(model));
  const worldEnabled=supportedPasture.length>0 || supportedHostile.length>0;
  let nextHostile=now()+1800, nextPasture=now()+1000, nextCheck=0, nextSave=0, cursor=0;
  let cachedLight, lightRevision, daylit=true;
  const {minY=0,maxY=255}=base.manifest?.bounds??{};
  const start=base.manifest?.spawn;
  function make(spec,position,id='ambient-'+randomUUID(),health=spec[2]) {
    const [model,name,maxHealth,speed,loot]=spec, aggressive=!pastureIds.has(model);
    const drops=loot.map(([item,min,max])=>{
      const count=min+Math.min(max-min,Math.floor(random()*(max-min+1)));
      const block=item===35;
      const key=(block?'legacy:':'creative:')+item+':0';
      return {stack:{key,count,...(block&&{cell:key})},chance:count?100:0};
    });
    return {id,position,name,model,ambient:true,role:'none',job:'none',yaw:random()*Math.PI*2,
      scale:1,health:maxHealth,initialHealth:health,animation:'idle',rotation:'fixed',showName:false,
      equipment:[],held:[],lines:{world:[],kill:[],attack:[]},jobData:{},movement:{mode:'wander',range:16,speed:speed*.55},
      combat:{hostile:aggressive,behavior:aggressive?'attack':'retreat',range:16,speed,interval:1000,
        damage:aggressive?(model==='Zombie'?3:2):0,drops,experience:aggressive?5:1}};
  }

  if (worldEnabled) {
    const saved=store.getState('ambient-mobs','','pastures')?.value;
    if (saved?.world===base.hash && Array.isArray(saved.mobs)) {
      for (const {id,model,position,health} of saved.mobs.slice(0,128)) {
        const {x,y,z}=position??{};
        if (!ambientId.test(id??'') || !pastureIds.has(model) || !supported.has(model) ||
            ![x,y,z,health].every(Number.isFinite) || health<=0 || !base.inBounds(x,y,z)) continue;
        definitions.set(id,make(byModel.get(model),position,id,Math.min(health,byModel.get(model)[2])));
      }
    }
  }

  function save(actors) {
    store.putState('ambient-mobs','','pastures',1,{world:base.hash,mobs:[...definitions.values()].flatMap(npc=>{
      if (!pastureIds.has(npc.model)) return [];
      const current=actors.get(npc.id);
      if (current?.health<=0) return [];
      return [{id:npc.id,model:npc.model,position:current?.position??npc.position,health:current?.health??npc.health}];
    })});
  }

  function spawnAt(pastureSpawn,players,spec,light) {
    const player=players[cursor++%players.length];
    const y0=Math.floor(player.position.y);
    for (let attempt=0;attempt<12;attempt++) {
      const angle=random()*2*Math.PI, radius=25+random()*30;
      const x=Math.floor(player.position.x+Math.sin(angle)*radius);
      const z=Math.floor(player.position.z+Math.cos(angle)*radius);
      if (base.hasPlayableChunk&&!base.hasPlayableChunk(x>>4,z>>4) ||
          base.loadedTickSections&&!hasSections(base.loadedTickSections(x>>4,z>>4))) continue;
      const top=Math.min(y0+7,maxY-2), bottom=Math.max(y0-10,minY+1);
      for (let y=top;y>=bottom;y--) {
        const position={x:x+.5,y,z:z+.5};
        if (!base.inBounds(x,y,z)||!open(read(x,y,z))||!open(read(x,y+1,z))) continue;
        const [floor]=blockState(read(x,y-1,z));
        if (!floor||pastureSpawn&&floor!==2||[8,9,10,11,51,60,78,79,81].includes(floor)) continue;
        if (start&&Math.hypot(x-start[0],z-start[2])<24 ||
            players.some(({position:other})=>distance(position,other)<24) ||
            [...definitions.values()].some(npc=>distance(position,npc.position)<1.5)) continue;
        const level=light.lightAt(x,y,z);
        if (pastureSpawn ? level<9 : level>7) continue;
        const settled=walk ? walk(position,position,{scale:1}) : position;
        if (settled) return make(spec,settled);
      }
    }
  }

  function prepare(players,actors) {
    if (!worldEnabled) return;
    const time=now();
    if (time<nextCheck) return;
    nextCheck=time+1000;
    const visible=players.filter(player=>!player.spectator && canSpawnFor(player.id));
    const tick=worldTime.snapshot().tick;
    const daylight=tick<12000 || tick>=23000;
    daylit=daylight;
    let changed=false, passiveCount=0, hostileCount=0;
    const canSpawnHostile=visible.length>0 && time>=nextHostile && supportedHostile.length;
    const canSpawnPasture=visible.length>0 && time>=nextPasture && supportedPasture.length;
    const revision=store.worldRevision();
    if (!cachedLight || lightRevision!==revision) {
      lightRevision=revision;
      cachedLight=lightAt&&skyExposed ? {lightAt,skyExposed} :
        createEnvironmentLight({read,minY,maxY,inBounds:base.inBounds,skyLevel:()=>daylit?15:4});
    }
    const light=cachedLight;
    for (const [id,npc] of definitions) {
      const actor=actors.get(id);
      const pastoral=pastureIds.has(npc.model);
      if (!actor || actor.health<=0 || !pastoral && !visible.some(player=>distance(player.position,actor.position)<=128)) {
        definitions.delete(id);
        actors.clear(id);
        if (pastoral) changed=true;
        continue;
      }
      if (pastoral) passiveCount++;
      else {
        hostileCount++;
        if (daylight) {
          const position=actor.position;
          const x=Math.floor(position.x),y=Math.floor(position.y+.5),z=Math.floor(position.z);
          if (light.skyExposed(x,y,z)) {
            if (npc.model==='Zombie' && actors.receiveAttack(npc,null,position,time,1)) {
              const loot=npc.combat.drops.filter(({chance})=>chance>0).map(({stack})=>stack);
              try {prepareLoot?.(position,loot)?.();}
              catch (error) {if (!(error instanceof RequestError)) throw error;}
            }
            if (npc.model==='Spider') npc.combat.hostile=false;
          } else if (npc.model==='Spider') npc.combat.hostile=true;
        } else if (npc.model==='Spider') npc.combat.hostile=true;
      }
    }
    if (canSpawnHostile && hostileCount<Math.min(60,visible.length*8)) {
      nextHostile=time+1800;
      const mob=spawnAt(false,visible,supportedHostile[randomIndex(supportedHostile,random)],light);
      if (mob) definitions.set(mob.id,mob);
    }
    if (canSpawnPasture && passiveCount<128) {
      nextPasture=time+20_000;
      const mob=spawnAt(true,visible,supportedPasture[randomIndex(supportedPasture,random)],light);
      if (mob) {
        definitions.set(mob.id,mob);
        changed=true;
      }
    }
    if (changed || passiveCount>0 && visible.length>0 && time>=nextSave) {
      nextSave=time+30_000;
      save(actors);
    }
  }
  return {definitions,prepare};
}
