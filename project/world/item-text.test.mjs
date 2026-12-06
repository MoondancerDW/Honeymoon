import assert from 'node:assert/strict';
import {test} from 'node:test';
import {editableItemText,itemTextUnapproved,itemTooltipParts,minecraftTextRuns,plainMinecraftText,
  publicItemText,stackType} from './item-text.mjs';

test('editable text starts with native descriptions and preserves legacy authored lines',()=>{
  const entry={key:'legacy:2761:1',name:'Мрамор'};
  const stack={key:entry.key};
  assert.deepEqual(editableItemText(stack,entry.name,entry),{name:'Мрамор',lore:['Marble brick']});
  const imported={...stack,nbt:{display:{Name:'§6Старый мрамор',Lore:['§oЛичная строка']}}};
  assert.deepEqual(editableItemText(imported,entry.name,entry),{
    name:'§6Старый мрамор',lore:['Marble brick','§oЛичная строка'],
  });
});

test('explicit blank name and lore override defaults through public metadata',()=>{
  const stack={key:'legacy:2761:1',nbt:{display:{
    Name:'',Lore:[],HoneymoonTextOverride:true,HoneymoonUnapproved:true,
  },privateData:'hidden'}};
  const publicNbt=publicItemText(stack.nbt);
  assert.deepEqual(publicNbt,{display:stack.nbt.display});
  assert.deepEqual(itemTooltipParts({...stack,nbt:publicNbt},'Мрамор',{withLore:true}),{
    name:'',lore:[],details:[],enchantments:[],unapproved:true,
  });
  assert.equal(itemTextUnapproved(stack),true);
  const approved={...stack,nbt:{display:{Name:'',Lore:[],HoneymoonTextOverride:true}}};
  assert.notEqual(stackType(stack),stackType(approved));
  const onlyLore={key:stack.key,nbt:{display:{HoneymoonTextOverride:true,Lore:[]}}};
  assert.deepEqual(editableItemText(onlyLore,'Мрамор'),{name:'Мрамор',lore:[]});
});

test('enchantments are supplemental metadata rather than editable text',()=>{
  const stack={key:'creative:27975:0',nbt:{
    ench:[{id:6,lvl:1}],display:{Name:'§lШлем',Lore:['§dОписание'],HoneymoonTextOverride:true},
  }};
  assert.deepEqual(editableItemText(stack,'Обычный шлем'),{name:'§lШлем',lore:['§dОписание']});
  assert.deepEqual(itemTooltipParts(stack,'Обычный шлем',{withLore:true}),{
    name:'§lШлем',lore:['§dОписание'],details:[],enchantments:['Подводник I'],unapproved:false,
  });
  const book={key:'creative:403:0',nbt:{StoredEnchantments:[{id:16,lvl:5}]}};
  assert.deepEqual(editableItemText(book,'Книга'),{name:'Книга',lore:[]});
  assert.deepEqual(itemTooltipParts(book,'Книга',{withLore:true}).enchantments,['Острота V']);
});

test('all 16 legacy colors work in either case and clear the previous styles',()=>{
  const colors=['#000000','#0000aa','#00aa00','#00aaaa','#aa0000','#aa00aa','#ffaa00','#aaaaaa',
    '#555555','#5555ff','#55ff55','#55ffff','#ff5555','#ff55ff','#ffff55','#ffffff'];
  for (const [index,color] of colors.entries()) {
    const code=index.toString(16);
    for (const variant of new Set([code,code.toUpperCase()])) {
      assert.deepEqual(minecraftTextRuns(`§l§n§${variant}Цвет`),[{text:'Цвет',color}]);
    }
  }
});

test('all legacy styles combine, reset, and retain unsupported literal text',()=>{
  assert.deepEqual(minecraftTextRuns('§6§K§L§M§N§OВместе§RОбычный'),[
    {text:'Вместе',color:'#ffaa00',obfuscated:true,bold:true,strike:true,underline:true,italic:true},
    {text:'Обычный'},
  ]);
  assert.deepEqual(minecraftTextRuns('§kА§lБ§mВ§nГ§oД§rЕ§xЖ§'),[
    {text:'А',obfuscated:true},
    {text:'Б',obfuscated:true,bold:true},
    {text:'В',obfuscated:true,bold:true,strike:true},
    {text:'Г',obfuscated:true,bold:true,strike:true,underline:true},
    {text:'Д',obfuscated:true,bold:true,strike:true,underline:true,italic:true},
    {text:'Е§xЖ§'},
  ]);
  assert.equal(plainMinecraftText('§6§K§L§M§N§OВместе§RСброс§x'), 'ВместеСброс§x');
});
