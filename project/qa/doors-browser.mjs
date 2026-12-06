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
if (!generated || !output) throw new Error('Provide map assets and an output directory');
await mkdir(output,{recursive:true});

const stone='legacy:1:0', wood='legacy:64:3', leftHinge='legacy:64:8', rightHinge='legacy:64:9';
const iron='legacy:71:0', ironHinge='legacy:71:8', lever='legacy:69:5';
const palette=['air',stone,wood,leftHinge,rightHinge,iron,ironHinge,lever];
const fixtures=new Map([
  ['7,65,6',wood],['7,66,6',leftHinge],['8,65,6',wood],['8,66,6',rightHinge],
  ['11,65,8',iron],['11,66,8',ironHinge],['11,65,9',stone],['11,66,9',lever],
]);
const cell=(x,y,z)=>fixtures.get(`${x},${y},${z}`) ?? (y===64?stone:'air');
const hash='ad'.repeat(32);
const coverage=(x,z)=>x===0&&z===0;
const indices=Buffer.alloc(8192);
for (let y=64;y<68;y++) for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
  indices.writeUInt16LE(palette.indexOf(cell(x,y,z)),2*(x+16*z+256*(y&15)));
}
const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const manifest={bounds,spawn:[8.5,65,8.5],chunks:[[0,0]],terrain:[],palette,compositions:{},
  schemaVersion:1,importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),hasPlayableChunk:coverage,worldCoverage:coverage,
  inBounds:(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16,
  getCell:(x,y,z)=>({key:cell(x,y,z),object:null}),
  publicChunk:(x,z)=>coverage(x,z)?{x,z,palette,compositions:{},objects:[],entities:[],
    sections:[{y:4,indices:indices.toString('base64')}]}:null};

const state=join(output,'doors.sqlite');
const store=openStore(state);
store.putState('diagnostic','world','layout',1,{switch:[0,65,0],door:[[1,65,0],[1,66,0]]});
store.close();
const ownerKey='qa-doors';
const app=createHoneymoonServer({base,generated,geometry,state,npcAdminKey:ownerKey,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative'});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url=`http://127.0.0.1:${app.server.address().port}/`;
const result={checks:[],errors:[]};
let browser,page;

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  page=await browser.newPage({viewport:{width:1000,height:640},serviceWorkers:'block'});
  page.on('pageerror',error=>result.errors.push(error.message));
  const login=await page.request.post(url+'api/access/owner',{data:{key:ownerKey,profileName:'Проверка дверей'}});
  assert.equal(login.status(),200,await login.text());
  const {playerId}=await login.json();
  const grant=app.game.action(playerId,{requestId:randomUUID(),type:'inventory_give',slot:0,key:'creative:324:0',count:1});
  assert.equal(grant.status,200,JSON.stringify(grant.output));
  const spruce=app.game.action(playerId,{requestId:randomUUID(),type:'inventory_give',slot:1,key:'creative:427:0',count:1});
  assert.equal(spruce.status,200,JSON.stringify(spruce.output));

  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60000});
  if (await page.locator('#play').isVisible()) await page.locator('#play').click();
  else await page.locator('#scene canvas').click();
  await page.waitForFunction(()=>Boolean(document.pointerLockElement));

  async function aim(point) {
    await page.evaluate(async point=>{
      for (let frame=0;frame<3;frame++) {
        const {position,body}=honeymoon.stats();
        const [x,y,z]=honeymoon.localAvatar()?.eyes??[position.x,position.y+body.eye,position.z];
        const dx=point[0]-x,dy=point[1]-y,dz=point[2]-z;
        honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
        await new Promise(requestAnimationFrame);
      }
    },point);
  }
  async function act(point,type,control,status=200) {
    await aim(point);
    const pending=page.waitForResponse(response=>response.url()===url+'api/action' &&
      response.request().postDataJSON()?.type===type,{timeout:8000});
    if (control==='use') await page.keyboard.press('KeyE');
    else await page.mouse.click(500,320,{button:control});
    const response=await pending;
    assert.equal(response.status(),status,`${point}: ${await response.text()}`);
    return response.json();
  }
  const halves=reply=>reply.changes.map(({x,y,z,cell})=>[x,y,z,cell]);
  const paired=(x,z,lower,upper)=>[[x,65,z,lower],[x,66,z,upper]];

  const opened=await act([7.5,66.45,6.99],'interact','right');
  assert.deepEqual(halves(opened),paired(7,6,'legacy:64:7',leftHinge));
  const closed=await act([7.1,65.65,6.98],'interact','right');
  assert.deepEqual(halves(closed),paired(7,6,wood,leftHinge));
  result.checks.push('Right click opens the imported wooden leaf from its upper half with a door item in hand, closes it from below, and leaves its neighbor in place.');

  assert.deepEqual(halves(await act([8.5,64.99,11.5],'place','right')),paired(8,11,'legacy:64:1',leftHinge));
  assert.deepEqual(halves(await act([7.5,64.99,11.5],'place','right')),paired(7,11,'legacy:64:1',rightHinge));
  assert.deepEqual(halves(await act([8.5,66.45,11.02],'remove','left')),[[8,66,11,null],[8,65,11,null]]);
  result.checks.push('Placed doors face south with outward hinges, and breaking an upper half removes the whole leaf.');

  const hand=await act([11.02,66.45,8.4],'interact','use',409);
  assert.equal(hand.error,'no_interaction');
  const energized=await act([11.5,66.35,9.5],'interact','use');
  assert.deepEqual(halves(energized).slice(1),paired(11,8,'legacy:71:4',ironHinge));
  const released=await act([11.5,66.35,9.5],'interact','use');
  assert.deepEqual(halves(released).slice(1),paired(11,8,iron,ironHinge));
  result.checks.push('The imported iron leaf ignores manual use and follows a neighboring lever at the upper half.');

  await page.keyboard.press('Digit2');
  await page.waitForFunction(()=>document.querySelector('#hotbar .selected-slot')?.dataset.slot==='1');
  assert.deepEqual(halves(await act([9.5,64.99,11.5],'place','right')),paired(9,11,'legacy:193:1','legacy:193:8'));
  assert.deepEqual(halves(await act([9.5,66.45,11.02],'interact','right')),paired(9,11,'legacy:193:5','legacy:193:8'));
  result.checks.push('The new spruce door uses its own block ID and opens with the normal player control.');

  assert.deepEqual(result.errors,[]);
  await page.screenshot({path:join(output,'doors.png')});
} catch (error) {
  result.failure=error.stack;
  await page?.screenshot({path:join(output,'doors-failure.png')}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'doors.json'),JSON.stringify(result,null,2)+'\n');
}
