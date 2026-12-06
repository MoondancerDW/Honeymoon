import assert from 'node:assert/strict';
import test from 'node:test';
import {matchRedPowerWorkbench} from './redpower-workbench.mjs';

const grid=pairs=>Object.assign(Array(9).fill(null),Object.fromEntries(pairs.map(([slot,key])=>[slot,{key,count:1}])));
const part=(shape,material=2)=>`creative:750:${(shape<<8)|material}`;
const iron='creative:9261:0', diamond='creative:9262:0', ruby='creative:9270:0';
const result=(input,key,count=1,saw)=>assert.deepEqual(matchRedPowerWorkbench(input),{output:{key,count,
  ...(key.startsWith('legacy:')&&{cell:key})},...(saw!==undefined&&{saw})});

test('handsaw recipes use the original pattern and its mirror for all five blades',()=>{
  const stick='creative:280:0', ingot='creative:265:0';
  for (const [id,blade] of [[9261,ingot],[9262,'creative:264:0'],[9270,'creative:9258:0'],
    [9271,'creative:9258:1'],[9272,'creative:9258:2']]) {
    for (const outer of [0,2]) {
      result(grid([[0,stick],[1,stick],[2,stick],[4,ingot],[3+outer,ingot],[7,blade],[6+outer,blade]]),`creative:${id}:0`);
    }
    assert.equal(matchRedPowerWorkbench(grid([[0,stick],[1,stick],[2,stick],[3,ingot],[5,ingot],[7,blade],[8,blade]])),null);
  }
});

test('saw position, hardness, material metadata, and wear govern cuts',()=>{
  for (const [before,after] of [[-1,17],[17,16],[16,0],[26,25],[25,24],[29,27],[33,31]]) {
    result(grid([[1,iron],[4,before<0?'legacy:5:0':part(before)]]),part(after),2,1);
  }
  result(grid([[7,iron],[4,'legacy:5:1']]),part(17,28),2,7);
  for (const [before,after] of [[0,21],[16,22],[17,23],[21,18],[22,19],[23,20],
    [27,39],[28,40],[29,41],[30,42],[39,35],[40,36],[41,37],[42,38]]) {
    result(grid([[4,iron],[3,part(before)]]),part(after),2,4);
  }
  assert.equal(matchRedPowerWorkbench(grid([[0,iron],[4,'legacy:5:0']])),null);
  assert.equal(matchRedPowerWorkbench(grid([[0,iron],[1,'legacy:5:0']])),null);
  assert.equal(matchRedPowerWorkbench(grid([[0,iron],[3,'legacy:1:0']])),null);
  assert.equal(matchRedPowerWorkbench(grid([[0,ruby],[3,'legacy:49:0']])),null);
  assert.equal(matchRedPowerWorkbench(grid([[0,'creative:9261:321'],[3,'legacy:5:0']])),null);
  assert.equal(matchRedPowerWorkbench(grid([[0,diamond],[3,'legacy:2:0']])),null);
  result(grid([[4,ruby],[7,'legacy:1:0']]),part(17,1),2,4);
  result(grid([[3,diamond],[0,'legacy:49:0']]),part(17,6),2,3);
  result(grid([[0,diamond],[8,'creative:9259:3']]),'creative:9259:4',16,0);
  assert.deepEqual(matchRedPowerWorkbench([ {key:iron},null,{key:'legacy:5:0'},null ]),
    {output:{key:part(17),count:2},saw:0});
});

test('RedPower reassembles parts by class and thickness, and hollows only a full ring',()=>{
  for (const [shape,hollow] of [[0,24],[16,25],[17,26],[27,31],[28,32],[29,33],[30,34]]) {
    result(grid([0,1,2,3,5,6,7,8].map(slot=>[slot,part(shape)])),part(hollow),8);
  }
  result(grid([0,1,2,3,4,5,6,7].map(slot=>[slot,part(0)])),'legacy:5:0');
  result(grid([[1,part(0)],[5,part(16)]]),part(27));
  result(grid([[1,part(24)],[5,part(25)]]),part(31));
  result(grid([[1,part(21)],[5,part(21)]]),part(0));
  result(grid([[1,part(18)],[5,part(18)]]),part(21));
  result(grid([[0,part(18)],[1,part(18)],[5,part(19)]]),part(0));
  for (const [strip,column] of [[22,43],[23,44],[41,45]]) {
    result(grid([[8,part(strip)]]),part(column));
    result(grid([[3,part(column)]]),part(strip));
  }
  assert.equal(matchRedPowerWorkbench(grid([[0,part(0,1)],[1,part(0)]])),null);
  assert.equal(matchRedPowerWorkbench(grid([[0,part(0)],[1,part(24)]])),null);
  assert.equal(matchRedPowerWorkbench(grid([[0,part(1)],[1,part(1)]])),null);
  assert.equal(matchRedPowerWorkbench(grid([[0,part(43)],[1,part(43)]])),null);
});
