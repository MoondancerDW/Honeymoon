import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createInventory} from './inventory.mjs';
import {readCreativeCatalog} from './creative-catalog.mjs';
import {chiselDescriptions} from '../world/chisel-descriptions.mjs';
import {itemLore,itemTooltip,stackRevision} from '../world/item-text.mjs';

const tooltip = (key, name, stack = null) => itemTooltip(stack,name,{withLore:true,entry:{key}});
const helmet = 'creative:27975:0';
const sword = 'creative:27996:0';

test('creative descriptions distinguish Chisel variants and leave plain items without lore',()=>{
  assert.equal(tooltip('legacy:2761:1','Marble'),'Marble\nMarble brick');
  assert.equal(tooltip('legacy:2761:2','Marble'),'Marble\nClassic marble panel');
  assert.equal(tooltip('legacy:2765:1','Marble Pillar'),'Marble Pillar\nOriginal marble pillar');
  assert.equal(tooltip('legacy:2808:8','Marble Stairs'),'Marble Stairs\nMarble brick stairs');
  assert.equal(tooltip('legacy:2777:1','Oak Wood Planks'),'Oak Wood Planks\nSmooth oak wood planks');
  assert.equal(Object.values(chiselDescriptions).flat().filter(Boolean).length,664);
  assert.equal(tooltip('creative:260:0','Яблоко'),'Яблоко');
});

test('native effect and charge lines work for creative entries and actual damaged stacks',()=>{
  assert.equal(tooltip('creative:27997:0','Огненная кирка'),'Огненная кирка\nAuto-smelting');
  assert.equal(tooltip('creative:27960:0','Посох'),'Посох\n99 charges left');
  assert.equal(tooltip('creative:27960:0','Посох',{key:'creative:27960:0',damage:7}),'Посох\n92 charges left');
  assert.equal(tooltip('creative:373:0','Вода'),'Вода');
  assert.equal(tooltip('creative:373:8194','Зелье'),'Зелье\nСкорость (3:00)');
  const potion = {key:'creative:373:8194',nbt:{CustomPotionEffects:[{Id:10,Amplifier:1,Duration:300}],
    display:{Lore:['§dИз старого сохранения']}}};
  assert.equal(tooltip(potion.key,'Зелье',potion),'Зелье\nВосстановление II (0:15)\nИз старого сохранения');
});

test('creative preview shows original enchantments before any item is taken',()=>{
  assert.equal(tooltip(helmet,'Шлем'),'Шлем\nПодводник I');
  assert.equal(tooltip(sword,'Огненный меч'),'Огненный меч\nЗаговор огня I');
  const book={key:'creative:403:0',nbt:{StoredEnchantments:[{id:16,lvl:5}]}};
  assert.equal(tooltip(book.key,'Книга',book),'Книга\nОстрота V');
});

test('creative grants clone original NBT and annotation retains old and new stack metadata',()=>{
  const existing = {key:helmet,count:1,nbt:{ench:[{id:0,lvl:2}],display:{Name:'Доспех',Lore:['Старое описание']}}};
  let saved = {selected:0,slots:Array(36).fill(null)};
  saved.slots[0] = structuredClone(existing);
  const store = {getState:()=>({value:structuredClone(saved)}),
    putState(_module,_player,_record,_version,state) {saved=structuredClone(state);}};
  const entries = [
    {id:27975,damage:0,name:'Шлем'},
    {id:27996,damage:0,name:'Меч'},
    {id:262,damage:0,name:'Стрела',nbt:{display:{Lore:['Исходная строка']}}},
  ];
  const {catalog,items,placeable} = readCreativeCatalog('missing-generated-fixture',undefined,entries);
  const inventory = createInventory(store,placeable,items);
  const grant = (key,slot) => inventory.edit('player',{type:'inventory_give',key,slot,count:1}).slots[slot];
  const armor = grant(helmet,1);
  assert.deepEqual(armor.nbt,{ench:[{id:6,lvl:1}]});
  assert.equal(itemLore(armor).length,0);
  assert.deepEqual(grant(sword,2).nbt,{ench:[{id:20,lvl:1}]});
  assert.deepEqual(grant('creative:262:0',3).nbt,entries[2].nbt);
  const updated = inventory.edit('player',{type:'inventory_annotate',slot:1,expected:stackRevision(armor),
    name:'Артефакт',lore:['Первая строка','Вторая строка']});
  assert.deepEqual(updated.slots[0],existing);
  assert.deepEqual(updated.slots[1].nbt,{ench:[{id:6,lvl:1}],
    display:{Name:'Артефакт',Lore:['Первая строка','Вторая строка'],HoneymoonTextOverride:true,HoneymoonUnapproved:true}});
  assert.deepEqual(catalog.entries.find(entry=>entry.key===helmet).nbt,armor.nbt);
  const taken = inventory.take('player',{key:helmet,count:1}).stack;
  taken.nbt.ench[0].lvl = 9;
  assert.equal(inventory.take('player',{key:helmet,count:1}).stack.nbt.ench[0].lvl,1);
});
