import assert from 'node:assert/strict';
import test from 'node:test';
import * as geometry from '../world/geometry.mjs';
import {createGame} from './game.mjs';
import {openStore} from './store.mjs';

const dirt='legacy:3:0', tnt='legacy:46:0', flint='creative:259:0';
const source={x:5,y:1,z:5};
const bounds={minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15};
function fixture(t) {
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const {id}=store.createPlayer();
  let time=1000;
  let sequence=0;
  const base={hash:'world-activity',manifest:{bounds,spawn:[5.5,1,8.5],compositions:{}},
    catalog:new Set([dirt,tnt]),inBounds:(...values)=>values.every(value=>value>=0&&value<16),
    getCell(x,y,z){return {key:y===0?dirt:y===1&&z===5?(x===5?tnt:x===6?dirt:'air'):'air',object:null};}};
  const game=createGame(base,store,geometry,{allowRemoval:true,modules:[],clock:()=>time,randomWorld:()=>.1,
    creativeItems:new Map([[flint,{id:259,damage:0}]])});
  game.session(id);
  const read=(point=source)=>game.worldEdit.read(point).cell;
  const act=(type,extra={})=>{
    const result=game.action(id,{...source,type,requestId:'world-activity-'+ ++sequence,
      expectedRevision:game.worldEdit.read(source).revision,...extra});
    assert.equal(result.status,200,JSON.stringify(result.output));
    game.didCommit(result.output);
    return result.output;
  };
  return {game,id,read,act,advance(ms){time+=ms;return game.advance();}};
}

test('holding flint primes an in-world TNT block, preserves its fuse, and changes nearby terrain at ignition',t=>{
  const {read,act,advance}=fixture(t);
  act('inventory_give',{key:flint,slot:0,count:1});
  const lit=act('interact',{hit:{x:5.5,y:1.55,z:6}});
  assert.equal(lit.effects[0].type,'tnt-fuse');
  assert.equal(lit.effects[0].duration,4000);
  assert.equal(read(),null);
  const next={x:6,y:1,z:5};
  assert.equal(advance(3999),null);
  assert.equal(read(next),dirt);
  assert.equal(advance(1).effects.find(effect=>effect.type==='explosion')?.radius,8);
  assert.equal(read(next),null);
});

test('powered redstone primes a TNT block through normal world commits',t=>{
  const {game,id,read,advance}=fixture(t);
  const output=game.worldEdit.write(id,[{x:5,y:1,z:6,cell:'legacy:152:0',object:null}]);
  game.didCommit(output);
  const result=advance(50);
  assert.ok(result?.effects.some(effect=>effect.type==='tnt-fuse'));
  assert.equal(read(),null);
});
