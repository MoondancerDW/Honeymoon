import {blockKey,blockState} from './block-interactions.mjs';
import {releaseBlock} from './vanilla-release.mjs';

export const boneMeal='creative:351:15';
const square=[[0,0],[1,0],[0,1],[1,1]];
const single=[[0,0]];

export function releaseSapling(cell) {
  const [id,meta]=blockState(cell);
  const species=meta&7;
  return id===releaseBlock.sapling && species<2 ? species : undefined;
}

export function releaseTree(start,{read,hasSoil,canWrite}) {
  const species=releaseSapling(start);
  if (species===undefined) return {error:'no_interaction'};
  const roots=species===1 ? square : single;
  const {y}=start;
  const anchor=roots.map(([dx,dz])=>[start.x-dx,start.z-dz]).find(([x,z])=>
    roots.every(([rx,rz])=>releaseSapling(read(x+rx,y,z+rz))===species));
  if (!anchor) return {error:'dark_oak_needs_square'};
  const [x,z]=anchor;
  if (!roots.every(([dx,dz])=>hasSoil(x+dx,y,z+dz))) return {error:'missing_support'};
  const shape=new Map();
  function add(dx,dy,dz,id) {
    const position=[x+dx,y+dy,z+dz];
    shape.set(position.join(','),{x:position[0],y:position[1],z:position[2],cell:blockKey(id,species),object:null});
  }
  function canopy(level,min,max,shift=0) {
    for (let dx=min;dx<=max;dx++) for (let dz=min;dz<=max;dz++) {
      if (max-min>2 && (dx===min || dx===max) && (dz===min || dz===max)) continue;
      add(dx+shift,level,dz,releaseBlock.leaves);
    }
  }
  if (species===0) {
    canopy(5,-2,2,1);
    canopy(6,-1,1,1);
    for (let dy=0;dy<6;dy++) add(dy<4?0:1,dy,0,releaseBlock.log);
    add(0,4,0,releaseBlock.log);
  } else {
    canopy(5,-1,2);
    canopy(6,-2,3);
    canopy(7,-1,2);
    for (const [dx,dz] of roots) for (let dy=0;dy<7;dy++) add(dx,dy,dz,releaseBlock.log);
  }
  const cells=[...shape.values()];
  if (!cells.every(cell=>canWrite(cell,cell.y===y))) return {error:'tree_obstructed'};
  return {cells,ownerAt:[x,y,z]};
}
