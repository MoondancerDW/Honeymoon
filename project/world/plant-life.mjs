import {blockState} from './block-interactions.mjs';
import {releaseBlock} from './vanilla-release.mjs';

// Crop and fruit IDs from the captured Pam's HarvestCraft and Weee! Flowers registry.
export const harvestCrops=new Set([
  3800,3802,3804,3806,3808,3810,3812,3816,3818,3820,3822,3824,3826,3828,3830,3832,3834,3836,3837,
  3900,3907,3925,3928,3931,3934,3937,3940,4020,4022,4024,4026,4028,4034,4069,4072,4074,4076,4078,4080,4082,4087,
  ...Array.from({length:16},(_,index)=>4001+index),
]);
export const orchardSaplings=new Set([
  3905,3945,3948,3951,3954,3957,3960,3963,3966,3969,3972,3975,3978,3981,3984,3987,3990,3993,3996,
  4032,4085,4091,
]);
export const orchardFruit=new Set([...orchardSaplings].map(id=>id-1));

export const stemFruit={104:86,105:103};
export const treeSoil=new Set([2,3,releaseBlock.dirt]);
export const leafIds=new Set([18,releaseBlock.leaves,2164,2177,243]);
export const logIds=new Set([17,releaseBlock.log,2163,2176,3968]);
const vanillaSpecies=['oak','spruce','birch','jungle','acacia','darkOak'];
const twilightSpecies=['twilightOak','canopy','mangrove','darkwood','robust','timewood','transform','miner','sort','rainbow'];
const ponySpecies=['apple','fluttershy','zapApple','cherry'];

export function plantSapling(cell,metadata) {
  const [id,meta]=typeof cell==='number' ? [cell,metadata] : blockState(cell);
  const flag=id===2175 ? 16 : 8;
  const variant=meta&(flag-1);
  const species=id===6 ? vanillaSpecies[variant] : id===releaseBlock.sapling ? vanillaSpecies[variant+4] :
    id===2175 ? twilightSpecies[variant] : id===3227 ? ponySpecies[variant-2] :
      orchardSaplings.has(id) && variant===0 ? 'orchard' : undefined;
  if (!species) return;
  return {id,variant,species,ready:Boolean(meta&flag),next:meta|flag};
}

export function sameSapling(a,b) {
  return a && b && a.species===b.species && (a.species!=='orchard' || a.id===b.id);
}

export function growthLimit(id) {
  if ([59,104,105,141,142].includes(id) || harvestCrops.has(id) || orchardFruit.has(id)) return 7;
  if (id===115) return 3;
  if (id===246) return 5;
  return undefined;
}

export const standardCropOnFarmland=id=>[59,104,105,141,142,246].includes(id)||harvestCrops.has(id);
