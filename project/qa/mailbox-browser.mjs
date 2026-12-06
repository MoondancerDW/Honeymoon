import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import * as geometry from '../world/geometry.mjs';
import {mailboxKey,mailboxName,mailboxSlots} from '../world/mailbox.mjs';
import {stackRevision} from '../world/item-text.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const stone='legacy:1:0', color='legacy:35:11', mailbox=[8,65,6], support=[8,64,6], bench=[9,65,6];
const spawn=[8.5,65,9.5], hash='da'.repeat(32);
const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const palette=['air',stone,'legacy:58:0'];
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const block=(x,y,z)=>x===bench[0]&&y===bench[1]&&z===bench[2] ? 2 :
  Number(y===64&&x>=6&&x<=10&&z>=5&&z<=10);
const section=Buffer.alloc(8192);
for (let y=64;y<=65;y++) for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
  section.writeUInt16LE(block(x,y,z),2*(x+z*16+(y&15)*256));
}
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},
  schemaVersion:1,importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),hasPlayableChunk,worldCoverage:hasPlayableChunk,
  inBounds:(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16,
  getCell:(x,y,z)=>({key:palette[block(x,y,z)],object:null}),getEntity:()=>undefined,publicDecorations:()=>[],
  publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},objects:[],entities:[],
    sections:[{y:4,indices:section.toString('base64')}]}:null};

const ownerKey='qa-mailbox-owner';
const app=createHoneymoonServer({base,generated,geometry,state:':memory:',npcAdminKey:ownerKey,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative'});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url=`http://127.0.0.1:${app.server.address().port}/`;
const results={checks:[],pageErrors:[]};
let browser,page;

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const context=storageState=>browser.newContext({viewport:{width:1000,height:640},serviceWorkers:'block',storageState});
  const owner=await context(), guest=await context();
  async function post(api,route,data) {
    const response=await api.post(url+'api/'+route,{data});
    assert.ok(response.ok(),await response.text());
    return response.json();
  }
  const {playerId:ownerId}=await post(owner.request,'access/owner',{key:ownerKey,profileName:'Почтовый хозяин'});
  const {code}=await post(owner.request,'admin/invites',{kind:'player'});
  const {access:{uid:guestId}}=await post(guest.request,'session',{invite:code,profileName:'Пони-почтальон'});
  const ownerState=await owner.storageState();
  function grant(id,fields) {
    const result=app.game.action(id,{requestId:randomUUID(),...fields});
    assert.equal(result.status,200,JSON.stringify(result.output));
    return result.output.inventory;
  }
  for (const [index,[key,count]] of [['legacy:5:0',5],['legacy:54:0',1],['creative:280:0',1]].entries()) {
    grant(ownerId,{type:'inventory_give',slot:9+index,key,count});
  }
  const mail='Тайный подарок';
  await post(owner.request,'modes',{target:guestId,mode:'creative'});
  const bundle=grant(guestId,{type:'inventory_give',slot:9,key:color,count:3}).slots[9];
  const named=grant(guestId,{type:'inventory_annotate',slot:9,expected:stackRevision(bundle),name:mail,lore:['Личное вложение']}).slots[9];
  await post(owner.request,'modes',{target:guestId,mode:'game'});

  async function enter(browserContext) {
    page=await browserContext.newPage();
    page.on('pageerror',error=>results.pageErrors.push(error.message));
    await page.route(/\/api\/terrain-preload\//,route=>route.fulfill({status:404}));
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
    const play=page.locator('#play');
    if (await play.isVisible()) await play.click();
    else await page.locator('#scene canvas').click();
    await page.waitForFunction(()=>Boolean(document.pointerLockElement));
  }
  async function aim(point,cell) {
    await page.evaluate(async point=>{
      for (let frame=0;frame<4;frame++) {
        const {position,body}=honeymoon.stats();
        const eye=honeymoon.localAvatar()?.eyes??[position.x,position.y+body.eye,position.z];
        const [dx,dy,dz]=point.map((value,axis)=>value-eye[axis]);
        honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
        await new Promise(requestAnimationFrame);
      }
    },point);
    await page.waitForFunction(([x,y,z])=>{
      const target=honeymoon.target();
      return target?.x===x&&target.y===y&&target.z===z;
    },cell,{timeout:8000});
  }
  async function action(type,interact) {
    const [response]=await Promise.all([page.waitForResponse(response=>response.url()===url+'api/action'&&
      response.request().postDataJSON()?.type===type,{timeout:10000}),interact()]);
    assert.equal(response.status(),200,await response.text());
    return response.json();
  }
  const inventory=slot=>page.locator(`#container-inventory [data-slot="${slot}"]`);
  const storage=slot=>page.locator(`#container-slots [data-slot="${slot}"]`);
  async function open() {
    await aim([8.5,65.66,6.6],mailbox);
    const body=await action('container_open',()=>page.keyboard.press('KeyE'));
    await page.locator('#container-slots[aria-busy="false"]').waitFor({state:'visible'});
    assert.equal(await page.locator('#container-slots [data-slot]').count(),mailboxSlots);
    return body.container;
  }
  async function move(from,to) {
    await from.click();
    return action('container_move',()=>to.click());
  }

  await enter(owner);
  async function resume() {
    if (await page.locator('#play').isVisible()) await page.locator('#play').click();
    if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await page.locator('#scene canvas').click();
    await page.waitForFunction(()=>Boolean(document.pointerLockElement));
  }
  await page.keyboard.press('KeyI');
  await page.locator('#creative-tabs [data-tab="all"]').click();
  await page.locator('#creative-search').fill(mailboxName);
  const card=page.locator('#creative-list [data-key="'+mailboxKey+'"]');
  await card.waitFor({state:'visible'});
  assert.equal(await card.getAttribute('aria-label'),mailboxName);
  await page.locator('#creative-close').click();
  await resume();
  await aim([9.5,65.45,6.7],bench);
  await page.keyboard.press('KeyE');
  await page.locator('#craft-tab-recipes').click();
  await page.locator('.craft-recipe-search').fill(mailboxName);
  await page.locator('[data-craft-recipe-output="'+mailboxKey+'"]').click();
  const [crafted]=await Promise.all([
    page.waitForResponse(response=>response.url()===url+'api/craft' && response.request().method()==='POST'),
    page.locator('#craft-recipe-make').click(),
  ]);
  assert.equal(crafted.status(),200,await crafted.text());
  const craftResult=await crafted.json();
  assert.equal(craftResult.inventory.slots[0].key,mailboxKey);
  results.checks.push({creativeTitle:mailboxName,craftedFromOakChestAndStick:true,slots:mailboxSlots});
  await page.locator('#craft-close').click();
  await resume();
  await aim([8.5,64.99,6.5],support);
  const placed=await action('place',()=>page.mouse.click(500,320,{button:'right'}));
  assert.equal(placed.changes[0].cell,mailboxKey);
  assert.deepEqual(placed.changes[0].object.data,{Rot:0});
  await aim([8.5,65.66,6.6],mailbox);
  await page.screenshot({path:join(output,'mailbox-world.png')});
  await owner.close();
  results.checks.push({placed:mailboxKey,rotation:0});

  await enter(guest);
  const depositView=await open();
  assert.equal(depositView.depositOnly,true);
  assert.equal(await page.locator('#container-title').textContent(),mailboxName+' · отправка');
  const deposited=await move(inventory(9),storage(0));
  assert.equal(deposited.inventory.slots[9],null);
  assert.deepEqual(deposited.container.slots,Array(mailboxSlots).fill(null));
  assert.deepEqual(deposited.container.blockedSlots,[0]);
  await storage(0).and(page.getByRole('button',{name:'Почтовая ячейка занята'})).waitFor({state:'visible'});
  assert.ok(await storage(0).isDisabled());
  assert.ok(await storage(1).isEnabled());
  assert.doesNotMatch(JSON.stringify(deposited),new RegExp(mail));
  await page.screenshot({path:join(output,'mailbox-guest.png')});
  await guest.close();
  results.checks.push({guestCanDeposit:true,redactedOccupiedSlot:true});

  await enter(await context(ownerState));
  const received=await open();
  assert.equal(received.depositOnly,undefined);
  assert.equal(await storage(0).getAttribute('aria-label'),mail);
  await page.screenshot({path:join(output,'mailbox-owner.png')});
  const taken=await move(storage(0),inventory(9));
  assert.deepEqual(taken.inventory.slots[9],named);
  assert.deepEqual(taken.container.slots,Array(mailboxSlots).fill(null));
  results.checks.push({ownerRetrievedNamedBundle:true,contentsPreserved:true});
  assert.deepEqual(results.pageErrors,[]);
} catch (error) {
  results.failure=error.stack;
  results.at=await page?.evaluate(()=>({position:globalThis.honeymoon?.stats().position,target:globalThis.honeymoon?.target(),
    title:document.querySelector('#container-title')?.textContent,status:document.querySelector('#container-status')?.textContent})).catch(()=>undefined);
  await page?.screenshot({path:join(output,'mailbox-failure.png'),timeout:5000}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'mailbox-browser.json'),JSON.stringify(results,null,2)+'\n');
}
