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

const spawn=[7.5,65,8.5], hash='be'.repeat(32);
const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const palette=['air','legacy:1:0','legacy:4:0'];
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const inBounds=(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16;
function block(x,y,z) {
  if (!inBounds(x,y,z)) return 0;
  if (y===64) return 1;
  return Number(y>=65&&y<=67&&(x===7&&z===5||x===15&&z===8))*2;
}
const section=Buffer.alloc(8192);
for (let y=64;y<=67;y++) for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
  section.writeUInt16LE(block(x,y,z),2*(x+z*16+(y&15)*256));
}
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},
  schemaVersion:1,importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),inBounds,hasPlayableChunk,worldCoverage:hasPlayableChunk,
  getCell:(x,y,z)=>({key:palette[block(x,y,z)],object:null}),getEntity:()=>undefined,publicDecorations:()=>[],
  publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},objects:[],entities:[],
    sections:[{y:4,indices:section.toString('base64')}]}:null};

const ownerKey='qa-selection-camera-owner';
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
  await page.route('**/game.mjs',async route=>{
    const response=await route.fetch();
    const source=await response.text();
    const marker='globalThis.honeymoon = Object.freeze({';
    const probe=`qaTargetView() {
      return {outline:view.outline.visible||view.partOutline.visible,preview:view.partPreview.visible};
    },`;
    assert.ok(source.includes(marker));
    await route.fulfill({response,body:source.replace(marker,marker+probe)});
  });
  const owner=await page.request.post(url+'api/access/owner',{data:{key:ownerKey,profileName:'Проверка прицела'}});
  assert.equal(owner.status(),200,await owner.text());
  const {playerId}=await owner.json();
  const cover=app.game.action(playerId,{requestId:randomUUID(),type:'inventory_give',slot:0,key:'creative:750:2',count:1});
  assert.equal(cover.status,200,JSON.stringify(cover.output));

  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
  const play=page.locator('#play');
  if (await play.isVisible()) await play.click();
  else await page.locator('#scene canvas').click();
  await page.waitForFunction(()=>Boolean(document.pointerLockElement));
  await page.evaluate(()=>honeymoon.look(0,0));
  await page.waitForFunction(()=>{
    const target=honeymoon.target();
    return target?.x===7&&target.z===5&&honeymoon.qaTargetView().preview;
  });

  async function sample() {
    return page.evaluate(async ()=>{
      for (let i=0;i<2;i++) await new Promise(requestAnimationFrame);
      const target=honeymoon.target();
      return {mode:honeymoon.perspective().mode,target:target?[target.x,target.y,target.z]:null,range:target?.length,
        label:document.getElementById('selected-label').textContent,id:document.getElementById('selected-id').textContent,
        aim:getComputedStyle(document.getElementById('aim')).display!=='none',...honeymoon.qaTargetView()};
    });
  }
  async function cycle(mode) {
    await page.keyboard.press('F5');
    await page.waitForFunction(mode=>honeymoon.perspective().mode===mode,mode);
    return sample();
  }
  function aimed(state) {
    assert.equal(state.label,'Булыжник');
    assert.equal(state.id,'id 4:0');
    assert.ok(state.range<=6&&state.target?.[0]===7&&state.target[2]===5);
    assert.ok(state.aim&&state.outline&&state.preview);
  }
  const first=await sample();
  aimed(first);
  const back=await cycle('back');
  aimed(back);
  const front=await cycle('front');
  results.checks.push({first,back,front});
  assert.ok(front.range<=6&&front.target?.[0]===7&&front.target[2]===5,'the interaction ray is still character-forward');
  assert.equal(front.aim||front.outline||front.preview,false);
  assert.deepEqual([front.label,front.id],['',''],'the front camera has no character-forward target HUD');

  const restored=await cycle('first');
  aimed(restored);
  await page.evaluate(()=>honeymoon.look(-Math.PI/2,0));
  const far=await sample();
  assert.equal(far.target,null,'a loaded block farther than six blocks cannot be targeted');
  assert.deepEqual([far.label,far.id],['','']);
  assert.equal(far.outline||far.preview,false);
  results.checks.push({restored,far});
  assert.deepEqual(results.pageErrors,[]);
} catch (error) {
  results.failure=error.stack;
  await page?.screenshot({path:join(output,'selection-camera-failure.png'),timeout:5000}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'selection-camera-browser.json'),JSON.stringify(results,null,2)+'\n');
}
