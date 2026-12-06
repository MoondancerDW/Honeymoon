import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {test} from 'node:test';
import {createHoneymoonServer} from './index.mjs';
import {createRestartableWorld} from './world-backups.mjs';
import * as geometry from '../world/geometry.mjs';

test('chat commands take an online world snapshot, list it privately, and safely restart from it',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'honeymoon-command-backups-'));
  const state=join(folder,'world.sqlite');
  const bounds={minX:0,maxX:15,minY:0,maxY:15,minZ:0,maxZ:15};
  const stone='legacy:1:0';
  const base={
    hash:'backup-world-fixture',
    manifest:{bounds,spawn:[8.5,1,8.5],compositions:{}},
    catalog:new Set([stone]),
    inBounds:(x,y,z)=>[x,y,z].every(axis=>axis>=0&&axis<16),
    getCell:(_x,y,_z)=>({key:y===0?stone:'air',object:null}),
    getEntity:()=>undefined,
  };
  const secret='qa-backup-owner-test-key';
  const world=createRestartableWorld(restoreBackup=>createHoneymoonServer({
    base,geometry,state,restoreBackup,npcAdminKey:secret,inviteRequired:true,ownerOnPrimary:true,initialMode:'creative',
  }));
  t.after(async()=>{await world.close();rmSync(folder,{recursive:true,force:true});});
  const first=world.app;
  first.server.listen(0,'127.0.0.1');
  first.ownerServer.listen(0,'127.0.0.1');
  await Promise.all([once(first.server,'listening'),once(first.ownerServer,'listening')]);
  const address=listener=>'http://127.0.0.1:'+listener.address().port;
  const url=address(first.server),ownerUrl=address(first.ownerServer);

  async function post(route,body,cookie) {
    const response=await fetch(url+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',Origin:url,
      ...(cookie&&{Cookie:cookie})},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
    return {status:response.status,body:await response.json(),cookie:response.headers.getSetCookie()[0]?.split(';')[0]};
  }
  async function command(text,cookie,status=200) {
    const reply=await post('chat',{text},cookie);
    assert.equal(reply.status,status,JSON.stringify(reply.body));
    return reply.body;
  }
  const owner=await post('access/owner',{key:secret,profileName:'Владелец'});
  assert.equal(owner.status,200,JSON.stringify(owner.body));
  const ownerId=owner.body.playerId;
  const invite=await post('admin/invites',{kind:'player'},owner.cookie);
  const guest=await post('session',{invite:invite.body.code,profileName:'Гость'});
  assert.equal(guest.status,200);
  assert.equal((await command('/backup',guest.cookie,403)).error,'admin_required');
  assert.equal((await command('/restore ../world.sqlite',owner.cookie,400)).error,'backup_name');
  assert.equal((await command('/backups',owner.cookie)).result.total,0);

  const cell={x:11,y:1,z:8};
  function act(type,options={}) {
    const result=world.app.game.action(ownerId,{type,requestId:randomUUID(),...options});
    assert.equal(result.status,200,JSON.stringify(result.output));
    return result.output;
  }
  const placed=act('place',{...cell,expectedRevision:0,cell:stone,creative:true,
    against:{...cell,y:0},hit:{x:11.5,y:1,z:8.5}});
  act('inventory_give',{slot:9,key:stone,count:5});
  const saved=await command('/backup',owner.cookie);
  assert.match(saved.result.id,/^honeymoon-\d{4}-\d{2}-\d{2}T/);
  const backup=join(folder,'backups',saved.result.id);
  assert.ok(statSync(backup).size>0);
  assert.equal((await command('/backups',owner.cookie)).result.files[0].id,saved.result.id);
  assert.equal((await command('/restore',owner.cookie)).result.files[0].id,saved.result.id);

  act('remove',{...cell,expectedRevision:placed.worldRevision});
  act('inventory_give',{slot:10,key:stone,count:1});
  assert.equal(world.app.game.snapshot(ownerId).overrides.find(row=>row.x===11&&row.y===1&&row.z===8)?.cell,null);
  writeFileSync(join(folder,'backups','bad.sqlite'),'invalid database');
  assert.equal((await command('/restore bad.sqlite',owner.cookie,409)).error,'backup_invalid');
  assert.equal(world.app,first);
  await command('/restore '+saved.result.id,owner.cookie);
  const deadline=Date.now()+10000;
  while (Date.now()<deadline && (world.app===first||!world.app.server.listening||!world.app.ownerServer.listening)) await delay(25);
  assert.notEqual(world.app,first);
  assert.equal(address(world.app.server),url);
  assert.equal(address(world.app.ownerServer),ownerUrl);
  const recovered=world.app.game.snapshot(ownerId);
  assert.equal(recovered.overrides.find(row=>row.x===11&&row.y===1&&row.z===8)?.cell,stone);
  assert.equal(recovered.inventory.slots[9].count,5);
  assert.equal(recovered.inventory.slots[10],null);
  const history=await fetch(url+'/api/admin/world-audit?x=11&y=1&z=8',{headers:{Cookie:owner.cookie}});
  assert.equal(history.status,200);
  assert.deepEqual((await history.json()).entries.map(event=>event.kind),['place','break']);
  const after=await command('/backups',owner.cookie);
  assert.ok(after.result.files.some(file=>file.id.startsWith('honeymoon-before-restore-')));
  assert.ok(after.result.files.some(file=>file.id===saved.result.id));
});
