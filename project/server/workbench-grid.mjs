import {RequestError} from './errors.mjs';
import {craftingIngredients} from '../world/crafting-catalog.mjs';
import {microblockPartFromDamage} from '../world/creative-items.mjs';
import {stackRevision} from '../world/item-text.mjs';
import {usedHandsaw} from '../world/redpower-workbench.mjs';

const validReference=reference=>reference===null||
  Number.isInteger(reference?.slot)&&reference.slot>=0&&reference.slot<36&&
  typeof reference.revision==='string'&&/^[\da-f]{16}$/.test(reference.revision);
const validOptions=options=>options===undefined||Boolean(options&&typeof options==='object'&&!Array.isArray(options)&&
  [options.retain,options.repeat].every(value=>value===undefined||typeof value==='boolean'));
const maxRepeat=64;

export function craftingInventoryStack(output,creativeItems) {
  const {key}=output;
  const entry=creativeItems.get(key);
  if (!entry?.part && key.startsWith('creative:750:') && microblockPartFromDamage(Number(key.split(':')[2]))) {
    throw new RequestError(409,'unknown_cell_type');
  }
  return {...structuredClone(output),...(entry?.blockKey && {cell:entry.blockKey}),
    ...(entry?.part && {part:entry.part,pattern:entry.part.pattern})};
}

function prepareCraft(original,grid,inventory,creativeItems,matchWorkbench,retain,expectedOutput) {
  const state={...original,slots:original.slots.slice()};
  const used=new Map();
  for (const reference of grid) {
    if (!reference) continue;
    const {slot,revision}=reference;
    const stack=state.slots[slot];
    const count=(used.get(slot)??0)+1;
    if (!stack || stackRevision(stack)!==revision || count>stack.count) {
      throw new RequestError(409,'stale_inventory_item',{inventory:state});
    }
    used.set(slot,count);
  }
  const ingredients=craftingIngredients(grid,state.slots);
  const recipe=matchWorkbench(ingredients);
  if (!recipe) {
    if (expectedOutput) return null;
    throw new RequestError(409,'invalid_craft_grid');
  }
  const output=craftingInventoryStack(recipe.output,creativeItems);
  const outputRevision=stackRevision(output);
  if (expectedOutput&&outputRevision!==expectedOutput) return null;
  for (const [slot,count] of used) {
    const stack=state.slots[slot];
    state.slots[slot]=stack.count===count?null:{...stack,count:stack.count-count};
  }

  const remaining=Array(grid.length).fill(null);
  // Only material left from the original stack may stay in the grid, even if a new item goes into the same slot.
  const left=retain?state.slots.map(stack=>stack?.count??0):null;
  const returns=[...recipe.returns??[]];
  if (recipe.saw!==undefined) {
    returns.push({slot:recipe.saw,stack:usedHandsaw(ingredients[recipe.saw]),keepSlot:true});
  }
  for (const {slot:index,stack,keepSlot} of returns) {
    if (!stack) continue;
    const {slot}=grid[index];
    const returned=craftingInventoryStack(stack,creativeItems);
    if (keepSlot && !state.slots[slot]) {
      state.slots[slot]=returned;
      remaining[index]={slot,revision:stackRevision(returned)};
    } else if (inventory.insert(state,returned)) throw new RequestError(409,'inventory_full');
  }
  if (inventory.insert(state,output)) throw new RequestError(409,'inventory_full');
  if (left) {
    const tools=new Set(returns.filter(entry=>entry.keepSlot).map(entry=>entry.slot));
    for (const [index,reference] of grid.entries()) {
      if (!reference||tools.has(index)) continue;
      const {slot}=reference;
      if (left[slot]===0) continue;
      left[slot]--;
      remaining[index]={slot,revision:stackRevision(state.slots[slot])};
    }
  }
  return {state,grid:remaining,outputRevision};
}

export function craftWorkbenchGrid(player,grid,inventory,creativeItems,matchWorkbench,options) {
  if (!Array.isArray(grid)||![4,9].includes(grid.length)||!Array.from(grid).every(validReference)||!validOptions(options)) {
    throw new RequestError(400,'invalid_craft_grid');
  }
  const repeat=options?.repeat;
  const retain=repeat||options?.retain;
  const requested=repeat?maxRepeat:1;
  const required=grid.filter(Boolean).length;
  let state=inventory.read(player), crafted=0, expectedOutput;
  while (crafted<requested) {
    let result;
    try {result=prepareCraft(state,grid,inventory,creativeItems,matchWorkbench,retain,expectedOutput);}
    catch (error) {
      if (crafted&&error instanceof RequestError&&error.code==='inventory_full') break;
      throw error;
    }
    if (!result) break;
    ({state,grid,outputRevision:expectedOutput}=result);
    crafted++;
    if (grid.filter(Boolean).length!==required) break;
  }
  return {inventory:inventory.replace(player,state),grid,...(options!==undefined&&{crafted})};
}
