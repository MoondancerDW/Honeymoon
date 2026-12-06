import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import * as geometry from '../world/geometry.mjs';
import {stackRevision} from '../world/item-text.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const oak='legacy:5:0', oakSlab='legacy:126:0', birch='legacy:5:2', birchLog='legacy:17:2', cobble='legacy:4:0';
const pumpkin='legacy:86:0', marble='legacy:2761:0', sticks='creative:280:0';
const sugar='creative:353:0', egg='creative:344:0', milk='creative:335:0', wheat='creative:296:0';
const bucket='creative:325:0', saw='creative:9261:0', wornSaw='creative:9261:1';
const photoLeft='creative:5714:0', photoRight='creative:5715:0';
const stone='legacy:1:0', benchKey='legacy:58:0', bench=[11,65,9];
const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const spawn=[9.5,65,9.5], hash='ca'.repeat(32);
const palette=['air',stone,benchKey,oak,oakSlab,birch,birchLog,cobble,pumpkin,marble];
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const inBounds=(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16;
function cellKey(x,y,z) {
  if (y===64) return stone;
  if (x===bench[0]&&y===bench[1]&&z===bench[2]) return benchKey;
  return 'air';
}
const section=Buffer.alloc(8192);
for (let y=64;y<=65;y++) for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
  section.writeUInt16LE(palette.indexOf(cellKey(x,y,z)),2*(x+z*16+(y&15)*256));
}
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},
  schemaVersion:1,importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),inBounds,hasPlayableChunk,worldCoverage:hasPlayableChunk,
  getCell:(x,y,z)=>({key:cellKey(x,y,z),object:null}),getEntity:()=>undefined,publicDecorations:()=>[],
  publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},objects:[],entities:[],
    sections:[{y:4,indices:section.toString('base64')}]}:null};

const ownerKey='qa-crafting-owner';
const app=createHoneymoonServer({base,generated,geometry,state:':memory:',npcAdminKey:ownerKey,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative'});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url='http://127.0.0.1:'+app.server.address().port+'/';
const results={checks:[],pageErrors:[]};
let browser,page;

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  page=await browser.newPage({viewport:{width:1000,height:640},serviceWorkers:'block'});
  page.on('pageerror',error=>results.pageErrors.push(error.message));
  const owner=await page.request.post(url+'api/access/owner',{data:{key:ownerKey,profileName:'Проверка крафта'}});
  assert.equal(owner.status(),200,await owner.text());
  const {playerId}=await owner.json();
  const supplies=[[birchLog,1],[oak,8],[cobble,3],[pumpkin,1],[sugar,3],[egg,2],[wheat,3],
    [milk,1],[milk,1],[milk,1],[marble,3],[saw,1],[photoLeft,1],[photoRight,1],[oakSlab,3],['creative:338:0',9]];
  for (const [index,[key,count]] of supplies.entries()) {
    const grant=app.game.action(playerId,{requestId:randomUUID(),type:'inventory_give',slot:9+index,key,count});
    assert.equal(grant.status,200,JSON.stringify(grant.output));
  }
  const gameMode=await page.request.post(url+'api/modes',{data:{target:playerId,mode:'game'}});
  assert.equal(gameMode.status(),200,await gameMode.text());

  const snapshot=()=>app.game.snapshot(playerId).inventory.slots;
  let slots=snapshot();
  const quantity=(key,inventory=slots)=>inventory.reduce((count,stack)=>count+(stack?.key===key?stack.count:0),0);
  const input=slot=>page.locator('[data-craft-grid-slot="'+slot+'"]');
  const inventory=slot=>page.locator('[data-craft-inventory-slot="'+slot+'"]');
  const result=page.locator('#craft-grid-result');
  const error=page.locator('#craft-error');
  async function waitForGame() {
    await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
    const play=page.locator('#play');
    if (await play.isVisible()) await play.click();
    else if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await page.locator('#scene canvas').click();
    await page.waitForFunction(()=>Boolean(document.pointerLockElement) && honeymoon.health().mode==='game');
  }
  async function hand() {
    await page.keyboard.press('Escape');
    await page.locator('#craft-toggle').click();
    await page.locator('#craft-menu[open]').waitFor({state:'visible'});
    assert.equal(await page.locator('[data-craft-grid-slot]').count(),4);
  }
  async function table() {
    await page.evaluate(async cell=>{
      const aim=[cell[0],cell[1]+.5,cell[2]+.5];
      for (let frame=0;frame<4;frame++) {
        const eye=honeymoon.perspective().position;
        const [dx,dy,dz]=aim.map((value,axis)=>value-eye[axis]);
        honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
        await new Promise(requestAnimationFrame);
      }
    },bench);
    await page.waitForFunction(([x,y,z])=>{
      const target=honeymoon.target();
      return target?.x===x&&target.y===y&&target.z===z;
    },bench,{timeout:12_000});
    await page.keyboard.press('KeyE');
    await page.locator('#craft-menu[open]').waitFor({state:'visible'});
    assert.equal(await page.locator('[data-craft-grid-slot]').count(),9);
  }
  async function arrange(layout) {
    const clear=page.locator('#craft-grid-clear');
    if (await clear.isEnabled()) await clear.click();
    const allocated=new Map();
    let selected=-1;
    for (const [square,key] of layout.entries()) {
      if (!key) continue;
      const slot=slots.findIndex((stack,index)=>stack?.key===key&&(allocated.get(index)??0)<stack.count);
      assert.ok(slot>=0,'missing fixture ingredient '+key);
      if (slot!==selected) await inventory(slot).click();
      await input(square).click();
      allocated.set(slot,(allocated.get(slot)??0)+1);
      selected=slot;
    }
  }
  async function craft(name,layout,key,count=1,capture) {
    await arrange(layout);
    await page.locator('#craft-grid-result:enabled').waitFor({state:'visible'});
    const preview=await result.getAttribute('aria-label');
    assert.ok(preview&&preview!=='Результат',name+' has a populated result preview');
    if (count>1) assert.equal(await result.locator('.stack-count').textContent(),String(count));
    if (capture) await page.screenshot({path:join(output,capture)});
    const [reply]=await Promise.all([
      page.waitForResponse(response=>response.url()===url+'api/craft'&&response.request().method()==='POST',{timeout:12_000}),
      result.click(),
    ]);
    assert.equal(reply.status(),200,await reply.text());
    const request=reply.request().postDataJSON();
    assert.equal(request.recipe,undefined,'the click crafts the arranged grid');
    assert.deepEqual(request.grid.map(reference=>reference?slots[reference.slot]?.key:null),layout);
    assert.deepEqual(request.station&&[request.station.x,request.station.y,request.station.z],layout.length===9?bench:undefined);
    const body=await reply.json();
    assert.equal(quantity(key,body.inventory.slots)-quantity(key),count,name+' server output');
    slots=body.inventory.slots;
    assert.deepEqual(snapshot(),slots);
    await page.waitForFunction(()=>document.getElementById('craft-error').textContent==='Готово');
    results.checks.push({name,preview,key,count});
    return body;
  }
  async function deny(grid,errorCode) {
    const response=await page.request.post(url+'api/craft',{data:{grid}});
    assert.equal(response.status(),409,await response.text());
    assert.equal((await response.json()).error,errorCode);
    assert.deepEqual(snapshot(),slots);
  }
  async function recipeReply(click) {
    const [reply]=await Promise.all([
      page.waitForResponse(response=>response.url()===url+'api/craft'&&response.request().method()==='POST',{timeout:12_000}),
      click(),
    ]);
    assert.equal(reply.status(),200,await reply.text());
    const request=reply.request().postDataJSON();
    assert.deepEqual([request.station.x,request.station.y,request.station.z],bench);
    const before=slots;
    const body=await reply.json();
    slots=body.inventory.slots;
    assert.deepEqual(snapshot(),slots);
    await page.waitForFunction(()=>document.getElementById('craft-error').textContent==='Готово');
    return {before,request,body};
  }

  await page.goto(url,{waitUntil:'domcontentloaded'});
  await waitForGame();
  await hand();
  await craft('shifted birch planks',[null,null,null,birchLog],birch,4,'crafting-hand.png');
  assert.equal(quantity(birchLog),0);
  await arrange([birch,null,null,birch]);
  assert.equal(await result.isDisabled(),true,'a wrong arrangement has no result');
  const birchSlot=slots.findIndex(stack=>stack?.key===birch);
  const birchRef={slot:birchSlot,revision:stackRevision(slots[birchSlot])};
  await deny([birchRef,null,null,birchRef],'invalid_craft_grid');
  await craft('shifted sticks',[null,birch,null,birch],sticks,4);
  assert.equal(quantity(birch),2);
  const remainingBirch={slot:birchSlot,revision:stackRevision(slots[birchSlot])};
  await deny(Array(4).fill(remainingBirch),'stale_inventory_item');
  await deny(Array(9).fill(null),'workbench_required');
  results.checks.push({rejected:['wrong arrangement','insufficient stack','workbench required']});

  await page.locator('#craft-close').click();
  await waitForGame();
  await table();
  assert.equal(await page.locator('#craft-grid [aria-label="Инвентарь игрока"] button').count(),27);
  assert.equal(await page.locator('#craft-grid [aria-label="Панель быстрого доступа"] button').count(),9);
  const cobbleSlot=slots.findIndex(stack=>stack?.key===cobble);
  const freeHotbar=slots.findIndex((stack,slot)=>!stack&&slot<9);
  await inventory(cobbleSlot).click();
  const [inventoryReply]=await Promise.all([
    page.waitForResponse(response=>response.url()===url+'api/action'&&response.request().postDataJSON()?.type==='inventory_move'),
    inventory(freeHotbar).click(),
  ]);
  assert.equal(inventoryReply.status(),200,await inventoryReply.text());
  slots=(await inventoryReply.json()).inventory.slots;
  assert.equal(slots[freeHotbar].key,cobble);
  await craft('mirrored and shifted stone axe',[null,cobble,cobble,null,sticks,cobble,null,sticks,null],'creative:275:0');
  assert.equal(quantity(cobble),0);
  await craft('shapeless pumpkin pie',[sugar,null,null,null,null,egg,null,pumpkin,null],'creative:400:0');
  assert.equal(quantity(pumpkin),0);
  await craft('cake with returned containers',[milk,milk,milk,sugar,egg,sugar,wheat,wheat,wheat],'creative:354:0',1,
    'crafting-workbench.png');
  assert.equal(quantity(milk),0);
  assert.equal(quantity(bucket),3);
  assert.equal(slots.find(stack=>stack?.key==='creative:354:0')?.cell,'legacy:92:0');
  results.checks.push({emptyBuckets:quantity(bucket)});

  await page.locator('#craft-tab-recipes').click();
  assert.equal(await page.locator('#craft-tab-recipes').getAttribute('aria-selected'),'true');
  await page.locator('[data-craft-category="chisel"]').click();
  const search=page.getByRole('searchbox',{name:'Поиск рецептов'});
  await search.fill('2763:0');
  const marbleRecipe=page.locator('[data-craft-recipe-output="legacy:2763:0"]');
  await marbleRecipe.locator('canvas').waitFor({state:'visible'});
  assert.ok((await marbleRecipe.innerText()).trim());
  await marbleRecipe.click();
  const contrast=await marbleRecipe.evaluate(button=>{
    function luminance(color) {
      const channels=color.match(/\d+/g).slice(0,3).map(Number).map(value=>value/255)
        .map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
      return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
    }
    const style=getComputedStyle(button);
    const colors=[luminance(style.color),luminance(style.backgroundColor)];
    return (Math.max(...colors)+.05)/(Math.min(...colors)+.05);
  });
  assert.ok(contrast>=4.5,'recipe title has legible contrast');
  await page.screenshot({path:join(output,'workbench-recipe-book.png')});
  await page.setViewportSize({width:390,height:780});
  const mobileDialog=await page.locator('#craft-menu').boundingBox();
  assert.ok(mobileDialog.x>=0&&mobileDialog.x+mobileDialog.width<=390);
  assert.ok(await marbleRecipe.isVisible());
  await page.screenshot({path:join(output,'workbench-recipe-phone.png')});
  await page.setViewportSize({width:1000,height:640});
  await page.locator('#craft-recipe-prepare').click();
  assert.equal(await page.locator('#craft-tab-grid').getAttribute('aria-selected'),'true');
  assert.equal(await result.locator('.stack-count').textContent(),'6');
  const slab=await recipeReply(()=>result.click());
  assert.equal(slab.request.recipe,undefined);
  assert.equal(slab.request.grid.filter(Boolean).length,3);
  assert.equal(quantity('legacy:2763:0')-quantity('legacy:2763:0',slab.before),6);

  await page.locator('#craft-tab-recipes').click();
  await page.locator('[data-craft-category="all"]').click();
  await search.fill('339:0');
  await page.locator('[data-craft-recipe-output="creative:339:0"]').click();
  const readyPaper=await recipeReply(()=>page.locator('#craft-recipe-make').click());
  assert.equal(readyPaper.request.recipe,undefined);
  assert.equal(readyPaper.request.grid.filter(Boolean).length,3);
  assert.equal(quantity('creative:339:0')-quantity('creative:339:0',readyPaper.before),3);
  assert.equal(quantity('creative:338:0'),6);
  await page.locator('#craft-tab-grid').click();
  await page.locator('#craft-grid-result:enabled').waitFor({state:'visible'});
  const repeated=await recipeReply(()=>result.click({modifiers:['Shift']}));
  assert.deepEqual(repeated.request.options,{retain:true,repeat:true});
  assert.equal(repeated.body.crafted,2);
  assert.equal(quantity('creative:339:0')-quantity('creative:339:0',repeated.before),6);
  assert.equal(quantity('creative:338:0'),0);
  results.checks.push({standardSlots:[9,27,9],inventoryMove:'storage to hotbar',recipeBook:['Chisel marble slabs','Paper'],
    autofill:true,phoneWidth:390,recipeTitleContrast:contrast,repeated:repeated.body.crafted});
  assert.equal(quantity(marble),0);
  await craft('saved world photo',[null,null,null,null,null,null,null,photoLeft,photoRight],'creative:5712:0');
  assert.equal(quantity(photoLeft)+quantity(photoRight),0);
  const redPower=await craft('RedPower oak slabs',[saw,null,null,oak,null,null,null,null,null],'creative:750:4354',2);
  assert.equal(quantity(saw),0);
  assert.equal(quantity(wornSaw),1);
  assert.equal(slots[redPower.grid[0]?.slot]?.key,wornSaw);
  assert.deepEqual(slots.find(stack=>stack?.key==='creative:750:4354')?.pattern,[[0,0,0,8,4,8]]);
  await page.screenshot({path:join(output,'crafting-redpower.png')});

  await craft('Jammy Furniture chair',[birch,null,null,oak,birch,null,sticks,sticks,null],'legacy:203:0');
  assert.equal(quantity(birch)+quantity(sticks),0);
  await craft('BiblioCraft oak shelf',[oak,oakSlab,oak,oak,oakSlab,oak,oak,oakSlab,oak],'legacy:2250:0');
  assert.equal(quantity(oak)+quantity(oakSlab),0);

  await page.reload({waitUntil:'domcontentloaded'});
  await waitForGame();
  await hand();
  const bucketSlot=slots.findIndex(stack=>stack?.key===bucket);
  assert.equal(await inventory(bucketSlot).locator('.stack-count').textContent(),'3');
  assert.deepEqual(snapshot(),slots,'crafted items persist across reload');
  results.checks.push({inventoryAfterReload:true});
  assert.deepEqual(results.pageErrors,[]);
} catch (error) {
  results.failure=error.stack;
  results.at=await page?.evaluate(()=>({position:globalThis.honeymoon?.stats().position,locked:Boolean(document.pointerLockElement),
    target:globalThis.honeymoon?.target(),craftError:document.getElementById('craft-error')?.textContent,
    result:document.getElementById('craft-grid-result')?.getAttribute('aria-label'),
    grid:[...document.querySelectorAll('[data-craft-grid-slot]')].map(button=>button.getAttribute('aria-label'))})).catch(()=>undefined);
  await page?.screenshot({path:join(output,'crafting-browser-failure.png'),timeout:5000}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'crafting-browser.json'),JSON.stringify(results,null,2)+'\n');
}
