import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createInventory,inventoryInput} from './inventory.mjs';
import {offhandSlot} from '../world/item-stack.mjs';
import {editableItemText,itemTextUnapproved,publicItemText,stackRevision} from '../world/item-text.mjs';

const marble='legacy:2761:1';
const book='creative:403:0';
const editor='player';
const administrator='administrator';

function setup() {
  const storage=new Map();
  const store={
    getState(_module,player) {
      return storage.has(player) ? {value:structuredClone(storage.get(player))} : undefined;
    },
    putState(_module,player,_record,_version,state) {
      storage.set(player,structuredClone(state));
    },
  };
  return createInventory(store,new Set([marble]),new Map(),{
    canOffhand:()=>true,canApproveText:player=>player===administrator,itemLabel:key=>key===marble?'Мрамор':'Книга',
  });
}

function annotate(inventory,player,slot,fields={}) {
  const stack=inventory.stackAt(inventory.read(player),slot);
  const input={type:'inventory_annotate',slot,expected:stackRevision(stack),...fields};
  return inventory.stackAt(inventory.edit(player,inventoryInput(input,{type:input.type})),slot);
}

test('the first edit compares native text, can remove it and preserves protected item data',()=>{
  const inventory=setup();
  let stack=inventory.edit(editor,{type:'inventory_give',key:marble,slot:0,count:1}).slots[0];
  const defaults=editableItemText(stack,'Мрамор');
  assert.deepEqual(defaults,{name:'Мрамор',lore:['Marble brick']});
  assert.deepEqual(annotate(inventory,editor,0,defaults),stack);

  stack=annotate(inventory,editor,0,{lore:[]});
  assert.equal(itemTextUnapproved(stack),true);
  assert.deepEqual(editableItemText(stack,'Мрамор'),{name:'Мрамор',lore:[]});
  assert.equal(publicItemText(stack.nbt).display.HoneymoonUnapproved,true);
  assert.deepEqual(annotate(inventory,editor,0),stack);

  const enchanted={key:book,count:1,damage:0,nbt:{StoredEnchantments:[{id:16,lvl:5}],modData:{custom:42}}};
  inventory.put(editor,enchanted);
  const edited=annotate(inventory,editor,1,{name:'§dРукопись',lore:['§nЛор']});
  assert.deepEqual(edited.nbt.StoredEnchantments,enchanted.nbt.StoredEnchantments);
  assert.deepEqual(edited.nbt.modData,enchanted.nbt.modData);
  assert.equal(edited.damage,0);
});

test('changing one text field preserves the effective text of a legacy stack in the other field',()=>{
  const inventory=setup();
  const original={key:marble,cell:marble,count:1,nbt:{display:{Name:'',Lore:['Старое описание']}}};
  inventory.put(editor,original);
  inventory.put(administrator,original);
  const renamed=annotate(inventory,editor,0,{name:'Старинный блок'});
  assert.deepEqual(editableItemText(renamed,'Мрамор'),{name:'Старинный блок',lore:['Marble brick','Старое описание']});
  const described=annotate(inventory,administrator,0,{lore:['Новое описание']});
  assert.deepEqual(editableItemText(described,'Мрамор'),{name:'Мрамор',lore:['Новое описание']});
});

test('approval follows the exact held stack and a subsequent player edit renews the pending status',()=>{
  const inventory=setup();
  inventory.edit(editor,{type:'inventory_give',key:marble,slot:0,count:2});
  const edited=annotate(inventory,editor,0,{name:'§6Фамильный мрамор',lore:['Оригинальный текст']});
  assert.equal(itemTextUnapproved(edited),true);
  assert.throws(()=>inventory.approveText(editor),{code:'admin_required'});

  inventory.put(administrator,inventory.take(editor,{count:1}).stack);
  const offhand=inventory.read(administrator);
  offhand.offhand={...edited,count:1};
  inventory.replace(administrator,offhand);
  const approvedBySave=annotate(inventory,administrator,0);
  assert.equal(itemTextUnapproved(approvedBySave),false);
  assert.equal(itemTextUnapproved(inventory.read(administrator).offhand),true);

  inventory.put(administrator,inventory.take(editor,{count:1}).stack);
  const state=inventory.read(administrator);
  assert.equal(state.slots[0].count,1);
  assert.equal(itemTextUnapproved(state.slots[1]),true,'pending item remains separate from an approved copy');
  inventory.edit(administrator,{type:'inventory_select',slot:1});
  const approval=inventory.approveText(administrator);
  assert.equal(approval.changed,true);
  assert.equal(itemTextUnapproved(approval.inventory.slots[1]),false);
  assert.equal(itemTextUnapproved(approval.inventory.offhand),true);

  inventory.put(editor,inventory.take(administrator,{slot:1,count:1}).stack);
  const passed=inventory.read(editor).slots[0];
  assert.equal(itemTextUnapproved(annotate(inventory,editor,0,{name:passed.nbt.display.Name})),false);
  const renamed=annotate(inventory,editor,0,{name:'§eНовое имя'});
  assert.equal(itemTextUnapproved(renamed),true);
  assert.deepEqual(renamed.nbt.display.Lore,['Оригинальный текст']);

  const left=inventory.stackAt(inventory.read(administrator),offhandSlot);
  assert.equal(left.nbt.display.Name,'§6Фамильный мрамор');
  const stale={type:'inventory_annotate',slot:0,expected:stackRevision(passed),name:'Текст от устаревшего редактора'};
  assert.throws(()=>inventory.edit(editor,stale),{code:'stale_inventory_item'});
});