import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {blockKey,blockState} from '../world/block-interactions.mjs';
import {emissionOf} from '../world/block-light.mjs';
import {staticOpacity} from '../world/block-light-properties.mjs';
import {readWorldBiomes} from '../world/biomes.mjs';
import {fluidState} from '../world/fluid-state.mjs';
import {releaseBlock} from '../world/vanilla-release.mjs';
import {isOpaqueFullVoxels} from '../world/voxel-chisel.mjs';

const sides=[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
const neighbors=[...sides,[0,-1,0],[0,1,0]];
const offset=([x,y,z],[dx,dy,dz])=>[x+dx,y+dy,z+dz];
const empty=cell=>!(cell?.cell??cell?.key) || (cell.cell??cell.key)==='air';
const plain=cell=>!cell?.object && !cell?.fluid && !cell?.parts?.length && !cell?.voxels;
const keyOf=cell=>cell?.cell??cell?.key;
const coldBiomes=new Set([10,11,12,13,26,30,31,140,158]);
const mountains=new Set([3,20,34,131,162]);
const transparentRoofs=new Set([20,102,releaseBlock.stainedGlass,releaseBlock.stainedPane]);
const opaqueRelease=new Set([releaseBlock.log,releaseBlock.planks,releaseBlock.redSand,releaseBlock.dirt]);
const flammability=new Map([
  [5,20],[17,5],[18,60],[31,100],[37,100],[38,100],[35,30],[47,20],[53,20],[85,20],[96,20],
  [99,15],[100,15],[106,100],[107,20],[125,20],[126,20],[134,20],[135,20],[136,20],
  [163,20],[164,20],[170,20],[171,60],[175,100],[releaseBlock.planks,20],[releaseBlock.log,5],
  [releaseBlock.leaves,60],[releaseBlock.woodSlab,20],[releaseBlock.doubleWoodSlab,20],
]);
const canBurn=cell=>plain(cell)&&flammability.has(blockState(cell)[0]);

export function loadEnvironmentClimate(generated) {
  let biomeAt;
  return (x,y,z)=>{
    if (!biomeAt) {
      try {
        const bytes=readFileSync(join(generated,'weather','biomes.bin'));
        biomeAt=readWorldBiomes(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
      } catch (error) {
        if (error.code!=='ENOENT') throw error;
        biomeAt=()=>undefined;
      }
    }
    const biome=biomeAt(x,z);
    if (biome===undefined) return y>=160;
    return coldBiomes.has(biome) || y>=96 && mountains.has(biome);
  };
}

function opacity(cell) {
  if (cell?.fluid==='water') return 3;
  if (cell?.voxels && isOpaqueFullVoxels(cell.voxels)) return 15;
  const [id]=blockState(cell);
  if (id===releaseBlock.leaves) return 1;
  if (opaqueRelease.has(id)) return 15;
  return Math.min(15,staticOpacity[id]??0);
}

function emission(cell) {
  return Math.max(cell?.fluid==='lava'?15:0,emissionOf(keyOf(cell),cell?.object?.data),
    ...(cell?.voxels?.materials??[]).map(material=>emissionOf(material)));
}

export function createEnvironmentLight({
  read,inBounds=()=>true,minY=0,maxY=255,skyLevel=()=>15,cacheSize=512,ceiling,
}) {
  const columns=new Map();
  function column(x,z) {
    const key=x+','+z;
    const existing=columns.get(key);
    if (existing) return existing;
    const values=new Uint8Array(maxY-minY+1);
    let sunlight=15, roof=minY-1;
    const top=Math.max(minY,Math.min(maxY,ceiling?.(x,z)??maxY));
    if (top<maxY) values.fill(15,top-minY+1);
    for (let y=top;y>=minY && sunlight;y--) {
      const current=read(x,y,z), amount=opacity(current);
      if (roof<y && (amount>0 || transparentRoofs.has(blockState(current)[0]))) roof=y;
      sunlight=Math.max(0,sunlight-amount);
      values[y-minY]=sunlight;
    }
    if (columns.size>=cacheSize) columns.delete(columns.keys().next().value);
    const result={values,roof};
    columns.set(key,result);
    return result;
  }

  function directSky(x,y,z) {
    if (y>maxY) return skyLevel();
    if (y<minY || !inBounds(x,y,z)) return 0;
    return Math.max(0,(column(x,z).values[y-minY]??0)-(15-skyLevel()));
  }

  function flood(x,y,z,includeSky) {
    const at=[x,y,z];
    const current=read(...at);
    let brightest=Math.max(emission(current),includeSky?directSky(...at):0);
    if (brightest===15 || opacity(current)>=15) return brightest;
    const queue=[{point:at,cost:0,cell:current}];
    const visited=new Map([[at.join(','),0]]);
    for (let i=0;i<queue.length;i++) {
      const {point,cost,cell}=queue[i];
      const nextCost=cost+(opacity(cell)||1);
      if (nextCost>7 || 15-nextCost<=brightest) continue;
      for (const step of neighbors) {
        const next=offset(point,step), key=next.join(',');
        if (!inBounds(...next) || (visited.get(key)??Infinity)<=nextCost) continue;
        visited.set(key,nextCost);
        const source=read(...next);
        const level=Math.max(emission(source),includeSky?directSky(...next):0)-nextCost;
        if (level>brightest) brightest=level;
        if (opacity(source)<15) queue.push({point:next,cost:nextCost,cell:source});
      }
    }
    return brightest;
  }

  return {
    lightAt:(x,y,z)=>flood(x,y,z,true),
    blockLightAt:(x,y,z)=>flood(x,y,z,false),
    skyExposed:(x,y,z)=>inBounds(x,minY,z) && y>column(x,z).roof,
    surfaceAt:(x,z)=>column(x,z).roof+1,
    invalidate(changes) {
      for (const {x,z} of changes) columns.delete(x+','+z);
    },
  };
}

export const isEnvironmentTickCandidate=cell=>[51,78,79].includes(blockState(cell)[0]);

export function createEnvironmentTicks({
  read,canWrite,isCold=()=>false,weather=()=>'clear',skyExposed=()=>true,blockLightAt=()=>0,
  topSupports=(x,y,z)=>opacity(read(x,y,z))>=15,random=Math.random,ignites=()=>true,clock=Date.now,
}) {
  const activeFire=new Map();
  const fireKey=([x,y,z])=>x+','+y+','+z;
  const fireDelay=()=>1500+Math.floor(random()*10)*50;

  function track(changes,now=clock()) {
    for (const {x,y,z} of changes) {
      const at=[x,y,z], key=fireKey(at);
      if (blockState(read(...at))[0]!==51 || !canWrite(...at)) activeFire.delete(key);
      else if (!activeFire.has(key)) activeFire.set(key,{at,due:now+fireDelay()});
    }
  }

  function ready(now=clock()) {
    for (const {due} of activeFire.values()) if (due<=now) return true;
    return false;
  }

  function advance(now=clock()) {
    const changes=new Map();
    let processed=0;
    for (const [key,fire] of activeFire) {
      if (fire.due>now) continue;
      if (blockState(read(...fire.at))[0]!==51 || !canWrite(...fire.at)) activeFire.delete(key);
      else {
        fire.due=now+fireDelay();
        const result=sample(fire.at,true);
        for (const cell of result?.cells??[]) changes.set(fireKey([cell.x,cell.y,cell.z]),cell);
      }
      if (++processed===64) break;
    }
    return changes.size ? {cells:[...changes.values()],effects:[]} : null;
  }

  function plan(changes) {
    const cells=changes.map(([position,cell])=>{
      const [x,y,z]=position;
      return {x,y,z,cell,object:null};
    });
    return cells.length ? {cells,effects:[]} : null;
  }

  function burn(at,age) {
    const below=offset(at,[0,-1,0]), support=read(...below);
    const eternal=blockState(support)[0]===87;
    const wet=weather()==='rain' || weather()==='snow';
    if (!eternal && wet && [at,...sides.map(side=>offset(at,side))].some(point=>skyExposed(...point))) {
      return plan([[at,null]]);
    }
    const nearby=neighbors.map(side=>offset(at,side));
    if (!eternal && !topSupports(...below) && !nearby.some(point=>canBurn(read(...point)))) return plan([[at,null]]);
    if (!eternal && !nearby.some(point=>canBurn(read(...point))) && (age>3 || !topSupports(...below))) return plan([[at,null]]);
    const changes=[];
    const nextAge=Math.min(15,age+Math.floor(random()*1.5));
    if (nextAge!==age) changes.push([at,blockKey(51,nextAge)]);
    for (const point of nearby) {
      const target=read(...point);
      const chance=flammability.get(blockState(target)[0]);
      if (!chance || !plain(target) || !canWrite(...point) || !ignites(...point)) continue;
      if (random()*300>=chance) continue;
      const stays=!(wet&&skyExposed(...point)) && random()*(age+10)<5;
      changes.push([point,stays?blockKey(51,Math.min(15,age+Math.floor(random()*1.25))):null]);
    }
    for (const point of nearby) {
      if (!canWrite(...point) || !ignites(...point) || !empty(read(...point)) || wet&&skyExposed(...point)) continue;
      if (neighbors.some(side=>canBurn(read(...offset(point,side)))) && random()*(age+10)<1) {
        changes.push([point,blockKey(51,nextAge)]);
      }
    }
    return plan(changes);
  }

  function sample(at,scheduledFire=false) {
    if (!canWrite(...at)) return null;
    const current=read(...at), [id,meta]=blockState(current);
    if (!plain(current)) return null;
    if (id===51) return scheduledFire || !activeFire.has(fireKey(at)) ? burn(at,meta) : null;
    if (id===78 && (!topSupports(...offset(at,[0,-1,0])) || blockLightAt(...at)>11)) return plan([[at,null]]);
    if (id===79 && blockLightAt(...at)>11-opacity(current)) {
      const below=offset(at,[0,-1,0]);
      const supported=topSupports(...below) || fluidState(read(...below));
      return plan([[at,supported?blockKey(9,0):null]]);
    }
    return null;
  }

  // The coordinate denotes the first exposed cell above the highest surface.
  function precipitate(at) {
    if (!skyExposed(...at)) return null;
    const below=offset(at,[0,-1,0]), support=read(...below);
    const changes=[];
    const conditions=weather();
    const cold=isCold(...below);
    const water=fluidState(support);
    if (cold && plain(support) && water?.kind==='water' && !water.level && !water.falling && !water.fake &&
        canWrite(...below) && blockLightAt(...below)<10 &&
        sides.some(side=>fluidState(read(...offset(below,side)))?.kind!=='water')) {
      changes.push([below,blockKey(79,0)]);
    }
    const surface=blockState(support)[0];
    if ((conditions==='snow' || conditions==='rain' && isCold(...at)) && empty(read(...at)) &&
        canWrite(...at) && blockLightAt(...at)<10 && topSupports(...below) &&
        surface!==79 && surface!==releaseBlock.packedIce && !transparentRoofs.has(surface)) {
      changes.push([at,blockKey(78,0)]);
    }
    return plan(changes);
  }

  return {sample,precipitate,track,ready,advance};
}
