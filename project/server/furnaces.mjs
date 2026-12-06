import {itemStackLimit,itemStackPortion} from '../world/item-stack.mjs';
import {stackType} from '../world/item-text.mjs';
import {furnaceCookTicks,furnaceFuelRemainder,furnaceFuelTicks,furnaceRecipe,isFurnace} from '../world/furnace-rules.mjs';
import {cellAddress} from './base.mjs';

const moduleId='vanilla-furnace';
const tickMs=50;
const stepMs=250;
const at=({x,y,z})=>[x,y,z];

function subtractOne(stack) {
  return stack.count===1 ? null : itemStackPortion(stack,stack.count-1);
}

export function forgetFurnace(store,cell) {
  store.deleteState(moduleId,'',cellAddress(...at(cell)));
}

export function createFurnaces({store,containers,clock}) {
  const candidates=new Map();
  let lastTick=clock();
  let nextTick=lastTick+tickMs;
  const load=key=>store.getState(moduleId,'',key)?.value;
  const save=(key,value)=>value ? store.putState(moduleId,'',key,1,value) : store.deleteState(moduleId,'',key);

  function track(changes) {
    const idle=candidates.size===0;
    for (const cell of changes) {
      const position=at(cell), key=cellAddress(...position);
      if (isFurnace(cell)) candidates.set(key,position);
      else candidates.delete(key);
    }
    if (idle && candidates.size) {
      lastTick=clock();
      nextTick=lastTick+tickMs;
    }
  }

  function beforeWrite(change,replaced=false) {
    const key=cellAddress(...at(change));
    if (replaced || !isFurnace(change)) {
      if (candidates.has(key) || isFurnace(change)) forgetFurnace(store,change);
      return;
    }
    if (!candidates.has(key)) return;
    const progress=load(key);
    if (!progress?.cook) return;
    const raw=change.object?.data?.Items;
    const input=Array.isArray(raw) ? raw.find(item=>item?.Slot===0) : undefined;
    if (furnaceRecipe(input)?.key!==progress.ingredient) save(key,{...progress,cook:0});
  }

  function step(key,view,ticks) {
    const {cell,data,raw}=view.groups[0];
    const previous=load(key);
    const [initialInput,initialFuel,initialOutput]=view.slots;
    const recipe=furnaceRecipe(initialInput);
    let input=initialInput, fuel=initialFuel, output=initialOutput;
    const storedBurn=Number.isInteger(data.BurnTime) ? Math.min(20_000,Math.max(0,data.BurnTime)) : 0;
    let burn=previous?.burn ?? (recipe && cell.cell.startsWith('legacy:62:') ? storedBurn : 0);
    let cook=previous?.ingredient===recipe?.key ? previous?.cook ?? 0 : 0;
    const outputIdentity=recipe && stackType(recipe);
    const validSlots=[0,1,2].every((slot)=>{
      const count=raw.filter(item=>item?.Slot===slot).length;
      return count===Number(Boolean(view.slots[slot]));
    });
    const canSmelt=()=>Boolean(validSlots && recipe && input && (!output ||
      stackType(output)===outputIdentity && output.count<itemStackLimit(recipe.key)));

    for (let tick=0;tick<ticks;tick++) {
      if (burn>0) burn--;
      const smelt=canSmelt();
      if (!burn && smelt) {
        burn=furnaceFuelTicks(fuel);
        if (burn) fuel=furnaceFuelRemainder(fuel) ?? subtractOne(fuel);
      }
      if (!burn || !smelt) {
        cook=0;
        if (!burn) break;
        continue;
      }
      if (++cook===furnaceCookTicks) {
        input=subtractOne(input);
        output={...recipe,count:(output?.count??0)+1};
        cook=0;
      }
    }

    if (burn) save(key,{burn,cook,ingredient:recipe?.key});
    else if (previous) save(key,null);
    const lit=burn>0;
    const managed=previous || lit || recipe && storedBurn;
    const slots=[input,fuel,output];
    const changed=slots.some((stack,index)=>stack!==view.slots[index]);
    const litChanged=managed && lit!==cell.cell.startsWith('legacy:62:');
    return {active:lit,cell:changed || litChanged ? containers.furnaceChange(view,slots,lit) : null};
  }

  function tick(read,now) {
    if (!candidates.size || now<nextTick) return null;
    const ticks=Math.min(20,Math.floor((now-lastTick)/tickMs));
    const cells=[], idle=[];
    for (const [key,position] of candidates) {
      const current=read(...position);
      if (!isFurnace(current)) {
        idle.push(key);
        continue;
      }
      const result=step(key,containers.deviceView(current,read),ticks);
      if (result.cell) cells.push(result.cell);
      if (!result.active) idle.push(key);
    }
    return {cells,idle,nextTick:now+stepMs,lastTick:lastTick+ticks*tickMs,effects:[]};
  }

  return {track,beforeWrite,tick,ready:now=>candidates.size>0 && now>=nextTick,accept(plan) {
    nextTick=plan.nextTick;
    lastTick=plan.lastTick;
    for (const key of plan.idle) candidates.delete(key);
  }};
}
