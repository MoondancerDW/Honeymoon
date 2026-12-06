import {blockKey,blockState} from './block-interactions.mjs';
import {releasedWoodDoors} from './vanilla-release.mjs';

export const woodenDoor = 64;
export const ironDoor = 71;
const doorItems = new Map([[woodenDoor,324],[ironDoor,330],...releasedWoodDoors.map(([id,item])=>[id,item])]);
export const doorIds = [...doorItems.keys()];
export const isDoor = id => doorItems.has(id);
export const isWoodenDoor = id => id!==ironDoor && isDoor(id);
const doorTints = new Map(releasedWoodDoors.map(([id,,,,,tint])=>[id,tint]));
export const doorTint = id => doorTints.get(id);
const replaceable = new Set([8,9,10,11,31,32,51,78,106]);
export const doorClearance = cell => cell.cell === null || replaceable.has(blockState(cell)[0]);

export function doorPair(current, read) {
  const [id, meta] = blockState(current);
  if (!isDoor(id)) return null;
  const {x,y,z} = current;
  const lower = meta & 8 ? read(x,y-1,z) : current;
  const upper = meta & 8 ? current : read(x,y+1,z);
  const [lowerId, lowerMeta] = blockState(lower);
  const [upperId, upperMeta] = blockState(upper);
  return lowerId === id && upperId === id && lowerMeta < 8 && upperMeta >= 8 && upperMeta < 16
    ? {lower,upper,lowerMeta,id} : null;
}

export function doorItem(id) {
  return {key:`creative:${doorItems.get(id)}:0`,cell:blockKey(id,0),count:1};
}

export function doorOrientation(yaw) {
  // Java yaw 180° and web yaw zero both look north, with opposite rotation signs.
  return Math.floor(3.5 - yaw * 2 / Math.PI) & 3;
}
