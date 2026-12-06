import {blockKey,blockState} from './block-interactions.mjs';
import {harvestCrops} from './plant-life.mjs';

// IDs paired by the captured modpack crop and item registries.
// Entries carry the source seed and produce item IDs for survival harvest drops.
const pamCrops=new Map([
  [3800,[15977,15976]],[3802,[15982,15981]],[3804,[15987,15986]],[3806,[15991,15990]],
  [3808,[15995,15994]],[3810,[15999,15998]],[3812,[16003,16002]],[3816,[16011,16010]],
  [3818,[16015,16014]],[3820,[16019,16018]],[3822,[16023,16022]],[3824,[16027,16026]],
  [3826,[16031,16030]],[3828,[16035,16034]],[3830,[16039,16038]],[3832,[16044,16043]],
  [3834,[16049,16048]],[3836,[16007,0]],[3837,[16054,16053]],[3900,[15858,15857]],
  [3907,[15883,15882]],[3925,[15898,15897]],[3928,[15908,15907]],[3931,[15918,15917]],
  [3934,[15928,15927]],[3937,[15938,15937]],[3940,[15948,15947]],[4020,[15457,15456]],
  [4022,[15483,15482]],[4024,[15508,15507]],[4026,[15533,15532]],[4028,[15558,15557]],
  [4034,[15584,15582]],[4069,[15608,15607]],[4072,[15633,15632]],[4074,[15658,15657]],
  [4076,[15683,15682]],[4078,[15708,15707]],[4080,[15733,15732]],[4082,[15758,15757]],
  [4087,[15808,15807]],
  ...Array.from({length:16},(_,index)=>[4001+index,[14257+index,0]]),
]);

const pamFruit=new Map([
  [3904,15882],[3944,15956],[3947,15957],[3950,15958],[3953,15959],[3956,15960],[3959,15961],
  [3962,15962],[3965,15964],[3968,15965],[3971,15966],[3974,15967],[3977,15968],[3980,15969],
  [3983,15970],[3986,15971],[3989,15972],[3992,15974],[3995,15975],[4031,260],[4084,15782],[4090,15832],
]);

export const modCropItems=id=>pamCrops.get(id);
export const modFruitItem=id=>pamFruit.get(id);

// These items implement Forge IPlantable in the original client.
const farmCrops=new Map([
  [295,59], [361,104], [362,105], [391,141], [392,142], [9296,246],
  ...[...pamCrops].filter(([id])=>harvestCrops.has(id)).flatMap(([id,[seed,produce]])=>
    produce && [3806,3822,3824,3826,3830,3832,4024,4074,4076,4078].includes(id)?[[seed,id],[produce,id]]:[[seed,id]]),
]);

export function seedPlant(stack) {
  const match=/^creative:(\d+):0$/.exec(typeof stack==='string'?stack:stack?.key);
  if (!match) return;
  const id=Number(match[1]);
  if (id===372) return {cell:blockKey(115,0),soil:88};
  const crop=farmCrops.get(id);
  if (crop) return {cell:blockKey(crop,0),soil:60};
}

export function seedSoil(plant,cell) {
  return blockState(cell)[0]===plant.soil && !cell.parts?.length && !cell.voxels &&
    (!cell.fluid || plant.soil===60 && cell.fluid==='water');
}

// RedPower begins at the clicked square and spirals north, west, south, east.
export function* seedSpiral(x,z) {
  const sides=[[0,-1],[-1,0],[0,1],[1,0]];
  let distance=1, index=0;
  yield [x,z];
  while (index<24) {
    const side=(distance&1)?0:2;
    for (const [stepX,stepZ] of sides.slice(side,side+2)) {
      for (let walked=0;walked<distance && index<24;walked++,index++) {
        x+=stepX;
        z+=stepZ;
        yield [x,z];
      }
    }
    distance++;
  }
}
