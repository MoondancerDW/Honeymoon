import assert from 'node:assert/strict';
import {test} from 'node:test';
import {minecraftTextRuns} from '../world/item-text.mjs';
import {formatItemSelection} from './item-text-format.mjs';

function input(value,start=0,end=value.length) {
  return {
    value,selectionStart:start,selectionEnd:end,maxLength:1500,
    setRangeText(text,from,to) {this.value=this.value.slice(0,from)+text+this.value.slice(to);},
    setSelectionRange(left,right) {this.selectionStart=left; this.selectionEnd=right;},
  };
}

test('repeated toolbar clicks combine style and color in either order',()=>{
  for (const commands of [['l','a','o','n','m','k','c'],['a','l','o','n','m','k','c']]) {
    const field=input('Имя');
    for (const command of commands) formatItemSelection(field,command);
    assert.deepEqual(minecraftTextRuns(field.value),[
      {text:'Имя',color:'#ff5555',bold:true,italic:true,underline:true,strike:true,obfuscated:true},
    ]);
    formatItemSelection(field,'r');
    assert.deepEqual(minecraftTextRuns(field.value),[{text:'Имя'}]);
  }
});

test('selection formatting affects every selected lore line and preserves adjacent text',()=>{
  const text='§6До начало\n§lКонец после';
  const field=input(text,text.indexOf('начало'),text.indexOf(' после'));
  formatItemSelection(field,'b');
  assert.deepEqual(field.value.split('\n').map(minecraftTextRuns),[
    [{text:'До ',color:'#ffaa00'},{text:'начало',color:'#55ffff'}],
    [{text:'Конец',color:'#55ffff',bold:true},{text:' после',bold:true}],
  ]);
  formatItemSelection(field,'n');
  assert.deepEqual(field.value.split('\n').map(minecraftTextRuns),[
    [{text:'До ',color:'#ffaa00'},{text:'начало',color:'#55ffff',underline:true}],
    [{text:'Конец',color:'#55ffff',bold:true,underline:true},{text:' после',bold:true}],
  ]);
});

test('recoloring preserves the styles lost at existing Minecraft color boundaries',()=>{
  const field=input('§lЖирный §cобычный');
  formatItemSelection(field,'d');
  assert.deepEqual(minecraftTextRuns(field.value),[
    {text:'Жирный ',color:'#ff55ff',bold:true},{text:'обычный',color:'#ff55ff'},
  ]);
});

test('collapsed toolbar edits preserve selection, and full fields remain unchanged',()=>{
  const field=input('§lX',1,1);
  formatItemSelection(field,'a');
  assert.equal(field.value,'§l§a§lX');
  assert.equal(field.selectionStart,'§l§a§l'.length);
  field.maxLength=field.value.length;
  formatItemSelection(field,'o');
  assert.equal(field.value,'§l§a§lX');
});
