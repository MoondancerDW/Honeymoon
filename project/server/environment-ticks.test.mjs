import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createEnvironmentLight,createEnvironmentTicks} from './environment-ticks.mjs';
import {createFallingBlocks,isFallingBlock} from './falling-blocks.mjs';

function testWorld(entries) {
  const cells=new Map(entries);
  const read=(x,y,z)=>({cell:cells.get([x,y,z].join(','))??null});
  const put=(point,cell)=>cells.set(point.join(','),cell);
  const apply=({cells:updates})=>{
    for (const {x,y,z,cell} of updates) put([x,y,z],cell);
  };
  return {read,put,apply};
}

test('light distinguishes facing the sky from transparent rain cover and invalidates after an edit',()=>{
  const {read,put}=testWorld([
    ['2,5,2','legacy:20:0'],['3,5,2','legacy:1:0'],['3,4,2','legacy:50:5'],
  ]);
  const light=createEnvironmentLight({read,maxY:7,skyLevel:()=>12});
  assert.equal(light.skyExposed(2,4,2),false);
  assert.equal(light.lightAt(2,4,2),13);
  assert.equal(light.blockLightAt(3,4,2),14);
  assert.equal(light.skyExposed(3,4,2),false);
  assert.equal(light.surfaceAt(3,2),6);
  put([3,5,2],null);
  light.invalidate([{x:3,z:2}]);
  assert.equal(light.skyExposed(3,4,2),true);
});

test('exposed shoreline sources freeze and precipitation places snow, while block light melts them',()=>{
  const {read,apply}=testWorld([
    ['1,0,1','legacy:1:0'],['1,1,1','legacy:9:0'],['2,0,1','legacy:2:0'],
  ]);
  let light=0;
  const simulation=createEnvironmentTicks({read,canWrite:()=>true,isCold:()=>true,weather:()=>'rain',blockLightAt:()=>light});
  apply(simulation.precipitate([1,2,1]));
  apply(simulation.precipitate([2,1,1]));
  assert.equal(read(1,1,1).cell,'legacy:79:0');
  assert.equal(read(1,2,1).cell,null);
  assert.equal(read(2,1,1).cell,'legacy:78:0');
  light=12;
  apply(simulation.sample([1,1,1]));
  apply(simulation.sample([2,1,1]));
  assert.equal(read(1,1,1).cell,'legacy:9:0');
  assert.equal(read(2,1,1).cell,null);
});

test('rain extinguishes ordinary fire and dry fire respects protected fuels',()=>{
  const {read,apply}=testWorld([
    ['1,1,1','legacy:51:0'],['1,0,1','legacy:1:0'],['2,1,1','legacy:5:0'],['0,1,1','legacy:5:0'],
    ['6,1,1','legacy:51:0'],['6,0,1','legacy:1:0'],
  ]);
  let weather='clear';
  const simulation=createEnvironmentTicks({read,weather:()=>weather,canWrite:x=>x>0,random:()=>0});
  apply(simulation.sample([1,1,1]));
  assert.equal(read(2,1,1).cell,'legacy:51:0');
  assert.equal(read(0,1,1).cell,'legacy:5:0');
  weather='rain';
  apply(simulation.sample([6,1,1]));
  assert.equal(read(6,1,1).cell,null);
});

test('sand, red sand and gravel use airborne state before settling through liquid',()=>{
  assert.equal(isFallingBlock('legacy:12:0'),true);
  assert.equal(isFallingBlock('legacy:3308:0'),true);
  assert.equal(isFallingBlock('legacy:13:0'),true);
  const {read,apply}=testWorld([
    ['2,6,2','legacy:13:0'],['2,1,2','legacy:9:0'],['2,0,2','legacy:1:0'],
  ]);
  const simulation=createFallingBlocks({read,canWrite:()=>true,minY:0});
  const takeoff=simulation.begin([2,6,2],'builder',1000);
  apply(takeoff);
  assert.equal(read(2,6,2).cell,null);
  assert.deepEqual(takeoff.effects[0].position,[2,6,2]);
  assert.ok(takeoff.effects[0].duration>=500);
  assert.equal(simulation.settle(takeoff.pending,takeoff.pending.at-1),undefined);
  const landing=simulation.settle(JSON.parse(JSON.stringify(takeoff.pending)),takeoff.pending.at);
  assert.equal(landing.cells[0].moveOwner,'builder');
  apply(landing);
  assert.equal(read(2,1,2).cell,'legacy:13:0');
});

test('falling sand follows removed support and drops if another entity occupies the landing',()=>{
  const {read,put,apply}=testWorld([
    ['2,7,2','legacy:12:0'],['2,4,2','legacy:1:0'],['2,0,2','legacy:1:0'],
  ]);
  const simulation=createFallingBlocks({read,canWrite:()=>true,minY:0,isOccupied:(_x,y)=>y===1});
  const takeoff=simulation.begin([2,7,2],'builder',1000);
  apply(takeoff);
  put([2,4,2],null);
  const bounce=simulation.settle(takeoff.pending,takeoff.pending.at);
  assert.equal(bounce.pending.originY,7);
  assert.equal(bounce.pending.fromY,5);
  assert.equal(bounce.pending.toY,1);
  const landing=simulation.settle(bounce.pending,bounce.pending.at);
  assert.deepEqual(landing.drops,[{cell:'legacy:12:0',position:[2,1,2]}]);
  assert.deepEqual(landing.cells,[]);
});

test('placed fire follows scheduled ticks independently of random terrain samples',()=>{
  const {read,apply}=testWorld([
    ['2,4,2','legacy:51:0'],['2,3,2','legacy:1:0'],['3,4,2','legacy:5:0'],
  ]);
  const simulation=createEnvironmentTicks({read,canWrite:()=>true,random:()=>0});
  simulation.track([{x:2,y:4,z:2}],1000);
  assert.equal(simulation.ready(2499),false);
  assert.equal(simulation.advance(2499),null);
  assert.equal(simulation.ready(2500),true);
  apply(simulation.advance(2500));
  assert.equal(read(3,4,2).cell,'legacy:51:0');
  assert.equal(simulation.ready(2500),false);
});
