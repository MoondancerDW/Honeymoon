import {blockState} from '../world/block-interactions.mjs';
import {releaseBlock} from '../world/vanilla-release.mjs';

const fallingIds=new Set([12,13,releaseBlock.redSand]);
const fallThrough=new Set([8,9,10,11,51]);
const gravity=.04, drag=.98, tickMs=50;

export const isFallingBlock=cell=>fallingIds.has(blockState(cell)[0]);

function passable(cell) {
  const key=cell?.cell??cell?.key;
  return !cell?.object && !cell?.parts?.length && !cell?.voxels &&
    (!key || key==='air' || fallThrough.has(blockState(cell)[0]));
}

// Falling-block gravity is independent of the rate of the daylight clock.
function durationFor(distance) {
  let velocity=0, traveled=0, ticks=0;
  while (traveled<distance) {
    velocity+=gravity;
    traveled+=velocity;
    velocity*=drag;
    ticks++;
  }
  return Math.max(ticks,1)*tickMs;
}

export function createFallingBlocks({read,canWrite,isOccupied=()=>false,clock=Date.now,minY=0}) {
  const effectsFor=({x,fromY,z,toY,cell,duration})=>[
    {type:'falling-block',cell,position:[x,fromY,z],toY,duration},
  ];

  function destination(x,y,z) {
    while (y>minY && canWrite(x,y-1,z) && passable(read(x,y-1,z))) y--;
    return {toY:y,voided:y===minY};
  }

  function flight(details,fromY,{toY,voided},now) {
    const duration=durationFor(fromY-toY+(voided?1:0));
    const pending={...details,fromY,toY,voided,startedAt:now,at:now+duration,duration};
    return {pending,effects:effectsFor(pending)};
  }

  function begin([x,y,z],owner,now=clock()) {
    if (!canWrite(x,y,z)) return;
    const source=read(x,y,z);
    if (!isFallingBlock(source) || source.object || source.parts?.length || source.voxels) return;
    const target=destination(x,y,z);
    if (target.toY===y && !target.voided) return;
    return {
      cells:[{x,y,z,cell:source.fluid==='water'?'legacy:9:0':source.fluid==='lava'?'legacy:11:0':null,object:null}],
      ...flight({x,z,cell:source.cell,owner,originY:y},y,target,now),
    };
  }

  function settle(pending,now=clock()) {
    if (now<pending.at) return;
    const {x,z,fromY,toY,cell,owner}=pending;
    const target=destination(x,fromY,z);
    if (target.toY<toY) return {cells:[],...flight(pending,toY,target,now)};
    const y=target.toY;
    if (!target.voided && canWrite(x,y,z) && passable(read(x,y,z)) && !isOccupied(x,y,z,cell)) {
      return {cells:[{x,y,z,cell,object:null,moveOwner:owner}],effects:[]};
    }
    const position=[x,y,z];
    return {cells:[],effects:[],drops:[{cell,position}]};
  }

  return {begin,settle};
}
