import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import * as geometry from '../world/geometry.mjs';
import {voxelBrush,voxelMaterialAt} from '../world/voxel-chisel.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2] && resolve(process.argv[2]);
if (!generated || !output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const spawn=[9.5,66,9.5], bench=[11,65,9];
const touching=[10,65,8], overlap=[8,65,8], source=[9,65,11];
const stone='legacy:1:0', oak='legacy:5:0', cobble='legacy:4:0', workbench='legacy:58:0';
const palette=['air',stone,oak,cobble,workbench], hash='ab'.repeat(32);
const fixed=new Map([[bench.join(),workbench],[source.join(),cobble],
  ...[[8,65,7],[10,65,7],[7,65,8],[9,65,9]].map(point=>[point.join(),stone])]);
const inBounds=(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16;
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const keyAt=(x,y,z)=>fixed.get([x,y,z].join()) ?? (y===64?stone:'air');
const indices=Buffer.alloc(8192);
for (let y=64;y<=65;y++) for (let z=0;z<16;z++) for (let x=0;x<16;x++) {
  indices.writeUInt16LE(palette.indexOf(keyAt(x,y,z)),2*(x+z*16+(y&15)*256));
}
const manifest={bounds:{minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15},spawn,chunks:[[0,0]],terrain:[],
  palette,compositions:{},schemaVersion:1,importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),inBounds,hasPlayableChunk,worldCoverage:hasPlayableChunk,
  getCell:(x,y,z)=>({key:keyAt(x,y,z),object:null}),getEntity:()=>undefined,publicDecorations:()=>[],
  publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},objects:[],entities:[],
    sections:[{y:4,indices:indices.toString('base64')}]}:null};

const ownerKey='qa-microblocks-owner';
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
  await page.route(/\/api\/terrain-preload\//,route=>route.fulfill({status:404}));
  async function sceneProbe(route) {
    const response=await route.fetch();
    const source=await response.text();
    const marker='globalThis.honeymoon = Object.freeze({';
    const probe=`qaSightOrigin() {
      return view.sightOrigin(position,EYE);
    },
    qaTopFaces(x,y,z) {
      const group=view.groups.get([x>>4,y>>4,z>>4].join(','));
      const mesh=group?.children.find(child=>child.material===view.materials.opaque);
      if (!mesh) return null;
      const {position,uv}=mesh.geometry.attributes;
      const dx=x&15,dy=(y&15)+1,dz=z&15;
      const result=[];
      for (let at=0;at<position.count;at+=4) {
        const points=[0,1,2,3].map(offset=>at+offset);
        const cols=points.map(point=>position.getX(point));
        const rows=points.map(point=>position.getZ(point));
        if (!points.every(point=>position.getY(point)===dy) ||
            !cols.every(col=>col>=dx&&col<=dx+1) || !rows.every(row=>row>=dz&&row<=dz+1)) continue;
        const up=(rows[1]-rows[0])*(cols[2]-cols[0])-(cols[1]-cols[0])*(rows[2]-rows[0]);
        if (up<=0) continue;
        const u=points.reduce((sum,point)=>sum+uv.getX(point),0)/4;
        const v=points.reduce((sum,point)=>sum+uv.getY(point),0)/4;
        const tile=Math.floor(u*64)+64*Math.floor((1-v)*view.atlasRows);
        result.push({tile,rect:[Math.min(...cols)-dx,Math.min(...rows)-dz,Math.max(...cols)-dx,Math.max(...rows)-dz]});
      }
      return result;
    },`;
    assert.ok(source.includes(marker));
    await route.fulfill({response,body:source.replace(marker,marker+probe)});
  }
  await page.route('**/game.mjs',sceneProbe);
  const login=await page.request.post(url+'api/access/owner',{data:{key:ownerKey,profileName:'Проверка микроблоков'}});
  assert.equal(login.status(),200,await login.text());
  const {playerId}=await login.json();
  const sticks='creative:280:0', iron='creative:265:0', diamond='creative:264:0', saw='creative:9262:0';
  for (const [slot,key,count] of [[9,sticks,3],[10,iron,2],[11,diamond,2],[12,oak,1],[13,stone,1]]) {
    const grant=app.game.action(playerId,{requestId:randomUUID(),type:'inventory_give',slot,key,count});
    assert.equal(grant.status,200,JSON.stringify(grant.output));
  }

  async function setMode(mode) {
    const reply=await page.request.post(url+'api/modes',{data:{target:playerId,mode}});
    assert.equal(reply.status(),200,await reply.text());
  }
  async function resume() {
    const play=page.locator('#play');
    if (await play.isVisible()) await play.click();
    else if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await page.locator('#scene canvas').click();
    await page.waitForFunction(()=>Boolean(document.pointerLockElement));
  }
  await setMode('game');
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
  await resume();
  await page.waitForFunction(()=>honeymoon.health().mode==='game');

  async function reply(path,match,interact) {
    const [response]=await Promise.all([page.waitForResponse(value=>value.url()===url+'api/'+path &&
      value.request().method()==='POST'&&match(value.request().postDataJSON()),{timeout:12_000}),interact()]);
    assert.equal(response.status(),200,await response.text());
    return {body:await response.json(),input:response.request().postDataJSON()};
  }
  async function aim(point,cell,slot) {
    await page.evaluate(async point=>{
      for (let frame=0;frame<6;frame++) {
        const [x,y,z]=honeymoon.qaSightOrigin();
        const dx=point[0]-x,dy=point[1]-y,dz=point[2]-z;
        honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
        await new Promise(requestAnimationFrame);
      }
    },point);
    await page.waitForFunction(({cell,slot})=>{
      const hit=honeymoon.target();
      return hit?.x===cell[0]&&hit.y===cell[1]&&hit.z===cell[2]&&(slot===undefined||hit.partSlot===slot);
    },{cell,slot},{timeout:12_000});
  }
  const action=(type,interact)=>reply('action',input=>input?.type===type,interact);
  const mouse=async button=>{
    await page.mouse.down({button});
    await page.mouse.up({button});
  };
  const cellIs=(entry,point)=>entry?.x===point[0]&&entry.y===point[1]&&entry.z===point[2];
  async function preview(point,voxel) {
    await page.waitForFunction(({point,voxel})=>{
      const next=honeymoon.placement();
      return next?.x===point[0]&&next.y===point[1]&&next.z===point[2]&&!next.blocked&&
        (voxel===undefined||next.voxel===voxel);
    },{point,voxel},{timeout:12_000});
    return page.evaluate(()=>honeymoon.placement());
  }
  async function select(slot) {
    assert.ok(slot>=0&&slot<9,'crafted item must be in the hotbar');
    if (await page.locator('#hotbar [data-slot="'+slot+'"]').getAttribute('aria-pressed')==='true') return;
    await action('inventory_select',()=>page.keyboard.press('Digit'+(slot+1)));
  }

  await aim([11,65.5,9.5],bench);
  await page.keyboard.press('KeyE');
  await page.locator('#craft-menu[open]').waitFor({state:'visible'});
  const inventorySlot=slot=>page.locator('[data-craft-inventory-slot="'+slot+'"]');
  const gridSlot=slot=>page.locator('[data-craft-grid-slot="'+slot+'"]');
  async function put(slot,squares) {
    await inventorySlot(slot).click();
    for (const position of squares) await gridSlot(position).click();
  }
  async function craft() {
    const {body}=await reply('craft',input=>Array.isArray(input?.grid),()=>page.locator('#craft-grid-result').click());
    return body.inventory.slots;
  }
  await put(9,[0,1,2]);
  await put(10,[4,5]);
  await put(11,[7,8]);
  let slots=await craft();
  assert.ok(slots.some(stack=>stack?.key===saw),'the native pattern crafts a diamond handsaw');
  async function cut(slot,materialSquare) {
    const clear=page.locator('#craft-grid-clear');
    if (await clear.isEnabled()) await clear.click();
    await put(slots.findIndex(stack=>stack?.key?.startsWith('creative:9262:')),[0]);
    await put(slot,[materialSquare]);
    slots=await craft();
    return slots;
  }
  async function craftCover(full,material) {
    let source=slots.findIndex(stack=>stack?.key===full);
    assert.ok(source>=0);
    for (const subtype of [17,16,0]) {
      const expected='creative:750:'+((subtype<<8)+material);
      await cut(source,3);
      source=slots.findIndex(stack=>stack?.key===expected);
      assert.ok(source>=0,'the vertical cut yields '+expected);
      assert.equal(slots[source].count,2);
    }
    return source;
  }
  const oakSlot=await craftCover(oak,2);
  const stoneSlot=await craftCover(stone,1);
  assert.ok(slots.some(stack=>stack?.key?.startsWith('creative:9262:')),'the saw remains after cutting');
  results.checks.push({nativeCrafting:true,oak:slots[oakSlot].key,stone:slots[stoneSlot].key});
  await page.locator('#craft-close').click();
  await resume();

  const units=part=>part.bounds??geometry.coverBoxes([part]).map(box=>
    [box.x0,box.y0,box.z0,box.x1,box.y1,box.z1].map(value=>value*8));
  const contact=(left,right,overlapping)=>left.some(a=>right.some(b=>{
    const widths=[0,1,2].map(axis=>Math.min(a[axis+3],b[axis+3])-Math.max(a[axis],b[axis]));
    return overlapping ? widths.every(width=>width>0) : widths.filter(width=>width===0).length===1&&widths.every(width=>width>=0);
  }));
  async function placePart(point,against,location,slot) {
    await aim(point,against,slot);
    const next=await preview(location);
    const {body}=await action('place_part',()=>mouse('right'));
    const edit=body.changes.find(entry=>cellIs(entry,location));
    assert.ok(edit?.parts.some(part=>part.slot===next.part.slot));
    const part=edit.parts.find(part=>part.slot===next.part.slot);
    await page.waitForFunction(({location,part})=>honeymoon.getCell(...location)?.parts?.some(item=>item.slot===part.slot),
      {location,part});
    return part;
  }

  await select(oakSlot);
  const firstTouch=await placePart([10.5,65.5,8],[10,65,7],touching);
  const firstOverlap=await placePart([8.5,65.5,8],[8,65,7],overlap);
  assert.equal(firstTouch.material,2);
  assert.equal(firstOverlap.material,2);
  await select(stoneSlot);
  const secondTouch=await placePart([10.5,65.5,8.125],touching,touching,firstTouch.slot);
  assert.equal(secondTouch.material,1);
  assert.ok(contact(units(firstTouch),units(secondTouch),false),'crafted pieces touch on a full face');
  assert.ok(!contact(units(firstTouch),units(secondTouch),true),'touching pieces keep distinct volumes');

  const newest=await placePart([8,65.5,8.75],[7,65,8],overlap);
  assert.equal(newest.material,1);
  assert.ok(contact(units(firstOverlap),units(newest),true),'orthogonal crafted covers intersect');
  await aim([8.0625,66,8.0625],overlap,newest.slot);
  const hiddenOak=await page.evaluate(()=>honeymoon.target().part.material);
  assert.equal(hiddenOak,1,'the newest cover owns the surface at the intersection');
  await aim([8.5,66,8.0625],overlap,firstOverlap.slot);
  await page.waitForFunction(location=>{
    const faces=honeymoon.qaTopFaces(...location);
    return faces?.some(face=>face.tile===4)&&faces.some(face=>face.tile===1);
  },overlap,{timeout:12_000});
  const faces=await page.evaluate(location=>honeymoon.qaTopFaces(...location),overlap);
  const surface=(x,z)=>faces.filter(({rect:[x0,z0,x1,z1]})=>x>x0&&x<x1&&z>z0&&z<z1).map(face=>face.tile);
  assert.deepEqual(surface(.0625,.0625),[1],'one stone face renders at the common plane');
  assert.deepEqual(surface(.5625,.0625),[4],'the rest of the oak cover still renders');
  for (const [index,{rect:[x0,z0,x1,z1]}] of faces.entries()) {
    for (const {rect:[otherX0,otherZ0,otherX1,otherZ1]} of faces.slice(index+1)) {
      assert.ok(x1<=otherX0||otherX1<=x0||z1<=otherZ0||otherZ1<=z0,'top faces have no overlapping area');
    }
  }
  results.checks.push({touching:[firstTouch,secondTouch],overlap:[firstOverlap,newest],faces});
  await page.screenshot({path:join(output,'overlapping-covers.png')});

  await setMode('creative');
  await page.waitForFunction(()=>honeymoon.health().mode==='creative');
  await aim([8.0625,66,8.0625],overlap,newest.slot);
  const {body:copied}=await action('copy_part',()=>page.keyboard.press('KeyO'));
  assert.equal(copied.part.slot,newest.slot);
  assert.equal(copied.part.material,1);
  assert.deepEqual(copied.pattern,[[0,0,0,1,8,8]],'copying preserves the whole placed shape');
  const nativelyCopied=await placePart([10.5,65.5,8.25],touching,touching,secondTouch.slot);
  assert.equal(nativelyCopied.material,1);
  assert.ok(contact(units(secondTouch),units(nativelyCopied),false));
  results.checks.push({picked:copied.part,pattern:copied.pattern,placed:nativelyCopied});

  const storageState=await page.context().storageState();
  await page.context().close();
  const phone=await browser.newContext({storageState,viewport:{width:390,height:730},isMobile:true,hasTouch:true,
    deviceScaleFactor:1,serviceWorkers:'block'});
  page=await phone.newPage();
  page.on('pageerror',error=>results.pageErrors.push(error.message));
  await page.route('**/game.mjs',sceneProbe);
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
  if (await page.locator('#play').isVisible()) await page.locator('#play').tap();
  await page.locator('#touch-more').tap();
  await page.locator('#touch-chisel').tap();
  await page.locator('#touch-build').tap();
  await aim([9.5,65.5,11],source);
  const take=page.getByRole('button',{name:'Взять кусок'});
  const {body:taken}=await action('copy_voxel',()=>take.tap());
  assert.equal(taken.material,cobble);
  async function placeVoxel(point,size,expectedVoxel) {
    await aim(point,overlap,firstOverlap.slot);
    const next=await preview(overlap,expectedVoxel);
    const {body,input}=await action('place_voxel',()=>page.locator('#touch-place').tap());
    assert.equal(input.material,cobble);
    assert.equal(input.size,size);
    assert.equal(input.voxel,next.voxel);
    const edit=body.changes.find(entry=>cellIs(entry,overlap));
    assert.deepEqual(edit.parts,[firstOverlap,newest],'adding a chisel piece preserves both crafted covers');
    const brush=voxelBrush(input.voxel,size);
    assert.ok(brush.indices.every(index=>voxelMaterialAt(edit.voxels,index)===cobble));
    return {indices:brush.indices,bounds:brush.box};
  }
  const toUnits=({x0,y0,z0,x1,y1,z1})=>[[x0,y0,z0,x1,y1,z1].map(value=>value*8)];
  const voxelBeside=await placeVoxel([8.4375,65.4375,8.125],1,203);
  assert.deepEqual(voxelBeside.indices,[203]);
  assert.ok(contact(units(firstOverlap),toUnits(voxelBeside.bounds),false));
  await page.locator('#touch-more').tap();
  const wheel=page.locator('#chisel-wheel');
  const trigger=await page.locator('#touch-chisel-size').boundingBox();
  assert.ok(trigger);
  const cdp=await phone.newCDPSession(page);
  const x=trigger.x+trigger.width/2,y=trigger.y+trigger.height/2;
  const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:0}]});
  await touch('touchStart',x,y);
  await wheel.waitFor({state:'visible',timeout:8000});
  const [dx,dy]=await wheel.locator('[data-chisel-form="cube-2"]').evaluate(node=>{
    const chosen=node.getBoundingClientRect();
    const rects=[...node.parentElement.querySelectorAll('[data-chisel-form]')].map(button=>button.getBoundingClientRect());
    const center=key=>rects.reduce((sum,rect)=>sum+rect[key]+rect[key==='left'?'width':'height']/2,0)/rects.length;
    return [chosen.left+chosen.width/2-center('left'),chosen.top+chosen.height/2-center('top')];
  });
  await touch('touchMove',x+dx,y+dy);
  await touch('touchEnd');
  await wheel.waitFor({state:'hidden',timeout:8000});
  await page.waitForFunction(()=>honeymoon.stats().chiselShape==='cube-2'&&honeymoon.stats().chiselSize===2);
  const voxelOverlap=await placeVoxel([8.8125,65.6875,8.125],2,334);
  assert.deepEqual(voxelOverlap.indices,[262,263,270,271,326,327,334,335]);
  assert.ok(contact(units(firstOverlap),toUnits(voxelOverlap.bounds),true));
  results.checks.push({taken:taken.material,voxelBeside,voxelOverlap});
  await page.screenshot({path:join(output,'chisel-and-crafted-covers.png')});
  assert.deepEqual(results.pageErrors,[]);
} catch (error) {
  results.failure=error.stack;
  results.at=await page?.evaluate(location=>({position:globalThis.honeymoon?.stats().position,locked:Boolean(document.pointerLockElement),
    target:globalThis.honeymoon?.target(),placement:globalThis.honeymoon?.placement(),
    topFaces:globalThis.honeymoon?.qaTopFaces?.(...location),meshError:globalThis.honeymoon?.stats().lastSectionError,
    craftError:document.getElementById('craft-error')?.textContent}),overlap).catch(()=>undefined);
  await page?.screenshot({path:join(output,'microblocks-browser-failure.png'),timeout:5000}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'microblocks-browser.json'),JSON.stringify(results,null,2)+'\n');
}
