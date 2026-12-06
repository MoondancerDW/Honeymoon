import {RequestError} from './errors.mjs';
import {craftingIngredients} from '../world/crafting-catalog.mjs';
import {microblockPartFromDamage} from '../world/creative-items.mjs';
import {stackRevision} from '../world/item-text.mjs';
import {usedHandsaw} from '../world/redpower-workbench.mjs';

const validReference=reference=>reference===null||
  Number.isInteger(reference?.slot)&&reference.slot>=0&&reference.slot<36&&
  typeof reference.revision==='string'&&/^[\da-f]{16}$/.test(reference.revision);

export function craftingInventoryStack(output,creativeItems) {
  const {key}=output;
  const entry=creativeItems.get(key);
  if (!entry?.part && key.startsWith('creative:750:') && microblockPartFromDamage(Number(key.split(':')[2]))) {
    throw new RequestError(409,'unknown_cell_type');
  }
  return {...structuredClone(output),...(entry?.blockKey && {cell:entry.blockKey}),
    ...(entry?.part && {part:entry.part,pattern:entry.part.pattern})};
}

export function craftWorkbenchGrid(player,grid,inventory,creativeItems,matchWorkbench) {
  if (!Array.isArray(grid)||![4,9].includes(grid.length)||!Array.from(grid).every(validReference)) {
    throw new RequestError(400,'invalid_craft_grid');
  }
  const original=inventory.read(player);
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
  if (!recipe) throw new RequestError(409,'invalid_craft_grid');
  for (const [slot,count] of used) {
    const stack=state.slots[slot];
    state.slots[slot]=stack.count===count?null:{...stack,count:stack.count-count};
  }

  const remaining=Array(grid.length).fill(null);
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
  if (inventory.insert(state,craftingInventoryStack(recipe.output,creativeItems))) throw new RequestError(409,'inventory_full');
  return {inventory:inventory.replace(player,state),grid:remaining};
}
