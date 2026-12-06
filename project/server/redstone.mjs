import { blockState, buttonDuration, pressurePlate, signalSides, weightedPlate } from '../world/block-interactions.mjs';
import { containerSpec } from '../world/containers.mjs';
import { doorIds,isDoor } from '../world/doors.mjs';
import { itemStackLimit } from '../world/item-stack.mjs';
import { railFor } from '../world/rails.mjs';
import { cellAddress } from './base.mjs';

const horizontal = signalSides.slice(2);
const offset = (a, b, y = 0) => [a[0] + b[0], a[1] + b[1] + y, a[2] + b[2]];
const address = point => cellAddress(...point);
const repeater = id => id === 93 || id === 94;
export const comparator = id => id === 149 || id === 150;
const poweredRail = id => id === 27 || id === 157;
const torch = id => id === 75 || id === 76;
const dial = [3, 4, 2, 5];
const attached = [0, 5, 4, 3, 2, 1, 1, 0];
const allSides = [0, 1, 2, 3, 4, 5];
const NOT_NORMAL_CUBE = new Set([
  8, 9, 10, 11, 18, 20, 27, 28, 30, 34, 52, 54, 55, 64, 65, 66, 69, 70, 71, 72, 75, 76, 77, 79, 85, 90, 92,
  93, 94, 95, 96, 101, 102, 107, 113, 116, 117, 118, 120, 122, 130, 138, 139, 143, 145, 146, 147, 148, 149, 150,
  151, 152, 154, 157, 750, 765, 768,...doorIds,
]);
const receiverIds = new Set([23,25,27,29,33,75,76,93,94,96,107,123,124,149,150,154,157,158,756,757,758,759,768,...doorIds]);
const analogContainers = new Set([23,54,61,62,117,146,154,158]);
const strength = value => Math.max(0,Math.min(15,Math.trunc(value)||0));
export const comparatorSignal = cell => strength(cell?.object?.data?.OutputSignal);

function cellView(cell, compositions) {
  return {key: cell?.cell ?? 'air', object: cell?.object, parts: compositions?.[cell?.cell]?.parts};
}

export function redstone(getCell, geometry, compositions) {
  const block = point => blockState(getCell(...point));
  function cube(point) {
    const cell = getCell(...point);
    const [id] = blockState(cell);
    if (!id || NOT_NORMAL_CUBE.has(id)) return false;
    const view = cellView(cell, compositions);
    const boxes = geometry.shapeFor(view);
    const box = boxes[0];
    return boxes.length === 1 && box.mode === 'opaque' && box.solid
      && box.x0 === 0 && box.y0 === 0 && box.z0 === 0 && box.x1 === 1 && box.y1 === 1 && box.z1 === 1;
  }
  function ports(point) {
    const above = offset(point, signalSides[1]);
    return horizontal.flatMap(delta => {
      const adjacent = offset(point, delta);
      if (cube(adjacent)) return cube(above) ? [] : [offset(adjacent, signalSides[1])];
      return [adjacent, offset(adjacent, signalSides[0])];
    }).filter(point => block(point)[0] === 55);
  }
  function wireSides(point) {
    const above = offset(point, signalSides[1]);
    return horizontal.map((delta, direction) => {
      const neighbor = offset(point, delta);
      const [id, meta] = block(neighbor);
      if (repeater(id) || comparator(id)) return ((dial[meta & 3] - 2) >> 1) === (direction >> 1);
      if (poweredRail(id) || id === 28 || id === 55 || id === 69 || id===146 || id===151 || id===152 ||
          buttonDuration(id) || pressurePlate(id) || torch(id)) return true;
      return cube(neighbor)
        ? !cube(above) && block(offset(neighbor, signalSides[1]))[0] === 55
        : block(offset(neighbor, signalSides[0]))[0] === 55;
    });
  }
  function output(point, side, strong = false, dust = true) {
    const cell = getCell(...point);
    const [id, meta] = blockState(cell);
    if (id === 69 || buttonDuration(id)) return (meta & 8) && (!strong || attached[meta & 7] === side) ? 15 : 0;
    if (id===152 || id===151) return strong ? 0 : id===152 ? 15 : strength(meta);
    if (pressurePlate(id) || id === 28 || id===146) {
      if (strong && side!==1) return 0;
      if (weightedPlate(id)) return strength(meta);
      if (id===146) return strength(cell.object?.data?.TrappedPower);
      return (id===28 ? meta & 8 : meta) ? 15 : 0;
    }
    if (id === 76) return (strong ? side === 0 : attached[meta & 7] !== side) ? 15 : 0;
    if (id === 94) return dial[meta & 3] === side ? 15 : 0;
    if (comparator(id)) return (id===150 || meta & 8) && dial[meta & 3]===side ? comparatorSignal(cell) : 0;
    if (id !== 55 || !meta || !dust) return 0;
    if (side === 1) return meta;
    if (side < 2) return 0;
    const links = wireSides(point);
    const direction = (side ^ 1) - 2;
    const perpendicular = (direction & 2) ^ 2;
    // A single connection still draws a straight wire across the block. Its open end
    // powers receivers on that axis, but a corner has links on both axes.
    return links.every(link => !link) || ((links[direction] || links[direction ^ 1]) &&
      !links[perpendicular] && !links[perpendicular + 1]) ? meta : 0;
  }
  function cubePower(point,dust=true) {
    return Math.max(...signalSides.map((delta,side)=>output(offset(point,delta),side,true,dust)));
  }
  function input(point, side, dust = true) {
    const neighbor=offset(point,signalSides[side]);
    return cube(neighbor) ? cubePower(neighbor,dust) : output(neighbor,side,false,dust);
  }
  function power(point,dust=true,sides=allSides) {
    let level=0;
    for (const side of sides) {
      level=Math.max(level,input(point,side,dust));
      if (level===15) break;
    }
    return level;
  }
  const powered=(point,dust=true,sides=allSides)=>sides.some(side=>input(point,side,dust)>0);
  function rearInput(point, meta) {
    const side = dial[meta & 3];
    const behind = offset(point, signalSides[side]);
    const [id, level] = block(behind);
    // Repeaters accept dust from behind even when it presents no branch in that direction.
    return id===55 ? level : input(point,side);
  }
  const repeaterInput=(point,meta)=>rearInput(point,meta)>0;
  function analogInput(point) {
    const cell=getCell(...point), [id,meta]=blockState(cell);
    const data=cell?.object?.data;
    if (id===92) return Math.max(0,14-2*meta);
    if (id===84) return strength((data?.RecordItem?.id??data?.Record??0)-2255);
    if (!analogContainers.has(id)) return;
    const spec=containerSpec(cell);
    if (!spec) return 0;
    const cells=[cell];
    if (id===54 || id===146) {
      const partner=horizontal.map(delta=>getCell(...offset(point,delta))).find(other=>blockState(other)[0]===id);
      if (partner) cells.push(partner);
      if (cells.some(({x,y,z})=>cube([x,y+1,z]))) return 0;
    }
    let total=0;
    for (const {object} of cells) {
      const raw=object?.data?.[spec.field];
      if (!Array.isArray(raw)) continue;
      const slots=new Set();
      for (const item of raw) {
        if (!Number.isInteger(item?.Slot)||item.Slot<0||item.Slot>=spec.size||slots.has(item.Slot)||
            !Number.isInteger(item.id)||item.id<=0||!Number.isInteger(item.Count)||item.Count<=0) continue;
        slots.add(item.Slot);
        const key=item.HoneymoonStack?.key??`creative:${item.id}:${item.Damage??0}`;
        total+=Math.min(1,item.Count/itemStackLimit(key));
      }
    }
    return total ? Math.floor(1+14*total/(spec.size*cells.length)) : 0;
  }
  function comparatorInput(point,meta) {
    const side=dial[meta & 3], delta=signalSides[side];
    const behind=offset(point,delta);
    let rear=analogInput(behind)??rearInput(point,meta);
    if (rear<15 && cube(behind)) rear=analogInput(offset(behind,delta))??rear;
    const start=side<4?4:2;
    const lateral=Math.max(...[start,start+1].map(side=>{
      const neighbor=offset(point,signalSides[side]);
      const [id,meta]=block(neighbor);
      return id===55?meta:output(neighbor,side);
    }));
    return meta & 4 ? Math.max(0,rear-lateral) : rear>=lateral ? rear : 0;
  }
  function repeaterLocked(point, meta) {
    const forward = dial[meta & 3];
    const start = forward < 4 ? 4 : 2;
    return [start, start + 1].some(side => {
      const neighbor = offset(point, signalSides[side]);
      const [id]=block(neighbor);
      return (id===94||comparator(id))&&output(neighbor,side)>0;
    });
  }
  function torchPowered(point, meta) {
    const side = attached[meta & 7];
    const support = offset(point, signalSides[side ^ 1]);
    if (!cube(support)) return output(support, side ^ 1, true)>0;
    return cubePower(support)>0;
  }
  function railPorts(point) {
    const rail = railFor(getCell(...point));
    if (!poweredRail(rail?.id)) return [];
    return rail.ends.flatMap(([x,rise,z]) => {
      const nextX = point[0] + 2 * x - 1, nextZ = point[2] + 2 * z - 1, level = point[1] + rise;
      for (const y of [level,level - 1]) {
        const other = railFor(getCell(nextX,y,nextZ));
        if (other?.id === rail.id && other.ends.some(([a,b,c]) => a === 1 - x && c === 1 - z && b + y === level)) {
          return [[nextX,y,nextZ]];
        }
      }
      return [];
    });
  }
  function poweredRailInput(point) {
    const queue = [[point,0]], seen = new Set([address(point)]);
    for (let i = 0; i < queue.length; i++) {
      const [cell,depth] = queue[i];
      if (powered(cell)) return true;
      if (depth >= 8) continue;
      for (const next of railPorts(cell)) {
        const key = address(next);
        if (!seen.has(key)) { seen.add(key); queue.push([next,depth + 1]); }
      }
    }
    return false;
  }
  return { block, ports, power, powered, railPorts, poweredRailInput, repeaterInput, repeaterLocked, torchPowered, comparatorInput };
}

export function affectedCircuit(sources, lookup) {
  const receivers = new Map(), wires = new Map();
  const changes = sources.slice();
  const seen = new Set(sources.map(address));
  for (let index = 0; index < changes.length; index++) {
    const origin = changes[index];
    const points = signalSides.flatMap(delta => {
      const one = offset(origin, delta);
      return [one, ...signalSides.map(next => offset(one, next))];
    });
    for (const point of points) {
      const [id, meta] = lookup.block(point);
      if (receiverIds.has(id)) {
        const receiver = isDoor(id) && (meta & 8) ? offset(point, signalSides[0]) : point;
        receivers.set(address(receiver), receiver);
      }
    }
    // Component extent stops at repeaters; their output starts the next component.
    const direct = lookup.block(origin)[0] === 55 ? lookup.ports(origin) : points.filter(point => lookup.block(point)[0] === 55);
    if (lookup.block(origin)[0] === 55) wires.set(address(origin), origin);
    for (const point of direct) {
      const key = address(point);
      if (seen.has(key)) continue;
      seen.add(key);
      changes.push(point);
    }
  }
  const rails = [...receivers.values()].filter(point => poweredRail(lookup.block(point)[0]));
  const depths = new Map(rails.map(point => [address(point),0]));
  for (let i = 0; i < rails.length; i++) {
    const depth = depths.get(address(rails[i]));
    if (depth >= 8) continue;
    for (const point of lookup.railPorts(rails[i])) {
      const key = address(point);
      if (depths.has(key)) continue;
      depths.set(key,depth + 1);
      rails.push(point);
      receivers.set(key,point);
    }
  }
  return { wires, receivers };
}

export function wireLevels(wires, lookup) {
  const levels = new Map();
  const queue = [];
  for (const [key, point] of wires) {
    const level=lookup.power(point,false);
    if (!level) continue;
    levels.set(key,level);
    queue.push(point);
  }
  for (let i = 0; i < queue.length; i++) {
    const point = queue[i], power = levels.get(address(point)) - 1;
    if (!power) continue;
    for (const neighbor of lookup.ports(point)) {
      const key = address(neighbor);
      if ((levels.get(key) ?? 0) >= power) continue;
      levels.set(key, power);
      queue.push(neighbor);
    }
  }
  return levels;
}
