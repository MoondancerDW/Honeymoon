import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import {openStore} from '../server/store.mjs';
import * as geometry from '../world/geometry.mjs';
import {formatClock,serverWallTick,tickFromTime} from '../world/world-time.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const point=([x,y,z])=>({x,y,z});
const spawn=[8.5,65,10.5];
const farm=[8,64,7], seedAt=[8,65,7], sapling=[6,65,7];
const falling=[{at:[11,65,7],key:'legacy:12:0'},{at:[12,65,7],key:'legacy:13:0'}];
const stone='legacy:1:0', dirt='legacy:3:0', dry='legacy:60:0', oak='legacy:6:0';
const source='legacy:9:0',palette=['air',stone,dirt,dry,oak,source,...falling.map(({key})=>key)];
const keyAt=new Map([
  [[6,64,7].join(),dirt],[farm.join(),dirt],[sapling.join(),oak],[[9,64,7].join(),source],
  ...falling.flatMap(({at:[x,y,z],key})=>[[[x,y,z].join(),stone],[[x,y+1,z].join(),key]]),
]);
const cellKey=(x,y,z)=>keyAt.get([x,y,z].join())??(y===64||y===63?stone:'air');
const low=Buffer.alloc(8192),top=Buffer.alloc(8192);
for (let index=0;index<256;index++) low.writeUInt16LE(1,(15*256+index)*2);
for (let y=64;y<=66;y++) {
  for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
    top.writeUInt16LE(palette.indexOf(cellKey(x,y,z)),((y-64)*256+16*z+x)*2);
  }
}
const hash='f5'.repeat(32), bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},schemaVersion:1,
  importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),hasPlayableChunk,worldCoverage:hasPlayableChunk,
  inBounds:(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16,
  getCell:(x,y,z)=>({key:cellKey(x,y,z),object:null}),getEntity:()=>undefined,
  publicDecorations:()=>[],publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},
    objects:[],entities:[],sections:[{y:3,indices:low.toString('base64')},{y:4,indices:top.toString('base64')}]}:null};

const key='qa-world-activity-owner';
const state=join(output,'world-activity.sqlite');
const store=openStore(state);
store.putState('diagnostic','world','layout',1,{switch:[0,65,0],door:[[1,65,0],[1,66,0]]});
store.close();
let pausedWall, offset=0;
const clock=()=>pausedWall??Date.now()+offset;
const app=createHoneymoonServer({base,generated,geometry,state,npcAdminKey:key,clock,worldTickScale:100,
  worldRandom:()=>0,ownerOnPrimary:true,inviteRequired:true,initialMode:'creative',allowRemoval:true});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url='http://127.0.0.1:'+app.server.address().port+'/';
const results={checks:[],pageErrors:[]};
let browser,active;

async function checked(response,status=200) {
  assert.equal(response.status(),status,await response.text());
  return response.json();
}
async function newPage() {
  const page=await browser.newPage({viewport:{width:1080,height:760},serviceWorkers:'block'});
  page.on('pageerror',error=>results.pageErrors.push(error.message));
  await page.route(/\/api\/terrain-preload\//,route=>route.fulfill({status:404}));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  return page;
}
async function enter(page) {
  active=page;
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
  await resume(page);
}
async function resume(page) {
  active=page;
  await page.bringToFront();
  if (await page.locator('#clock-form').isVisible()) await page.locator('#clock-close').click();
  if (await page.locator('#play').isVisible()) await page.locator('#play').click();
  if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await page.locator('#scene canvas').click();
  await page.waitForFunction(()=>document.getElementById('game').classList.contains('playing')&&Boolean(document.pointerLockElement));
}
function action(page,path,interact,filter=()=>true) {
  return Promise.all([page.waitForResponse(response=>response.url()===url+'api/'+path&&
    response.request().method()==='POST'&&filter(response.request().postDataJSON()),{timeout:12_000}),interact()])
    .then(([response])=>response);
}
async function aim(page,cell,hit) {
  await page.evaluate(async hit=>{
    for (let frame=0;frame<4;frame++) {
      const {position,body}=honeymoon.stats();
      const eye=honeymoon.localAvatar()?.eyes??[position.x,position.y+body.eye,position.z];
      const [dx,dy,dz]=hit.map((value,axis)=>value-eye[axis]);
      honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
      await new Promise(requestAnimationFrame);
    }
  },hit);
  if (cell) await page.waitForFunction(([x,y,z])=>{
    const hit=honeymoon.target();
    return hit?.x===x && hit.y===y && hit.z===z;
  },cell,{timeout:9000});
}
async function mouse(page,button) {
  // Queue both input edges together so a busy renderer does not turn a click
  // on the support into a held attack on the newly landed block.
  await Promise.all([page.mouse.down({button}),page.mouse.up({button})]);
}
const read=at=>app.game.worldEdit.read(point(at)).cell;
async function see(page,at,key) {
  await page.waitForFunction(({at,key})=>{
    const cell=honeymoon.getCell(...at);
    return ((typeof cell==='string'?cell:cell?.key)??'air')===key;
  },{at,key},{timeout:12_000});
}
async function slot(page,num) {
  return checked(await action(page,'action',()=>page.keyboard.press('Digit'+num),body=>body?.type==='inventory_select'));
}
async function setMode(page,mode) {
  const tab=page.locator('#clock-form [data-clock-mode="'+mode+'"]');
  const response=await action(page,'time',()=>tab.click());
  const result=await checked(response);
  await page.waitForFunction(mode=>document.querySelector('[data-clock-mode="'+mode+'"]').getAttribute('aria-pressed')==='true',mode);
  return result;
}
async function exactTime(page,value) {
  await page.locator('#clock-input').fill(value);
  return checked(await action(page,'time',()=>page.locator('#clock-submit').click()));
}
async function openClock(page) {
  await resume(page);
  await page.keyboard.press('KeyL');
  await page.locator('#clock-form').waitFor({state:'visible'});
}

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const owner=await newPage();
  const host=await checked(await owner.request.post(url+'api/access/owner',{data:{key,profileName:'Проверка мира'}}));
  for (const [slot,key] of ['creative:290:0','creative:295:0','creative:351:15','creative:347:0','creative:345:0'].entries()) {
    const gift=app.game.action(host.playerId,{type:'inventory_give',key,slot,count:16,requestId:randomUUID()});
    assert.equal(gift.status,200,JSON.stringify(gift.output));
  }
  await enter(owner);
  await openClock(owner);
  assert.equal((await setMode(owner,'frozen')).frozen,true);
  assert.equal((await exactTime(owner,'12:00')).tick,tickFromTime('12:00'));
  const weatherToggle=owner.locator('#clock-dynamic-weather');
  await checked(await action(owner,'weather',()=>weatherToggle.check()));
  const weather=async()=>checked(await owner.request.get(url+'api/weather'));
  assert.deepEqual(await weather(),{mode:'clear',dynamic:true,nextChangeAt:null});
  const real=await setMode(owner,'real');
  const actual=formatClock(serverWallTick(clock()));
  assert.equal(real.mode,'real');
  assert.equal(formatClock(real.tick),actual);
  const realBudget=(await weather()).nextChangeAt-clock();
  const fast=await setMode(owner,'fast');
  assert.equal(fast.frozen,false);
  const fastBudget=(await weather()).nextChangeAt-clock();
  assert.ok(fastBudget>0 && realBudget/fastBudget>28 && realBudget/fastBudget<35,JSON.stringify({realBudget,fastBudget}));
  await setMode(owner,'frozen');
  await exactTime(owner,'12:00');
  const disabled=await checked(await action(owner,'weather',()=>weatherToggle.uncheck()));
  assert.equal(disabled.dynamic,false);
  results.checks.push({clockModes:true,explicitSet:true,frozenWeather:true,serverTime:actual,forecastRatio:realBudget/fastBudget});

  await resume(owner);
  await aim(owner,farm,[8.5,65,7.5]);
  await checked(await action(owner,'held-use',()=>mouse(owner,'right'),body=>body?.type==='hoe'));
  await see(owner,farm,dry);
  await slot(owner,2);
  await aim(owner,farm,[8.5,64.9375,7.5]);
  await checked(await action(owner,'action',()=>mouse(owner,'right'),body=>body?.type==='plant_seed'));
  await see(owner,seedAt,'legacy:59:0');
  await slot(owner,3);
  await aim(owner,seedAt,[8.5,65.12,7.5]);
  await checked(await action(owner,'action',()=>mouse(owner,'right'),body=>body?.type==='interact'));
  await see(owner,seedAt,'legacy:59:1');
  await aim(owner,sapling,[6.5,65.28,7.5]);
  await checked(await action(owner,'action',()=>mouse(owner,'right'),body=>body?.type==='interact'));
  await see(owner,sapling,'legacy:6:8');
  offset+=120_000;
  await owner.waitForTimeout(300);
  assert.equal(read(seedAt),'legacy:59:1');
  assert.equal(read(sapling),'legacy:6:8');
  assert.equal(read(farm),dry);
  results.checks.push({playerHoedSoil:true,playerPlanting:true,boneMealCropStage:1,boneMealOakStage:8,naturalGrowthFrozen:true});

  await slot(owner,4);
  const instrument=owner.locator('#held-world-instrument');
  await instrument.waitFor({state:'visible'});
  await owner.waitForFunction(()=>document.getElementById('held-world-instrument').textContent.trim().endsWith('12:00'));
  await slot(owner,5);
  await owner.evaluate(()=>honeymoon.look(0,0));
  const needle=instrument.locator('.compass-needle');
  await needle.waitFor({state:'visible'});
  await owner.keyboard.down('KeyW');
  try {await owner.waitForFunction(()=>honeymoon.stats().position.z<9.3,undefined,{timeout:5000});}
  finally {await owner.keyboard.up('KeyW');}
  const dest=await owner.evaluate(()=>honeymoon.stats().position);
  const angle=await needle.evaluate(element=>Number.parseFloat(element.style.transform.slice(7)));
  const expected=Math.atan2(spawn[0]-dest.x,dest.z-spawn[2]);
  assert.ok(Math.abs(Math.atan2(Math.sin(angle-expected),Math.cos(angle-expected)))<.22,JSON.stringify({angle,expected}));
  results.checks.push({clockInHand:true,compassPointsToSpawn:true});

  await openClock(owner);
  await setMode(owner,'fast');
  await resume(owner);
  await see(owner,farm,'legacy:60:7');
  await see(owner,seedAt,'legacy:59:7');
  await see(owner,sapling,'legacy:17:0');
  results.checks.push({waterHydratedSoil:true,wheatMatured:true,legacyOakGrew:true});
  await owner.screenshot({path:join(output,'grown-wheat-and-oak.png')});
  await openClock(owner);
  await setMode(owner,'frozen');
  await resume(owner);

  await slot(owner,9);
  for (const {at:[x,y,z],key} of falling) {
    await aim(owner,[x,y,z],[x+.5,y+.42,z+.99]);
    await checked(await action(owner,'action',()=>mouse(owner,'left'),body=>body?.type==='remove'));
    await see(owner,[x,y,z],key);
    await see(owner,[x,y+1,z],'air');
  }
  results.checks.push({playerTriggeredSandAndGravel:true});

  const guest=await newPage();
  const invite=await checked(await owner.request.post(url+'api/admin/invites',{data:{kind:'player'}}));
  const member=await checked(await guest.request.post(url+'api/session',{data:{invite:invite.code,profileName:'Проверка возрождения'}}));
  await enter(guest);
  for (const profile of [host,member]) {
    await checked(await owner.request.post(url+'api/modes',{data:{mode:'game',target:profile.access.uid}}));
  }
  const guestLoc=app.game.session(member.playerId).position;
  const hostLoc=app.game.session(host.playerId).position;
  assert.ok(Math.hypot(guestLoc.x-hostLoc.x,guestLoc.z-hostLoc.z)>.3);
  pausedWall=clock();
  app.game.damageFromNpc(member.playerId,1000);
  await guest.locator('#revive').waitFor({state:'visible'});
  const revived=await checked(await action(guest,'respawn',()=>guest.locator('#revive').click()));
  assert.equal(revived.gameMode.protectionMs,3000);
  await guest.waitForFunction(()=>honeymoon.stats().reviveSparkles>0,undefined,{timeout:3500});
  await guest.screenshot({path:join(output,'revive-sparkles.png')});
  async function attack(page,profile,targetPage) {
    await resume(page);
    const target=await targetPage.evaluate(()=>honeymoon.stats().position);
    await aim(page,null,[target.x,target.y+.72,target.z]);
    await page.waitForFunction(name=>document.getElementById('selected-label')?.textContent===name,profile.profile.nickname);
    return action(page,'combat',()=>mouse(page,'left'));
  }
  const before=await guest.evaluate(()=>honeymoon.health().health);
  const protectedHit=await checked(await attack(owner,member,guest));
  assert.equal(protectedHit.hit,false);
  assert.equal(await guest.evaluate(()=>honeymoon.health().health),before);
  const blockedAttack=await attack(guest,host,owner);
  if (blockedAttack.status()===403) assert.equal((await blockedAttack.json()).error,'respawn_protected');
  else assert.equal((await checked(blockedAttack)).hit,false);
  pausedWall+=3100;
  const after=await checked(await attack(owner,member,guest));
  assert.equal(after.hit,true);
  await guest.waitForFunction(health=>honeymoon.health().health<health,before);
  results.checks.push({deathSeededByFixture:true,reviveViaPlayer:true,invulnerableForMs:3000,
    preventedOutgoingDamage:true,glimmer:true,normalCombatResumed:true});
  assert.deepEqual(results.pageErrors,[]);
} catch(error) {
  results.failure=error.stack;
  await active?.screenshot({path:join(output,'world-activity-failure.png')}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'world-activity-browser.json'),JSON.stringify(results,null,2)+'\n');
}
