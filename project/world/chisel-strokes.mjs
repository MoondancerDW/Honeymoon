import {shapedChiselBrush} from './chisel-shapes.mjs';
import {mergeVoxelBoxes,voxelPieceAt,VOXEL_COUNT} from './voxel-chisel.mjs';

const pieceBounds = new WeakMap();

export function shapedChiselCut(voxels,index,face,{id,size,rotation}) {
  const piece = voxelPieceAt(voxels,index);
  if (piece?.id !== id || piece.size !== size) return shapedChiselBrush(index,id,size,face,rotation,{inward:true});
  if (!pieceBounds.has(piece)) {
    const samples = new Uint8Array(VOXEL_COUNT);
    for (const sample of piece.indices) samples[sample] = 1;
    pieceBounds.set(piece,mergeVoxelBoxes(samples));
  }
  return {indices:piece.indices,boxes:pieceBounds.get(piece)};
}
