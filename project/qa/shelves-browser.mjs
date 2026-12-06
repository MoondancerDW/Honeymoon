import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import * as geometry from '../world/geometry.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const stone='legacy:1:0',potion='creative:373:16341',bottle='creative:374:0';
const fixtures=[
  {x:6,key:'legacy:2250:0',type:'BookcaseTile',title:'Книжный шкаф',shelf:true},
  {x:7,key:'legacy:2252:0',type:'PotionShelfTile',title:'Полка для зелий',shelf:true},
  {x:8,key:'legacy:2254:0',type:'GenericShelfTile',title:'Полка',shelf:true},
  {x:9,key:'legacy:201:0',type:'TileEntityWoodBlocksTwo',title:'Кухонный шкаф'},
  {x:10,key:'legacy:751:2',type:'RPBuffer',title:'Буфер'},
  {x:11,key:'legacy:54:0',type:'Chest',title:'Сундук'},
].map(fixture=>({...fixture,y:65,z:5}));
const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const spawn=[8.5,65,2.5],hash='ad'.repeat(32);
const palette=['air',stone,...fixtures.map(({key})=>key)];
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const inBounds=(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16;
const cells=new Map(fixtures.map(({x,y,z,key,type})=>{
  const position=[x,y,z];
  return [String(position),{key,object:{key:'tile:'+position.join(':'),type,position,data:{}}}];
}));
const getCell=(x,y,z)=>cells.get([x,y,z].join(','))??{key:y===64?stone:'air',object:null};
const section=Buffer.alloc(8192);
for (let y=64;y<=65;y++) for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
  section.writeUInt16LE(palette.indexOf(getCell(x,y,z).key),2*(x+z*16+(y&15)*256));
}
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},
  schemaVersion:1,importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),inBounds,hasPlayableChunk,worldCoverage:hasPlayableChunk,getCell,
  getEntity:()=>undefined,publicDecorations:()=>[],
  publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},entities:[],
    objects:[...cells.values()].map(({object})=>object),sections:[{y:4,indices:section.toString('base64')}]}:null};

const ownerKey='qa-shelves-owner';
const app=createHoneymoonServer({base,generated,geometry,state:':memory:',npcAdminKey:ownerKey,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative'});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url='http://127.0.0.1:'+app.server.address().port+'/';
const results={checks:[],pageErrors:[]};
let browser,page;

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  page=await browser.newPage({viewport:{width:1080,height:700},serviceWorkers:'block'});
  page.on('pageerror',error=>results.pageErrors.push(error.message));
  const owner=await page.request.post(url+'api/access/owner',{data:{key:ownerKey,profileName:'Проверка полок'}});
  assert.equal(owner.status(),200,await owner.text());
  const {playerId}=await owner.json();
  for (const [index,[key,count]] of [[stone,12],[potion,1],[bottle,1]].entries()) {
    const grant=app.game.action(playerId,{requestId:randomUUID(),type:'inventory_give',slot:9+index,key,count});
    assert.equal(grant.status,200,key+': '+JSON.stringify(grant.output));
  }

  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
  const inventory=slot=>page.locator('#container-inventory [data-slot="'+slot+'"]');
  const storage=slot=>page.locator('#container-slots [data-slot="'+slot+'"]');
  async function resume() {
    if (await page.locator('#play').isVisible()) await page.locator('#play').click();
    if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await page.locator('#scene canvas').click();
    await page.waitForFunction(()=>Boolean(document.pointerLockElement));
  }
  async function aim({x,y,z}) {
    await page.evaluate(async ({x,y,z})=>{
      for (let frame=0;frame<4;frame++) {
        const eye=honeymoon.perspective().position;
        const [dx,dy,dz]=[x+.5,y+.43,z+.45].map((value,axis)=>value-eye[axis]);
        honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
        await new Promise(requestAnimationFrame);
      }
    },{x,y,z});
    await page.waitForFunction(({x,y,z})=>{
      const target=honeymoon.target();
      return target?.x===x && target.y===y && target.z===z;
    },{x,y,z},{timeout:12_000});
  }
  async function action(type,interact,status=200) {
    const pending=page.waitForResponse(response=>response.url()===url+'api/action' &&
      response.request().postDataJSON()?.type===type,{timeout:12_000});
    const [response]=await Promise.all([pending,interact()]);
    assert.equal(response.status(),status,await response.text());
    return response.json();
  }
  async function open(fixture) {
    await resume();
    await aim(fixture);
    await action('container_open',()=>page.keyboard.press('KeyE'));
    await page.locator('#container-slots[aria-busy="false"]').waitFor({state:'visible'});
    assert.equal(await page.locator('#container-title').textContent(),fixture.title);
  }
  async function move(from,to,status=200) {
    await from.click();
    return action('container_move',()=>to.click(),status);
  }
  const close=()=>page.locator('#container-close').click();

  for (const fixture of fixtures) {
    await open(fixture);
    if (fixture.shelf) {
      const deposited=await move(inventory(10),storage(2));
      assert.equal(deposited.container.slots[2].key,potion);
      const preview=Object.values(deposited.changes[0].object.data).find(Array.isArray);
      assert.deepEqual(preview.find(item=>item.Slot===2),{id:373,Damage:16341,Slot:2});
      const retrieved=await move(storage(2),inventory(10));
      assert.equal(retrieved.inventory.slots[10].key,potion);
      const placed=await move(inventory(9),storage(0));
      assert.equal(placed.container.slots[0].key,stone);
      assert.equal(placed.container.slots[0].count,fixture.type==='BookcaseTile'?12:1);
      if (placed.inventory.slots[9]) await inventory(9).click();
      const taken=await move(storage(0),inventory(9));
      assert.equal(taken.container.slots[0],null);
      assert.equal(taken.inventory.slots[9].count,12);
      if (fixture.type==='PotionShelfTile') {
        const glass=await move(inventory(11),storage(0));
        assert.equal(glass.container.slots[0].key,bottle);
        await page.screenshot({path:join(output,'shelf-storage.png')});
      }
    } else {
      const placed=await move(inventory(10),storage(0));
      assert.equal(placed.container.slots[0].key,potion);
      const blocks=await move(inventory(9),storage(1));
      assert.equal(blocks.container.slots[1].count,12);
      const last=await move(storage(1),inventory(9));
      assert.equal(last.inventory.slots[9].count,12);
      const taken=await move(storage(0),inventory(10));
      assert.equal(taken.inventory.slots[10].key,potion);
    }
    await close();
    results.checks.push({container:fixture.title,policy:fixture.shelf?'blocks and potions accepted; previews preserve exact slots':'mixed stacks accepted'});
  }
  assert.deepEqual(results.pageErrors,[]);
} catch (error) {
  results.failure=error.stack;
  results.target=await page?.evaluate(()=>globalThis.honeymoon?.target()).catch(()=>null);
  await page?.screenshot({path:join(output,'shelves-failure.png')}).catch(()=>{});
  throw error;
} finally {
  await writeFile(join(output,'shelves-browser.json'),JSON.stringify(results,null,2)+'\n');
  await page?.evaluate(()=>document.exitPointerLock()).catch(()=>{});
  await browser?.close();
  await app.close();
}
