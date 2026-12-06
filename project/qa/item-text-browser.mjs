import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import * as geometry from '../world/geometry.mjs';
import {offhandSlot} from '../world/item-stack.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and an output directory');
await mkdir(output,{recursive:true});

const marble='legacy:2761:1',helmet='creative:27975:0',enchantment=[{id:6,lvl:1}];
const chest='legacy:54:3',stone='legacy:1:0',palette=['air',stone,chest];
const spawn=[8.5,65,8.5],chestAt=[8,65,6],hash='de'.repeat(32);
const bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
const hasPlayableChunk=(x,z)=>x===0&&z===0;
const object={key:'tile:8:65:6',type:'Chest',position:chestAt,data:{Items:[]}};
const getCell=(x,y,z)=>x===chestAt[0]&&y===chestAt[1]&&z===chestAt[2] ?
  {key:chest,object} : {key:y===64?stone:'air',object:null};
const section=Buffer.alloc(8192);
for (let index=0;index<256;index++) section.writeUInt16LE(1,index*2);
section.writeUInt16LE(2,2*(256+chestAt[2]*16+chestAt[0]));
const manifest={bounds,spawn,chunks:[[0,0]],terrain:[],palette,compositions:{},schemaVersion:1,
  importVersion:1,catalogVersion:1,contentHash:hash,chunkPalettes:true};
const base={manifest,hash,catalog:new Set(palette),hasPlayableChunk,worldCoverage:hasPlayableChunk,
  inBounds:(x,y,z)=>x>=0&&x<16&&y>=0&&y<256&&z>=0&&z<16,getCell,getEntity:()=>undefined,
  publicDecorations:()=>[],publicChunk:(x,z)=>hasPlayableChunk(x,z)?{x,z,palette,compositions:{},entities:[],
    objects:[object],sections:[{y:4,indices:section.toString('base64')}]}:null};

const ownerKey='qa-item-text-owner';
const app=createHoneymoonServer({base,generated,geometry,state:':memory:',npcAdminKey:ownerKey,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative'});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url=`http://127.0.0.1:${app.server.address().port}/`;
const results={checks:[],pageErrors:[]};
let browser,active;

const colors=['000000','0000aa','00aa00','00aaaa','aa0000','aa00aa','ffaa00','aaaaaa',
  '555555','5555ff','55ff55','55ffff','ff5555','ff55ff','ffff55','ffffff'].map(hex=>
  'rgb('+[0,2,4].map(index=>parseInt(hex.slice(index,index+2),16)).join(', ')+')');
const markers='ABCDEFGHIJKLMNOP'.split('');
const current=(player)=>app.game.snapshot(player).inventory;
const chat=page=>page.locator('#chat.expanded');
const editor=page=>page.locator('#item-document');
const nameField=page=>page.locator('#item-display-name');
const loreField=page=>page.locator('#item-lore');
const preview=page=>page.locator('#item-text-preview');
const star=target=>target.locator('.item-text-unapproved');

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

async function openWorld(page) {
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
}

async function resume(page) {
  active=page;
  await page.bringToFront();
  if (await chat(page).isVisible()) await page.locator('#chat-close').click();
  if (await page.locator('#play').isVisible()) await page.locator('#play').click();
  if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await page.locator('#scene canvas').click();
  await page.waitForFunction(()=>document.getElementById('game').classList.contains('playing')&&Boolean(document.pointerLockElement));
}

async function openEditor(page) {
  active=page;
  await page.bringToFront();
  const button=page.locator('#held-item-edit');
  if (!await button.isVisible()) {
    await resume(page);
    await page.keyboard.press('Escape');
    await button.waitFor({state:'visible'});
  }
  await button.click();
  await editor(page).waitFor({state:'visible'});
}

async function action(page,type,interact) {
  const [response]=await Promise.all([page.waitForResponse(response=>response.url()===url+'api/action'&&
    response.request().postDataJSON()?.type===type,{timeout:12_000}),interact()]);
  return checked(response);
}

async function save(page) {
  const {inventory}=await action(page,'inventory_annotate',()=>page.locator('#item-document-submit').click());
  await editor(page).waitFor({state:'hidden'});
  return inventory.slots[inventory.selected];
}

async function command(page,text,status=200) {
  await resume(page);
  await page.keyboard.press('KeyT');
  await chat(page).waitFor({state:'visible'});
  const input=page.locator('#chat-input');
  await input.fill(text);
  const [response]=await Promise.all([page.waitForResponse(response=>response.url()===url+'api/chat'&&
    response.request().method()==='POST'&&response.request().postDataJSON()?.text===text,{timeout:12_000}),input.press('Enter')]);
  return checked(response,status);
}

async function openChest(page) {
  await resume(page);
  await page.evaluate(async cell=>{
    for (let frame=0;frame<4;frame++) {
      const eye=honeymoon.perspective().position;
      const [dx,dy,dz]=cell.map((value,axis)=>value+[.5,.4,.5][axis]-eye[axis]);
      honeymoon.look(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
      await new Promise(requestAnimationFrame);
    }
  },chestAt);
  await page.waitForFunction(([x,y,z])=>{
    const target=honeymoon.target();
    return target?.x===x && target.y===y && target.z===z;
  },chestAt);
  await action(page,'container_open',()=>page.keyboard.press('KeyE'));
  await page.locator('#container-slots[aria-busy="false"]').waitFor({state:'visible'});
}

async function transfer(from,to) {
  const slot=(page,side)=>page.locator(side==='inventory'?'#container-inventory [data-slot="0"]':'#container-slots [data-slot="0"]');
  await openChest(from);
  await slot(from,'inventory').click();
  const {container}=await action(from,'container_move',()=>slot(from,'storage').click());
  assert.equal(container.slots[0].key,helmet);
  await from.locator('#container-close').click();
  await openChest(to);
  await slot(to,'storage').click();
  const {inventory}=await action(to,'container_move',()=>slot(to,'inventory').click());
  assert.deepEqual(inventory.slots[0],container.slots[0]);
  await to.locator('#container-close').click();
  return inventory.slots[0];
}

async function heldTooltip(page,verify) {
  await resume(page);
  await page.keyboard.press('KeyJ');
  const inventory=page.locator('#creative-menu');
  const tooltip=inventory.locator('.item-tooltip');
  await inventory.locator('#inventory-hotbar [data-slot="0"]').hover();
  await tooltip.waitFor({state:'visible'});
  await verify(tooltip);
  await page.locator('#creative-close').click();
}

async function format(page,field,token,code) {
  await field.focus();
  await field.evaluate((input,token)=>{
    const at=input.value.indexOf(token);
    if (at<0) throw new Error('Missing format marker');
    input.setSelectionRange(at,at+token.length);
  },token);
  await page.locator(`#item-format [data-format-code="${code}"]`).click();
}

async function spans(target) {
  return target.locator('span').evaluateAll(nodes=>nodes.map(node=>{
    const style=getComputedStyle(node);
    return {text:node.textContent,color:style.color,weight:style.fontWeight,
      italic:style.fontStyle,decoration:style.textDecorationLine,
      obfuscated:node.className.includes('obfuscat')||node.hasAttribute('data-obfuscated')};
  }));
}

async function testFormatting(page,field,other) {
  await other.fill('');
  await field.fill(markers.join(' '));
  for (const [index,token] of markers.entries()) await format(page,field,token,index.toString(16));
  let runs=await spans(preview(page));
  for (const [index,token] of markers.entries()) {
    assert.ok(runs.some(run=>run.text===token&&run.color===colors[index]),`color ${index.toString(16)} absent on ${token}`);
  }
  await field.fill('B I U S X §lDE');
  for (const [token,code] of [['B','l'],['I','o'],['U','n'],['S','m'],['X','k'],['E','r']]) await format(page,field,token,code);
  runs=await spans(preview(page));
  const has=(token,condition)=>assert.ok(runs.some(run=>run.text.trim()===token&&condition(run)),JSON.stringify(runs));
  has('B',run=>Number(run.weight)>=700);
  has('I',run=>run.italic==='italic');
  has('U',run=>run.decoration.includes('underline'));
  has('S',run=>run.decoration.includes('line-through'));
  assert.ok(runs.some(run=>run.obfuscated)||!runs.some(run=>run.text.includes('X')),'obfuscated marker has no effect');
  has('D',run=>Number(run.weight)>=700);
  has('E',run=>Number(run.weight)<700);

  await field.fill('§n§mZ§cC§rP');
  runs=await spans(preview(page));
  has('Z',run=>run.decoration.includes('underline')&&run.decoration.includes('line-through'));
  has('C',run=>run.color===colors[12]&&!run.decoration.includes('underline')&&!run.decoration.includes('line-through'));
  has('P',run=>run.color!==colors[12]);
}

async function testComposedFormatting(page) {
  const name=nameField(page), lore=loreField(page);
  await lore.fill('');
  await name.fill('MORPH Rest');
  for (const code of ['l','a','o']) await format(page,name,'MORPH',code);
  let runs=await spans(preview(page));
  assert.ok(runs.some(run=>run.text==='MORPH'&&run.color===colors[10]&&run.italic==='italic'&&Number(run.weight)>=700),
    JSON.stringify(runs));
  assert.ok(runs.some(run=>run.text.trim()==='Rest'&&run.color!==colors[10]&&run.italic!=='italic'&&Number(run.weight)<700));

  await name.fill('');
  await lore.fill('§nПервый\n§oВторой§l хвост');
  await format(page,lore,'Первый\n§oВторой','e');
  runs=await spans(preview(page));
  assert.ok(runs.some(run=>run.text==='Первый'&&run.color===colors[14]&&run.decoration.includes('underline')),JSON.stringify(runs));
  assert.ok(runs.some(run=>run.text==='Второй'&&run.color===colors[14]&&run.italic==='italic'),JSON.stringify(runs));
  assert.ok(runs.some(run=>run.text.trim()==='хвост'&&run.color!==colors[14]&&run.italic==='italic'&&Number(run.weight)>=700));
}

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const admin=await newPage(),guest=await newPage();
  const adminSession=await checked(await admin.request.post(url+'api/access/owner',{data:{key:ownerKey,
    profileName:'Администратор проверки'}}));
  const invitation=await checked(await admin.request.post(url+'api/admin/invites',{data:{kind:'player'}}));
  const guestSession=await checked(await guest.request.post(url+'api/session',{data:{invite:invitation.code,
    profileName:'Игрок проверки'}}));
  assert.equal(adminSession.access.role,'admin');
  assert.equal(guestSession.access.role,'player');
  const {playerId:adminId}=adminSession,{playerId:guestId}=guestSession;
  await checked(await admin.request.post(url+'api/admin/profiles/race',{data:{uid:guestId,ponyType:'unicorn'}}));
  for (const [slot,key] of [[0,marble],[offhandSlot,helmet]]) {
    assert.equal(app.game.action(guestId,{type:'inventory_give',key,slot,requestId:randomUUID()}).status,200);
  }
  await checked(await admin.request.post(url+'api/modes',{data:{target:guestId,mode:'game'}}));
  const leftHand=current(guestId).offhand;
  assert.equal(leftHand.key,helmet);
  assert.deepEqual(leftHand.nbt.ench,enchantment);

  active=guest;
  await openWorld(guest);
  await guest.waitForFunction(()=>honeymoon.stats().ponyType==='unicorn');
  await openEditor(guest);
  assert.match(await nameField(guest).inputValue(),/Marble|Мрамор/iu);
  assert.equal(await loreField(guest).inputValue(),'Marble brick');
  results.checks.push({rightHand:marble,offhand:helmet,defaultLore:'Marble brick',role:'player',mode:'game'});

  await testFormatting(guest,nameField(guest),loreField(guest));
  await testFormatting(guest,loreField(guest),nameField(guest));
  await testComposedFormatting(guest);
  results.checks.push({fields:['name','lore'],colors:16,styles:['bold','italic','underline','strike','obfuscated','reset'],
    combinedStyles:true,multilineSelection:true});

  await guest.locator('#item-clear-text').click();
  await save(guest);
  assert.deepEqual(current(guestId).offhand,leftHand,'editing right hand leaves the enchanted left hand unchanged');
  await openEditor(guest);
  assert.equal(await nameField(guest).inputValue(),'');
  assert.equal(await loreField(guest).inputValue(),'');
  await guest.locator('#item-document-close').click();
  results.checks.push({explicitNameAndLoreDeletion:true});

  await resume(guest);
  const swapped=await action(guest,'inventory_swap_hands',()=>guest.keyboard.press('KeyN'));
  assert.equal(swapped.inventory.slots[0].key,helmet);
  await openEditor(guest);
  const fieldLore=loreField(guest);
  assert.equal(await fieldLore.inputValue(),'');
  assert.match(await guest.locator('#item-text-enchantments').innerText(),/Подводник I/u);
  await nameField(guest).fill('§b§lЗачарованный шлем');
  await fieldLore.fill('§d§nФиолетовая строка\n§1§o§mСиняя строка§r Конец');
  const written=await save(guest);
  assert.deepEqual(written.nbt.ench,enchantment);
  await heldTooltip(guest,async tooltip=>{
    await star(tooltip).waitFor({state:'visible'});
    const runs=await spans(tooltip);
    assert.ok(runs.some(run=>run.text==='Зачарованный шлем'&&run.color===colors[11]&&Number(run.weight)>=700));
    assert.ok(runs.some(run=>run.text.includes('Фиолетовая строка')&&run.color===colors[13]&&run.decoration.includes('underline')));
    assert.ok(runs.some(run=>run.text.includes('Синяя строка')&&run.color===colors[1]&&run.italic==='italic'&&run.decoration.includes('line-through')));
    assert.match(await tooltip.innerText(),/Подводник I/u);
    await guest.screenshot({path:join(output,'player-unapproved-tooltip.png')});
  });
  await command(guest,'/approve',403);
  assert.deepEqual(current(guestId).slots[0],written);

  active=admin;
  await openWorld(admin);
  assert.deepEqual(await transfer(guest,admin),written);
  await heldTooltip(admin,tooltip=>star(tooltip).waitFor({state:'visible'}));
  await command(admin,'/approve');
  await heldTooltip(admin,tooltip=>star(tooltip).waitFor({state:'hidden'}));
  const approved=current(adminId).slots[0];
  assert.deepEqual(approved.nbt.ench,enchantment);
  assert.equal(approved.nbt.display.Name,written.nbt.display.Name);
  assert.deepEqual(approved.nbt.display.Lore,written.nbt.display.Lore);
  results.checks.push({starVisibleForNonAdminEdit:true,guestApproveRejected:true,adminCommandRemovesStar:true,retainedEnchantment:enchantment});

  assert.deepEqual(await transfer(admin,guest),approved);
  await openEditor(guest);
  await save(guest);
  await heldTooltip(guest,tooltip=>star(tooltip).waitFor({state:'hidden'}));
  await openEditor(guest);
  await nameField(guest).fill('§aШлем после правки');
  const rewritten=await save(guest);
  assert.deepEqual(rewritten.nbt.ench,enchantment);
  await heldTooltip(guest,tooltip=>star(tooltip).waitFor({state:'visible'}));

  assert.deepEqual(await transfer(guest,admin),rewritten);
  await openEditor(admin);
  await star(preview(admin)).waitFor({state:'visible'});
  const savedByAdmin=await save(admin);
  assert.deepEqual(savedByAdmin.nbt.ench,enchantment);
  assert.equal(savedByAdmin.nbt.display.Name,rewritten.nbt.display.Name);
  assert.deepEqual(savedByAdmin.nbt.display.Lore,rewritten.nbt.display.Lore);
  await heldTooltip(admin,async tooltip=>{
    await star(tooltip).waitFor({state:'hidden'});
    assert.match(await tooltip.innerText(),/Подводник I/u);
    await admin.screenshot({path:join(output,'admin-approved-tooltip.png')});
  });
  results.checks.push({ordinaryUnchangedSaveKeepsApproval:true,ordinaryNewTextRestoresStar:true,adminUnchangedSaveRemovesStar:true});
  assert.deepEqual(results.pageErrors,[]);
} catch (error) {
  results.failure=error.stack;
  results.at=await active?.evaluate(()=>({role:document.getElementById('access-profile')?.textContent,
    title:document.getElementById('item-document-title')?.textContent,preview:document.getElementById('item-text-preview')?.innerText,
    notice:document.getElementById('notice')?.textContent,target:globalThis.honeymoon?.target()})).catch(()=>undefined);
  await active?.screenshot({path:join(output,'item-text-failure.png'),timeout:5000}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  await app.close();
  await writeFile(join(output,'item-text-browser.json'),JSON.stringify(results,null,2)+'\n');
}
