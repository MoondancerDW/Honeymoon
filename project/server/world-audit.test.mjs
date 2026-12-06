import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {createAdminCommands} from './admin-commands.mjs';
import {openStore} from './store.mjs';
import {auditArchivePath,auditExpiry,auditQuery} from './world-audit.mjs';

const position=[-73,12,8];
const event={kind:'place',player:{uid:'player',name:'Лилия'},item:{key:'legacy:1:0',count:1,name:'Камень'}};

test('audit archive persists through replacement of world state and protects recent rows',t=>{
  const root=mkdtempSync(join(tmpdir(),'honeymoon-audit-'));
  let live;
  t.after(()=>{
    live?.close();
    rmSync(root,{recursive:true,force:true});
  });
  const filename=join(root,'state.sqlite');
  const path=auditArchivePath(filename);
  const store=live=openStore(filename);
  const at=Date.now();
  assert.throws(()=>store.atomic(()=>{
    store.audit.record(position,at,event);
    throw new Error('Rejected');
  }),/Rejected/u);
  assert.deepEqual(store.audit.read(position).entries,[]);
  store.atomic(()=>store.audit.record(position,at,event));
  const [queued]=store.db.prepare('SELECT * FROM audit_outbox').all();
  const [accepted]=store.audit.read(position).entries;
  assert.equal(accepted.id,queued.id);
  assert.equal(accepted.player.name,'Лилия');
  assert.equal(accepted.at,at);
  store.close();
  live=undefined;
  assert.ok(existsSync(path));

  const external=new DatabaseSync(path);
  assert.throws(()=>external.exec("UPDATE events SET event='tampered'"),/cannot be updated/u);
  assert.throws(()=>external.exec('DELETE FROM events'),/kept for at least three calendar months/u);
  external.prepare(`INSERT OR REPLACE INTO events(id,at,expires_at,x,y,z,event) VALUES (?,?,?,?,?,?,?)`)
    .run(queued.id,at,at,...position,'tampered');
  assert.equal(external.prepare('SELECT event FROM events').get().event,queued.event);
  external.prepare(`INSERT INTO events(id,at,expires_at,x,y,z,event) VALUES (?,?,?,?,?,?,?)`)
    .run('expired',0,1,...position,queued.event);
  external.close();

  rmSync(filename);
  const restored=live=openStore(filename);
  restored.db.prepare('INSERT INTO audit_outbox(id,at,x,y,z,event) VALUES (?,?,?,?,?,?)')
    .run(queued.id,at,...position,queued.event);
  restored.audit.record(position,0,event);
  assert.deepEqual(restored.audit.read(position).entries,[accepted]);
  assert.equal(restored.db.prepare('SELECT COUNT(*) AS count FROM audit_outbox').get().count,0);
  restored.atomic(()=>restored.audit.record(position,at-86_400_000,{...event,kind:'break'}));
  const recent=restored.audit.read(position,{limit:1});
  assert.deepEqual(recent.entries,[accepted]);
  assert.equal(restored.audit.read(position,{before:recent.nextBefore}).entries[0].kind,'break');
});

test('audit retention is three UTC calendar months with end-of-month clamping',()=>{
  assert.equal(new Date(auditExpiry(Date.parse('2025-11-30T06:00:00Z'))).toISOString(),'2026-02-28T06:00:00.000Z');
  assert.equal(new Date(auditExpiry(Date.parse('2023-11-30T06:00:00Z'))).toISOString(),'2024-02-29T06:00:00.000Z');
  assert.equal(new Date(auditExpiry(Date.parse('2026-01-31T12:15:00Z'))).toISOString(),'2026-04-30T12:15:00.000Z');
});

test('history lookup is admin-only and validates coordinates and page cursors',async()=>{
  const calls=[];
  const {execute}=createAdminCommands({isAdmin:user=>user==='admin',readAudit(query){
    calls.push(query);
    return {position:query.coords,entries:[]};
  }});
  assert.deepEqual(await execute('player','/history -73 12 8'),{command:'history'});
  assert.deepEqual(calls,[]);
  const result=await execute('admin','/history -73 12 8 18');
  assert.deepEqual(calls,[{coords:position,limit:12,before:18}]);
  assert.deepEqual(result,{command:'history',result:{position,entries:[]}});
  await assert.rejects(execute('admin','/history -73 12 8 -1'),{code:'invalid_audit_query'});
  await assert.rejects(execute('admin','/history -73 12'),{code:'invalid_audit_query'});
  assert.throws(()=>auditQuery(new URLSearchParams('x=0&y=0&z=0&limit=51')),{code:'invalid_audit_query'});
});
