import {blockState,signalSides} from '../world/block-interactions.mjs';
import {releaseBlock} from '../world/vanilla-release.mjs';
import {cellAddress} from './base.mjs';

const point = cell => [cell.x,cell.y,cell.z];
const sideCell = (cell,side,read) => read(...point(cell).map((value,index)=>value+signalSides[side][index]));
const address = cell => cellAddress(...point(cell));

export function createReleaseStorage({containers,drops,clock}) {
  let nextHopperTick=clock();

  function moveOne(source,sourceFace,target,targetFace,read,chosen) {
    const from=containers.deviceView(source,read), to=containers.deviceView(target,read);
    if (!from || !to) return null;
    const candidates=chosen===undefined ? containers.deviceSlots(from,sourceFace,true) : [chosen];
    for (const slot of candidates) {
      if (!from.slots[slot]) continue;
      const {stack,cell}=containers.extractDevice(from,slot);
      const insertion=containers.insertDevice(to,stack,targetFace);
      if (insertion) return [cell,insertion.cell];
    }
    return null;
  }

  function dropper(current,read) {
    const [,meta]=blockState(current);
    const side=meta&7;
    if (!signalSides[side]) return null;
    const source=containers.deviceView(current,read);
    const occupied=source.slots.flatMap((stack,slot)=>stack?[slot]:[]);
    const position=point(current);
    if (!occupied.length) return {cells:[],effects:[{type:'sound',sound:'click.off',position}]};
    const chosen=occupied[Math.floor(Math.random()*occupied.length)];
    const target=sideCell(current,side,read);
    if (containers.deviceView(target,read)) {
      const cells=moveOne(current,side,target,side^1,read,chosen);
      return cells&&{cells,effects:[]};
    }
    const {stack,cell}=containers.extractDevice(source,chosen);
    const spawned=drops.deviceDrop(stack,position,signalSides[side]);
    return spawned&&{cells:[cell],spawned:[spawned],effects:[{type:'sound',sound:'click.on',position}]};
  }

  function tick(hoppers,read,now) {
    if (!hoppers.size || now<nextHopperTick) return null;
    nextHopperTick=now+400;
    const updates=new Map(), skip=new Set(), collected=new Map();
    const get=(x,y,z)=>updates.get(cellAddress(x,y,z))??read(x,y,z);
    const put=cell=>updates.set(address(cell),cell);
    for (const [key,coords] of hoppers) {
      let hopper=get(...coords);
      const [id,meta]=blockState(hopper), side=meta&7;
      if (id!==releaseBlock.hopper || meta&8 || !signalSides[side] || skip.has(key)) continue;
      const target=sideCell(hopper,side,get);
      const pushed=moveOne(hopper,side,target,side^1,get);
      if (pushed) {
        pushed.forEach(put);
        if (blockState(target)[0]===releaseBlock.hopper) skip.add(address(target));
      }
      hopper=get(...coords);
      const above=sideCell(hopper,1,get);
      if (containers.deviceView(above,get)) {
        moveOne(above,0,hopper,1,get)?.forEach(put);
        continue;
      }
      for (const item of drops.itemsAboveHopper(coords)) {
        if (collected.has(item.key)) continue;
        const inserted=containers.insertDevice(containers.deviceView(hopper,get),item.stack,1);
        if (!inserted) continue;
        put(inserted.cell);
        const count=item.stack.count-inserted.amount;
        collected.set(item.key,count>0?{...item,stack:{...item.stack,count}}:null);
        break;
      }
    }
    return updates.size ? {cells:[...updates.values()],collected,effects:[]} : null;
  }

  return {dropper,tick,ready:(hoppers,now)=>hoppers.size>0 && now>=nextHopperTick};
}
