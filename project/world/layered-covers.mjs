import {chiselMaterialShape,coverBoxes} from './geometry.mjs';
import {decodeVoxels,mergeVoxelBoxes,voxelIndex,voxelLayers,VOXEL_COUNT,voxelKey} from './voxel-chisel.mjs';

const cache=new WeakMap();
const empty=[];

// Keep source pieces independent and resolve visual ownership on the shared eighth grid.
// In particular, a newer piece can cover and reveal another without rewriting its shape.
export function layeredCoverVolume(cell) {
  const {key,parts,voxels}=cell ?? {};
  const coverCell=key==='legacy:750:0' || key?.startsWith('cover:750:0:');
  if (!coverCell && key!==voxelKey) return null;
  const sourceParts=parts?.length ? parts : empty;
  const layers=voxelLayers(voxels);
  if (!(sourceParts.length && (voxels || sourceParts.some(part=>part.layer)) || layers)) return null;
  const identity=voxels || sourceParts;
  const previous=cache.get(identity);
  if (previous?.parts===sourceParts) return previous;
  const samples=new Uint16Array(VOXEL_COUNT);
  const solids=new Uint8Array(VOXEL_COUNT);
  const shapes=[];
  if (voxels) {
    const original=decodeVoxels(voxels);
    const materialShapes=voxels.materials.map(chiselMaterialShape);
    const indexes=new Map();
    for (let index=0;index<VOXEL_COUNT;index++) {
      const material=original?.[index];
      if (!material) continue;
      const layer=layers?.[index] ?? 0;
      const identifier=material + ':' + layer;
      if (!indexes.has(identifier)) {
        indexes.set(identifier,shapes.push({...materialShapes[material-1],layer,voxelLayer:true,
          surfaceMaterial:voxels.materials[material-1]}));
      }
      samples[index]=indexes.get(identifier);
      solids[index]=Number(materialShapes[material-1].solid);
    }
  }
  const owners=new Map();
  for (const box of coverBoxes(sourceParts)) {
    if (!owners.has(box.partSlot)) {
      owners.set(box.partSlot,shapes.push({...box,layer:box.layer ?? 0,surfaceMaterial:`cover:${box.material}`}));
    }
    const owner=owners.get(box.partSlot);
    for (let y=box.y0*8;y<box.y1*8;y++) for (let z=box.z0*8;z<box.z1*8;z++) for (let x=box.x0*8;x<box.x1*8;x++) {
      const index=voxelIndex(x,y,z);
      solids[index]=1;
      const previousLayer=shapes[samples[index]-1]?.layer ?? -1;
      if ((box.layer ?? 0)>previousLayer) samples[index]=owner;
    }
  }
  const opaque=samples.every(value=>shapes[value-1]?.mode==='opaque' && shapes[value-1].solid);
  const volume={parts:sourceParts,samples,shapes,solids,opaque,layered:true};
  cache.set(identity,volume);
  return volume;
}

export function layeredSelection(volume) {
  return volume.selection ??= mergeVoxelBoxes(volume.samples.slice(),value=>volume.shapes[value-1]);
}

export function layeredCollision(volume) {
  return volume.collision ??= mergeVoxelBoxes(volume.solids.slice());
}
