import assert from 'node:assert/strict';
import {test} from 'node:test';
import {openStore} from './store.mjs';
import {createWatchSessions,watchExport} from './watch.mjs';

test('queued mutations stay blocked through watch changes without locking another device',()=>{
  const watch=createWatchSessions(uid=>uid==='staff');
  const one={uid:'staff',deviceId:'one'}, two={uid:'staff',deviceId:'two'};
  const before=watch.capture(one);
  assert.doesNotThrow(()=>watch.requireMutable(one,before));
  watch.command(one,'/watch');
  const during=watch.capture(one);
  assert.throws(()=>watch.requireMutable(one,before),{code:'watch_active'});
  assert.doesNotThrow(()=>watch.requireMutable(two,watch.capture(two)));
  watch.command(one,'/watch');
  assert.throws(()=>watch.requireMutable(one,before),{code:'watch_active'});
  assert.throws(()=>watch.requireMutable(one,during),{code:'watch_active'});
  assert.doesNotThrow(()=>watch.requireMutable(one,watch.capture(one)));
  assert.throws(()=>watch.command({uid:'guest',deviceId:'g'},'/watch'),{code:'admin_required'});
});

test('grouped exports stream all chronological entries once without absorbing later inserts',t=>{
  const store=openStore(':memory:');
  t.after(()=>store.close());
  const one=[16,10,5],two=[17,10,5],outside=[16,11,5];
  const now=Date.now(), player={uid:'staff',name:'Лилия'};
  function record(point,index) {
    store.audit.record(point,now-index,{player,kind:'place',item:{key:'legacy:1:0',name:`Камень ${index}`,count:1},
      ...(index===280&&{element:'voxel',indices:[1,24,36]})});
  }
  store.atomic(()=>{
    for (let index=0;index<600;index++) record(index%2===0?one:two,index);
    record(outside,1);
  });
  const exportRows=store.audit.exportGroup([one,two,one]);
  store.atomic(()=>record(two,0));
  store.audit.maintain();
  const rows=[...exportRows];
  assert.equal(rows.length,600);
  assert.equal(new Set(rows.map(row=>row.id)).size,600);
  assert.deepEqual(rows.map(row=>row.at),Array.from({length:600},(_,index)=>now-599+index));
  assert.equal(rows[0].position.join(','),two.join(','));
  assert.equal(rows.at(-1).position.join(','),one.join(','));
  const text=[...watchExport(two,[one,two],rows)].join('');
  assert.match(text,/"indices":\[1,24,36\]/u);
  assert.match(text,/Камень 599/u);
  assert.match(text,/Камень 0/u);
});
