import {coverBoxes} from './geometry.mjs';
import {VOXEL_COUNT,VOXEL_SIZE,voxelCoordinate,voxelIndex} from './voxel-chisel.mjs';

const eighths=Object.freeze([1,2,3,4,5,6,7]);
export const chiselShapeGroups=Object.freeze([
  {id:'cube-1',label:'Куб 1/8',sizes:Object.freeze([1])},
  {id:'cube-2',label:'Куб 1/4',sizes:Object.freeze([2])},
  {id:'plate',label:'Пластина',sizes:eighths},
  {id:'hollow',label:'Полая панель',sizes:eighths},
  {id:'edge',label:'Ребро',sizes:eighths},
  {id:'corner',label:'Уголок',sizes:eighths},
  {id:'post',label:'Стойка',sizes:Object.freeze([2,4,6])},
].map(Object.freeze));

const groups=new Map(chiselShapeGroups.map(group=>[group.id,group]));
const axes=['x','y','z'];
const tangents=[[2,1],[0,2],[0,1]];
const cornerAndEdgeKinds=[null,0,1,3,2,4,5,6];
const native={
  plate:{slot:0,kinds:[null,0,1,6,2,7,8,9]},
  hollow:{slot:0,kinds:[null,3,4,10,5,11,12,13]},
  edge:{slot:14,kinds:cornerAndEdgeKinds},
  corner:{slot:6,kinds:cornerAndEdgeKinds},
  post:{slot:26,kinds:[null,null,0,null,1,null,2]},
};
const patterns=new Map();

export function isChiselShape(id,size) {
  return Object.hasOwn(native,id) && groups.get(id).sizes.includes(size);
}

export function chiselShapeRotationCount(id) {
  return id==='edge'?2:id==='post'?3:1;
}

function eighthPattern(id,size) {
  const key=id+':'+size;
  if (!patterns.has(key)) {
    const form=Object.hasOwn(native,id) ? native[id] : null;
    const bounds=form ? coverBoxes([{slot:form.slot,shape:form.kinds[size],material:0}]).map(box=>
      [...axes.map(axis=>box[axis+'0']*VOXEL_SIZE),...axes.map(axis=>box[axis+'1']*VOXEL_SIZE)]) :
      [[0,0,0,size,size,size]];
    patterns.set(key,bounds);
  }
  return patterns.get(key);
}

function localBox([x0,y0,z0,x1,y1,z1]) {
  return {x0:x0/VOXEL_SIZE,y0:y0/VOXEL_SIZE,z0:z0/VOXEL_SIZE,
    x1:x1/VOXEL_SIZE,y1:y1/VOXEL_SIZE,z1:z1/VOXEL_SIZE};
}

export function chiselShapeIcon(id,size) {
  if (!groups.get(id)?.sizes.includes(size)) return null;
  return eighthPattern(id,size).map(localBox);
}

function shapeAxes(id,normal,rotation) {
  const [u,v]=tangents[normal];
  if (id==='edge' && rotation===1) return [v,normal,u];
  if (id==='post' && rotation===1) return [normal,u,v];
  if (id==='post' && rotation===2) return [u,v,normal];
  return [u,normal,v];
}

export function shapedChiselBrush(index,id,size,face,rotation=0,{inward=false}={}) {
  if (!Number.isInteger(index) || index<0 || index>=VOXEL_COUNT ||
      !isChiselShape(id,size) || !Number.isSafeInteger(rotation) ||
      !Array.isArray(face) || face.length!==3 || face.some(value=>![-1,0,1].includes(value)) ||
      face.filter(Boolean).length!==1) return null;
  const normal=face.findIndex(Boolean);
  const direction=face[normal]*(inward?-1:1);
  const count=chiselShapeRotationCount(id);
  const order=shapeAxes(id,normal,((rotation%count)+count)%count);
  const pattern=eighthPattern(id,size).map(bounds=>{
    const oriented=[];
    for (const [source,axis] of order.entries()) {
      oriented[axis]=bounds[source];
      oriented[axis+3]=bounds[source+3];
    }
    return oriented;
  });
  const low=axes.map((_,axis)=>Math.min(...pattern.map(box=>box[axis])));
  const high=axes.map((_,axis)=>Math.max(...pattern.map(box=>box[axis+3])));
  const dimensions=high.map((value,axis)=>value-low[axis]);
  const target=voxelCoordinate(index);
  const anchor=direction>0?target[normal]:target[normal]+1-dimensions[normal];
  if (!inward && (anchor<0 || anchor+dimensions[normal]>VOXEL_SIZE)) return null;

  const shift=target.map((value,axis)=>{
    if (axis===normal) return anchor-low[axis];
    if (id==='post') return 0;
    const centered=value-Math.floor((dimensions[axis]-1)/2);
    return Math.max(0,Math.min(VOXEL_SIZE-dimensions[axis],centered))-low[axis];
  });
  const bounds=pattern.map(box=>box.map((value,axis)=>
    Math.max(0,Math.min(VOXEL_SIZE,value+shift[axis%3])))).filter(box=>axes.every((_,axis)=>box[axis]<box[axis+3]));
  const indices=[];
  for (const [x0,y0,z0,x1,y1,z1] of bounds) {
    for (let y=y0;y<y1;y++) for (let z=z0;z<z1;z++) for (let x=x0;x<x1;x++) {
      indices.push(voxelIndex(x,y,z));
    }
  }
  return indices.length ? {indices:indices.sort((a,b)=>a-b),boxes:bounds.map(localBox)} : null;
}
