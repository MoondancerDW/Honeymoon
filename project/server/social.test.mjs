import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createChat} from './chat.mjs';
import {createWorldTime} from './world-time.mjs';
import {openStore} from './store.mjs';
import {limitChatText} from '../world/chat-text.mjs';
import {clockMode, clockTick, formatClock, tickFromTime} from '../world/world-time.mjs';

test('all 1440 clock minutes round trip and the shared clock freezes, resumes and reloads', () => {
  for (let minutes = 0; minutes < 1440; minutes++) {
    const text = [Math.floor(minutes / 60), minutes % 60].map(x => String(x).padStart(2, '0')).join(':');
    assert.equal(formatClock(tickFromTime(text)), text);
  }
  assert.ok(Number.isNaN(tickFromTime('24:00')));
  const store = openStore(':memory:');
  try {
    let now = 1000;
    const clock = createWorldTime(store, () => now);
    assert.equal(clock.snapshot().tick, 6000);
    now += 1999;
    assert.equal(formatClock(clock.snapshot().tick), '12:00');
    now += 1;
    assert.equal(formatClock(clock.snapshot().tick), '12:01');
    assert.deepEqual(clock.set({tick:23999, frozen:true}), {tick:23999, frozen:true});
    now += 105;
    assert.deepEqual(clock.snapshot(), {tick:23999, frozen:true});
    assert.deepEqual(createWorldTime(store, () => now).snapshot(), clock.snapshot());
    clock.set({frozen:false});
    now += 360;
    assert.deepEqual(clock.snapshot(), {tick:2, frozen:false});
    now += 120000;
    assert.equal(formatClock(clock.snapshot().tick), '07:00');
    assert.throws(() => clock.set({tick:24000}), {code:'invalid_world_time'});
  } finally { store.close(); }
});

test('server-wall mode follows local time and simulation honors mode speed and manual edits',()=>{
  const store=openStore(':memory:');
  try {
    let now=new Date(2026,11,6,14,24,0).getTime();
    const clock=createWorldTime(store,()=>now);
    now+=60_000;
    assert.equal(clock.growthTicks(),600);
    const frozen=clock.set({mode:'frozen'});
    now+=30_000;
    assert.deepEqual(clock.snapshot(),frozen);
    assert.equal(clock.growthTicks(),600);
    const real=clock.set({mode:'real'});
    assert.equal(clockMode(real),'real');
    assert.equal(formatClock(real.tick),'14:25');
    assert.equal(formatClock(clockTick(real,30_000)),'14:26');
    now+=60_000;
    assert.equal(formatClock(clock.snapshot().tick),'14:26');
    assert.equal(clock.growthTicks(),620);
    const reopened=createWorldTime(store,()=>now);
    assert.deepEqual(reopened.snapshot(),clock.snapshot());
    assert.equal(reopened.growthTicks(),0);
    const manual=clock.set({tick:tickFromTime('07:05')});
    assert.equal(clockMode(manual),'fast');
    assert.equal(formatClock(manual.tick),'07:05');
    const accelerated=createWorldTime(store,()=>now,()=>0,{growthScale:24});
    now+=1000;
    assert.equal(accelerated.growthTicks(),240);
  } finally {store.close();}
});

test('natural weather pauses while frozen and uses the remaining budget after changing clock modes',()=>{
  const store=openStore(':memory:');
  try {
    let now=12_000;
    const minute=60_000;
    const clock=createWorldTime(store,()=>now,()=>0);
    assert.deepEqual(clock.setWeather({dynamic:true}),{mode:'clear',dynamic:true,nextChangeAt:now+20*minute});
    now+=5*minute;
    clock.set({mode:'frozen'});
    assert.deepEqual(clock.weatherSettings(),{mode:'clear',dynamic:true,nextChangeAt:null});
    now+=60*minute;
    assert.equal(clock.advanceWeather(),undefined);
    clock.set({mode:'real'});
    assert.deepEqual(clock.weatherSettings(),{mode:'clear',dynamic:true,nextChangeAt:now+450*minute});
    now=clock.weatherSettings().nextChangeAt;
    assert.deepEqual(clock.advanceWeather(),{mode:'rain',dynamic:true,nextChangeAt:now+600*minute});
    clock.set({mode:'fast'});
    now+=10*minute;
    clock.checkpoint();
    const reopened=createWorldTime(store,()=>now,()=>0);
    assert.deepEqual(reopened.weatherSettings(),{mode:'rain',dynamic:true,nextChangeAt:now+10*minute});
    now=reopened.weatherSettings().nextChangeAt;
    assert.deepEqual(reopened.advanceWeather(),{mode:'clear',dynamic:true,nextChangeAt:now+20*minute});
    assert.deepEqual(reopened.setWeather({mode:'snow',dynamic:false}),{mode:'snow',dynamic:false,nextChangeAt:null});
    assert.throws(()=>reopened.setWeather({mode:'wind'}),{code:'invalid_weather'});
    assert.throws(()=>reopened.set({mode:'real',tick:12_000}),{code:'invalid_world_time'});
  } finally {store.close();}
});

test('legacy weather deadlines become a paused simulation budget',()=>{
  const store=openStore(':memory:');
  try {
    let now=120_000;
    store.putState('world-time','','clock',1,{tick:9_000,frozen:true});
    store.putState('world-time','','weather',2,{mode:'rain',dynamic:true,phase:'rain',nextChangeAt:now+60_000});
    const clock=createWorldTime(store,()=>now,()=>.5);
    assert.equal(clock.weatherSettings().nextChangeAt,null);
    now+=600_000;
    assert.equal(clock.advanceWeather(),undefined);
    clock.set({mode:'fast'});
    assert.equal(clock.weatherSettings().nextChangeAt,now+60_000);
    now+=60_000;
    assert.equal(clock.advanceWeather().mode,'clear');
  } finally {store.close();}
});

test('chat preserves ordering and four-hour history, announces player status and bounds spam', () => {
  const sent = [];
  let now = 1000;
  const store = openStore(':memory:');
  const chat = createChat({store, publish:entry => sent.push(entry), recipients:() => ['near'], now:() => now});
  const profile = {id:'profile', nickname:'Искра'};
  const point = {x:0,y:0,z:0};
  try {
    assert.throws(() => chat.message(null, {text:'Привет'}, 'sender', point), {code:'not_online'});
    assert.throws(() => chat.message(profile, {text:'Привет'}, 'sender'), {code:'not_online'});
    assert.throws(() => chat.message(profile, {text:'Привет'}, 'sender', {...point,x:NaN}), {code:'not_online'});
    chat.playerStatus(profile, true);
    assert.throws(() => chat.message(profile, {text:'x'.repeat(513)}, 'sender', point), {code:'invalid_chat'});
    assert.throws(() => chat.message(profile, {text:'one\ntwo'}, 'sender', point), {code:'invalid_chat'});
    for (let i = 0; i < 5; i++) chat.message(profile, {text:'  Привет!  '}, 'sender', point);
    assert.throws(() => chat.message(profile, {text:'Снова'}, 'sender', point), {code:'chat_rate_limit'});
    assert.equal(sent[5].text, 'Привет!');
    chat.playerStatus(profile, false);
    assert.deepEqual(sent.at(-1), {id:7, kind:'leave', nickname:'Искра',at:now});
    for (let i = 0; i < 105; i++) {
      now += 1000;
      chat.message(profile, {text:'<img src=x>'}, 'sender', point);
    }
    now += 1000;
    const local = chat.message(profile, {text:'Привет рядом', channel:'local'}, 'sender', {x:0, y:0, z:0});
    assert.ok(chat.history('near').length > 100);
    assert.deepEqual(chat.history('near'), sent);
    assert.deepEqual(chat.history('sender').at(-1), local);
    assert.equal(chat.history('far').at(-1).text, '<img src=x>');
  } finally { chat.close(); store.close(); }
});

test('the shared chat text limiter never splits an emoji at the 512-code-point boundary', () => {
  assert.equal(limitChatText('x'.repeat(513)), 'x'.repeat(512));
  assert.equal(limitChatText('🌙'.repeat(513)), '🌙'.repeat(512));
  const mixed = 'x'.repeat(511) + '🌙';
  assert.equal(limitChatText(mixed + '!'), mixed);
});
