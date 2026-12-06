const blockKey = (id,meta) => `legacy:${id}:${meta}`;

// These numbers are unoccupied in the imported block and item registries.
export const releaseBlock = Object.freeze({
  trappedChest:146, lightPlate:147, heavyPlate:148, comparator:149, poweredComparator:150,
  daylight:151, redstone:152, quartzOre:153, hopper:154, quartz:155, quartzStairs:156,
  activatorRail:157, dropper:158, stainedClay:159, acaciaStairs:163, darkOakStairs:164,
  hay:170, carpet:171, hardenedClay:172, coal:173, packedIce:174, tallPlant:175,
  stainedGlass:3300, stainedPane:3301, leaves:3302, log:3303, planks:3304, sapling:3305,
  doubleWoodSlab:3306, woodSlab:3307, redSand:3308, flower:3309, infestedBrick:3310,
  doubleQuartzSlab:3311, quartzSlab:3312, dirt:3313,
});

export const releasedWoodDoors = [
  [193,427,1,'Еловая дверь','Spruce Door',0xad896a],
  [194,428,2,'Берёзовая дверь','Birch Door',0xfff0cc],
  [195,429,3,'Тропическая дверь','Jungle Door',0xd3a68a],
  [196,430,4,'Акациевая дверь','Acacia Door',0xed976b],
  [197,431,5,'Дверь из тёмного дуба','Dark Oak Door',0x886141],
];

export const releaseDyeTint = [
  0xffffff,0xf9801d,0xc74ebd,0x3ab3da,0xfed83d,0x80c71f,0xf38baa,0x474f52,
  0x9d9d97,0x169c9c,0x8932b8,0x3c44aa,0x835432,0x5e7c16,0xb02e26,0x262626,
];
const colors = ['белый','оранжевый','пурпурный','голубой','жёлтый','лаймовый','розовый','серый',
  'светло-серый','бирюзовый','фиолетовый','синий','коричневый','зелёный','красный','чёрный'];
export const releaseWoodTint = [0xe99876,0x997256];
const woodNames = ['Акация','Тёмный дуб'];
const woodNamesEnglish = ['Acacia','Dark Oak'];
const releaseFlowerNames = [
  ['Мак','Poppy'],
  ['Орхидея','Blue Orchid'],['Лук-батун','Allium'],['Хаустония','Azure Bluet'],
  ['Красный тюльпан','Red Tulip'],['Оранжевый тюльпан','Orange Tulip'],['Белый тюльпан','White Tulip'],
  ['Розовый тюльпан','Pink Tulip'],['Ромашка','Oxeye Daisy'],
];
const tallPlantNames = [
  ['Подсолнечник','Sunflower'],['Сирень','Lilac'],['Высокая трава','Double Tallgrass'],
  ['Большой папоротник','Large Fern'],['Розовый куст','Rose Bush'],['Пион','Peony'],
];

const block = (id, name, english, category='build', meta=0) => ({
  key:blockKey(id,meta),id,meta,name,english,mod:'Minecraft',category,technical:false,placeable:true,
});
const item = (id,name,english,category,cell,tile,tint) => ({
  key:`creative:${id}:0`,id,damage:0,name,english,mod:'Minecraft',category,
  kind:cell?'block-item':'flat-item',...(cell&&{blockKey:cell}),...(tile!==undefined&&{icon:{tile,tint}}),
  technical:false,placeable:true,
});
const type = releaseBlock;
export const vanillaReleaseBlocks = [
  block(type.trappedChest,'Сундук-ловушка','Trapped Chest','redstone'),
  block(type.lightPlate,'Лёгкая весовая пластина','Light Weighted Pressure Plate','redstone'),
  block(type.heavyPlate,'Тяжёлая весовая пластина','Heavy Weighted Pressure Plate','redstone'),
  block(type.daylight,'Датчик дневного света','Daylight Detector','redstone'),
  block(type.redstone,'Редстоуновый блок','Block of Redstone','redstone'),
  block(type.quartzOre,'Незерская кварцевая руда','Nether Quartz Ore','nature'),
  block(type.hopper,'Загрузочная воронка','Hopper','redstone'),
  block(type.quartz,'Кварцевый блок','Block of Quartz'),
  block(type.quartz,'Резной кварцевый блок','Chiseled Quartz Block','build',1),
  block(type.quartz,'Кварцевая колонна','Quartz Pillar','build',2),
  block(type.quartzSlab,'Кварцевая плита','Quartz Slab'),
  block(type.quartzStairs,'Кварцевые ступени','Quartz Stairs'),
  block(type.activatorRail,'Активирующие рельсы','Activator Rail','redstone'),
  block(type.dropper,'Выбрасыватель','Dropper','redstone'),
  block(type.hay,'Сноп сена','Hay Bale'),
  block(type.hardenedClay,'Терракота','Hardened Clay'),
  block(type.coal,'Угольный блок','Block of Coal'),
  block(type.packedIce,'Плотный лёд','Packed Ice','nature'),
  block(type.acaciaStairs,'Акациевые ступени','Acacia Stairs'),
  block(type.darkOakStairs,'Ступени из тёмного дуба','Dark Oak Stairs'),
  block(type.redSand,'Красный песок','Red Sand','nature'),
  block(type.dirt,'Подзол','Podzol','nature',2),
  ...['Замшелый','Потрескавшийся','Резной'].map((name,i)=>
    block(type.infestedBrick,name+' каменный кирпич с монстрами','Infested Stone Brick','build',i+3)),
  ...colors.flatMap((color,meta)=>[
    block(type.stainedClay,'Терракота · '+color,'Stained Hardened Clay','build',meta),
    block(type.carpet,'Ковёр · '+color,'Carpet','decor',meta),
    block(type.stainedGlass,'Стекло · '+color,'Stained Glass','build',meta),
    block(type.stainedPane,'Стеклянная панель · '+color,'Stained Glass Pane','decor',meta),
  ]),
  ...woodNames.flatMap((name,meta)=>[
    block(type.leaves,'Листва · '+name,woodNamesEnglish[meta]+' Leaves','nature',meta),
    block(type.log,'Бревно · '+name,woodNamesEnglish[meta]+' Log','build',meta),
    block(type.planks,'Доски · '+name,woodNamesEnglish[meta]+' Planks','build',meta),
    block(type.sapling,'Саженец · '+name,woodNamesEnglish[meta]+' Sapling','nature',meta),
    block(type.woodSlab,'Плита · '+name,woodNamesEnglish[meta]+' Slab','build',meta),
  ]),
  ...releaseFlowerNames.map(([name,english],meta)=>block(type.flower,name,english,'nature',meta)),
  ...tallPlantNames.map(([name,english],meta)=>block(type.tallPlant,name,english,'nature',meta)),
];

export const vanillaReleaseItems = [
  item(404,'Компаратор','Redstone Comparator','redstone',blockKey(type.comparator,0)),
  item(406,'Незер-кварц','Nether Quartz','items',undefined,23,0xffeee0),
  ...releasedWoodDoors.map(([id,itemId,,name,english])=>item(itemId,name,english,'decor',blockKey(id,0))),
];
const itemIcons=new Map(vanillaReleaseItems.filter(item=>item.icon).map(item=>[item.key,item.icon]));
export const releaseItemIcon=key=>itemIcons.get(key);

export function releaseSlabMerge(id,meta,heldId,heldMeta,face) {
  const wood=id===type.woodSlab;
  if ((!wood && id!==type.quartzSlab) || id!==heldId || (meta&1)!==(heldMeta&1)) return null;
  if (face!==undefined && face!==(meta&8?0:1)) return null;
  return blockKey(wood?type.doubleWoodSlab:type.doubleQuartzSlab,meta&1);
}

export const vanillaReleaseStateKeys = [
  ...vanillaReleaseBlocks.map(({key})=>key),
  ...[type.trappedChest,type.lightPlate,type.heavyPlate,type.comparator,type.poweredComparator,type.daylight,type.hopper,
    type.quartz,type.quartzStairs,type.activatorRail,type.dropper,type.hay,type.log,type.leaves,type.sapling,
    type.tallPlant,type.doubleWoodSlab,type.woodSlab,type.acaciaStairs,type.darkOakStairs,type.doubleQuartzSlab,type.quartzSlab]
    .flatMap(id=>Array.from({length:16},(_,meta)=>blockKey(id,meta))),
  blockKey(type.dirt,1),
];

const aliasFamilies = new Map([
  [95,type.stainedGlass],[160,type.stainedPane],[161,type.leaves],[162,type.log],
]);
const aliasVariants = new Map([
  ['5:4',[type.planks,0]],['5:5',[type.planks,1]],['6:4',[type.sapling,0]],['6:5',[type.sapling,1]],
  ['125:4',[type.doubleWoodSlab,0]],['125:5',[type.doubleWoodSlab,1]],
  ['126:4',[type.woodSlab,0]],['126:5',[type.woodSlab,1]],['12:1',[type.redSand,0]],
  ['43:7',[type.doubleQuartzSlab,0]],['44:7',[type.quartzSlab,0]],['3:1',[type.dirt,1]],['3:2',[type.dirt,2]],
  ...releaseFlowerNames.map((_,meta)=>[`38:${meta}`,[type.flower,meta]]),
  ...[3,4,5].map(meta=>[`97:${meta}`,[type.infestedBrick,meta]]),
]);

const aliasWildcards={ [type.planks]:5, [type.sapling]:6, [type.woodSlab]:126, [type.doubleWoodSlab]:125 };
export function legacyEquivalentWildcard(key) {
  const [,id]=key?.split(':')??[];
  return aliasWildcards[id] ? blockKey(aliasWildcards[id],'*') : undefined;
}

export function releaseRecipeKey([id,damage]) {
  const variant=aliasVariants.get(`${id}:${damage}`);
  if (variant) return blockKey(...variant);
  const target=aliasFamilies.get(id) ?? id;
  const family=target!==id || id<256 ? 'legacy' : 'creative';
  return `${family}:${target}:${damage===-1?'*':damage}`;
}
