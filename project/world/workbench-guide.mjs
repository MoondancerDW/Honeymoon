import {adaptVanillaWorkbench,craftingIngredientKey,craftingIngredients,craftingInputMatches} from './crafting-catalog.mjs';
import {stackRevision} from './item-text.mjs';
import {mailboxRecipe} from './mailbox.mjs';
import {modWorkbenchData,modWorkbenchRepairDamage} from './mod-workbench-data.mjs';
import {redPowerWorkbenchGuide} from './redpower-workbench.mjs';
import {vanillaWorkbenchData,vanillaWorkbenchRepairDamage} from './vanilla-workbench-data.mjs';
import {matchWorkbench,releaseWorkbenchRecipes} from './workbench-recipes.mjs';

const dye=Array.from({length:16},(_,color)=>`creative:351:${color}`);
const paper='creative:339:0', powder='creative:289:0', star='creative:402:0', rocket='creative:401:0';
const effectsGuide=[
  ...[298,299,300,301].map(id=>({inputs:[`creative:${id}:*`,dye],output:[`creative:${id}:0`,1],matchKey:`creative:${id}:*`,
    note:'Краситель меняет цвет кожаного доспеха. Можно добавить несколько красителей.'})),
  ...Object.keys({...vanillaWorkbenchRepairDamage,...modWorkbenchRepairDamage}).map(id=>({inputs:Array(2).fill(`creative:${id}:*`),
    output:[`creative:${id}:0`,1],matchKey:`creative:${id}:*`,note:'Соедините два одинаковых предмета, чтобы восстановить часть прочности.'})),
  ...[[358,395],[27965,28015],[27966,28016],[27967,28017]].flatMap(([filled,blank])=>Array.from({length:8},(_,index)=>({
    inputs:[`creative:${filled}:*`,...Array(index+1).fill(`creative:${blank}:0`)],output:[`creative:${filled}:0`,index+2],
    matchKey:`creative:${filled}:*`,note:'Одна заполненная карта и одна или несколько пустых карт того же типа.'}))),
  {inputs:[powder,dye],output:[star,1],note:'Можно добавить несколько красителей, один модификатор формы, алмаз для следа или светопыль для мерцания.'},
  {inputs:[star,dye],output:[star,1],note:'У готовой звезды с эффектом краситель задаёт цвет затухания.'},
  ...Array.from({length:3},(_,index)=>({inputs:[paper,...Array(index+1).fill(powder),star],output:[rocket,1],
    note:'Порох задаёт длительность полёта, звёзды задают эффекты взрыва.'})),
  {inputs:[paper,powder],output:[rocket,1],note:'Ракета без эффекта взрыва.'},
];

export const workbenchGuideRecipes=[...adaptVanillaWorkbench(vanillaWorkbenchData),...releaseWorkbenchRecipes,mailboxRecipe,...modWorkbenchData,
  ...redPowerWorkbenchGuide(),...effectsGuide];

export function craftingRecipeLayout(recipe,side) {
  const layout=Array(side**2).fill(null);
  if (!recipe.size) {
    if (recipe.inputs.length>layout.length) return null;
    return layout.map((_,index)=>recipe.inputs[index]??null);
  }
  const [width,height]=recipe.size;
  if (width>side||height>side) return null;
  for (const [index,input] of recipe.inputs.entries()) layout[Math.floor(index/width)*side+index%width]=input;
  return layout;
}

export function planCraftingRecipe(recipe,layout,slots) {
  const needed=layout.filter(Boolean).length;
  const units=slots.flatMap((stack,slot)=>{
    const key=craftingIngredientKey(stack);
    return key ? Array.from({length:Math.min(stack.count,needed)},()=>({slot,key})) : [];
  });
  const byCell=layout.map(ingredient=>ingredient?units.flatMap(({key},index)=>craftingInputMatches(ingredient,key)?[index]:[]):[]);
  const assigned=Array(units.length).fill(-1);
  function assign(cell,seen) {
    for (const unit of byCell[cell]) {
      if (seen.has(unit)) continue;
      seen.add(unit);
      if (assigned[unit]===-1||assign(assigned[unit],seen)) {
        assigned[unit]=cell;
        return true;
      }
    }
    return false;
  }
  const grid=layout.map(()=>null);
  for (const [index,ingredient] of layout.entries()) if (ingredient&&!assign(index,new Set())) return null;
  for (const [unit,index] of assigned.entries()) {
    if (index===-1) continue;
    const {slot}=units[unit];
    grid[index]={slot,revision:stackRevision(slots[slot])};
  }
  const result=matchWorkbench(craftingIngredients(grid,slots))?.output;
  return result&&craftingInputMatches(recipe.matchKey??recipe.output[0],result.key)&&
    result.count===(recipe.output[1]??1)?grid:null;
}
