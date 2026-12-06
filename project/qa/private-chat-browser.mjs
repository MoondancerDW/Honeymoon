import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {createHoneymoonServer} from '../server/index.mjs';
import {openStore} from '../server/store.mjs';
import * as geometry from '../world/geometry.mjs';

const generated=process.env.HONEYMOON_QA_GENERATED;
const output=process.argv[2]&&resolve(process.argv[2]);
if (!generated||!output) throw new Error('Provide HONEYMOON_QA_GENERATED and a fresh output directory');
await mkdir(output,{recursive:true});

const stone='legacy:1:0', palette=['air',stone], spawn=[8.5,65,10.5];
const hash='cd'.repeat(32), bounds={minX:0,maxX:15,minY:0,maxY:255,minZ:0,maxZ:15};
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

const key='qa-private-chat-owner';
const state=join(output,'private-chat.sqlite');
const store=openStore(state);
store.putState('diagnostic','world','layout',1,{switch:[0,65,0],door:[[1,65,0],[1,66,0]]});
store.close();
const app=createHoneymoonServer({base,generated,geometry,state,npcAdminKey:key,
  ownerOnPrimary:true,inviteRequired:true,initialMode:'creative'});
app.server.listen(0,'127.0.0.1');
await once(app.server,'listening');
const url='http://127.0.0.1:'+app.server.address().port+'/';
const endpoint=url+'api/chat';
const results={checks:[],pageErrors:[]};
let browser,active,closed=false;

const composer=page=>page.locator('#chat-input');
const chat=page=>page.locator('#chat.expanded');
const canvas=page=>page.locator('#scene canvas');
const privateRows=page=>page.locator('#chat-log [data-chat-channel="private"]');
const privateRow=(page,text)=>privateRows(page).filter({hasText:text});
const exactCode=(container,name)=>container.locator('code').filter({hasText:name});

async function newPage() {
  const page=await browser.newPage({viewport:{width:1080,height:760},serviceWorkers:'block'});
  page.on('pageerror',error=>results.pageErrors.push(error.message));
  await page.route(/\/api\/terrain-preload\//,route=>route.fulfill({status:404}));
  await page.addInitScript(()=>{
    window.qaChatWire=[];
    const BrowserEventSource=window.EventSource;
    window.EventSource=class extends BrowserEventSource {
      constructor(...options) {
        super(...options);
        this.addEventListener('chat',event=>window.qaChatWire.push(
          {actual:JSON.parse(event.data),replay:false}));
        this.addEventListener('chat-history',event=>{
          const {entries}=JSON.parse(event.data);
          window.qaChatWire.push(...entries.map(actual=>({actual,replay:true})));
        });
      }
    };
  });
  return page;
}

async function checked(response,status=200) {
  const body=await response.text();
  assert.equal(response.status(),status,body);
  return JSON.parse(body);
}

async function newGuest(owner,name) {
  const page=await newPage();
  const invitation=await checked(await owner.request.post(url+'api/admin/invites',{data:{kind:'player'}}));
  const session=await checked(await page.request.post(url+'api/session',{data:{invite:invitation.code,profileName:name}}));
  assert.equal(session.profile.nickname,name);
  return {page,id:session.profile.id,name};
}

async function openWorld(page) {
  active=page;
  await page.bringToFront();
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.honeymoon?.stats().playable>0,undefined,{timeout:60_000});
  await resume(page);
}

async function resume(page) {
  active=page;
  await page.bringToFront();
  if (await chat(page).isVisible()) await page.locator('#chat-close').click();
  if (await page.locator('#play').isVisible()) await page.locator('#play').click();
  if (!await page.evaluate(()=>Boolean(document.pointerLockElement))) await canvas(page).click();
  await page.waitForFunction(()=>document.getElementById('game').classList.contains('playing')&&Boolean(document.pointerLockElement));
}

async function openChat(page) {
  active=page;
  await page.bringToFront();
  if (!await chat(page).isVisible()) {
    await resume(page);
    await page.keyboard.press('KeyT');
  }
  await chat(page).waitFor({state:'visible'});
}

async function send(page,text,status=200) {
  await openChat(page);
  await composer(page).fill(text);
  const [response]=await Promise.all([
    page.waitForResponse(item=>item.url()===endpoint && item.request().method()==='POST',{timeout:10_000}),
    composer(page).press('Enter'),
  ]);
  const body=await checked(response,status);
  if (status===200) await page.waitForFunction(()=>document.getElementById('chat-input').value==='');
  return {body,request:response.request().postDataJSON()};
}

async function waitWire(page,text,{replay=false}={}) {
  await page.waitForFunction(({text,replay})=>qaChatWire.some(packet=>
    packet.actual.text===text && packet.replay===replay),{text,replay});
  return page.evaluate(({text,replay})=>qaChatWire.find(packet=>
    packet.actual.text===text && packet.replay===replay).actual,{text,replay});
}

async function absentFrom(page,texts) {
  const unauthorized=await page.evaluate(texts=>qaChatWire.filter(packet=>texts.includes(packet.actual.text)),texts);
  assert.deepEqual(unauthorized,[]);
  for (const text of texts) assert.equal(await privateRow(page,text).count(),0);
}

async function guide(page,admin) {
  await resume(page);
  await page.keyboard.press('Escape');
  await page.locator('#pause-menu').waitFor({state:'visible'});
  const section=page.locator('#pause-command-guide');
  await section.locator('summary').click();
  assert.equal(await section.evaluate(element=>element.open),true);
  assert.ok(await exactCode(section,'/msg').first().isVisible());
  assert.ok(await exactCode(section,'/r').first().isVisible());
  assert.equal(await exactCode(section,'/socialspy').isVisible(),admin);
  assert.equal(await page.locator('#pause-commands #keys').count(),0);
}

function pink([red,green,blue]) {
  return red>green+15 && blue>green+12;
}

async function assertPink(locator) {
  const colors=await locator.evaluate(element=>{
    const style=getComputedStyle(element);
    return [style.color,style.backgroundColor,style.borderColor,style.outlineColor]
      .map(value=>value.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number)??[]);
  });
  assert.ok(colors.some(pink),JSON.stringify(colors));
}

try {
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const owner=await newPage();
  await checked(await owner.request.post(url+'api/access/owner',{data:{key,profileName:'Владелец Проверки'}}));
  const alice=await newGuest(owner,'Лунная Пони');
  const bob=await newGuest(owner,'Серебряный Лист');
  const bystander=await newGuest(owner,'Обычный Игрок');
  for (const page of [owner,alice.page,bob.page,bystander.page]) await openWorld(page);
  await alice.page.waitForFunction(()=>Number(document.getElementById('online-count').textContent)===4);

  await guide(alice.page,false);
  await guide(owner,true);
  results.checks.push({playerAndAdminCommandGuide:true});

  const firstText='Ночная записка · 01';
  const first=await send(alice.page,'/msg "'+bob.name+'" '+firstText);
  assert.equal(first.body.channel,'private');
  assert.equal(first.body.recipientId,bob.id);
  assert.equal(first.body.senderId,alice.id);
  await waitWire(bob.page,firstText);
  await openChat(bob.page);
  const incoming=privateRow(bob.page,firstText);
  await incoming.waitFor({state:'visible'});
  assert.match(await incoming.innerText(),/Лунная Пони/u);
  assert.ok(await incoming.evaluate(row=>row.classList.contains('chat-private-message')));
  await assertPink(incoming);
  await absentFrom(owner,[firstText]);
  await absentFrom(bystander.page,[firstText]);

  const replyText='Ответ из чата · 02';
  const reply=await send(bob.page,'/r '+replyText);
  assert.equal(reply.body.recipientId,alice.id);
  await waitWire(alice.page,replyText);
  await openChat(alice.page);
  const replyName=privateRow(alice.page,replyText).locator('[data-chat-profile]').filter({hasText:bob.name});
  await replyName.click();
  const form=alice.page.locator('#chat-form.chat-private');
  await form.waitFor({state:'visible'});
  const recipientLabel=form.locator('#chat-channel span');
  assert.match(await recipientLabel.innerText(),/Серебряный Лист/u);
  assert.ok(await recipientLabel.evaluate(label=>label.scrollWidth<=label.clientWidth),'recipient nickname fits in the composer');
  await assertPink(composer(alice.page));
  const clickedText='Ответ по нажатию · 03';
  await composer(alice.page).fill(clickedText);
  await form.locator('#chat-channel').click();
  await form.waitFor({state:'hidden'});
  assert.ok(!(await composer(alice.page).inputValue()).includes(clickedText));
  await replyName.click();
  assert.equal(await composer(alice.page).inputValue(),clickedText);
  const clicked=await send(alice.page,clickedText);
  assert.equal(clicked.request.channel,'private');
  assert.equal(clicked.request.recipientId,bob.id);
  await waitWire(bob.page,clickedText);
  results.checks.push({msgQuotedName:true,reply:true,clickToReply:true,pinkMessageAndComposer:true,draftStaysInItsChannel:true});

  const target=await send(bob.page,'/m '+alice.name);
  assert.equal(target.body.command,'private-target');
  assert.equal(target.body.result.id,alice.id);
  const aliasText='Сообщение после выбора · 04';
  const alias=await send(bob.page,aliasText);
  assert.equal(alias.request.recipientId,alice.id);
  await waitWire(alice.page,aliasText);
  results.checks.push({shortAliasSelectsRecipient:true});

  const denied=await send(bystander.page,'/socialspy',403);
  assert.equal(denied.body.error,'admin_required');
  const enabled=await send(owner,'/socialspy');
  assert.equal(enabled.body.result.enabled,true);
  const spyText='Записка во время просмотра · 05';
  await send(alice.page,'/m "'+bob.name+'" '+spyText);
  const spying=await waitWire(owner,spyText);
  assert.equal(spying.spy,true);
  await privateRow(owner,spyText).and(owner.locator('.chat-spy-message')).waitFor({state:'visible'});
  assert.equal(spying.senderId,alice.id);
  assert.equal(spying.recipientId,bob.id);
  await waitWire(bob.page,spyText);
  const disabled=await send(owner,'/socialspy off');
  assert.equal(disabled.body.result.enabled,false);
  const afterText='Записка после отключения · 06';
  await send(alice.page,'/msg "'+bob.name+'" '+afterText);
  await waitWire(bob.page,afterText);
  const sentinel='Открытое сообщение для проверки канала';
  await send(owner,sentinel);
  await waitWire(bystander.page,sentinel);
  await waitWire(owner,sentinel);
  await openChat(bystander.page);
  await bystander.page.locator('#chat-log [data-chat-channel="global"]').filter({hasText:sentinel})
    .locator('[data-chat-profile]').filter({hasText:'Владелец Проверки'}).click();
  assert.match(await bystander.page.locator('#chat-form.chat-private #chat-channel span').innerText(),/Владелец Проверки/u);
  results.checks.push({publicNicknameSelectsRecipient:true});
  const texts=[firstText,replyText,clickedText,aliasText,spyText,afterText];
  await absentFrom(owner,texts.filter(text=>text!==spyText));
  await absentFrom(bystander.page,texts);
  results.checks.push({administrativeToggle:true,playersCannotSpy:true,onlyLiveMessagesWhileEnabled:true,wirePrivacy:true});

  await openWorld(bob.page);
  for (const text of texts) await waitWire(bob.page,text,{replay:true});
  await openWorld(bystander.page);
  await waitWire(bystander.page,sentinel,{replay:true});
  await absentFrom(bystander.page,texts);
  await openWorld(owner);
  await waitWire(owner,sentinel,{replay:true});
  await absentFrom(owner,texts);
  results.checks.push({privateParticipantReplay:true,outsiderAndAdministratorReplayIsolation:true});

  await openChat(bob.page);
  await privateRow(bob.page,afterText).locator('[data-chat-profile]').filter({hasText:alice.name}).click();
  await assertPink(composer(bob.page));
  await bob.page.screenshot({path:join(output,'private-chat.png')});

  assert.deepEqual(results.pageErrors,[]);
  await browser.close();
  browser=undefined;
  await app.close();
  closed=true;
  const logDirectory=join(output,'chat-logs');
  const days=(await readdir(logDirectory)).filter(name=>name.endsWith('.log'));
  const log=(await Promise.all(days.map(name=>readFile(join(logDirectory,name),'utf8')))).join('\n');
  const privateLines=log.split(/\r?\n/).filter(line=>line.split('\t')[1]==='private');
  assert.equal(privateLines.length,texts.length);
  for (const text of texts) {
    const record=privateLines.find(line=>line.includes(text));
    assert.ok(record?.includes(alice.name) && record.includes(bob.name),text);
  }
  results.checks.push({privateMessagesPersisted:privateLines.length});
} catch(error) {
  results.failure=error.stack;
  results.ui=await active?.evaluate(()=>({
    chat:[...document.querySelectorAll('#chat-log li')].slice(-12).map(row=>row.textContent),
    chatInput:document.getElementById('chat-input')?.value,
    guide:document.getElementById('pause-command-guide')?.open,
  })).catch(()=>undefined);
  await active?.screenshot({path:join(output,'private-chat-failure.png')}).catch(()=>{});
  throw error;
} finally {
  await browser?.close();
  if (!closed) await app.close();
  await writeFile(join(output,'private-chat-browser.json'),JSON.stringify(results,null,2)+'\n');
}
