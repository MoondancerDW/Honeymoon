import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import {openStore} from '../server/store.mjs';
import * as geometry from '../world/geometry.mjs';
import {stackRevision} from '../world/item-text.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const stone='legacy:1:0', cobble='legacy:4:0', planks='legacy:5:0', chest='legacy:54:3';
const anchor=[8,65,7], destination=[8,65,8], left=[6,65,6], right=[7,65,6], parts=[10,65,6];
const spawn=[8.5,65,10.5], hash='bc'.repeat(32);
const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const palette=['air',stone,cobble,planks,chest];
const playable=(x,z)=>x===0&&z===0;
const keyAt=(_x,y,_z)=>y===64?stone:'air';
const section=Buffer.alloc(8192);
for (let index=0;index<256;index++) section.writeUInt16LE(1,index*2);
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},
  schemaVersion:1,importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),hasPlayableChunk:playable,worldCoverage:playable,
  inBounds:(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16,
  getCell:(x,y,z)=>({key:keyAt(x,y,z),object:null}),getEntity:()=>undefined,publicDecorations:()=>[],
  publicChunk:(x,z)=>playable(x,z)?{x,z,palette,compositions:{},objects:[],entities:[],
    sections:[{y:4,indices:section.toString('base64')}]}:null};

const state=join(output,'watch.sqlite');
const seed=openStore(state);
seed.putState('diagnostic','world','layout',1,{switch:[0,65,0],door:[[1,65,0],[1,66,0]]});
seed.close();
const ownerKey='qa-watch-owner';
const app=createHoneymoonServer({base,generated,geometry,state,npcAdminKey:ownerKey,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative',allowRemoval:true});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url=`http://127.0.0.1:${app.server.address().port}/`;
const results={checks:[],pageErrors:[]};
let browser,page;

const point=([x,y,z])=>({x,y,z});
const coords=({x,y,z})=>[x,y,z];
const tagged=(position,cell,fields={})=>({...point(position),cell,object:null,...fields});
const chestTile=position=>({type:'Chest',key:`tile:${position.join(':')}`,position,data:{Items:[]}});
const leftName='Первая посылка проверки', rightName='Вторая посылка проверки';
const front=[{slot:29,sourceSlot:0,shape:0,material:2,bounds:[[0,0,7,8,8,8]]},
  {slot:30,sourceSlot:0,shape:0,material:1,bounds:[[0,7,0,8,8,7]]}];
const oldPart={slot:31,sourceSlot:0,shape:0,material:4,bounds:[[0,0,0,8,7,1]]};

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  page=await browser.newPage({viewport:{width:1080,height:700},acceptDownloads:true,serviceWorkers:'block'});
  page.on('pageerror',error=>results.pageErrors.push(error.message));
  const actionRequests=[],watchRequests=[];
  page.on('request',request=>{
    if (request.method()!=='POST') return;
    if (request.url()===url+'api/action') actionRequests.push(request.postDataJSON());
    if (request.url()===url+'api/admin/watch') watchRequests.push(request.postDataJSON());
  });
  await page.route(/\/api\/terrain-preload\//,route=>route.fulfill({status:404}));
  const login=await page.request.post(url+'api/access/owner',{data:{key:ownerKey,profileName:'Проверка аудита'}});
  assert.equal(login.status(),200,await login.text());
  const {playerId}=await login.json();
  function fixtureAction(type,position,fields={}) {
    const revision=app.game.worldEdit.read(point(position)).revision;
    const action=app.game.action(playerId,{...point(position),type,requestId:randomUUID(),expectedRevision:revision,...fields});
    assert.equal(action.status,200,JSON.stringify(action.output));
    return action.output;
  }
  app.game.worldEdit.write(playerId,[tagged(anchor,stone),tagged(destination,planks),
    tagged(left,chest,{object:chestTile(left)}),tagged(right,chest,{object:chestTile(right)}),
    tagged(parts,'legacy:750:0',{parts:[...front,oldPart]})]);
  fixtureAction('remove',destination);
  app.game.worldEdit.write(playerId,[tagged(parts,'legacy:750:0',{parts:front})]);
  fixtureAction('inventory_give',anchor,{slot:0,key:cobble,count:4});
  const recordGift=(position,inventorySlot,storageSlot,key,count,name)=>{
    const stack=fixtureAction('inventory_give',position,{slot:inventorySlot,key,count}).inventory.slots[inventorySlot];
    fixtureAction('inventory_annotate',position,{slot:inventorySlot,expected:stackRevision(stack),name,lore:['Запись аудита']});
    const {container}=fixtureAction('container_open',position);
    fixtureAction('container_move',position,{version:container.version,
      from:{side:'inventory',slot:inventorySlot},to:{side:'storage',slot:storageSlot}});
    fixtureAction('container_close',position);
  };
  recordGift(left,9,0,cobble,7,leftName);
  recordGift(right,10,27,planks,11,rightName);
  function current() {
    const {worldRevision,inventory}=app.game.snapshot(playerId);
    return {worldRevision,inventory,cells:[anchor,destination,left,right,parts].map(position=>app.game.worldEdit.read(point(position)))};
  }

  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
  const chat=page.locator('#chat.expanded');
  const input=page.locator('#chat-input');
  const watch=page.locator('#watch-mode');
  const transcript=page.locator('#chat-log');
  async function resume() {
    if (await chat.isVisible()) await page.locator('#chat-close').click();
    if (await page.locator('#play').isVisible()) await page.locator('#play').click();
    if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await page.locator('#scene canvas').click();
    await page.waitForFunction(()=>document.getElementById('game').classList.contains('playing')&&Boolean(document.pointerLockElement));
  }
  async function send(text) {
    await resume();
    await page.keyboard.press('KeyT');
    await chat.waitFor({state:'visible'});
    await input.fill(text);
    const [response]=await Promise.all([
      page.waitForResponse(response=>response.url()===url+'api/chat'&&response.request().method()==='POST'&&
        response.request().postDataJSON()?.text===text,{timeout:10_000}),input.press('Enter'),
    ]);
    assert.equal(response.status(),200,await response.text());
    return response.json();
  }
  async function toggle(enabled) {
    const response=await send('/watch');
    assert.equal(response.command,'watch');
    assert.equal(response.result.enabled,enabled);
    await resume();
    await watch.waitFor({state:enabled?'visible':'hidden'});
  }
  async function aim(position,hit) {
    await page.evaluate(async hit=>{
      for (let frame=0;frame<4;frame++) {
        const {position,body}=honeymoon.stats();
        const eye=honeymoon.localAvatar()?.eyes??[position.x,position.y+body.eye,position.z];
        const [dx,dy,dz]=hit.map((value,axis)=>value-eye[axis]);
        honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
        await new Promise(requestAnimationFrame);
      }
    },hit);
    await page.waitForFunction(([x,y,z])=>{
      const target=honeymoon.target();
      return target?.x===x&&target.y===y&&target.z===z;
    },position,{timeout:8000});
  }
  async function mouse(button,hold=false) {
    await page.mouse.down({button});
    if (hold) await page.waitForTimeout(650);
    await page.mouse.up({button});
  }
  async function inspect({position,hit,button='left',to,hold=false}) {
    await aim(position,hit);
    const before=current(), beforeActions=actionRequests.length, beforeReads=watchRequests.length;
    const [response]=await Promise.all([page.waitForResponse(response=>response.url()===url+'api/admin/watch'&&
      response.request().method()==='POST',{timeout:10_000}),mouse(button,hold)]);
    assert.equal(response.status(),200,await response.text());
    const payload=response.request().postDataJSON();
    assert.deepEqual(coords(payload),position);
    assert.ok(coords(payload.hit).every(Number.isFinite));
    if (payload.eye!==undefined) assert.ok(payload.eye.length===3&&payload.eye.every(Number.isFinite));
    if (to) assert.deepEqual(coords(payload.destination),to);
    else assert.equal(payload.destination,undefined);
    const history=await response.json();
    assert.deepEqual(history.position,to??position);
    const title=`История блока ${history.position.join(' ')}`;
    await transcript.getByText(title,{exact:false}).last().waitFor({state:'visible',timeout:8000});
    assert.deepEqual(current(),before,'watching leaves the world and inventory intact');
    assert.equal(actionRequests.length,beforeActions,'watching does not submit a world action');
    assert.equal(watchRequests.length,beforeReads+1,'holding reads once without a repeat action');
    return history;
  }

  await toggle(true);
  const inspectAnchor={position:anchor,hit:[8.5,65.6,8]};
  const blockHistory=await inspect({...inspectAnchor,hold:true});
  assert.ok(blockHistory.entries.some(entry=>entry.kind==='place'&&entry.item.key===stone));
  const destinationHistory=await inspect({...inspectAnchor,button:'right',to:destination,hold:true});
  assert.ok(destinationHistory.entries.some(entry=>entry.kind==='break'&&entry.item.key===planks));
  results.checks.push({mode:true,leftClick:blockHistory.position,rightClick:destinationHistory.position,holdReadsOnce:true,worldUnchanged:true});

  const microHistory=await inspect({position:parts,hit:[10.5,65.6,6.99]});
  assert.ok(microHistory.entries.some(entry=>entry.kind==='break'&&entry.element==='microblock'&&entry.part.material===oldPart.material));
  for (const piece of front) {
    assert.ok(microHistory.entries.some(entry=>entry.kind==='place'&&entry.element==='microblock'&&entry.part.material===piece.material));
  }
  results.checks.push({microblockCell:parts,entries:microHistory.entries.filter(entry=>entry.element==='microblock').length});

  for (const half of [left,right]) {
    const history=await inspect({position:half,hit:[half[0]+.5,65.55,6.87]});
    assert.deepEqual(history.positions.map(String).sort(),[left,right].map(String).sort());
    for (const [position,name,count] of [[left,leftName,7],[right,rightName,11]]) {
      assert.ok(history.entries.some(entry=>entry.position?.join()===position.join()&&
        entry.item?.customName===name&&entry.item.count===count));
    }
  }
  await page.screenshot({path:join(output,'watch-double-chest.png')});
  results.checks.push({doubleChest:[left,right],bothHalvesResolveBothDeposits:true});

  await toggle(false);
  const beforeExport=current();
  const [download,exportResponse,command]=await Promise.all([
    page.waitForEvent('download',{timeout:12_000}),page.waitForResponse(response=>response.url()===url+'api/admin/watch'&&
      response.request().postDataJSON()?.export===true,{timeout:12_000}),send('/watch export'),
  ]);
  assert.equal(command.command,'watch-export');
  assert.equal(command.result.enabled,false);
  assert.equal(exportResponse.status(),200);
  assert.deepEqual(coords(exportResponse.request().postDataJSON()),right);
  assert.equal(await watch.isHidden(),true);
  const watchState=await page.request.get(url+'api/admin/watch');
  assert.ok(watchState.ok(),await watchState.text());
  assert.deepEqual(await watchState.json(),{enabled:false});
  const filename=download.suggestedFilename();
  assert.equal(filename,`honeymoon-watch-${right.join('-')}.txt`);
  const downloaded=join(output,filename);
  await download.saveAs(downloaded);
  const exported=await readFile(downloaded,'utf8');
  assert.ok(exported.includes(leftName)&&exported.includes(rightName));
  assert.deepEqual(current(),beforeExport);
  results.checks.push({exported:filename,modeOff:true,includesBothHalves:true});

  await resume();
  const watchCount=watchRequests.length;
  async function normalClick(type,button) {
    const [response]=await Promise.all([page.waitForResponse(response=>response.url()===url+'api/action'&&
      response.request().postDataJSON()?.type===type,{timeout:10_000}),mouse(button)]);
    assert.equal(response.status(),200,await response.text());
    return response.json();
  }
  await aim(anchor,inspectAnchor.hit);
  const placed=await normalClick('place','right');
  assert.ok(placed.changes.some(change=>coords(change).join()===destination.join()&&change.cell===cobble));
  await aim(destination,[8.5,65.6,9]);
  const broken=await normalClick('remove','left');
  assert.ok(broken.changes.some(change=>coords(change).join()===destination.join()&&change.cell===null));
  assert.equal(watchRequests.length,watchCount);
  results.checks.push({normalPlacement:true,normalRemoval:true});
  assert.deepEqual(results.pageErrors,[]);
} catch (error) {
  results.failure=error.stack;
  results.at=await page?.evaluate(()=>({position:globalThis.honeymoon?.stats().position,target:globalThis.honeymoon?.target(),
    locked:Boolean(document.pointerLockElement),watchVisible:!document.querySelector('#watch-mode')?.hidden,
    recentChat:document.getElementById('chat-log')?.textContent?.slice(-1400)})).catch(()=>undefined);
  await page?.screenshot({path:join(output,'watch-browser-failure.png'),timeout:5000}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'watch-browser.json'),JSON.stringify(results,null,2)+'\n');
}
