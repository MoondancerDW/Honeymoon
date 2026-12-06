import {blockKey,blockState} from '../world/block-interactions.mjs';
import {fluidState} from '../world/fluid-state.mjs';
import {growthLimit,harvestCrops,leafIds,logIds,orchardFruit,plantSapling,standardCropOnFarmland,
  stemFruit,treeSoil} from '../world/plant-life.mjs';
import {treeGrowth} from '../world/tree-growth.mjs';
import {releaseBlock} from '../world/vanilla-release.mjs';

const horizontal=[[1,0],[-1,0],[0,1],[0,-1]];
const sides3=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const cocoaMount=[[0,1],[-1,0],[0,-1],[1,0]];
const vineFaces=[[0,1,1],[-1,0,2],[0,-1,4],[1,0,8]];
const ground=new Set([2,3,releaseBlock.dirt,110]);
const sand=new Set([12,releaseBlock.redSand]);
const air=cell=>{
  const key=typeof cell==='string'?cell:cell?.cell??cell?.key;
  return (!key||key==='air') && !cell?.fluid && !cell?.object && !cell?.voxels && !cell?.parts?.length;
};
const water=cell=>{
  const liquid=fluidState(cell);
  return liquid?.kind==='water'&&!liquid.fake;
};
const idOf=cell=>blockState(cell)[0];
const roll=(random,count)=>Math.min(count-1,Math.floor(random()*count));

export function isPlantTickCell(cell) {
  const [id,meta]=blockState(cell);
  if (cell?.voxels||cell?.parts?.length) return false;
  const limit=growthLimit(id);
  if (limit!==undefined) return meta<limit || stemFruit[id]!==undefined;
  if (leafIds.has(id)) return Boolean(meta&8)&&!(meta&4);
  return [2,39,40,60,81,83,106,110,127].includes(id)||Boolean(plantSapling(cell));
}

// Undefined delegates unknown terrain decor to its existing support rules.
export function knownPlantSupport(cell,x,y,z,read) {
  const [id,meta]=blockState(cell), base=idOf(read(x,y-1,z));
  if (plantSapling(cell)) return treeSoil.has(base);
  if (standardCropOnFarmland(id)) return base===60;
  if (id===115) return base===88;
  if (id===127) {
    const [dx,dz]=cocoaMount[meta&3], [trunk,variant]=blockState(read(x+dx,y,z+dz));
    return trunk===17&&(variant&3)===3;
  }
  if (id===81) return (sand.has(base)||base===81)&&horizontal.every(([dx,dz])=>{
    const side=read(x+dx,y,z+dz);
    const sideId=idOf(side);
    return air(side)||water(side)||[31,32,37,38,39,40,50,51,59,106,111].includes(sideId);
  });
  if (id===83) return base===83 || (treeSoil.has(base)||sand.has(base)) &&
    horizontal.some(([dx,dz])=>water(read(x+dx,y-1,z+dz)));
  if (id===39||id===40) return ground.has(base)||[1,4,18,243].includes(base);
  if (orchardFruit.has(id)&&id!==3968) return leafIds.has(idOf(read(x,y+1,z)));
  return undefined;
}

function cropChance(x,y,z,id,read) {
  let speed=1;
  for (let dx=-1;dx<=1;dx++) for (let dz=-1;dz<=1;dz++) {
    const [soil,moisture]=blockState(read(x+dx,y-1,z+dz));
    if (soil===60) speed+=(moisture>0?3:1)/(dx||dz?4:1);
  }
  const cropAt=(dx,dz)=>idOf(read(x+dx,y,z+dz))===id;
  const horizontalRow=cropAt(-1,0)||cropAt(1,0);
  const verticalRow=cropAt(0,-1)||cropAt(0,1);
  if (horizontalRow&&verticalRow || [-1,1].some(dx=>[-1,1].some(dz=>cropAt(dx,dz)))) speed/=2;
  return Math.floor(25/speed)+1;
}

function hydrate(x,y,z,meta,{read,rain,solid},edit) {
  if (solid(x,y+1,z)) return edit(x,y,z,3,0);
  let wet=rain(x,y+1,z);
  for (let dx=-4;dx<=4&&!wet;dx++) for (let dz=-4;dz<=4&&!wet;dz++) {
    wet=water(read(x+dx,y,z+dz))||water(read(x+dx,y+1,z+dz));
  }
  if (wet) return meta<7 ? edit(x,y,z,60,7) : [];
  if (meta>0) return edit(x,y,z,60,meta-1);
  return standardCropOnFarmland(idOf(read(x,y+1,z))) ? [] : edit(x,y,z,3,0);
}

function spreadGround(x,y,z,id,{read,light,solid,random},edit) {
  if (light(x,y+1,z)<4&&solid(x,y+1,z)) return edit(x,y,z,3,0);
  if (light(x,y+1,z)<9) return [];
  const changes=new Map();
  for (let attempt=0;attempt<4;attempt++) {
    const nx=x+roll(random,3)-1,ny=y+roll(random,5)-3,nz=z+roll(random,3)-1;
    const [soil,variant]=blockState(read(nx,ny,nz));
    if (soil===3&&variant===0&&light(nx,ny+1,nz)>=4&&!solid(nx,ny+1,nz)) {
      for (const change of edit(nx,ny,nz,id,0)) changes.set(`${nx},${ny},${nz}`,change);
    }
  }
  return [...changes.values()];
}

function decayLeaf(x,y,z,{read},edit) {
  const pending=[[x,y,z,0]], seen=new Set();
  for (let index=0;index<pending.length;index++) {
    const [px,py,pz,distance]=pending[index];
    if (distance===4) continue;
    for (const [dx,dy,dz] of sides3) {
      const nx=px+dx,ny=py+dy,nz=pz+dz, key=`${nx},${ny},${nz}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const id=idOf(read(nx,ny,nz));
      if (logIds.has(id)) {
        const [leaf,meta]=blockState(read(x,y,z));
        return edit(x,y,z,leaf,meta&~8);
      }
      if (leafIds.has(id)) pending.push([nx,ny,nz,distance+1]);
    }
  }
  return edit(x,y,z,0);
}

function stripVines(x,y,z,meta,{read,solid},edit) {
  const over=read(x,y+1,z), inherited=idOf(over)===106?blockState(over)[1]:0;
  let attached=0;
  for (const [dx,dz,bit] of vineFaces) if (solid(x+dx,y,z+dz)||(inherited&bit)) attached|=meta&bit;
  if (!attached&&!solid(x,y+1,z)&&idOf(over)!==106) return edit(x,y,z,0);
  return attached!==meta ? edit(x,y,z,106,attached) : null;
}

function stagedColumn(x,y,z,id,meta,{read},fertilized,edit) {
  if (!air(read(x,y+1,z))) return [];
  let height=1;
  while (height<3&&idOf(read(x,y-height,z))===id) height++;
  if (height>=3) return [];
  if (fertilized||meta>=15) {
    const next=edit(x,y+1,z,id,0);
    return next.length ? [...next,...edit(x,y,z,id,0)] : [];
  }
  return edit(x,y,z,id,meta+1);
}

function nearbyCount(x,y,z,id,read) {
  let count=0;
  for (let dx=-4;dx<=4;dx++) for (let dz=-4;dz<=4;dz++) for (let dy=-1;dy<=1;dy++) {
    if (idOf(read(x+dx,y+dy,z+dz))===id&&++count>=5) return count;
  }
  return count;
}

function mushroom(x,y,z,id,meta,context,fertilized,edit) {
  const {read,light,random}=context;
  if (fertilized) {
    if (!(meta&1)) return edit(x,y,z,id,1);
    const height=4+roll(random,3), kind=id===39?99:100;
    const stem=Array.from({length:height},(_,index)=>[x,y+index,z,10]);
    const canopy=[];
    for (let dx=-2;dx<=2;dx++) for (let dz=-2;dz<=2;dz++) {
      if (Math.abs(dx)===2&&Math.abs(dz)===2) continue;
      canopy.push([x+dx,y+height,z+dz,(dx<0?0:dx===0?1:2)+(dz<0?0:dz===0?3:6)+1]);
    }
    const plan=[];
    for (const [nx,ny,nz,variant] of [...stem,...canopy]) {
      if ((nx!==x||ny!==y||nz!==z)&&!air(read(nx,ny,nz))) return [];
      const next=edit(nx,ny,nz,kind,variant);
      if (!next.length) return [];
      plan.push(...next);
    }
    return plan;
  }
  if (roll(random,25)!==0||nearbyCount(x,y,z,id,read)>=5) return [];
  for (let attempt=0;attempt<5;attempt++) {
    const nx=x+roll(random,3)-1,ny=y+roll(random,2)-roll(random,2),nz=z+roll(random,3)-1;
    if (!air(read(nx,ny,nz)) || !knownPlantSupport({cell:blockKey(id,0)},nx,ny,nz,read)) continue;
    const [floor,variant]=blockState(read(nx,ny-1,nz));
    if (floor===110||floor===releaseBlock.dirt&&variant===2||light(nx,ny,nz)<13) return edit(nx,ny,nz,id,0);
  }
  return [];
}

function fertilizeGrass(x,y,z,{read,random},edit) {
  const changes=new Map();
  for (let attempt=0;attempt<16;attempt++) {
    const nx=x+(attempt===0?0:roll(random,7)-3),nz=z+(attempt===0?0:roll(random,7)-3);
    if (idOf(read(nx,y,nz))!==2||!air(read(nx,y+1,nz))) continue;
    const flower=roll(random,8)===0;
    for (const change of edit(nx,y+1,nz,flower?37:31,flower?0:1)) changes.set(`${nx},${nz}`,change);
  }
  return [...changes.values()];
}

function nextStage(id,meta,fertilized) {
  if (fertilized && (harvestCrops.has(id)||orchardFruit.has(id))) return meta<4?4:7;
  return meta+1;
}

function growth(point,options,fertilized) {
  const {x,y,z}=point;
  const {read,random=Math.random,light=()=>15,rain=()=>false,canWrite=()=>true}=options;
  const solid=options.solid??((px,py,pz)=>{
    const target=read(px,py,pz), id=idOf(target);
    return !air(target)&&!fluidState(target)&&!plantSapling(target)&&growthLimit(id)===undefined&&
      !leafIds.has(id)&&![20,30,31,32,37,38,39,40,50,78,81,83,106,111,127,160].includes(id);
  });
  const context={read,random,light,rain,solid};
  const cell=read(x,y,z);
  if (cell?.parts?.length||cell?.voxels) return [];
  const [id,meta]=blockState(cell);
  const edit=(nx,ny,nz,nextId,nextMeta=0)=>{
    const current=read(nx,ny,nz), oldId=idOf(current);
    const value={x:nx,y:ny,z:nz,cell:nextId?blockKey(nextId,nextMeta):null,
      object:oldId===nextId?current?.object??null:null};
    if (oldId===nextId&&current?.fluid) value.fluid=current.fluid;
    return canWrite(value,current)?[value]:[];
  };
  if (id===60) return fertilized?[]:hydrate(x,y,z,meta,context,edit);
  if (id===2||id===110) return fertilized ? id===2?fertilizeGrass(x,y,z,context,edit):[] : spreadGround(x,y,z,id,context,edit);
  if (leafIds.has(id)) return !fertilized&&meta&8&&!(meta&4)?decayLeaf(x,y,z,context,edit):[];
  if (knownPlantSupport(cell,x,y,z,read)===false) return [];

  const sapling=plantSapling(cell);
  if (sapling) {
    if (!fertilized&&(light(x,y+1,z)<9||roll(random,7)!==0)) return [];
    return sapling.ready ? treeGrowth(point,{read,random,canWrite}) : edit(x,y,z,id,sapling.next);
  }
  if (id===39||id===40) return mushroom(x,y,z,id,meta,context,fertilized,edit);
  if (id===106) {
    const detached=stripVines(x,y,z,meta,context,edit);
    if (detached) return fertilized?[]:detached;
    if (!fertilized&&(roll(random,4)!==0||nearbyCount(x,y,z,id,read)>=5)) return [];
    const direction=roll(random,6);
    if (direction===0||fertilized) return air(read(x,y-1,z)) ? edit(x,y-1,z,id,meta) : [];
    const above=direction===1;
    const [dx,dz]=above?[0,0]:horizontal[direction-2];
    const nx=x+dx,ny=y+Number(above),nz=z+dz;
    if (!air(read(nx,ny,nz))) return [];
    let attached=0;
    for (const [sx,sz,bit] of vineFaces) if (solid(nx+sx,ny,nz+sz)) attached|=bit;
    return attached ? edit(nx,ny,nz,id,attached) : [];
  }
  if (id===81||id===83) return stagedColumn(x,y,z,id,meta,context,fertilized,edit);
  if (id===127) {
    if (meta>>2>=2||!fertilized&&roll(random,5)!==0) return [];
    return edit(x,y,z,id,meta+4);
  }

  const limit=growthLimit(id);
  if (limit===undefined) return [];
  const crops=standardCropOnFarmland(id);
  if (!fertilized) {
    if (crops&&(light(x,y+1,z)<9||roll(random,cropChance(x,y,z,id,read))!==0)) return [];
    if (!crops&&roll(random,id===115?10:5)!==0) return [];
  }
  if (meta<limit) return edit(x,y,z,id,Math.min(limit,nextStage(id,meta,fertilized)));
  const fruit=stemFruit[id];
  if (!fruit||fertilized||horizontal.some(([dx,dz])=>idOf(read(x+dx,y,z+dz))===fruit)) return [];
  const [dx,dz]=horizontal[roll(random,4)];
  const destination=read(x+dx,y,z+dz), floor=idOf(read(x+dx,y-1,z+dz));
  return air(destination)&&(floor===60||treeSoil.has(floor)) ? edit(x+dx,y,z+dz,fruit,0) : [];
}

export const planPlantTick=(point,options)=>growth(point,options,false);
export const planBoneMeal=(point,options)=>growth(point,options,true);

// Vanilla queues existing natural leaves for a distance-to-log check when a trunk is removed.
export function markLeavesForDecay({x,y,z},{read,canWrite=()=>true}) {
  const changes=[];
  for (let dx=-4;dx<=4;dx++) for (let dy=-4;dy<=4;dy++) for (let dz=-4;dz<=4;dz++) {
    const nx=x+dx,ny=y+dy,nz=z+dz,current=read(nx,ny,nz);
    const [id,meta]=blockState(current);
    if (!leafIds.has(id)||meta&12||current?.parts?.length||current?.voxels) continue;
    const change={x:nx,y:ny,z:nz,cell:blockKey(id,meta|8),object:current?.object??null,
      ...(current?.fluid&&{fluid:current.fluid})};
    if (canWrite(change,current)) changes.push(change);
  }
  return changes;
}
