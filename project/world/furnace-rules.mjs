import {blockState} from './block-interactions.mjs';
import {releaseBlock} from './vanilla-release.mjs';

export const furnaceCookTicks=200;
export const isFurnace=cell=>[61,62].includes(blockState(cell)[0]);
export const emptyBucket='creative:325:0';
const lavaBucket='creative:327:0';
const clayOutput=`legacy:${releaseBlock.hardenedClay}:0`;
const quartzOutput='creative:406:0';
const recipes=new Map([
  [82,{key:clayOutput,cell:clayOutput,count:1}],
  [releaseBlock.quartzOre,{key:quartzOutput,count:1}],
]);
const woodenBlocks=new Set([5,17,25,47,53,54,58,63,64,68,72,84,85,96,107,125,134,135,136,
  releaseBlock.log,releaseBlock.planks,releaseBlock.trappedChest,releaseBlock.acaciaStairs,releaseBlock.darkOakStairs,
  releaseBlock.doubleWoodSlab,193,194,195,196,197]);
const woodenTools=new Set([268,269,270,271,290]);
const nativeKey=/^(legacy|creative):(\d+):\d+$/u;
const stackId=stack=>Number(nativeKey.exec(stack?.key ?? stack?.cell ?? '')?.[2] ?? stack?.id);

export function furnaceRecipe(stack) {
  return recipes.get(stackId(stack));
}

export function furnaceFuelTicks(stack) {
  if (!stack) return 0;
  const id=stackId(stack);
  if (id===126 || id===releaseBlock.woodSlab) return 150;
  if (id===releaseBlock.coal) return 16000;
  if (woodenBlocks.has(id)) return 300;
  if (!stack.key?.startsWith('creative:') && id>=256) return 0;
  if (woodenTools.has(id)) return 200;
  if (id===6 || id===releaseBlock.sapling || id===280) return 100;
  if (id===263) return 1600;
  if (id===327 && stack.count===1) return 20000;
  if (id===369) return 2400;
  return 0;
}

export function furnaceFuelRemainder(stack) {
  return stack.key===lavaBucket ? {key:emptyBucket,count:1} : null;
}
