import {vanillaWorkbenchDyeColors,vanillaWorkbenchRemainders,vanillaWorkbenchRepairDamage,
  vanillaWorkbenchWoolColors} from './vanilla-workbench-data.mjs';
import {modWorkbenchRepairDamage} from './mod-workbench-data.mjs';

const fireworksShapes=new Map([[385,1],[371,2],[397,3],[288,4]]);
const blankMapByFilled=new Map([[358,395],[27965,28015],[27966,28016],[27967,28017]]);
const item=(id,count=1,damage=0,nbt)=>({key:`creative:${id}:${damage}`,count,...(nbt&&{nbt})});
const rgb=color=>[color>>16&255,color>>8&255,color&255];

export function vanillaWorkbenchRemainder(_stack,key) {
  const [family,id]=key.split(':');
  const remainder=family==='creative' && vanillaWorkbenchRemainders[id];
  return remainder ? item(remainder) : null;
}

function repair(items) {
  if (items.length!==2) return;
  const [first,second]=items;
  const max=modWorkbenchRepairDamage[first.id] ?? vanillaWorkbenchRepairDamage[first.id];
  if (max && first.id===second.id && first.stack.count===1 && second.stack.count===1) {
    return item(first.id,1,Math.max(0,first.damage+second.damage-max-Math.floor(max*.05)));
  }
}

function dyeArmor(items,dyes) {
  const armor=items.find(({id})=>id>=298 && id<=301);
  if (!armor || !dyes.length || dyes.length+1!==items.length) return;
  const {nbt}=armor.stack;
  const colors=dyes.map(({damage})=>vanillaWorkbenchWoolColors[damage]);
  if (Number.isInteger(nbt?.display?.color)) colors.unshift(rgb(nbt.display.color));
  const totals=[0,0,0];
  let brightness=0;
  for (const color of colors) {
    brightness+=Math.max(...color);
    for (let channel=0;channel<3;channel++) totals[channel]+=color[channel];
  }
  const average=totals.map(value=>Math.floor(value/colors.length));
  const maximum=Math.max(...average);
  const result=maximum ? average.map(value=>Math.floor(value*(brightness/colors.length)/maximum)) : average;
  const color=result[0]<<16|result[1]<<8|result[2];
  return item(armor.id,1,armor.damage,{...nbt,display:{...nbt?.display,color}});
}

function cloneMaps(items) {
  const filled=items.find(({id})=>blankMapByFilled.has(id));
  if (!filled || items.length<2 || items.some(value=>value!==filled && value.id!==blankMapByFilled.get(filled.id))) return;
  const display=filled.stack.nbt?.display;
  const nbt=typeof display?.Name==='string' ? {display:{Name:display.Name,
    ...(display.HoneymoonTextOverride===true && {HoneymoonTextOverride:true}),
    ...(display.HoneymoonUnapproved===true && {HoneymoonUnapproved:true}),
  }} : undefined;
  return item(filled.id,items.length,filled.damage,nbt);
}

function fireworks(items,dyes) {
  const powder=items.filter(({id})=>id===289).length;
  const paper=items.filter(({id})=>id===339).length;
  const stars=items.filter(({id})=>id===402);
  if (paper===1 && powder>=1 && powder<=3 && items.length===paper+powder+stars.length) {
    const explosions=stars.flatMap(({stack})=>stack.nbt?.Explosion ? [stack.nbt.Explosion] : []);
    return item(401,1,0,stars.length ? {Fireworks:{Flight:powder,Explosions:explosions}} : undefined);
  }
  if (!dyes.length || paper) return;
  const colors=dyes.map(({damage})=>vanillaWorkbenchDyeColors[damage]);
  if (!powder && stars.length===1 && items.length===dyes.length+1) {
    const {nbt}=stars[0].stack;
    if (nbt?.Explosion) return item(402,1,0,{...nbt,Explosion:{...nbt.Explosion,FadeColors:colors}});
  }
  if (powder!==1 || stars.length) return;
  const modifiers=items.filter(value=>value.id!==289 && value.id!==351);
  const shapes=modifiers.filter(({id})=>fireworksShapes.has(id));
  if (shapes.length>1 || modifiers.some(({id})=>!fireworksShapes.has(id) && id!==264 && id!==348)) return;
  return item(402,1,0,{Explosion:{Colors:colors,Type:fireworksShapes.get(shapes[0]?.id)??0,
    ...(modifiers.some(({id})=>id===264)&&{Trail:true}),...(modifiers.some(({id})=>id===348)&&{Flicker:true})}});
}

export function matchVanillaWorkbenchSpecial(grid,keys,used) {
  const items=used.map(slot=>{
    const [family,id,damage]=keys[slot].split(':');
    return {id:family==='creative'?Number(id):0,damage:Number(damage),stack:grid[slot]};
  });
  if (items.some(({id,damage})=>id===351 && damage>=16)) return null;
  const dyes=items.filter(({id,damage})=>id===351 && damage<16);
  const output=repair(items)??dyeArmor(items,dyes)??cloneMaps(items)??fireworks(items,dyes);
  return output ? {output} : null;
}
