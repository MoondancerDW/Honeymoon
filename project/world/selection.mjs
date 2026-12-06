import {voxelIndex,VOXEL_SIZE} from './voxel-chisel.mjs';

const axes=['x','y','z'];

export function nearerSelection(result,box,previous,previousBox,chiseling) {
  if (!previousBox) return true;
  if (Math.abs(result.length-previous.length)<1e-7) {
    const opposed=result.offset.some((value,axis)=>value && value===-previous.offset[axis]);
    if (opposed && (box.layer || previousBox.layer)) {
      const opaque=box.solid!==false && box.mode==='opaque';
      const previousOpaque=previousBox.solid!==false && previousBox.mode==='opaque';
      if (opaque!==previousOpaque) return opaque;
    }
    const order=(box.layer ?? 0)-(previousBox.layer ?? 0);
    if (order) return order>0;
    if (chiseling && box.solid!==false && previousBox.solid===false) return true;
  }
  return result.length<previous.length;
}

export function voxelOnSelection(cell,hit,face,box) {
  if (!box?.voxelLayer) return;
  const coordinates=axes.map((axis,i)=>{
    const sample=(hit[axis]-cell[axis])*VOXEL_SIZE;
    const near=face[i] ? Math.round(sample)-Number(face[i]>0) : Math.floor(sample);
    return Math.max(box[axis+'0']*VOXEL_SIZE,Math.min(box[axis+'1']*VOXEL_SIZE-1,near));
  });
  return voxelIndex(...coordinates);
}

export function intersectSelection(origin, direction, box, x, y, z, range = 6, exitWhenInside = false) {
  const starts = [x + box.x0, y + box.y0, z + box.z0];
  const ends = [x + box.x1, y + box.y1, z + box.z1];
  let entry = -Infinity, exit = Infinity, face = -1, exitFace = -1;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(direction[axis]) < 1e-9) {
      if (origin[axis] < starts[axis] || origin[axis] > ends[axis]) return null;
      continue;
    }
    const low = (starts[axis] - origin[axis]) / direction[axis];
    const high = (ends[axis] - origin[axis]) / direction[axis];
    if (Math.min(low, high) > entry) {
      entry = Math.min(low, high);
      face = 2 * axis + Number(low > high);
    }
    if (Math.max(low, high) < exit) {
      exit = Math.max(low, high);
      exitFace = 2 * axis + Number(low < high);
    }
    if (entry > exit) return null;
  }
  if (exit < 0 || entry > range || face < 0) return null;
  if (exitWhenInside && entry < 0) {
    if (exit > range) return null;
    face = exitFace;
    entry = exit;
  }
  const offset = [0, 0, 0];
  offset[face >> 1] = face & 1 ? 1 : -1;
  return {length: Math.max(0, entry), offset};
}
