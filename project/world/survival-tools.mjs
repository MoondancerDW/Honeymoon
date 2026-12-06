import {blockKey,blockState} from './block-interactions.mjs';
import {doorItem,isDoor} from './doors.mjs';
import {releaseBlock} from './vanilla-release.mjs';
import {isChiselStair} from './placement-heading.mjs';
import {isCandle,isTwilightCritter} from './placement-lighting.mjs';
import {plantSapling} from './plant-life.mjs';
import {modCropItems,modFruitItem} from './seed-plants.mjs';

const toolGroups={
  pickaxe:[270,274,257,285,278], axe:[271,275,258,286,279],
  shovel:[269,273,256,284,277], sword:[268,272,267,283,276], shears:[359],
  hoe:[290,291,292,294,293], bow:[261],
};
const pickRanks=new Map([[270,1],[285,1],[274,2],[257,3],[278,4]]);
const oreRanks={14:3,15:2,16:1,21:2,22:2,41:3,42:2,56:3,57:3,73:3,74:3,129:3,133:3,152:3};
const rock=new Set([1,4,7,14,15,16,21,22,23,24,41,42,43,44,45,48,49,52,56,57,61,62,67,70,71,73,74,79,87,98,101,108,109,112,113,114,116,117,118,120,121,128,129,130,133,138,139,145,147,148,152,153,154,155,156]);
const soft=new Set([2,3,6,12,13,18,30,31,32,37,38,39,40,50,51,55,59,60,78,81,82,83,104,105,106,111,115,132,141,142,175,243]);
const indestructible=new Set([7,90,119,120,137]);
const releaseRock=new Set([releaseBlock.quartzSlab,releaseBlock.doubleQuartzSlab,
  releaseBlock.stainedClay,releaseBlock.hardenedClay,releaseBlock.coal,releaseBlock.dropper]);
export function classifyTool(stack,entry) {
  const id=Number(stack?.key?.split(':')[1]);
  for (const [tool,ids] of Object.entries(toolGroups)) if (ids.includes(id)) return {tool,rank:pickRanks.get(id)??1,id};
  const match=String(entry?.english??entry?.name??'').toLowerCase().match(/hand ?saw|hacksaw|pickaxe|shears|shovel|sword|axe|chisel|\bhoe\b/);
  return match ? {tool:/(saw|chisel)/.test(match[0])?'saw':match[0],rank:3,id} : {};
}

export function meleeDamage(stack,entry) {
  const {tool,id}=classifyTool(stack,entry);
  const bases={sword:4,axe:3,pickaxe:2,shovel:1};
  const base=bases[tool];
  if (!base) return 1;
  const material=toolGroups[tool].indexOf(id);
  return base+([0,1,2,0,3][material]??2);
}

export function hoedCell(cell,above) {
  const [id]=blockState(cell);
  return ([2,3].includes(id) || id===releaseBlock.dirt && blockState(cell)[1]!==2) &&
    blockState(above)[0]===0 ? blockKey(60,0) : null;
}

function blockDropDamage(id,meta) {
  if ([17,18,2163,2176].includes(id)) return meta&3;
  if (isChiselStair(id)) return meta&8;
  if (id===2174 || id>=2783 && id<=2785) return meta>=12?13:1;
  if (id===219 || id===220) return meta>=12?0:meta&12;
  if (isTwilightCritter(id) || isCandle(id) || id===3247 || id>=4035 && id<=4066) return 0;
  if (id===3248) return meta&7;
  if (id>158 || [35,43,44,95,97,98,125,126].includes(id)) return meta;
  return 0;
}

const cropDrop=(id,count=1,meta=0)=>({key:`creative:${id}:${meta}`,count});

function plantHarvest(id,meta,tool,stack) {
  const enchantment=number=>stack?.nbt?.ench?.find?.(entry=>entry.id===number)?.lvl??0;
  const fortune=Math.min(10,Math.max(0,enchantment(35)));
  const make=(...drops)=>({drops});
  if (id===18 && tool!=='shears' && !enchantment(33)) {
    const variant=meta&3;
    const drops=[];
    if (Math.random()<1/Math.max(10,(variant===3?40:20)-(2<<fortune))) {
      const key=blockKey(6,variant);
      drops.push({key,cell:key,count:1});
    }
    if (!variant&&Math.random()<1/Math.max(40,200-(10<<fortune))) drops.push(cropDrop(260));
    return {drops};
  }
  if (id===115) return make(cropDrop(372,meta>=3?2+Math.floor(Math.random()*3)+Math.floor(Math.random()*(fortune+1)):1));
  if (id===127) return make(cropDrop(351,meta>>2>=2?3:1,3));
  if (id===246) return meta>=5?make(cropDrop(9296,2),cropDrop(287)):make(cropDrop(9296));
  if (id===59||id===104||id===105||id===141||id===142) {
    const seed={59:295,104:361,105:362,141:391,142:392}[id];
    const mature=meta>=7;
    const extra=Array.from({length:3+fortune},()=>Math.floor(Math.random()*15)<=meta).filter(Boolean).length;
    if (id===104||id===105) return extra?make(cropDrop(seed,extra)):make();
    if (!mature) return make(cropDrop(seed));
    if (id===59) return make(cropDrop(296),...(extra?[cropDrop(seed,extra)]:[]));
    const poison=id===142&&Math.random()<.02;
    return make(cropDrop(seed,1+extra),...(poison?[cropDrop(394)]:[]));
  }
  if (id===83) return make(cropDrop(338));
  const mod=modCropItems(id);
  if (mod) {
    const [seed,item]=mod;
    return make(cropDrop(seed,meta>=7?2:1),...(meta>=7&&item?[cropDrop(item)]:[]));
  }
  const fruit=modFruitItem(id);
  if (fruit) return meta>=7?make(cropDrop(fruit)):make();
}

export function harvestRule(cell,stack,entry) {
  const [id,meta]=blockState(cell);
  const {tool,rank}=classifyTool(stack,entry);
  if (!id||indestructible.has(id)) return null;
  const sapling=plantSapling(cell);
  if (sapling) return releaseDrop(sapling.id,sapling.variant);
  const plant=plantHarvest(id,meta,tool,stack);
  if (plant) return plant;
  if (id===144) return {drops:[{key:`creative:397:${Math.min(4,Math.max(0,cell.object?.data?.SkullType|0))}`,count:1}]};
  if (id===49 && (tool!=='pickaxe'||rank<4)) return null;
  if ((rock.has(id)||id>=750&&id<=768||id>=2160&&id<=2180&&!soft.has(id)) &&
      (tool!=='pickaxe'||rank<(oreRanks[id]??1))) return null;
  if (releaseRock.has(id) && tool!=='pickaxe') return null;
  if (isDoor(id)) return {drops:[doorItem(id)]};
  const release=releaseHarvest(id,meta,tool,stack);
  if (release) return release;
  if (id===30 && !['sword','shears'].includes(tool)) return null;
  if ([8,9,10,11,20,51,79,102].includes(id)) return {drops:[]};
  if (id===78 && tool!=='shovel') return {drops:[]};
  const native={1:[4,0],2:[3,0],16:[263,0],21:[351,4],30:[287,0],31:[295,0],
    52:[0,0],56:[264,0],59:[296,0],60:[3,0],62:[61,0],63:[323,0],68:[323,0],
    73:[331,0],74:[331,0],78:[332,0],89:[348,0],93:[356,0],94:[356,0],
    124:[123,0],129:[388,0],141:[391,0],142:[392,0],145:[145,Math.min(2,meta>>2)],153:[406,0]};
  const mapped=native[id]??[id,blockDropDamage(id,meta)];
  const [dropId,damage]=mapped;
  if (!dropId) return {drops:[]};
  const item=dropId>=256&&dropId<512 || [263,264,295,296,323,331,332,348,351,356,388,391,392,406].includes(dropId);
  const key=item?`creative:${dropId}:${damage}`:blockKey(dropId,damage);
  return {drops:[{key,count:1,...(!item&&{cell:key})}]};
}

const releaseDrop=(id,meta=0,count=1)=>{
  const key=blockKey(id,meta);
  return {drops:[{key,cell:key,count}]};
};

function releaseHarvest(id,meta,tool,stack) {
  const type=releaseBlock;
  const enchantment=(id)=>Array.isArray(stack?.nbt?.ench) ?
    stack.nbt.ench.find(entry=>entry?.id===id)?.lvl??0 : 0;
  const silk=enchantment(33)>0;
  switch (id) {
    case type.comparator:
    case type.poweredComparator: return {drops:[{key:'creative:404:0',cell:blockKey(type.comparator,0),count:1}]};
    case type.packedIce:
    case type.stainedGlass:
    case type.stainedPane: return silk ? releaseDrop(id,meta) : {drops:[]};
    case type.quartzOre: {
      if (silk) return releaseDrop(id,0);
      const fortune=enchantment(35);
      const count=fortune>0?Math.max(1,Math.floor(Math.random()*(fortune+2))):1;
      return {drops:[{key:'creative:406:0',count}]};
    }
    case type.quartz: return releaseDrop(id,Math.min(2,meta));
    case type.hay:
    case type.activatorRail:
    case type.acaciaStairs:
    case type.darkOakStairs:
    case type.quartzSlab: return releaseDrop(id);
    case type.log:
    case type.sapling:
    case type.woodSlab: return releaseDrop(id,meta&1);
    case type.doubleWoodSlab: return releaseDrop(type.woodSlab,meta&1,2);
    case type.doubleQuartzSlab: return releaseDrop(type.quartzSlab,0,2);
    case type.dirt: return silk&&meta===2 ? releaseDrop(id,2) : releaseDrop(3);
    case type.leaves:
      if (silk || tool==='shears') return releaseDrop(id,meta&1);
      return Math.random()<.05 ? releaseDrop(type.sapling,meta&1) : {drops:[]};
    case type.tallPlant:
      if (meta&8) return {drops:[]};
      if (meta===2 || meta===3) return tool==='shears' ? releaseDrop(31,meta-1,2) :
        Math.random()<.125 ? {drops:[{key:'creative:295:0',count:1}]} : {drops:[]};
      return releaseDrop(id,meta);
    case type.infestedBrick: return silk ? releaseDrop(98,meta-2) : {drops:[]};
  }
}
const recipe=(id,title,ingredients,output,count=1)=>({id,title,ingredients,output,count});
export const basicRecipes=[
  recipe('planks','4 доски',[{name:'Бревно',count:1,block:17}],'legacy:5:0',4),
  recipe('sticks','4 палки',[{name:'Доски',count:2,block:5}],'creative:280:0',4),
  ...[['pickaxe','Кирка',270,274,3],['axe','Топор',271,275,3],['shovel','Лопата',269,273,1],
    ['sword','Меч',268,272,2]].flatMap(([id,title,wood,stone,count])=>[
      recipe('wood-'+id,title+' из дерева',[{name:'Доски',count,block:5},{name:'Палка',count:id==='sword'?1:2,key:'creative:280:0'}],`creative:${wood}:0`),
      recipe('stone-'+id,title+' из камня',[{name:'Булыжник',count,block:4},{name:'Палка',count:id==='sword'?1:2,key:'creative:280:0'}],`creative:${stone}:0`),
    ]),
];
