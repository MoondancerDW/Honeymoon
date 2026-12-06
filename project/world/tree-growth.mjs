import {blockKey,blockState} from './block-interactions.mjs';
import {releaseBlock} from './vanilla-release.mjs';
import {leafIds,plantSapling,sameSapling,treeSoil} from './plant-life.mjs';

const square=[[0,0],[1,0],[0,1],[1,1]];
const single=[[0,0]];
const compass=[[1,0],[-1,0],[0,1],[0,-1]];
const empty=cell=>{
  const key=typeof cell==='string'?cell:cell?.cell??cell?.key;
  return (!key||key==='air') && !cell?.fluid && !cell?.object && !cell?.voxels && !cell?.parts?.length;
};

function material(sapling) {
  const {id,variant,species}=sapling;
  if (id===2175) {
    if (variant>=5&&variant<=8) return {logId:2176,leafId:2177,logMeta:variant-5,leafMeta:variant-5};
    return {logId:2163,leafId:variant===3?2166:2164,logMeta:variant<4?variant:0,
      leafMeta:variant===3?1:variant===9?3:variant<3?variant:0};
  }
  if (species==='acacia'||species==='darkOak') return {logId:releaseBlock.log,leafId:releaseBlock.leaves,
    logMeta:Number(species==='darkOak'),leafMeta:Number(species==='darkOak')};
  if (species==='orchard'&&id===3969) return {logId:3968,leafId:18,logMeta:0,leafMeta:0};
  const meta=species==='spruce'?1:species==='birch'?2:species==='jungle'?3:0;
  return {logId:17,leafId:18,logMeta:meta,leafMeta:meta};
}

function heightFor(species,wide,roll) {
  if (wide&&species!=='darkOak') return 13+roll(7);
  switch (species) {
    case 'birch': return 5+roll(3);
    case 'spruce': return 5+roll(4);
    case 'jungle': return 4+roll(7);
    case 'acacia': return 5+roll(3);
    case 'darkOak': return 6+roll(3);
    case 'canopy': return 11+roll(5);
    case 'mangrove': return 7+roll(4);
    case 'robust': return 12+roll(5);
    case 'oak': return roll(10)===0?7+roll(4):4+roll(3);
    default: return 5+roll(3);
  }
}

export function treeGrowth(start,{read,canWrite=()=>true,random=Math.random}) {
  const sapling=plantSapling(read(start.x,start.y,start.z));
  if (!sapling) return [];
  const {species}=sapling;
  const wideSpecies=species==='darkOak'||species==='jungle'||species==='spruce';
  const {y}=start;
  const anchor=wideSpecies && square.map(([dx,dz])=>[start.x-dx,start.z-dz]).find(([x,z])=>
    square.every(([dx,dz])=>sameSapling(sapling,plantSapling(read(x+dx,y,z+dz)))));
  if (species==='darkOak' && !anchor) return [];
  const [x,z]=anchor||[start.x,start.z], roots=anchor?square:single;
  if (!roots.every(([dx,dz])=>treeSoil.has(blockState(read(x+dx,y-1,z+dz))[0]))) return [];

  const roll=count=>Math.min(count-1,Math.floor(random()*count));
  const height=heightFor(species,Boolean(anchor),roll);
  const wood=material(sapling), shape=new Map();
  const address=(dx,dy,dz)=>`${dx},${dy},${dz}`;
  function add(dx,dy,dz,id,meta) {
    shape.set(address(dx,dy,dz),{x:x+dx,y:y+dy,z:z+dz,cell:blockKey(id,meta),object:null});
  }
  function crown(level,radius,cx=0,cz=0,flat=false) {
    const extra=anchor?1:0;
    for (let dx=-radius;dx<=radius+extra;dx++) for (let dz=-radius;dz<=radius+extra;dz++) {
      const corner=(dx===-radius||dx===radius+extra)&&(dz===-radius||dz===radius+extra);
      if (corner&&radius>0&&(flat||roll(2)===0)) continue;
      add(dx+cx,level,dz+cz,wood.leafId,wood.leafMeta);
    }
  }

  const [bendX,bendZ]=species==='acacia'?compass[roll(4)]:[0,0];
  const bent=species==='acacia'?Math.max(1,height-3):height;
  const tip=(height-bent);
  if (species==='spruce') {
    for (let dy=height;dy>=Math.max(2,height-(anchor?9:5));dy--) {
      const distance=height-dy;
      crown(dy,distance===0?0:Math.min(anchor?3:2,Math.ceil(distance/2)));
    }
  } else if (species==='acacia') {
    crown(height-1,3,bendX*tip,bendZ*tip,true);
    crown(height,1,bendX*tip,bendZ*tip);
  } else {
    const radius=anchor||species==='canopy'||species==='robust'?3:2;
    crown(height-2,radius);
    crown(height-1,radius);
    crown(height,Math.max(1,radius-1));
    crown(height+1,1);
  }
  for (const [dx,dz] of roots) {
    for (let dy=0;dy<height;dy++) {
      const shift=Math.max(0,dy-bent+1);
      const tx=dx+bendX*shift,tz=dz+bendZ*shift;
      if (shift) add(tx-bendX,dy,tz-bendZ,wood.logId,wood.logMeta);
      add(tx,dy,tz,wood.logId,wood.logMeta);
    }
  }
  if (species==='orchard' && sapling.id!==3969) {
    for (const [fx,fz] of compass) {
      if (empty(read(x+fx,y+height-3,z+fz))) add(fx,height-3,fz,sapling.id-1,0);
    }
  }

  const changes=[...shape.values()];
  if (!changes.every(edit=>{
    const current=read(edit.x,edit.y,edit.z);
    const [existing]=blockState(current);
    const root=edit.y===y&&roots.some(([dx,dz])=>edit.x===x+dx&&edit.z===z+dz);
    return (empty(current)||leafIds.has(existing)&&!(blockState(current)[1]&4)||
      root&&sameSapling(sapling,plantSapling(current))) && canWrite(edit,current);
  })) return [];

  for (const [dx,dz] of roots) {
    const soil=read(x+dx,y-1,z+dz);
    if (blockState(soil)[0]===2) {
      const settled={x:x+dx,y:y-1,z:z+dz,cell:blockKey(3,0),object:null};
      if (canWrite(settled,soil)) changes.push(settled);
    }
  }
  return changes;
}
