import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import * as geometry from '../world/geometry.mjs';
import {voxelCoordinate,voxelMaterialAt} from '../world/voxel-chisel.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const stone='legacy:1:0', cobble='legacy:4:0';
const spawn=[8.5,65,10.5], hash='ce'.repeat(32);
const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const palette=['air',stone,cobble];
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const inBounds=(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16;
// A small platform leaves the test sightlines clear of the diagnostic door placed near spawn.
const block=(x,y,z)=>Number(y===64&&Math.abs(x-8)<=1&&Math.abs(z-10)<=1)+Number(y===66&&z===6&&x>=7&&x<=10)*2;
const section=Buffer.alloc(8192);
for (let y=64;y<=66;y++) for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
  section.writeUInt16LE(block(x,y,z),2*(x+z*16+(y&15)*256));
}
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},
  schemaVersion:1,importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),inBounds,hasPlayableChunk,worldCoverage:hasPlayableChunk,
  getCell:(x,y,z)=>({key:palette[block(x,y,z)],object:null}),getEntity:()=>undefined,publicDecorations:()=>[],
  publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},objects:[],entities:[],
    sections:[{y:4,indices:section.toString('base64')}]}:null};

const ownerKey='qa-chisel-wheel-owner';
const app=createHoneymoonServer({base,generated,geometry,state:':memory:',npcAdminKey:ownerKey,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative'});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url=`http://127.0.0.1:${app.server.address().port}/`;
const results={checks:[],pageErrors:[]};
const indices=Array.from({length:512},(_,index)=>index);
const occupied=voxel=>indices.filter(index=>voxelMaterialAt(voxel,index)!==null);
function sampleBounds(samples) {
  const coordinates=samples.map(voxelCoordinate);
  return [0,1,2].map(axis=>{
    const values=coordinates.map(point=>point[axis]);
    return [Math.min(...values),Math.max(...values)];
  });
}
const inside=(box,point)=>point.every((value,axis)=>value>=box['xyz'[axis]+'0']&&value<box['xyz'[axis]+'1']);
const samplesFor=boxes=>indices.filter(index=>boxes.some(box=>inside(box,voxelCoordinate(index).map(value=>(value+.5)/8))));
const sameCell=(hit,[x,y,z])=>hit?.x===x&&hit.y===y&&hit.z===z;
const anchor=x=>[x,66,6];
const location=x=>[x,66,7];
const facePoint=x=>[x+.5,66.5,7];
let browser,page;

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  page=await browser.newPage({viewport:{width:1000,height:640},serviceWorkers:'block'});
  const owner=await page.request.post(url+'api/access/owner',{data:{key:ownerKey,profileName:'Проверка резца'}});
  assert.equal(owner.status(),200,await owner.text());
  const {playerId}=await owner.json();

  async function enter(touch=false) {
    page.on('pageerror',error=>results.pageErrors.push(error.message));
    await page.route(/\/api\/terrain-preload\//,route=>route.fulfill({status:404}));
    await page.route('**/game.mjs',async route=>{
      const response=await route.fetch();
      const source=await response.text();
      const marker='globalThis.honeymoon = Object.freeze({';
      assert.ok(source.includes(marker));
      await route.fulfill({response,body:source.replace(marker,marker+'qaSightOrigin:()=>view.sightOrigin(position,EYE),')});
    });
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
    const play=page.locator('#play');
    if (await play.isVisible()) await (touch?play.tap():play.click());
    else if (!touch) await page.locator('#scene canvas').click();
    if (!touch) await page.waitForFunction(()=>Boolean(document.pointerLockElement));
  }
  async function aim(point,cell) {
    await page.evaluate(async point=>{
      for (let frame=0;frame<4;frame++) {
        const eye=honeymoon.qaSightOrigin();
        const [dx,dy,dz]=point.map((value,axis)=>value-eye[axis]);
        honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
        await new Promise(requestAnimationFrame);
      }
    },point);
    await page.waitForFunction(([x,y,z])=>{
      const hit=honeymoon.target();
      return hit?.x===x&&hit.y===y&&hit.z===z;
    },cell,{timeout:8000});
  }
  function wheel() { return page.locator('#chisel-wheel'); }
  function sector(id) { return wheel().locator('[data-chisel-form="'+id+'"]'); }
  async function activeSector(id,label) {
    await sector(id).and(wheel().getByRole('button',{name:label,exact:true})).and(wheel().locator('[aria-pressed="true"]'))
      .waitFor({state:'visible',timeout:8000});
  }
  async function waitForBrush(shape,size,rotation) {
    await page.waitForFunction(({shape,size,rotation})=>{
      const stats=honeymoon.stats();
      return stats.chiseling && (shape===undefined||stats.chiselShape===shape) &&
        (size===undefined||stats.chiselSize===size) && (rotation===undefined||stats.chiselRotation===rotation);
    },{shape,size,rotation},{timeout:8000});
  }
  async function action(type,interact) {
    const [response]=await Promise.all([page.waitForResponse(response=>response.url()===url+'api/action'&&
      response.request().method()==='POST'&&response.request().postDataJSON()?.type===type,{timeout:8000}),interact()]);
    assert.equal(response.status(),200,await response.text());
    return {request:response.request().postDataJSON(),body:await response.json()};
  }
  async function preview(cell) {
    await page.waitForFunction(([x,y,z])=>{
      const next=honeymoon.placement();
      return next?.x===x&&next.y===y&&next.z===z&&!next.blocked&&!next.unavailable&&next.boxes?.length;
    },cell,{timeout:8000});
    return page.evaluate(()=>honeymoon.placement());
  }
  async function rotate(cell) {
    const {boxes}=await preview(cell);
    const rotation=await page.evaluate(()=>honeymoon.stats().chiselRotation);
    await page.keyboard.press('KeyR');
    await page.waitForFunction(({rotation,boxes})=>{
      const current=honeymoon.placement()?.boxes;
      return current && honeymoon.stats().chiselRotation!==rotation&&JSON.stringify(current)!==JSON.stringify(boxes);
    },{rotation,boxes});
    return {rotation,boxes};
  }
  async function tapMouse(button) {
    await page.mouse.down({button});
    await page.mouse.up({button});
  }
  async function place(cell,interact=()=>tapMouse('right')) {
    const next=await preview(cell);
    const {request,body}=await action('place_voxel',interact);
    assert.ok(sameCell(request,cell));
    assert.equal(request.material,cobble);
    const voxels=body.changes.find(change=>sameCell(change,cell))?.voxels;
    assert.deepEqual(occupied(voxels),samplesFor(next.boxes),'the preview agrees with the server voxel samples');
    assert.ok(occupied(voxels).every(index=>voxelMaterialAt(voxels,index)===cobble));
    await page.waitForFunction(({cell,data})=>honeymoon.getCell(...cell)?.voxels?.data===data,{cell,data:voxels.data});
    return {request,voxels,boxes:next.boxes};
  }
  async function remove(cell,boxes) {
    const face=boxes.reduce((front,box)=>box.z1>front.z1?box:front);
    await aim([cell[0]+(face.x0+face.x1)/2,cell[1]+(face.y0+face.y1)/2,cell[2]+face.z1],cell);
    const {request,body}=await action('remove_voxel',()=>tapMouse('left'));
    assert.ok(sameCell(request,cell));
    const edit=body.changes.find(change=>sameCell(change,cell));
    assert.ok(edit);
    assert.equal(occupied(edit.voxels).length,0);
    await page.waitForFunction(cell=>!honeymoon.getCell(...cell)?.voxels,cell);
    return request;
  }
  async function vectorFor(id) {
    return sector(id).evaluate(node=>{
      const chosen=node.getBoundingClientRect();
      const rects=[...node.parentElement.querySelectorAll('[data-chisel-form]')].map(button=>button.getBoundingClientRect());
      const center=key=>rects.reduce((sum,rect)=>sum+rect[key]+rect[key==='left'?'width':'height']/2,0)/rects.length;
      return [chosen.left+chosen.width/2-center('left'),chosen.top+chosen.height/2-center('top')];
    });
  }
  async function mouseSelect(id,label,{thicker=false,shot}={}) {
    const origin=[500,320];
    await page.mouse.move(...origin);
    await page.keyboard.down('Shift');
    await page.keyboard.down('KeyK');
    await wheel().waitFor({state:'visible',timeout:8000});
    const forms=wheel().locator('[data-chisel-form]');
    assert.equal(await forms.count(),7);
    if (shot) {
      const previews=await forms.evaluateAll(nodes=>nodes.map(node=>({label:node.textContent,
        pixels:node.querySelector('canvas').toDataURL()})));
      assert.equal(new Set(previews.map(preview=>preview.pixels)).size,7,'all forms have distinct drawn previews');
      results.checks.push({wheelForms:previews.map(preview=>preview.label)});
    }
    const [dx,dy]=await vectorFor(id);
    await page.mouse.move(origin[0]+dx,origin[1]+dy,{steps:5});
    await activeSector(id,label);
    if (thicker) {
      const size=Number(await wheel().getAttribute('data-thickness'));
      await page.mouse.wheel(0,-120);
      await wheel().and(page.locator(`[data-thickness="${size+1}"]`)).waitFor({state:'visible',timeout:8000});
      assert.equal(await page.locator('#chisel-wheel-thickness').textContent(),`${size+1}/8`);
    }
    if (shot) await page.screenshot({path:join(output,shot)});
    await page.keyboard.up('KeyK');
    await page.keyboard.up('Shift');
    await wheel().waitFor({state:'hidden',timeout:8000});
    await waitForBrush(id);
  }

  await enter();
  await page.keyboard.press('KeyK');
  await waitForBrush('cube-1',1);
  await aim(facePoint(8),anchor(8));
  const take=await action('copy_voxel',()=>page.keyboard.press('KeyO'));
  assert.equal(take.body.material,cobble);
  await page.waitForFunction(()=>honeymoon.stats().chiselMaterial==='legacy:4:0');
  for (const [size,count] of [[1,1],[2,8]]) {
    if (size===2) await mouseSelect('cube-2','Куб 1/4');
    await waitForBrush('cube-'+size,size);
    await aim(facePoint(7),anchor(7));
    const {request,voxels,boxes}=await place(location(7));
    assert.equal(request.size,size);
    assert.equal(request.brush,undefined);
    assert.equal(occupied(voxels).length,count);
    assert.equal((await remove(location(7),boxes)).size,size);
    results.checks.push({legacyCube:size,samples:count});
  }

  await mouseSelect('hollow','Полая панель',{thicker:true,shot:'chisel-wheel-desktop.png'});
  await aim(facePoint(8),anchor(8));
  const hollow=await place(location(8));
  assert.equal(hollow.request.brush.id,'hollow');
  const depth=hollow.request.brush.size;
  assert.ok(depth>1,'desktop wheel adjusts the hollow frame thickness');
  assert.equal(occupied(hollow.voxels).length,48*depth);
  const hollowSamples=occupied(hollow.voxels).map(voxelCoordinate);
  assert.ok(hollowSamples.every(([x,y])=>x<2||x>=6||y<2||y>=6),'the opening remains empty through the frame');
  await aim(facePoint(8),anchor(8));
  await page.screenshot({path:join(output,'chisel-hollow-opening.png')});
  assert.deepEqual((await remove(location(8),hollow.boxes)).brush,hollow.request.brush);
  results.checks.push({hollow:hollow.request.brush,samples:hollowSamples.length,rayThroughOpening:true,removed:true});

  await mouseSelect('edge','Ребро');
  await aim(facePoint(9),anchor(9));
  const edgeBefore=await rotate(location(9));
  const edge=await place(location(9));
  assert.equal(edge.request.brush.id,'edge');
  assert.notEqual(edge.request.brush.rotation,edgeBefore.rotation);
  assert.equal(occupied(edge.voxels).length,8*edge.request.brush.size**2);
  assert.notDeepEqual(samplesFor(edgeBefore.boxes),occupied(edge.voxels),'rotation changes the actual edge geometry');
  assert.deepEqual((await remove(location(9),edge.boxes)).brush,edge.request.brush);
  results.checks.push({rotatedEdge:edge.request.brush,samples:occupied(edge.voxels).length,removed:true});

  await mouseSelect('corner','Уголок',{thicker:true});
  await aim(facePoint(9),anchor(9));
  const corner=await place(location(9));
  assert.deepEqual(corner.request.brush,{id:'corner',size:2,rotation:0});
  const cornerSamples=occupied(corner.voxels);
  const cornerBounds=sampleBounds(cornerSamples);
  assert.equal(cornerSamples.length,8);
  assert.deepEqual(cornerBounds.map(([min,max])=>max-min),[1,1,1]);
  assert.deepEqual(cornerBounds[2],[0,1],'the corner stays anchored to the support face');
  assert.deepEqual((await remove(location(9),corner.boxes)).brush,corner.request.brush);
  results.checks.push({corner:corner.request.brush,samples:cornerSamples.length,bounds:cornerBounds,removed:true});

  await mouseSelect('post','Стойка');
  await aim(facePoint(9),anchor(9));
  const postBefore=await rotate(location(9));
  assert.deepEqual(sampleBounds(samplesFor(postBefore.boxes)),[[3,4],[3,4],[0,7]],'the initial post points out from the support');
  const post=await place(location(9));
  assert.deepEqual(post.request.brush,{id:'post',size:2,rotation:1});
  const postSamples=occupied(post.voxels);
  const postBounds=sampleBounds(postSamples);
  assert.equal(postSamples.length,32);
  assert.deepEqual(postBounds,[[0,7],[3,4],[0,1]],'rotation places the post along X at the centered height');
  assert.deepEqual((await remove(location(9),post.boxes)).brush,post.request.brush);
  results.checks.push({rotatedPost:post.request.brush,samples:postSamples.length,bounds:postBounds,removed:true});

  async function setMode(mode) {
    const reply=await page.request.post(url+'api/modes',{data:{target:playerId,mode}});
    assert.equal(reply.status(),200,await reply.text());
    await page.waitForFunction(mode=>honeymoon.health().mode===mode,mode);
  }
  await setMode('game');
  if (!await page.evaluate(()=>honeymoon.stats().chiseling)) await page.keyboard.press('KeyK');
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyK');
  await page.waitForTimeout(650);
  assert.equal(await wheel().isVisible(),false,'the held shortcut does not expose Creative forms in survival');
  await page.keyboard.up('KeyK');
  await page.keyboard.up('Shift');
  assert.match(await page.evaluate(()=>honeymoon.stats().chiselShape),/^cube-[12]$/);
  results.checks.push({survivalLegacyOnly:true});
  await setMode('creative');

  const storageState=await page.context().storageState();
  await page.context().close();
  const phone=await browser.newContext({storageState,viewport:{width:390,height:730},isMobile:true,hasTouch:true,
    deviceScaleFactor:1,serviceWorkers:'block'});
  page=await phone.newPage();
  await enter(true);
  await page.locator('#touch-more').tap();
  await page.locator('#touch-chisel').tap();
  await waitForBrush('cube-1',1);
  await page.locator('#touch-more').tap();
  const hold=await page.locator('#touch-chisel-size').boundingBox();
  assert.ok(hold);
  const cdp=await phone.newCDPSession(page);
  const x=hold.x+hold.width/2,y=hold.y+hold.height/2;
  const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:0}]});
  await touch('touchStart',x,y);
  await wheel().waitFor({state:'visible',timeout:8000});
  const [dx,dy]=await vectorFor('plate');
  const diameter=(await wheel().boundingBox()).width;
  const scale=Math.min((389-x)/dx,(729-y)/dy,diameter*.43/Math.hypot(dx,dy));
  await touch('touchMove',x+dx*scale*.36,y+dy*scale*.36);
  await activeSector('plate','Пластина');
  const thin=Number(await wheel().getAttribute('data-thickness'));
  await touch('touchMove',x+dx*scale*.92,y+dy*scale*.92);
  await page.waitForFunction(thin=>Number(document.getElementById('chisel-wheel').dataset.thickness)>thin,thin,{timeout:8000});
  const thick=Number(await wheel().getAttribute('data-thickness'));
  await page.screenshot({path:join(output,'chisel-wheel-touch.png')});
  await touch('touchEnd');
  await wheel().waitFor({state:'hidden',timeout:8000});
  await waitForBrush('plate',thick);
  if (!await page.locator('#touch-build-panel').isVisible()) await page.locator('#touch-build').tap();
  await aim(facePoint(10),anchor(10));
  await action('copy_voxel',()=>page.locator('#touch-copy').tap());
  const plate=await place(location(10),()=>page.locator('#touch-place').tap());
  assert.equal(plate.request.brush.id,'plate');
  assert.equal(occupied(plate.voxels).length,64*plate.request.brush.size);
  results.checks.push({touchPlate:plate.request.brush,thicknessFrom:thin,samples:occupied(plate.voxels).length});
  assert.deepEqual(results.pageErrors,[]);
} catch (error) {
  results.failure=error.stack;
  results.at=await page?.evaluate(()=>({position:globalThis.honeymoon?.stats().position,locked:Boolean(document.pointerLockElement),
    shape:globalThis.honeymoon?.stats().chiselShape,size:globalThis.honeymoon?.stats().chiselSize,
    rotation:globalThis.honeymoon?.stats().chiselRotation,target:globalThis.honeymoon?.target(),
    placement:globalThis.honeymoon?.placement(),hint:document.querySelector('#chisel-hint')?.textContent,
    wheel:document.querySelector('#chisel-wheel')?.outerHTML})).catch(()=>undefined);
  await page?.screenshot({path:join(output,'chisel-wheel-failure.png'),timeout:5000}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'chisel-wheel-browser.json'),JSON.stringify(results,null,2)+'\n');
}
