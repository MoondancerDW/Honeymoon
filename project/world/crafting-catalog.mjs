import {itemPlacementCells} from './creative-items.mjs';
import {itemStackPortion} from './item-stack.mjs';
import {minecraftItemCode} from './minecraft-id.mjs';
import {matchRedPowerBag,matchRedPowerWorkbench} from './redpower-workbench.mjs';
import {legacyEquivalentWildcard} from './vanilla-release.mjs';

const stackKey=/^(legacy|creative):(\d+):(\d+)$/;

export function craftingIngredients(grid,slots) {
  const taken=new Map();
  return grid.map(reference=>{
    if (!reference) return null;
    const {slot}=reference;
    const stack=slots[slot], used=taken.get(slot)??0;
    const count=(stack?.count??0)-used;
    if (!stack || count<1) return null;
    taken.set(slot,used+1);
    return itemStackPortion({...stack,count},1);
  });
}

export function craftingIngredientKey(stack) {
  if (!stack) return null;
  const parsed=stackKey.exec(stack.key);
  if (!parsed) return null;
  const [,family,id,meta]=parsed;
  if (family==='creative') return Number(id)<256 ? `legacy:${id}:${meta}` : stack.key;
  const code=minecraftItemCode(stack);
  return code && code!==`${id}:${meta}` ? 'creative:'+code : stack.key;
}

function nativeKey([id,damage]) {
  return `${id<256?'legacy':'creative'}:${id}:${damage===-1?'*':damage}`;
}

export function craftStack(output) {
  const [key,count=1,nbt]=Array.isArray(output) ? output : [output.key,output.count,output.nbt];
  const cell=output.cell ?? (key.startsWith('legacy:') ? key : itemPlacementCells.get(key));
  return {key,count,...(cell && {cell}),...(nbt && {nbt})};
}

export function adaptVanillaWorkbench(data,keyFor=nativeKey) {
  return data.map(({width,height,ingredients,output,copyNbt})=>({
    ...(width && {size:[width,height]}),
    inputs:ingredients.map(ingredient=>ingredient && keyFor(ingredient)),
    output:[keyFor(output),output[2],output[3]],
    ...(copyNbt && {copyNbt}),
  }));
}

export function craftingInputMatches(ingredient,key) {
  if (!ingredient || !key) return ingredient===key;
  const choices=Array.isArray(ingredient) ? ingredient : [ingredient];
  return choices.some(choice=>choice.endsWith(':*') ?
    key.startsWith(choice.slice(0,-1)) || legacyEquivalentWildcard(key)===choice : key===choice);
}

function matchShape({size:[width,height],inputs},keys,side,flip) {
  for (let y=0;y<=side-height;y++) for (let x=0;x<=side-width;x++) {
    const slots=[];
    let matches=true;
    for (let at=0;at<keys.length;at++) {
      const row=Math.floor(at/side)-y, col=at%side-x;
      const index=row>=0&&row<height&&col>=0&&col<width ? row*width+(flip?width-1-col:col) : -1;
      const wanted=index<0?null:inputs[index];
      if (!craftingInputMatches(wanted,keys[at])) {matches=false;break;}
      if (wanted) slots[index]=at;
    }
    if (matches) return slots;
  }
}

function matchShapeless({inputs},keys,used) {
  const ingredientAt=new Array(keys.length).fill(-1);
  function assign(ingredient,visited) {
    for (const slot of used) {
      if (visited.has(slot) || !craftingInputMatches(inputs[ingredient],keys[slot])) continue;
      visited.add(slot);
      if (ingredientAt[slot]===-1 || assign(ingredientAt[slot],visited)) {
        ingredientAt[slot]=ingredient;
        return true;
      }
    }
    return false;
  }
  for (const ingredient of inputs.keys()) if (!assign(ingredient,new Set())) return;
  const slots=[];
  for (const slot of used) slots[ingredientAt[slot]]=slot;
  return slots;
}

function wornIngredient(stack,{wear,maxDamage,empty}) {
  const parsed=stackKey.exec(stack.key);
  if (!parsed) return null;
  const [,family,id,original]=parsed;
  const damage=Number(original)+wear;
  if (damage>maxDamage) return empty ? craftStack(empty) : null;
  return {...stack,key:`${family}:${id}:${damage}`,count:1,...(Object.hasOwn(stack,'damage')&&{damage})};
}

function recipeResult(recipe,slots,grid) {
  let output=craftStack(recipe.output);
  if (recipe.copyNbt) {
    const from=grid.findLast(stack=>stack?.nbt);
    if (from) output={...output,nbt:from.nbt};
  }
  const returns=Object.entries(recipe.returns ?? {}).map(([ingredient,spec])=>{
    const slot=slots[ingredient];
    return spec.wear ? {slot,stack:wornIngredient(grid[slot],spec),keepSlot:true} : {slot,stack:craftStack(spec)};
  });
  return {output,returns};
}

function findStaticRecipe(recipes,keys,used,side) {
  let mirrored;
  for (const recipe of recipes) {
    if (recipe.size) {
      const exact=matchShape(recipe,keys,side,false);
      if (exact) return {recipe,slots:exact};
      // Both diagonal tool recipes remain available in their registered orientation.
      if (!mirrored && recipe.mirror!==false && recipe.size[0]>1) {
        const slots=matchShape(recipe,keys,side,true);
        if (slots) mirrored={recipe,slots};
      }
    } else {
      if (mirrored) return mirrored;
      const slots=matchShapeless(recipe,keys,used);
      if (slots) return {recipe,slots};
    }
  }
  return mirrored;
}

export function createWorkbenchMatcher({vanilla=[],mods=[],additions=[],special=()=>null,remainder=()=>null}={}) {
  const byCount=new Map();
  for (const recipe of [...additions,...adaptVanillaWorkbench(vanilla),...mods]) {
    const count=recipe.inputs.filter(Boolean).length;
    const list=byCount.get(count)??[];
    list.push(recipe);
    byCount.set(count,list);
  }
  for (const list of byCount.values()) list.sort((a,b)=>Number(Boolean(b.size))-Number(Boolean(a.size)));
  return function matchWorkbench(grid) {
    if (!Array.isArray(grid) || ![4,9].includes(grid.length)) return null;
    const redPower=matchRedPowerWorkbench(grid)??matchRedPowerBag(grid);
    if (redPower) return redPower;
    const keys=grid.map(craftingIngredientKey);
    const used=grid.flatMap((stack,slot)=>stack?[slot]:[]);
    if (!used.length || used.some(slot=>!keys[slot])) return null;
    let result=special(grid,keys,used);
    if (!result) {
      const match=findStaticRecipe(byCount.get(used.length)??[],keys,used,Math.sqrt(grid.length));
      if (match) result=recipeResult(match.recipe,match.slots,grid);
    }
    if (!result) return null;
    const explicit=new Map((result.returns??[]).map(entry=>[entry.slot,entry]));
    for (const slot of used) {
      if (explicit.has(slot)) continue;
      const stack=remainder(grid[slot],keys[slot]);
      if (stack) explicit.set(slot,{slot,stack:craftStack(stack)});
    }
    return {...result,returns:[...explicit.values()]};
  };
}
