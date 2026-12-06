import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import {openStore} from '../server/store.mjs';
import * as geometry from '../world/geometry.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const stone='legacy:1:0', palette=['air',stone], spawn=[8.5,65,10.5];
const hash='cb'.repeat(32), bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const section=Buffer.alloc(8192);
for (let index=0;index<256;index++) section.writeUInt16LE(1,index*2);
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},schemaVersion:1,
  importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),hasPlayableChunk,worldCoverage:hasPlayableChunk,
  inBounds:(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16,
  getCell:(_x,y,_z)=>({key:y===64?stone:'air',object:null}),getEntity:()=>undefined,
  publicDecorations:()=>[],publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},
    objects:[],entities:[],sections:[{y:4,indices:section.toString('base64')}]}:null};

const key='qa-player-controls-owner';
const state=join(output,'player-controls.sqlite');
const store=openStore(state);
store.putState('diagnostic','world','layout',1,{switch:[0,65,0],door:[[1,65,0],[1,66,0]]});
store.close();
const app=createHoneymoonServer({base,generated,geometry,state,npcAdminKey:key,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative'});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url='http://127.0.0.1:'+app.server.address().port+'/';
const endpoint=url+'api/player-controls';
const results={checks:[],pageErrors:[]};
let browser,active;

const controls=page=>page.locator('#pause-controls');
const capture=page=>page.locator('#key-binding-capture');
const row=(page,action)=>controls(page).locator('button[data-binding-action="'+action+'"]');
const inventory=page=>page.locator('#creative-menu');
const chat=page=>page.locator('#chat.expanded');
const canvas=page=>page.locator('#scene canvas');
const position=page=>page.evaluate(()=>honeymoon.stats().position);

async function newPage() {
  const page=await browser.newPage({viewport:{width:1080,height:760},serviceWorkers:'block'});
  page.on('pageerror',error=>results.pageErrors.push(error.message));
  await page.route(/\/api\/terrain-preload\//,route=>route.fulfill({status:404}));
  return page;
}

async function checked(response,status=200) {
  assert.equal(response.status(),status,await response.text());
  return response.json();
}

async function layout(page) {
  return (await checked(await page.request.get(endpoint))).bindings;
}

async function openWorld(page) {
  active=page;
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
}

async function resume(page) {
  active=page;
  await page.bringToFront();
  if (await chat(page).isVisible()) await page.locator('#chat-close').click();
  if (await inventory(page).isVisible()) await page.locator('#creative-close').click();
  if (await page.locator('#play').isVisible()) await page.locator('#play').click();
  if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await canvas(page).click();
  await page.waitForFunction(()=>document.getElementById('game').classList.contains('playing')&&Boolean(document.pointerLockElement));
}

async function openSettings(page) {
  const entry=page.getByRole('button',{name:'Настройки',exact:true});
  if (!await entry.isVisible()) {
    await resume(page);
    await page.keyboard.press('Escape');
    await entry.waitFor({state:'visible'});
  }
  await entry.click();
  await page.locator('#pause-settings').waitFor({state:'visible'});
}

async function openControls(page) {
  if (await controls(page).isVisible()) return;
  if (!await page.locator('#pause-settings').isVisible()) await openSettings(page);
  await page.locator('#pause-controls-tab').click();
  await controls(page).waitFor({state:'visible'});
  await row(page,'forward').waitFor({state:'visible'});
}

async function saved(page,interaction) {
  const [response]=await Promise.all([page.waitForResponse(response=>response.url()===endpoint &&
    response.request().method()==='POST',{timeout:10_000}),interaction()]);
  return (await checked(response)).bindings;
}

async function beginCapture(page,action) {
  const button=row(page,action);
  await button.scrollIntoViewIfNeeded();
  await button.click();
  await capture(page).waitFor({state:'visible'});
}

async function bind(page,action,input) {
  await beginCapture(page,action);
  const updated=await saved(page,()=>input==='Mouse2'?capture(page).click({button:'right'}):page.keyboard.press(input));
  assert.equal(updated[action],input);
  await capture(page).waitFor({state:'hidden'});
  return updated;
}

async function reset(page) {
  const updated=await saved(page,()=>page.locator('#reset-key-bindings').click());
  assert.deepEqual(updated,{});
}

async function forward(page,input) {
  await page.evaluate(()=>honeymoon.look(0,0));
  const before=await position(page);
  await page.keyboard.down(input);
  try {
    await page.waitForFunction(({x,z})=>Math.abs(honeymoon.stats().position.x-x)<.25 &&
      honeymoon.stats().position.z<z-.32,before,{timeout:7_000});
  } finally { await page.keyboard.up(input); }
  return {input,from:before,to:await position(page)};
}

async function openInventory(page,input) {
  if (input==='Mouse2') await canvas(page).click({button:'right'});
  else await page.keyboard.press(input);
  await inventory(page).waitFor({state:'visible'});
  await page.locator('#creative-close').click();
  await resume(page);
}

async function aim(page,point) {
  await page.evaluate(async point=>{
    for (let frame=0;frame<4;frame++) {
      const eye=honeymoon.perspective().position;
      const [x,y,z]=point.map((coordinate,axis)=>coordinate-eye[axis]);
      honeymoon.look(Math.atan2(-x,-z),Math.atan2(y,Math.hypot(x,z)));
      await new Promise(requestAnimationFrame);
    }
  },point);
}

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const owner=await newPage(), guest=await newPage();
  const host=await checked(await owner.request.post(url+'api/access/owner',{data:{key,profileName:'Владелец проверки'}}));
  const invitation=await checked(await owner.request.post(url+'api/admin/invites',{data:{kind:'player'}}));
  const player=await checked(await guest.request.post(url+'api/session',{data:{invite:invitation.code,
    profileName:'Проверка управления'}}));
  assert.notEqual(player.access.uid,host.access.uid);
  assert.deepEqual(await layout(guest),{});
  const granted=app.game.action(player.playerId,{type:'inventory_give',key:stone,slot:0,requestId:randomUUID()});
  assert.equal(granted.status,200,JSON.stringify(granted.output));

  await openWorld(guest);
  await openSettings(guest);
  assert.ok(await guest.locator('#detail-distance').isVisible());
  await guest.locator('#pause-audio-tab').click();
  assert.ok(await guest.locator('#audio-volume').isVisible());
  await guest.locator('#pause-interface-tab').click();
  assert.ok(await guest.locator('#show-coordinates').isVisible());
  await openControls(guest);
  const defaultForward=await row(guest,'forward').innerText();
  const defaultInventory=await row(guest,'inventory').innerText();
  results.checks.push({separateSettings:true,sections:['graphics','audio','controls','interface']});

  await beginCapture(guest,'forward');
  await guest.keyboard.press('KeyS');
  await guest.locator('#swap-key-binding').waitFor({state:'visible'});
  assert.deepEqual(await layout(guest),{});
  await guest.keyboard.press('Escape');
  await capture(guest).waitFor({state:'hidden'});
  assert.ok(await controls(guest).isVisible());
  assert.equal(await row(guest,'forward').innerText(),defaultForward);

  await beginCapture(guest,'forward');
  await guest.keyboard.press('KeyS');
  await guest.locator('#swap-key-binding').waitFor({state:'visible'});
  const swapped=await saved(guest,()=>guest.locator('#swap-key-binding').click());
  assert.equal(swapped.forward,'KeyS');
  assert.ok(Object.entries(swapped).some(([action,input])=>action!=='forward'&&input==='KeyW'));
  await reset(guest);
  assert.equal(await row(guest,'forward').innerText(),defaultForward);
  results.checks.push({duplicateDetected:true,escapeCancelsCapture:true,explicitSwap:true,defaultsRestored:true});

  await bind(guest,'forward','BracketLeft');
  await bind(guest,'inventory','BracketRight');
  await bind(guest,'place','Backslash');
  await resume(guest);
  await openInventory(guest,'BracketRight');
  await guest.keyboard.press('KeyJ');
  assert.equal(await inventory(guest).isVisible(),false);

  const firstMove=await forward(guest,'BracketLeft');
  const beforeOld=await position(guest);
  await guest.keyboard.down('KeyW');
  await guest.waitForTimeout(240);
  await guest.keyboard.up('KeyW');
  const afterOld=await position(guest);
  assert.ok(Math.abs(afterOld.z-beforeOld.z)<.14,'the old move key no longer moves after rebinding');
  results.checks.push({movement:firstMove,originalMoveKeyReplaced:true,inventoryOpenedWith:'BracketRight'});

  await guest.keyboard.press('KeyT');
  await chat(guest).waitFor({state:'visible'});
  const chatInput=guest.locator('#chat-input');
  await chatInput.fill('Сообщение ');
  await chatInput.press('BracketLeft');
  assert.equal(await chatInput.inputValue(),'Сообщение [');
  await chatInput.press('Escape');
  await resume(guest);
  results.checks.push({nativeChatTyping:true});

  await aim(guest,[6.5,65,7.5]);
  await guest.waitForFunction(()=>{
    const target=honeymoon.target();
    return target?.x===6&&target.y===64&&target.z===7;
  });
  const [placedResponse]=await Promise.all([guest.waitForResponse(response=>response.url()===url+'api/action' &&
    response.request().postDataJSON()?.type==='place',{timeout:10_000}),guest.keyboard.press('Backslash')]);
  const placed=await checked(placedResponse);
  assert.ok(placed.changes?.some(change=>change.x===6&&change.y===65&&change.z===7&&change.cell===stone));
  await openControls(guest);
  await bind(guest,'inventory','Mouse2');
  await bind(guest,'descend','Digit0');
  const finalBindings=await bind(guest,'drop','ControlLeft');
  await guest.screenshot({path:join(output,'key-bindings-controls.png')});
  await resume(guest);
  await openInventory(guest,'Mouse2');
  const [dropResponse]=await Promise.all([
    guest.waitForResponse(response=>response.url()===url+'api/action' &&
      response.request().postDataJSON()?.type==='drop_item',{timeout:10_000}),
    guest.keyboard.press('ControlLeft'),
  ]);
  assert.equal(dropResponse.request().postDataJSON().all,false);
  await checked(dropResponse);
  results.checks.push({placementViaKeyboard:'Backslash',inventoryViaMouse:'Mouse2',modifierKeyDropsOne:true});

  await openWorld(guest);
  await openControls(guest);
  assert.deepEqual(await layout(guest),finalBindings);
  assert.notEqual(await row(guest,'forward').innerText(),defaultForward);
  assert.notEqual(await row(guest,'inventory').innerText(),defaultInventory);
  await resume(guest);
  await openInventory(guest,'Mouse2');

  const pairedInvitation=await checked(await owner.request.post(url+'api/admin/invites',{data:{kind:'device',
    profileUid:player.access.uid}}));
  await guest.close();
  const paired=await newPage();
  const reconnected=await checked(await paired.request.post(url+'api/session',{data:{invite:pairedInvitation.code}}));
  assert.equal(reconnected.access.uid,player.access.uid);
  assert.notEqual(reconnected.access.deviceId,player.access.deviceId);
  assert.deepEqual(await layout(paired),finalBindings);
  await openWorld(paired);
  await openControls(paired);
  assert.notEqual(await row(paired,'forward').innerText(),defaultForward);
  await resume(paired);
  await openInventory(paired,'Mouse2');
  await openControls(paired);
  await reset(paired);
  await resume(paired);
  await openInventory(paired,'KeyJ');
  await paired.close();
  results.checks.push({persistedAfterReload:true,newDeviceSameProfile:true,resetRestoresGameplay:true});

  assert.deepEqual(await layout(owner),{});
  await openWorld(owner);
  await openControls(owner);
  assert.equal(await row(owner,'forward').innerText(),defaultForward);
  assert.equal(await row(owner,'inventory').innerText(),defaultInventory);
  await resume(owner);
  await openInventory(owner,'KeyJ');
  results.checks.push({differentProfileUsesOwnDefaults:true});
  assert.deepEqual(results.pageErrors,[]);
} catch(error) {
  results.failure=error.stack;
  results.ui=await active?.evaluate(()=>({
    paused:!document.querySelector('#pause-menu')?.hidden,
    controls:!document.querySelector('#pause-controls')?.hidden,
    status:document.querySelector('#key-binding-status')?.textContent,
    position:globalThis.honeymoon?.stats().position,
  })).catch(()=>undefined);
  await active?.screenshot({path:join(output,'key-bindings-failure.png')}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'key-bindings-browser.json'),JSON.stringify(results,null,2)+'\n');
}
