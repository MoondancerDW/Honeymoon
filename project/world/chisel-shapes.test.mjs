import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chiselShapeGroups,chiselShapeIcon,chiselShapeRotationCount,isChiselShape,shapedChiselBrush} from './chisel-shapes.mjs';
import {voxelCoordinate,voxelIndex} from './voxel-chisel.mjs';

const upward=[0,1,0];
const axes=['x','y','z'];
const nativeVolume={
  plate:depth=>64*depth,hollow:depth=>48*depth,edge:width=>8*width**2,
  corner:width=>width**3,post:width=>8*width**2,
};
const extent=(boxes,axis)=>[
  Math.min(...boxes.map(box=>box[axis+'0'])),Math.max(...boxes.map(box=>box[axis+'1'])),
];
const volume=boxes=>boxes.reduce((sum,box)=>sum+axes.reduce((size,axis)=>size*(box[axis+'1']-box[axis+'0'])*8,1),0);

test('all catalog forms use native eighth-grid footprints and preserve the existing cubes',()=>{
  assert.deepEqual(chiselShapeGroups.map(({id,sizes})=>[id,[...sizes]]),[
    ['cube-1',[1]],['cube-2',[2]],['plate',[1,2,3,4,5,6,7]],['hollow',[1,2,3,4,5,6,7]],
    ['edge',[1,2,3,4,5,6,7]],['corner',[1,2,3,4,5,6,7]],['post',[2,4,6]],
  ]);
  for (const {id,sizes} of chiselShapeGroups) for (const size of sizes) {
    const icon=chiselShapeIcon(id,size);
    assert.ok(icon.every(box=>Object.values(box).every(value=>value>=0 && value<=1 && Number.isInteger(value*8))));
    if (!nativeVolume[id]) {
      assert.equal(isChiselShape(id,size),false);
      assert.equal(volume(icon),size**3);
      continue;
    }
    assert.equal(isChiselShape(id,size),true);
    const brush=shapedChiselBrush(0,id,size,upward);
    assert.deepEqual(brush.boxes,icon);
    assert.equal(volume(icon),nativeVolume[id](size),id);
    assert.equal(new Set(brush.indices).size,nativeVolume[id](size),id);
  }
  assert.equal(chiselShapeIcon('post',3),null);
  assert.equal(isChiselShape('plate',8),false);
  assert.equal(isChiselShape('unknown',1),false);
});

test('plates face all six sides and panels leave a precise centered hole through their full thickness',()=>{
  for (const normal of [0,1,2]) for (const sign of [-1,1]) {
    const face=[0,0,0], target=[4,4,4];
    face[normal]=sign;
    target[normal]=sign>0?0:7;
    const at=voxelIndex(...target);
    const plate=shapedChiselBrush(at,'plate',3,face);
    const panel=shapedChiselBrush(at,'hollow',3,face);
    const expected=sign>0?[0,3/8]:[5/8,1];
    assert.deepEqual(extent(plate.boxes,axes[normal]),expected);
    assert.deepEqual(extent(panel.boxes,axes[normal]),expected);
    assert.equal(panel.boxes.length,4);
    assert.equal(panel.indices.includes(at),false);
    const tangent=[0,1,2].filter(axis=>axis!==normal);
    assert.ok(panel.indices.map(voxelCoordinate).every(x=>tangent.some(axis=>x[axis]<2 || x[axis]>=6)));
  }
});

test('edges and posts rotate using distinct native axes',()=>{
  const index=voxelIndex(4,0,4);
  const widths=brush=>axes.map(axis=>extent(brush.boxes,axis).reduce((min,max)=>max-min));
  assert.equal(chiselShapeRotationCount('edge'),2);
  assert.equal(chiselShapeRotationCount('post'),3);
  const edge=rotation=>shapedChiselBrush(index,'edge',2,upward,rotation);
  assert.deepEqual(widths(edge(0)),[1,.25,.25]);
  assert.deepEqual(widths(edge(1)),[.25,.25,1]);
  assert.deepEqual(edge(2),edge(0));
  const post=rotation=>shapedChiselBrush(index,'post',2,upward,rotation);
  assert.deepEqual(widths(post(0)),[.25,1,.25]);
  assert.deepEqual(widths(post(1)),[1,.25,.25]);
  assert.deepEqual(widths(post(2)),[.25,.25,1]);
  assert.deepEqual(extent(post(0).boxes,'x'),[3/8,5/8]);
  assert.deepEqual(extent(post(0).boxes,'z'),[3/8,5/8]);
  assert.deepEqual(extent(post(1).boxes,'y'),[0,2/8]);
  assert.deepEqual(post(-1),post(2));
});

test('placement rejects overflow and removal clips only the inward depth at the cell boundary',()=>{
  const index=voxelIndex(7,1,7);
  assert.equal(shapedChiselBrush(index,'corner',4,[1,0,0]),null);
  const interior=voxelIndex(6,1,7);
  const eraser=shapedChiselBrush(interior,'corner',4,[-1,0,0],0,{inward:true});
  assert.deepEqual(eraser.boxes,[{x0:.75,y0:0,z0:.5,x1:1,y1:.5,z1:1}]);
  assert.equal(eraser.indices.length,2*4*4);
  assert.ok(eraser.indices.includes(interior));
  assert.deepEqual(shapedChiselBrush(index,'plate',1,[1,0,0]).boxes,[{x0:.875,y0:0,z0:0,x1:1,y1:1,z1:1}]);
  assert.equal(shapedChiselBrush(-1,'plate',1,upward),null);
  assert.equal(shapedChiselBrush(index,'plate',1,[1,1,0]),null);
  assert.equal(shapedChiselBrush(index,'plate',1,upward,1.5),null);
});
