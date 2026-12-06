import {hasHatchRung, westCellarLadder} from './west-cellar.mjs';

import {connectedTubeMesh, pipeCore, tubeCore} from './redpower-tubes.mjs';
import {redPowerBoardFace, redPowerBoardShape, wirePanels, wireSelection} from './redpower-wires.mjs';
import {lampBounds,shapedLampCollision} from './redpower-lamps.mjs';
import {fenceCubes, paneOpaqueBlocks} from './block-geometry-properties.mjs';
import {isSolidFullVoxels, voxelCollisionBoxes, voxelKey, voxelSelectionBoxes} from './voxel-chisel.mjs';
import {layeredCoverVolume, layeredSelection, layeredCollision} from './layered-covers.mjs';
import {chestCollision, chestShape} from './chest-models.mjs';
import {campfireMesh} from './campfire-model.mjs';
import {railShape} from './rail-models.mjs';
import {creativeBlock} from './creative-blocks.mjs';
import {carpentryModel} from './carpentry-model.mjs';
import {flowerPot,pottedPlantKey,releasedPlantInPot} from './decorative-blocks.mjs';
import {harvestCrops,orchardFruit,plantSapling} from './plant-life.mjs';
import {isChiselStair} from './placement-heading.mjs';
import {isCandle,isTwilightCritter} from './placement-lighting.mjs';
import {mailboxKey} from './mailbox.mjs';
import {doorIds,doorTint,isDoor} from './doors.mjs';
import {releaseBlock,releaseDyeTint,releaseWoodTint} from './vanilla-release.mjs';

export const ATLAS_GRID = 64;
export const TILE_SIZE = 16;
export const MAX_ATLAS_TILES = ATLAS_GRID * 128;
export const FACES = Object.freeze([
  [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1],
]);

export const tiles = Object.freeze({
  terrain: 0, redPowerWorld: 256, redPowerMachine: 512, redPowerLighting: 768,
  cloud: 1024, flowers: 1280, cotton: 1536, redPowerWire: 1792,
  redPowerControl: 2048, redPowerLogic: 2304, armchair: 2560,
  bookcase: 2816, furniture: 3072, water: 3200, lava: 3201,
  unknown: 3203, white: 3204, sign: 3205,
});

const AIR = Object.freeze([]);
const CUBE = [0, 0, 0, 1, 1, 1];
const DEFAULT = { mode: 'opaque', solid: true, emissive: false };
const solidTile = new Map();
const keyOf = cell => typeof cell === 'string' ? cell : cell?.key ?? 'air';
const legacyKey = /^legacy:(\d+):(\d+)$/;
const coverKey = /^cover:(\d+):(\d+):/;
const parsedKeys = new Map();
function unpack(cell) {
  const source = keyOf(cell);
  // A composition hash does not affect the numeric block state.
  const key = source.startsWith('cover:') ? source.slice(0, source.lastIndexOf(':') + 1) : source;
  if (!parsedKeys.has(key)) {
    const match = legacyKey.exec(key) ?? coverKey.exec(key);
    parsedKeys.set(key, match ? [Number(match[1]), Number(match[2])] : [0, 0]);
  }
  return parsedKeys.get(key);
}

function box(bounds, faceTiles, options = DEFAULT) {
  const [x0, y0, z0, x1, y1, z1] = bounds;
  const faces = typeof faceTiles === 'number' ? Array(6).fill(faceTiles) : faceTiles;
  return { x0, y0, z0, x1, y1, z1, faces, ...DEFAULT, ...options };
}

function uniform(tile, options) {
  if (options) return [box(CUBE, tile, options)];
  if (!solidTile.has(tile)) solidTile.set(tile, [box(CUBE, tile)]);
  return solidTile.get(tile);
}

function topSides(side, top, bottom = top) {
  return [side, side, bottom, top, side, side];
}

const planks = [4, 198, 214, 199];
const wool = [64, 210, 194, 178, 162, 146, 130, 114, 225, 209, 193, 177, 161, 145, 129, 113];
const stoneSlab = [topSides(5, 6), topSides(192, 176, 208), 4, 16, 7, 54, 224];
const stoneBrick = [54, 100, 101, 213];
const cobble = 16;
const WARM_GRASS = 0x79c05a;
const WARM_LEAVES = 0x59ae30;
const GLASS = { mode: 'cutout' };
const GROUND_DECOR = { solid: false };
const LIGHT = { emissive: true };
const STAIRS = { 53: 4, 67: 16, 108: 7, 109: 54, 114: 224, 128: stoneSlab[1],
  134: 198, 135: 214, 136: 199, 3247: tiles.cloud + 36, [releaseBlock.quartzStairs]:22,
  [releaseBlock.acaciaStairs]:214,[releaseBlock.darkOakStairs]:198 };
const isCottonStair = id => id >= 4035 && id <= 4050;
const stairTiles = (id,meta=0) => isCottonStair(id) ? wool[id - 4035] : STAIRS[id] ??
  (isChiselStair(id) ? creativeBlock(id,meta&8)?.[0] : undefined);
const TERRAIN = {
  1: 1, 3: 2, 4: 16, 7: 17, 12: 18, 13: 19, 14: 32, 15: 33, 16: 34,
  19: 48, 21: 160, 22: 144, 41: 23, 42: 22, 45: 7, 48: 36, 49: 37,
  56: 50, 57: 24, 73: 51, 74: 51, 80: 66, 82: 72, 87: 103,
  110: topSides(77, 78, 2), 112: 224, 121: 175, 129: 171,
  133: 25, 3217: 1, 3230: tiles.cloud + 17, 3903: 3792,
};
const plants = { 6: 15, 30: 11, 31: 39, 32: 55, 37: 13, 38: 12, 39: 29, 40: 28,
  59: 88, 83: 73, 104: 111, 105: 111, 115: 226, 141: 200, 142: 200 };
const fruitTiles = {3989: 3267, 4031: 3286, 3983: 3289, 3977: 3292, 4084: 3295, 3965: 3735, 3986: 3738,
  4090:3840, 3950:3843, 3944:3846, 3959:3849, 3995:3852, 3980:3855, 3962:3858};
const cropStorageTiles = {3823:3604, 3827:3605, 3829:3606, 3835:3607, 3838:3608, 3941:3609,
  3961:3610, 3976:3611, 4023:3612, 4025:3613, 4033:3614, 4073:3615, 4077:3616, 3803:3732, 3982:3733,
  3998:3793, 4027:3861, 4075:3862, 3985:3863, 4081:3864, 4092:3865, 3973:3866, 3970:3867};
const wildCropTiles = {3902:3633, 3927:3634, 3930:3635, 3933:3636, 3942:3637, 4030:3638, 4068:3639, 4089:3640,
  3936:3734, 3814:3868, 3908:3869, 4071:3870};
const saplingTiles = {3954:3871, 3975:3872};
const fireflyJarCollision = box([3 / 16, 0, 3 / 16, 13 / 16, 1, 13 / 16], 3742);
const campfireCollision = box([0, 0, 0, 1, 0.25, 1], 3812);

function cross(tile, height = 1, tint, inset = 0.1) {
  return [box([inset, 0, inset, 1 - inset, height, 1 - inset], tile, {
    kind: 'cross', mode: 'cutout', solid: false, tint, uv: 'box',
  })];
}

const candleMount = [null, [-1, 0], [1, 0], [0, -1], [0, 1]];

function candleSprite(id, meta) {
  // The original HarvestCraft CandleDeco uses the vanilla torch renderer.
  return torch(3270 + id - 3909,meta & 7,true);
}

function candleSelection(id, meta) {
  const mount = candleMount[meta & 7];
  const bounds = mount ? rotateBounds([0, .2, .35, .3, .8, .65], [0, 0, 2, 3, 1][meta & 7])
    : [.4, 0, .4, .6, .6, .6];
  return [box(bounds, 3270 + id - 3909, GROUND_DECOR)];
}

function faceMaterial(faceTiles, face, tile) {
  const faces = typeof faceTiles === 'number' ? Array(6).fill(faceTiles) : [...faceTiles];
  faces[face] = tile;
  return faces;
}

function rotateBounds(bounds, quarterTurns) {
  const [x0, y0, z0, x1, y1, z1] = bounds;
  switch (quarterTurns & 3) {
    case 1: return [z0, y0, 1 - x1, z1, y1, 1 - x0];
    case 2: return [1 - x1, y0, 1 - z1, 1 - x0, y1, 1 - z0];
    case 3: return [1 - z1, y0, x0, 1 - z0, y1, x1];
    default: return bounds;
  }
}

function rotateFaces(faceTiles, quarterTurns) {
  if (typeof faceTiles === 'number') return faceTiles;
  const result = [...faceTiles];
  const perimeter = [0, 5, 1, 4];
  for (let i = 0; i < 4; i++) result[perimeter[(i + quarterTurns) & 3]] = faceTiles[perimeter[i]];
  return result;
}

export const BED_SURFACE_HEIGHT = 9 / 16;

function bed(meta) {
  const head = Boolean(meta & 8);
  const direction = meta & 3;
  const turns = (2 - direction) & 3;
  const faces = head ? [151, 151, 4, 135, 152, -1] : [150, 150, 4, 134, -1, 149];
  return [box([0, 3 / 16, 0, 1, BED_SURFACE_HEIGHT, 1], rotateFaces(faces, turns),
    { bedFacing: direction, mirrorFaces: rotateFaces([true, false, false, false, false, false], turns) })];
}

export function bedMesh(cell) {
  return unpack(cell)[0] === 26 ? shapeFor(cell) : null;
}

function turnedBox(bounds, faceTiles, quarterTurns, options) {
  return box(rotateBounds(bounds, quarterTurns), rotateFaces(faceTiles, quarterTurns), options);
}

const mailboxFinish = {post:4, wall:4, cap:199, edge:2868, fitting:341, dark:116};
const mailboxPieces = [
  [[13,0,13,19,2,19],mailboxFinish.edge],
  [[14,2,14,18,18,18],mailboxFinish.post],
  [[12,18,12,20,20,20],mailboxFinish.edge],

  [[6,20,8,26,22,24],mailboxFinish.edge],
  [[6,22,8,8,30,24],mailboxFinish.wall],
  [[24,22,8,26,30,24],mailboxFinish.wall],
  [[8,22,8,24,30,10],faceMaterial(mailboxFinish.wall,5,mailboxFinish.dark)],

  // Four boards surround a real opening on the front (+Z).
  [[8,22,22,24,24,24],mailboxFinish.wall],
  [[8,27,22,24,30,24],mailboxFinish.wall],
  [[8,24,22,10,27,24],mailboxFinish.wall],
  [[22,24,22,24,27,24],mailboxFinish.wall],
  [[13,22.25,24,19,23.5,24.5],mailboxFinish.fitting,{uv:'box',solid:false}],

  [[4,30,6,28,31,26],mailboxFinish.edge],
  [[4,31,6,28,32,26],mailboxFinish.cap],
];
const mailboxShapes = Array.from({length:4},(_,turns)=>mailboxPieces.map(([bounds,tile,options])=>
  turnedBox(bounds.map(point=>point/32),tile,turns,options)));

function wallPlate(meta, width, y0, y1, depth, tile, options = GROUND_DECOR) {
  const turn = { 2: 0, 3: 2, 4: 1, 5: 3 }[meta] ?? 0;
  const halfGap = (1 - width) / 2;
  return turnedBox([halfGap, y0, 1 - depth, 1 - halfGap, y1, 1], tile, turn, options);
}

function torch(tile, meta, emissive) {
  const mount = [[0,0], [-1,0], [1,0], [0,-1], [0,1]][meta] ?? [0,0];
  const [x,z] = mount;
  const bottom = x || z ? .2 : 0;
  const bounds = [.4375 + Math.min(0, x * .5), bottom, .4375 + Math.min(0, z * .5),
    .5625 + Math.max(0, x * .25), bottom + .625, .5625 + Math.max(0, z * .25)];
  return [box(bounds, tile, {mode:'cutout', solid:false, emissive, uv:'box', torchMount:mount})];
}

function log(meta) {
  return creativeBlock(17,meta & 15)[0];
}

function sandstone(meta) {
  return (creativeBlock(24,meta) ?? creativeBlock(24,0))[0];
}

function stairs(id, meta, neighbors) {
  const inverted = Boolean(meta & 4);
  const faceTiles = stairTiles(id,meta);
  const options = id >= 2824 && id <= 2831 ? {mode:'blend'} :
    id===releaseBlock.acaciaStairs || id===releaseBlock.darkOakStairs
      ? {tint:releaseWoodTint[Number(id===releaseBlock.darkOakStairs)]} : DEFAULT;
  const orientation = meta & 3;
  const direction = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]][orientation];
  const back = direction.map(value => -value);
  const frontNeighbor = neighbors?.(...direction);
  const backNeighbor = neighbors?.(...back);
  const qualifies = other => {
    const [neighborId, neighborMeta] = unpack(other);
    return stairTiles(neighborId) !== undefined && (neighborMeta & 4) === (meta & 4)
      && Boolean(neighborMeta & 2) !== Boolean(orientation & 2);
  };
  const highY = inverted ? 0 : 0.5;
  const baseY = inverted ? 0.5 : 0;
  const result = [box([0, baseY, 0, 1, baseY + 0.5, 1], faceTiles, options)];
  const cornerFacing = (neighbor, sign) => {
    if (!qualifies(neighbor)) return null;
    const facing = unpack(neighbor)[1] & 3;
    const side = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]][facing];
    const [sideId, sideMeta] = unpack(neighbors?.(...side.map(value => value * sign)));
    return stairTiles(sideId) !== undefined && (sideMeta&7)===(meta&7) ? null : facing;
  };
  const outer = cornerFacing(frontNeighbor, -1);
  const inner = outer === null ? cornerFacing(backNeighbor, 1) : null;
  const halfBounds = [[.5, 0, 1, 1], [0, 0, .5, 1], [0, .5, 1, 1], [0, 0, 1, .5]];
  const step = (first, second) => {
    const [a, b, c, d] = halfBounds[first];
    if (second === null) return box([a, highY, b, c, highY + .5, d], faceTiles, options);
    const [x0, z0, x1, z1] = halfBounds[second];
    return box([Math.max(a, x0), highY, Math.max(b, z0), Math.min(c, x1), highY + .5, Math.min(d, z1)], faceTiles, options);
  };
  result.push(step(orientation, outer));
  if (inner !== null) result.push(step(orientation ^ 1, inner));
  return result;
}

function door(id, meta, neighbors) {
  const upper = Boolean(meta & 8);
  const peer = unpack(neighbors?.(0, upper ? -1 : 1, 0));
  const paired = peer[0] === id && peer[1] < 16 && Boolean(peer[1] & 8) !== upper;
  const lowerMeta = upper && paired ? peer[1] : meta;
  const upperMeta = upper ? meta : paired ? peer[1] : 0;
  const closed = lowerMeta & 3;
  const open = Boolean(lowerMeta & 4);
  const hinge = Boolean(upperMeta & 1);
  const edge = open ? (closed + (hinge ? 3 : 1)) & 3 : closed;
  const tile = id === 71 ? 98 : 97;
  const mirrorFaces = [false, false, false, false, false, false];
  const mirrored = open ? [4, 1, 5, 0][closed] : [1, 5, 0, 4][closed];
  mirrorFaces[mirrored] = true;
  if (!open && hinge) {
    for (const face of [0, 1, 4, 5]) mirrorFaces[face] = !mirrorFaces[face];
  }
  const faces = [tile, tile, tile, tile, tile, tile];
  if (upper) for (const face of [0, 1, 4, 5]) faces[face] -= 16;
  return [box(rotateBounds([0, 0, 0, 0.1875, 1, 1], -edge), faces, {mode:'cutout',mirrorFaces,tint:doorTint(id)})];
}

const horizontalFaces = [0, 1, 4, 5];
const isPane = id => id === 101 || id === 102 || id === 2802 || id === 2803 || id===releaseBlock.stainedPane;
const isFence = id => id === 85 || id === 113;
const fenceTile = id => id === 113 ? 224 : 4;
const wallTile = meta => meta === 1 ? 36 : 16;
const glassPane = id => id===102 || id===releaseBlock.stainedPane;
const paneFace = id => glassPane(id) ? 49 : 85;
const paneEdge = id => glassPane(id) ? 148 : 85;
const fullCarving = cell => isSolidFullVoxels(cell?.voxels);

function barrierLinks(id, neighbors) {
  const pane = isPane(id);
  return horizontalFaces.map(face => {
    const cell = neighbors?.(...FACES[face]);
    const [other] = unpack(cell);
    return other === id || fullCarving(cell) || (pane
      ? other === 20 || other===releaseBlock.stainedGlass || glassPane(id) && glassPane(other) || paneOpaqueBlocks.has(other)
      : other === 107 || fenceCubes.has(other));
  });
}

function barrierBounds([west, east, north, south], low, high, height) {
  return [west ? 0 : low, 0, north ? 0 : low, east ? 1 : high, height, south ? 1 : high];
}

function fence(id, neighbors) {
  const links = barrierLinks(id, neighbors);
  const tile = fenceTile(id);
  const result = [box([.375, 0, .375, .625, 1, .625], tile)];
  const [west, east, north, south] = links;
  for (const [y0, y1] of [[.375, .5625], [.75, .9375]]) {
    if (west || east) result.push(box([west ? 0 : .375, y0, .4375, east ? 1 : .625, y1, .5625], tile));
    if (north || south) result.push(box([.4375, y0, north ? 0 : .375, .5625, y1, south ? 1 : .625], tile));
  }
  return result;
}

function straightWall([west, east, north, south]) {
  return west && east && !north && !south || north && south && !west && !east;
}

function wall(meta, neighbors) {
  const links = barrierLinks(139, neighbors);
  const tile = wallTile(meta);
  if (straightWall(links) && keyOf(neighbors?.(0, 1, 0)) === 'air') {
    return [box(barrierBounds(links, .3125, .6875, .8125), tile)];
  }
  const result = [box([.25, 0, .25, .75, 1, .75], tile)];
  const bounds = [[0, 0, .3125, .25, .8125, .6875], [.75, 0, .3125, 1, .8125, .6875],
    [.3125, 0, 0, .6875, .8125, .25], [.3125, 0, .75, .6875, .8125, 1]];
  for (const [index, linked] of links.entries()) {
    if (linked) result.push(box(bounds[index], tile));
  }
  return result;
}

function paneLinks(id, neighbors) {
  const links = barrierLinks(id, neighbors);
  return links.some(Boolean) ? links : [true, true, true, true];
}

function paneArms(links) {
  const [west, east, north, south] = links;
  return [[west ? 0 : .5, east ? 1 : .5], [north ? 0 : .5, south ? 1 : .5]];
}

function paneBounds(along, begin, end, low = .4375, high = .5625, y0 = 0, y1 = 1) {
  return along === 0 ? [begin, y0, low, end, y1, high] : [low, y0, begin, high, y1, end];
}

function pane(id, neighbors, meta = 0) {
  const captured = id === 2802 || id === 2803 ? creativeBlock(id, meta)?.[0] : null;
  const body = captured?.[4] ?? paneFace(id), edge = captured?.[3] ?? paneEdge(id);
  const arms = paneArms(paneLinks(id, neighbors));
  const result = [];
  const options = {mode:'pane',solid:false,...(id===releaseBlock.stainedPane&&{tint:releaseDyeTint[meta]})};
  for (const [axis, [begin, end]] of arms.entries()) {
    if (begin === end) continue;
    const faces = axis === 0 ? [-1, -1, -1, -1, body, body] : [body, body, -1, -1, -1, -1];
    result.push(box(paneBounds(axis, begin, end, .5, .5), faces, {...options, paneBody: true}));
    if ((begin || end < 1) && arms[1 - axis][0] === arms[1 - axis][1]) {
      const endFaces = axis === 0 ? [edge, edge, -1, -1, -1, -1] : [-1, -1, -1, -1, edge, edge];
      result.push(box(paneBounds(axis, .5, .5), endFaces, options));
    }
    for (const y of [0, 1]) {
      const dy = y ? 1 : -1;
      const neighbor = neighbors?.(0, dy, 0);
      const [aboveOrBelow] = unpack(neighbor);
      const stripFaces = [-1, -1, edge, edge, -1, -1];
      const stripOptions = axis === 0 ? {...options, paneCrosswiseUV: true} : options;
      const height = axis === 0 ? y + dy * .01 : y;
      if (aboveOrBelow !== id && !paneOpaqueBlocks.has(aboveOrBelow) && !fullCarving(neighbor)) {
        result.push(box(paneBounds(axis, begin, end, .4375, .5625, height, height), stripFaces, stripOptions));
        continue;
      }
      for (const [sign, from, to] of [[-1, begin, .5], [1, .5, end]]) {
        const [dx, dz] = axis === 0 ? [sign, 0] : [0, sign];
        if (from < to && keyOf(neighbors?.(dx, dy, dz)) === 'air') {
          result.push(box(paneBounds(axis, from, to, .4375, .5625, height, height), stripFaces, stripOptions));
        }
      }
    }
  }
  return result;
}

function fenceGate(meta, neighbors) {
  const facing = meta & 3;
  const [dx, dz] = facing & 1 ? [0, 1] : [1, 0];
  const inWall = unpack(neighbors?.(dx, 0, dz))[0] === 139 && unpack(neighbors?.(-dx, 0, -dz))[0] === 139;
  const sink = inWall ? .1875 : 0;
  const parts = [[0, .3125, .4375, .125, 1, .5625], [.875, .3125, .4375, 1, 1, .5625]];
  if (meta & 4) {
    for (const x of [0, .875]) {
      parts.push([x, .375, .5625, x + .125, .5625, .8125], [x, .75, .5625, x + .125, .9375, .8125],
        [x, .375, .8125, x + .125, .9375, .9375]);
    }
  } else {
    parts.push([.375, .375, .4375, .625, .9375, .5625]);
    for (const x of [.125, .625]) {
      parts.push([x, .375, .4375, x + .25, .5625, .5625], [x, .75, .4375, x + .25, .9375, .5625]);
    }
  }
  return parts.map(([x0, y0, z0, x1, y1, z1]) => turnedBox(
    [x0, y0 - sink, z0, x1, y1 - sink, z1], 4, -facing, GROUND_DECOR));
}

function vine(meta) {
  const result = [];
  for (const [bit, face] of [[1, 2], [2, 5], [4, 3], [8, 4]]) {
    if (meta & bit) result.push(wallPlate(face, 1, 0, 1, 0.0078125, 143, {
      mode: 'cutout', solid: false, tint: WARM_LEAVES,
    }));
  }
  return result.length ? result : [box([0, 0.9921875, 0, 1, 1, 1], 143, {
    mode: 'cutout', solid: false, tint: WARM_LEAVES,
  })];
}

const covers = [
  16, 1, 4, sandstone(0), 36, 7, 37, 49, 2, 72, topSides(35, 4), 103, log(0), log(1), log(2), 104,
  stoneSlab[0], 22, 23, 24, 144, 66, topSides(118, 102), 54, 100, 101, 224, 213, 198, 214, 199, sandstone(1),
  ...wool,
  ...[16, 17, 18, 19, 20].map(index => tiles.redPowerWorld + index),
  topSides(tiles.redPowerWorld + 50, tiles.redPowerWorld + 51),
  ...[80, 81, 82, 21, 22].map(index => tiles.redPowerWorld + index),
];
covers[64] = sandstone(2);
covers[65] = log(3);
for (const index of [66, 67, 68]) covers[index] = tiles.redPowerWorld + index + 17;

const plateAxes = [1, 1, 2, 2, 0, 0];
const cornerSides = [
  [0, 0, 0], [0, 0, 1], [1, 0, 0], [1, 0, 1],
  [0, 1, 0], [0, 1, 1], [1, 1, 0], [1, 1, 1],
];
const edgeSides = [
  [-1, 0, 0], [-1, 0, 1], [0, 0, -1], [1, 0, -1],
  [0, -1, 0], [0, -1, 1], [1, -1, 0], [1, -1, 1],
  [-1, 1, 0], [-1, 1, 1], [0, 1, -1], [1, 1, -1],
];
const plateThickness = [1, 2, 4, 1, 2, 4, 3, 5, 6, 7, 3, 5, 6, 7];
const partThickness = [1, 2, 4, 3, 5, 6, 7];
const hollowShapes = new Set([3, 4, 5, 10, 11, 12, 13]);
const coverCache = new WeakMap();

export const coverPartTypes = Object.freeze([
  Object.freeze({first: 0, end: 6, shapes: plateThickness.length}),
  Object.freeze({first: 6, end: 14, shapes: partThickness.length}),
  Object.freeze({first: 14, end: 26, shapes: partThickness.length}),
  Object.freeze({first: 26, end: 29, shapes: 3}),
]);

export const isCoverMaterial = material => Number.isInteger(material) && covers[material] !== undefined;

export function coverBoxes(parts, frame = false) {
  const cached = coverCache.get(parts);
  if (cached?.frame === frame) return cached.boxes;
  const faceRange = [...CUBE];
  const result = [];
  const owned = (part, bounds) => {
    if ([0, 1, 2].some(axis => bounds[axis] >= bounds[axis + 3])) return;
    const material = covers[part.material];
    result.push(box(bounds, material ?? tiles.unknown, {
      material: part.material,
      partSlot: part.slot,
      ...(part.layer > 0 && {layer:part.layer}),
      mode: part.material === 7 ? 'cutout' : 'opaque',
      ...(material === undefined ? { approximation: 'Unidentified RedPower cover material' } : {}),
    }));
  };
  const native = parts.filter(part => !part.bounds);
  for (const part of native.filter(part => part.slot < 6).sort((a, b) => a.slot - b.slot)) {
    const { slot } = part;
    const shape = frame && [1, 4].includes(part.shape) ? part.shape - 1 : part.shape;
    const thickness = (plateThickness[shape] ?? 8) / 8;
    const axis = plateAxes[slot];
    const high = Boolean(slot & 1);
    const bounds = [...faceRange];
    bounds[axis] = high ? 1 - thickness : 0;
    bounds[axis + 3] = high ? 1 : thickness;
    faceRange[axis + (high ? 3 : 0)] = high ? 1 - thickness : thickness;
    if (!hollowShapes.has(shape)) {
      owned(part, bounds);
      continue;
    }
    const [outer, inner] = axis === 1 ? [0, 2] : axis === 2 ? [0, 1] : [2, 1];
    for (const [split, low, high, clampOther] of [
      [outer, 0, 0.25, false], [outer, 0.75, 1, false],
      [inner, 0, 0.25, true], [inner, 0.75, 1, true],
    ]) {
      const border = [...bounds];
      border[split] = Math.max(low, border[split]);
      border[split + 3] = Math.min(high, border[split + 3]);
      if (clampOther) {
        border[outer] = Math.max(0.25, border[outer]);
        border[outer + 3] = Math.min(0.75, border[outer + 3]);
      }
      owned(part, border);
    }
  }

  const corners = native.filter(part => part.slot >= 6 && part.slot < 14);
  for (const part of corners) {
    const thickness = (partThickness[part.shape] ?? 8) / 8;
    const bounds = [...faceRange];
    for (const [axis, side] of cornerSides[part.slot - 6].entries()) {
      if (side) bounds[axis] = Math.max(bounds[axis], 1 - thickness);
      else bounds[axis + 3] = Math.min(bounds[axis + 3], thickness);
    }
    owned(part, bounds);
  }
  for (const part of native.filter(part => part.slot >= 14 && part.slot < 26)) {
    const thickness = (partThickness[part.shape] ?? 8) / 8;
    const bounds = [...faceRange];
    const sides = edgeSides[part.slot - 14];
    const along = sides.indexOf(-1);
    for (const [axis, side] of sides.entries()) {
      if (side === 1) bounds[axis] = Math.max(bounds[axis], 1 - thickness);
      if (side === 0) bounds[axis + 3] = Math.min(bounds[axis + 3], thickness);
    }
    for (const corner of corners) {
      const cornerSide = cornerSides[corner.slot - 6];
      if (sides.some((side, axis) => side !== -1 && side !== cornerSide[axis])) continue;
      const trim = (partThickness[corner.shape] ?? 8) / 8;
      if (cornerSide[along]) bounds[along + 3] = Math.min(bounds[along + 3], 1 - trim);
      else bounds[along] = Math.max(bounds[along], trim);
    }
    owned(part, bounds);
  }

  const columns = native.filter(part => part.slot >= 26 && part.slot <= 28);
  const radius = column => [0.125, 0.25, 0.375][column.shape] ?? 0.5;
  const widest = columns.reduce((largest, part) => !largest || radius(part) > radius(largest) ? part : largest, null);
  const centerRadius = widest && radius(widest);
  if (columns.length > 1) owned(widest, [0.5 - centerRadius, 0.5 - centerRadius, 0.5 - centerRadius,
    0.5 + centerRadius, 0.5 + centerRadius, 0.5 + centerRadius]);
  for (const part of columns) {
    const axis = [1, 2, 0][part.slot - 26];
    const half = radius(part);
    const bounds = [0.5 - half, 0.5 - half, 0.5 - half, 0.5 + half, 0.5 + half, 0.5 + half];
    bounds[axis] = faceRange[axis];
    bounds[axis + 3] = faceRange[axis + 3];
    if (columns.length === 1) owned(part, bounds);
    else {
      const near = [...bounds];
      near[axis + 3] = Math.min(near[axis + 3], 0.5 - centerRadius);
      bounds[axis] = Math.max(bounds[axis], 0.5 + centerRadius);
      owned(part, near);
      owned(part, bounds);
    }
  }
  for (const part of parts) {
    if (!Array.isArray(part.bounds)) continue;
    for (const bounds of part.bounds) owned(part, bounds.map(value => value / 8));
  }
  coverCache.set(parts, { frame, boxes: result });
  return result;
}


function frame(parts) {
  const covered = new Set(parts.map(part => part.slot));
  const stickyMask = parts.reduce((mask, part) => [1, 4].includes(part.shape) ? mask | (1 << part.slot) : mask, 0);
  const result = [];
  const shell = [2, 3, 4, 5, 0, 1];
  for (const [slot, face] of shell.entries()) {
    const axis = plateAxes[slot];
    const high = Boolean(slot & 1);
    const bounds = [...CUBE];
    bounds[axis] = high ? 0.9375 : 0;
    bounds[axis + 3] = high ? 1 : 0.0625;
    const tile = tiles.redPowerMachine + (covered.has(slot) ? (stickyMask & (1 << slot) ? 4 : 2) : 1);
    const faces = Array(6).fill(-1);
    faces[face] = tile;
    faces[face ^ 1] = tiles.redPowerMachine + 1;
    result.push(box(bounds, faces, { mode: 'cutout', solid: false }));
  }
  return result;
}

function connectedCore(neighbors, faceTile, radius, mode = 'opaque') {
  const bounds = [0.5 - radius, 0.5 - radius, 0.5 - radius, 0.5 + radius, 0.5 + radius, 0.5 + radius];
  const options = { mode, approximation: 'RedPower wire connection geometry' };
  const result = [box(bounds, faceTile, options)];
  const connected = face => {
    const [id, meta] = unpack(neighbors?.(...FACES[face]));
    return id === 750 && meta !== 0 && meta !== 8 || [69, 75, 76, 93, 94, 753, 760, 761, 762, 763, 764].includes(id);
  };
  for (const face of [0, 1, 2, 3, 4, 5]) {
    if (!connected(face)) continue;
    const arm = [...bounds];
    const axis = face >> 1;
    if (face & 1) {
      arm[axis] = arm[axis + 3];
      arm[axis + 3] = 1;
    } else {
      arm[axis + 3] = arm[axis];
      arm[axis] = 0;
    }
    result.push(box(arm, faceTile, options));
  }
  return result;
}

const jacketMask = [16, 32, 1, 2, 4, 8];
const jacketRotation = [4, 5, 0, 1, 2, 3];
const jacketBounds = [.25, .25, .25, .75, .75, .75];

function jacketShape(meta, data, neighbors) {
  const material = covers[data.post] ?? cobble;
  const sides = typeof material === 'number' ? Array(6).fill(material) : material;
  const end = tiles.redPowerWire + (meta === 1 ? (data.pwr ? 6 : 5) : meta === 3 ? 7 : 10);
  const linked = FACES.map((offset, face) => {
    if (data.cons & jacketMask[face]) return true;
    const neighbor = neighbors?.(...offset);
    const [id, neighborMeta] = unpack(neighbor);
    const adjacent = neighbor?.object?.data ?? neighbor?.object ?? neighbor?.data;
    if (id === 750 && neighborMeta === meta) {
      return Boolean(adjacent?.cons & (64 | jacketMask[face ^ 1]));
    }
    return meta === 1 && id === 768 && adjacent?.rot === jacketRotation[face ^ 1];
  });

  const ends = linked.flatMap((connects, face) => connects ? [face] : []);
  if (!ends.length) return [box(jacketBounds, sides.map((tile, face) => (face >> 1) === 1 ? end : tile))];
  if (ends.length === 2 && (ends[0] ^ 1) === ends[1]) {
    const axis = ends[0] >> 1;
    const bounds = [...jacketBounds];
    bounds[axis] = 0;
    bounds[axis + 3] = 1;
    return [box(bounds, sides.map((tile, face) => (face >> 1) === axis ? end : tile))];
  }
  const core = box(jacketBounds, sides.map((tile, face) => linked[face] ? -1
    : ends.length === 1 && face === (ends[0] ^ 1) ? end : tile));
  const arms = ends.map(face => {
    const axis = face >> 1;
    const arm = [...jacketBounds];
    if (face & 1) {
      arm[axis] = arm[axis + 3];
      arm[axis + 3] = 1;
    } else {
      arm[axis + 3] = arm[axis];
      arm[axis] = 0;
    }
    return box(arm, sides.map((tile, side) => side === face ? end : side === (face ^ 1) ? -1 : tile));
  });
  return [core, ...arms];
}

// RenderContext.orientTextures, expressed in Honeymoon face order.
const machineFaceOrder = [
  [4,5,0,1,2,3], [5,4,1,0,2,3], [2,3,4,5,0,1],
  [3,2,4,5,1,0], [0,1,4,5,3,2], [1,0,4,5,2,3],
];
const machineUvFlags = [
  [0, 0, 0, 0, 0, 0], [3, 3, 3, 3, 3, 3],
  [5, 6, 6, 5, 0, 0], [6, 5, 5, 6, 0, 0],
  [0, 0, 0, 0, 6, 5], [0, 0, 3, 3, 5, 6],
];

function orientedRedPowerMachine(source, rotation) {
  const side = Number.isInteger(rotation) && rotation >= 0 && rotation < machineFaceOrder.length ? rotation : 0;
  const order = machineFaceOrder[side];
  const faces = order.map(face => tiles.redPowerMachine + source[face]);
  return [box(CUBE, faces, {redPowerUv:machineUvFlags[side]})];
}

function rotatedRedPowerAppliance(source, rotation, base=tiles.redPowerMachine, bounds=CUBE) {
  const order = [
    [4,5,0,1,2,3], [3,2,0,1,4,5], [5,4,0,1,3,2], [2,3,0,1,5,4],
  ][rotation & 3];
  const turn = [0,5,3,6][rotation & 3];
  return [box(bounds, order.map(face=>base+source[face]), {redPowerUv:[0,0,turn,turn,0,0]})];
}

// Native machine1.png face tiles, in RedPower's bottom, top, north, south, west, east order.
function redPowerMachineFaces(meta,data) {
  const active=data?.ps & 1, powered=(data?.ps & 2)>>>1, charged=(data?.ps & 8)>>>3;
  switch (meta) {
    case 0: return [48,53+active,56,56,55,55];
    case 1: return [58,49+active,51+active,51+active,51+active,51+active];
    case 2: return [58,57,59+active,59+active,59+active,59+active];
    case 3: return [58,57,61+active,61+active,61+active,61+active];
    case 4: {
      const panel=98+2*charged+active;
      return [102,103,96+active,96+active,panel,panel];
    }
    case 5: {
      const panel=116+charged+2*active;
      return [113+charged*(1+active),112,panel,panel,panel,panel];
    }
    case 8: {
      const panel=120+charged+2*active;
      return [124,125,panel,panel,panel,panel];
    }
    case 9: return [150,158,156,156,157,157];
    case 10: {
      const panel=107-powered+2*active;
      return [102,103,105-active,105-active,panel,panel];
    }
  }
}

const APPROX_FURNITURE = 'Simplified Jammy Furniture model';
const APPROX_BIBLIO = 'Simplified BiblioCraft model';
const armchairPieces = [
  [-8, 19, -8, 16, 3, 16], [-8, 5, 6, 16, 14, 2],
  [6, 13, -8, 2, 6, 14], [6, 11, -8, 3, 3, 14],
  [-8, 13, -8, 2, 6, 14], [-9, 11, -8, 3, 3, 14],
  [6, 22, 6, 2, 2, 2], [-8, 22, 6, 2, 2, 2],
  [-8, 22, -8, 2, 2, 2], [6, 22, -8, 2, 2, 2],
  [-6, 16, -7.5, 12, 3, 14],
];
function armchair(meta) {
  const options = { uv: 'box', mirrorU: true };
  return armchairPieces.map(([x, y, z, width, height, depth], piece) => {
    const firstTile = tiles.armchair + (meta >> 2) * 64 + (piece > 9 ? 7 : Math.min(piece, 6)) * 6;
    const faces = Array.from({ length: 6 }, (_, face) => firstTile + face);
    return turnedBox([(8 - x - width) / 16, (24 - y - height) / 16, (8 + z) / 16,
      (8 - x) / 16, (24 - y) / 16, (8 + z + depth) / 16], faces, -(meta & 3), options);
  });
}

function sofa(id, meta) {
  const fabric = tiles.armchair + (meta >> 2) * 64 + 1;
  const turn = -(meta & 3);
  const options = { uv: 'box', approximation: APPROX_FURNITURE };
  const result = [
    turnedBox([0, 0.125, 0, 1, 0.3125, 1], fabric, turn, options),
    turnedBox([0, 0.3125, 0.8125, 1, 0.9375, 1], fabric, turn, options),
    turnedBox([0.0625, 0.3125, 0.0625, 0.9375, 0.46875, 0.8125], fabric, turn, options),
  ];
  if (id === 214 || id === 217) result.push(turnedBox([0, 0.3125, 0, 0.1875, 0.6875, 0.8125], fabric, turn, options));
  if (id === 215 || id === 217) result.push(turnedBox([0.8125, 0.3125, 0, 1, 0.6875, 0.8125], fabric, turn, options));
  for (const x of [0, 0.875]) for (const z of [0, 0.875]) {
    result.push(turnedBox([x, 0, z, x + 0.125, 0.125, z + 0.125], planks[1], turn, options));
  }
  return result;
}

function shelf(id, meta, data) {
  const wood = planks[meta & 3];
  const base = tiles.bookcase + (meta & 3) * 16;
  const baseDirection = data?.bookcaseAngle ?? data?.genericShelfAngle ?? data?.potionshelfAngle ?? data?.caseAngle ?? data?.rackAngle ?? 3;
  const turn = (3 - baseDirection) & 3;
  const bookcase = id === 2250;
  const options = bookcase ? { uv: 'box' } : { uv: 'box', approximation: APPROX_BIBLIO };
  const depth = id === 2253 ? 0.125 : 0.5;
  const range = id === 2252 || id === 2254 ? [0.125, 0.75] : [0, 1];
  const faces = (piece, fallback) => bookcase ? Array.from({ length: 6 }, (_, face) => base + piece * 6 + face) : fallback;
  const result = [
    turnedBox([0.03125, range[0] + 0.03125, 0, 0.96875, range[1] - 0.03125, 0.03125], faces(0, wood), turn, options),
    turnedBox([0.03125, range[0], 0, 0.96875, range[0] + 0.03125, depth], faces(1, wood), turn, options),
    turnedBox([0.03125, range[1] - 0.03125, 0, 0.96875, range[1], depth], faces(1, wood), turn, options),
    turnedBox([0, range[0], 0, 0.03125, range[1], depth], faces(1, wood), turn, options),
    turnedBox([0.96875, range[0], 0, 1, range[1], depth], faces(1, wood), turn, options),
  ];
  if (bookcase) result.push(turnedBox([0.03125, 0.5, 0.03125, 0.96875, 0.53125, depth], faces(1, wood), turn, options));
  if (id === 2255) result.push(turnedBox([0.03125, 0.0625, 0.46875, 0.96875, 0.9375, 0.5], 49, turn, GLASS));
  if (!bookcase) return result;
  for (const [y, count] of [[0.03125, data?.filledBottomSlots], [0.53125, data?.filledTopSlots]]) {
    for (let i = 0; i < Math.min(8, count ?? 0); i++) {
      const x = 0.0625 + i * 0.109375;
      result.push(turnedBox([x, y, 0.07, x + 0.095, y + 0.40625, 0.4375], base + 12 + i % 4, turn, options));
    }
  }
  return result;
}

function furniture(id, meta) {
  const base = tiles.furniture;
  const turn = -(meta & 3);
  const options = { uv: 'box', approximation: APPROX_FURNITURE };
  const object = (bounds, tile, style = options) => turnedBox(bounds, tile, turn, style);
  if (id === 219 || id === 220) {
    const style = { ...options, solid: false };
    const bulb = { ...style, emissive: id === 219 };
    if (meta < 4 || meta > 11) return [
      object([0.375, 0.875, 0.375, 0.625, 1, 0.625], base + 0, style),
      object([0.40625, 0.6875, 0.40625, 0.59375, 0.875, 0.59375], base + 1, bulb),
    ];
    if (meta < 8) return [
      object([0.375, 0.4375, 0.875, 0.625, 0.6875, 1], base + 2, style),
      object([0.34375, 0.34375, 0.625, 0.65625, 0.75, 0.875], base + 2, style),
      object([0.390625, 0.390625, 0.609375, 0.609375, 0.703125, 0.625], base + 3, bulb),
    ];
    return [
      object([0.34375, 0, 0.34375, 0.65625, 0.0625, 0.65625], base + 4, style),
      object([0.46875, 0.0625, 0.46875, 0.53125, 0.625, 0.53125], base + 4, style),
      object([0.28125, 0.5, 0.28125, 0.71875, 0.78125, 0.71875], base + 5, bulb),
    ];
  }
  if (id === 200 && meta >= 12 || id === 203 && meta >= 8) return [
    object([0, 0.125, 0.875, 1, 0.9375, 1], base + 6, { ...options, solid: false }),
  ];
  if (id === 203 && meta < 4 || id === 205 && meta < 4) return [
    object([0.0625, 0.4375, 0.0625, 0.9375, 0.5625, 0.9375], base + 10),
    object([0.0625, 0.5625, 0.8125, 0.9375, 1, 0.9375], base + 10),
    ...[0.0625, 0.8125].flatMap(x => [0.0625, 0.8125].map(z =>
      object([x, 0, z, x + 0.125, 0.4375, z + 0.125], base + 10))),
  ];
  if (id === 200) return [object([0.1875, 0, 0.1875, 0.8125, 1, 0.8125], base + 7 + (meta >> 2))];
  if (id === 201 && meta < 8) {
    const firstTile = 3210 + (meta >> 2) * 12;
    const faces = part => Array.from({length: 6}, (_, face) => firstTile + part * 6 + face);
    const cabinet = {...options, mirrorU: true};
    return [
      object(CUBE, faces(0), cabinet),
      object([0.5625, 0.375, -0.0625, 0.625, 0.5625, 0], faces(1), {...cabinet, solid: false}),
    ];
  }
  if (id === 201) return [object([0, 0, 0.0625, 1, 0.9375, 0.9375], base + 11 + (meta >> 2))];
  if (id === 203) return [object([0.1875, 0, 0.21875, 0.8125, 0.40625, 0.78125], base + 15)];
  if (id === 205) return [object([0, 0, 0.0625, 1, 0.9375, 0.9375], base + 16 + (meta >> 2))];
  if (id === 207) return [object([0.09375, 0, 0.125, 0.90625, 0.875, 0.9375], base + 20 + (meta >> 2))];
  if ([209, 211].includes(id)) return [object([0.1875, 0.15625, 0.4375, 0.8125, 0.8125, 1], base + 24)];
  return [object([0.1875, 0, 0.1875, 0.8125, 0.75, 0.8125], base + 25)];
}

function signGeometry(meta, wall) {
  if (wall) return [wallPlate(meta, 1, 0.28125, 0.78125, 0.125, tiles.sign, { solid: false, uv: 'box' })];
  return [box([.25, 0, .25, .75, 1, .75], tiles.sign, GROUND_DECOR)];
}

// axh: 24 × 12 × 2 board and 2 × 14 × 2 post, at the sign renderer's 2/3 scale.
export function standingSignMesh(cell) {
  const [id, meta] = unpack(cell);
  if (id !== 63) return null;
  const options = {solid: false, uv: 'box', angle: -meta * Math.PI / 8};
  return [box([0, 7 / 12, 11 / 24, 1, 13 / 12, 13 / 24], [3303, 3304, 3305, 3306, 3307, 3308], options),
    box([11 / 24, 0, 11 / 24, 13 / 24, 7 / 12, 13 / 24], [3309, 3310, 3311, 3312, 3313, 3314], options)];
}

export function chestMesh(cell, neighbors) {
  const [id, meta] = unpack(cell);
  return id===54 || id===130 || id===releaseBlock.trappedChest ? chestShape(id,meta,cell,neighbors,box) : null;
}

export function sourceAtlasModel(cell) {
  const [id, meta] = unpack(cell);
  if (id === 1526) return carpentryModel(meta);
  return id === 3000 || id === 3001 ? campfireMesh : null;
}

export function signFor(cell) {
  const [id, meta] = unpack(cell);
  if (id !== 63 && id !== 68) return null;
  const data = cell?.object?.data ?? cell?.object ?? cell?.data;
  const lines = [1, 2, 3, 4].map(line => String(data?.['Text' + line] ?? ''));
  if (id === 63) {
    const rotation = -(meta / 8) * Math.PI;
    return {
      lines, x: 0.5 + Math.sin(rotation) * (0.07 * 2 / 3), y: 0.85,
      z: 0.5 + Math.cos(rotation) * (0.07 * 2 / 3), width: 0.9375, height: 0.49, rotation,
    };
  }
  const rotation = ({ 2: 2, 3: 0, 4: 3, 5: 1 }[meta] ?? 0) * Math.PI / 2;
  return {
    lines, x: 0.5 + Math.sin(rotation) * -0.374, y: 0.525, z: 0.5 + Math.cos(rotation) * -0.374,
    width: 0.9375, height: 0.43, rotation,
  };
}

export function redPowerTubeMesh(cell, neighbors) {
  const [id, meta] = unpack(cell);
  if (id !== 750 || meta < 7 || meta > 11) return null;
  return [...coverBoxes(Array.isArray(cell?.parts) ? cell.parts : AIR, false), ...connectedTubeMesh(cell, neighbors)];
}

export function redPowerWireMesh(cell, neighbors) {
  const [id, meta] = unpack(cell);
  if (id !== 750 || !wireMetadata.has(meta)) return null;
  const data = cell?.object?.data ?? cell?.data;
  if (!Number.isInteger(data?.cons)) return null;
  const parts = coverBoxes(Array.isArray(cell?.parts) ? cell.parts : AIR, false);
  const result = [...parts, ...wirePanels(cell, meta, neighbors)];
  return meta !== 2 && (data?.cons & 64) ? [...result, ...jacketShape(meta, data, neighbors)] : result;
}

function skullShape(meta,data) {
  const mounted=meta>=2&&meta<=5;
  const turn=[0,0,2,0,3,1][meta]??0;
  const angle=mounted?undefined:(data?.Rot&15)*Math.PI/8;
  const tint=[0xcfcac1,0x484343,0x82975b,0xb58563,0x7da748][data?.SkullType]??0xcfcac1;
  const piece=([x0,y0,z0,x1,y1,z1],color,solid)=>{
    const bounds=mounted?[x0,y0+.25,z0-.25,x1,y1+.25,z1-.25]:[x0,y0,z0,x1,y1,z1];
    const options={tint:color,solid,...(angle!==undefined&&{angle})};
    return mounted?turnedBox(bounds,tiles.white,turn,options):box(bounds,tiles.white,options);
  };
  return [piece([.25,0,.25,.75,.5,.75],tint,true),
    piece([.32,.25,.75,.43,.34,.756],0x272428,false),piece([.57,.25,.75,.68,.34,.756],0x272428,false),
    piece([.44,.095,.75,.56,.145,.756],0x514747,false)];
}

function specialShape(id, meta, cell, neighbors) {
  const data = cell?.object?.data ?? cell?.object ?? cell?.data;
  if (id===144) return skullShape(meta,data);
  if (isTwilightCritter(id)) {
    const mount = (meta & 7) - 1;
    const bounds = [
      [0, .2, .35, .3, .8, .65], [.7, .2, .35, 1, .8, .65],
      [.35, .2, 0, .65, .8, .3], [.35, .2, .7, .65, .8, 1],
      [.35, 0, .2, .65, .3, .8], [.35, .7, .2, .65, 1, .8],
    ][mount];
    if (bounds) {
      const outward = [1, 0, 5, 4, 3, 2][mount];
      const faces = Array(6).fill(-1);
      faces[outward] = creativeBlock(id, meta)[0][4];
      return [box(bounds, faces, {mode:'cutout', solid:false, uv:'box'})];
    }
  }
  if (id === 750) {
    const parts = Array.isArray(cell?.parts) ? cell.parts : AIR;
    let components = coverBoxes(parts, false);
    if (meta === 0) return Array.isArray(cell?.parts) ? components : uniform(planks[1]);
    if (meta >= 7 && meta <= 11) return [...components, meta === 7 ? pipeCore : tubeCore];
    if (wireMetadata.has(meta) && Number.isInteger(data?.cons)) {
      const panels = wireSelection(cell, meta);
      // The original ray trace uses multipart bounds; only rendering extends a post to its neighbors.
      const result = [...components, ...panels];
      return data?.cons & 64 ? [...result, wirePostCollision] : result;
    }
    const tile = tiles.redPowerWire + (meta === 5 ? 112 : 1);
    return [...components, ...connectedCore(neighbors, tile, 0.0625, 'cutout')];
  }
  if (id === 765) {
    const parts = Array.isArray(cell?.parts) ? cell.parts : AIR;
    return [...coverBoxes(parts, true), ...frame(parts)];
  }
  if (id === 751 && meta === 2) {
    return orientedRedPowerMachine([87,89,88,88,88,88],data?.rot);
  }
  if (id === 751 && meta === 3) {
    return rotatedRedPowerAppliance([3,0,2,1,1,1],data?.rot,3206);
  }
  if (id === 751 && meta === 5) {
    const storage=Math.min(4,Math.max(0,Math.trunc((data?.stor ?? 0)*4/3000)));
    const active=data?.ps & 1, powered=data?.ps & 2;
    const panel=(active ? 192 : powered ? 186 : 181)+storage;
    return rotatedRedPowerAppliance([180,active ? 177 : 176,panel,panel,active ? 179 : 178,active ? 179 : 178],data?.rot);
  }
  if (id === 751 && (meta === 0 || meta === 1 || meta === 4)) {
    const active = Number(data?.ps > 0);
    const front = [4, 1, 5, 0][data?.rot & 3];
    const turns = [0, 5, 3, 6][data?.rot & 3];
    const base = meta === 0 ? 3794 : tiles.redPowerMachine;
    const [side, bottom, top, panel] = meta === 0 ? [0, 3, 3, 1]
      : meta === 1 ? [80, 84, 83, 81] : [160, 84, 163, 161];
    const faces = faceMaterial(topSides(base + side, base + top, base + bottom), front, base + panel + active);
    return [box(CUBE, faces, {redPowerUv: [0, 0, turns, turns, 0, 0]})];
  }
  if (id === 754) return uniform(tiles.redPowerWorld + 80 + meta);
  if ([756, 757, 758, 759].includes(id)) {
    const on = id === 756 || id === 758;
    const options = on ? LIGHT : DEFAULT;
    const tile = tiles.redPowerLighting + (on ? 32 : 16) + meta;
    return uniform(tile, options);
  }
  if (id === 768) {
    const color = data?.color ?? data?.Color ?? meta;
    const flags = data?.ps ?? 0;
    const on = Boolean(flags & 1) !== Boolean(flags & 2);
    const {x0,y0,z0,x1,y1,z1}=lampBounds(data);
    return [box([x0,y0,z0,x1,y1,z1],
      tiles.redPowerLighting + (on ? 32 : 16) + (color & 15), {
        emissive: on, approximation: 'Simplified RedPower shaped lamp',
      })];
  }
  if (id === 753) return [redPowerBoardShape(tiles.redPowerLogic + meta,data?.rot)];
  if (id === 760 && meta<2) {
    const tile=16+meta*16;
    return rotatedRedPowerAppliance([tile,tile+2,tile+1,tile+1,tile,tile],data?.rot,
      tiles.redPowerControl,[0,0,0,1,meta===0?1/8:1,1]);
  }
  if (id === 761 && meta<3) {
    if (meta===2) return rotatedRedPowerAppliance([23,29,28,28,25,22],data?.rot,tiles.redPowerControl);
    return rotatedRedPowerAppliance([23,21,20,20,meta===0?19:24,22],data?.rot,tiles.redPowerControl);
  }
  if (id === 763 && meta<12) {
    if (meta===6) return uniform(topSides(641,640,596));
    if (meta===7) {
      const nativeRot=data?.rot ?? 0;
      const motorFaces=[150,151,144,144,155,155];
      if (nativeRot&1) motorFaces.splice(2,4,155,155,144,144);
      return orientedRedPowerMachine(motorFaces,nativeRot >>> 2);
    }
    if (meta===11) return uniform([651,651,652,652,650,650]);
    const faces=redPowerMachineFaces(meta,data);
    if (faces) return orientedRedPowerMachine(faces,data?.rot);
  }
  if (id === 763 && meta === 12) {
    // RenderMachine sets an alternate igniter face when TileMachine.Active is set.
    return orientedRedPowerMachine([48,164 + (data?.ps & 1),167,167,166,166],data?.rot);
  }
  if (id === 763 && meta >= 13) {
    const active=data?.ps & 1;
    if (meta === 13) return orientedRedPowerMachine([172+active,168+active,171,171,170,170],data?.rot);
    const panel=(meta === 14 ? 91 : 93)+active;
    return orientedRedPowerMachine([58,89,panel,panel,90,90],data?.rot);
  }
  if (id === 766 && meta < 2) {
    const active=data?.ps & 1, charged=data?.ps & 8, poweredOrDelayed=data?.ps & 6;
    if (meta === 0) {
      const side=199+Number(Boolean(charged)), panel=201+Number(Boolean(charged))+2*active;
      return orientedRedPowerMachine([198,197,side,side,panel,panel],data?.rot);
    }
    const panel=210+4*Number(Boolean(charged))+2*Number(Boolean(poweredOrDelayed))+active;
    return orientedRedPowerMachine([209,208,panel,panel,panel,panel],data?.rot);
  }
  if (id === 764 && meta===0) return [box([0,0,0,1,1/4,1],topSides(598,597,596))];
  if (id === 764 && meta===3) return orientedRedPowerMachine([45,43,44,44,44,44],data?.rot);
  if ([760, 761, 762, 763, 764, 767].includes(id)) {
    const controller = id <= 762;
    const tile=(controller ? tiles.redPowerControl : tiles.redPowerMachine)+16+meta;
    const rot=data?.rot ?? 0;
    let portFace;
    // Use a shared port tile to show direction on components with simplified geometry.
    if (id===762 && meta===0 || id===764 && meta===1) portFace=[1,5,0,4][rot&3];
    if (id===767 && meta===0 || id===764 && meta===2) portFace=(machineFaceOrder[rot]??machineFaceOrder[0]).indexOf(1);
    if (id===764 && meta===4) portFace=redPowerBoardFace(rot,5);
    return [box([0, 0, 0, 1, id === 764 ? 0.25 : 1, 1],
      portFace===undefined?tile:faceMaterial(tile,portFace,tiles.redPowerMachine+57),
      { approximation: 'Simplified RedPower machine or control component' })];
  }
  if (id>=3254 && id<=3256 && Number.isInteger(data?.rot)) {
    const [faces,,bounds]=creativeBlock(id,meta);
    return [turnedBox(bounds,faces,data.rot)];
  }
  if (id === 3246) {
    const height = meta > 1 ? 0.5 : 1;
    const tile = tiles.cloud + 36 + (meta >= 1 && meta <= 4 ? meta - 1 : 0);
    return [box([0, 0, 0, 1, height, 1], tile)];
  }
  if (id === 2168) {
    const content=cell?.object?.data?.jarContent;
    return [
    box([3 / 16, 0, 3 / 16, 13 / 16, 14 / 16, 13 / 16], topSides(3742, 3741), {mode: 'cutout'}),
    box([4 / 16, 12 / 16, 4 / 16, 12 / 16, 1, 12 / 16], 3743),
    ...(content==='firefly'?[box([.43,.32,.43,.57,.46,.57],tiles.white,{tint:0xffda4c,emissive:true,solid:false})]:[]),
    ...(content==='cookie'?[box([.28,.09,.29,.72,.15,.71],tiles.white,{tint:0xbd864f,solid:false}),
      ...[[.34,.37],[.58,.42],[.51,.57]].map(([x,z])=>box([x,.15,z,x+.07,.156,z+.07],tiles.white,{tint:0x61331d,solid:false}))]:[]),
    ];
  }
  if (id === 3000 || id === 3001) return [campfireCollision];
  if (id === 4000) return cross(tiles.flowers + 16 + (meta > 13 ? 0 : meta));
  if (id === 3248 || id >= 4051 && id <= 4066) {
    const bottom = meta & 8 ? 0.5 : 0;
    return [box([0, bottom, 0, 1, bottom + 0.5, 1], id === 3248 ? tiles.cloud + 32 : wool[id - 4051])];
  }
  if (id === 3249) return [box([(1 + 2 * Math.min(meta, 6)) / 16, 0, .0625, .9375, .5, .9375],
    topSides(tiles.cloud + 23, tiles.cloud + 24, tiles.cloud + 22))];
  if (id === 4067) return [box([0, 0, 0, 1, 0.125, 1], wool[meta])];
  if (cropStorageTiles[id] !== undefined) return uniform(cropStorageTiles[id]);
  if (id === 3999) return uniform(3617 + meta);
  if (wildCropTiles[id] !== undefined) return cross(wildCropTiles[id], 1, undefined, .05);
  if (saplingTiles[id] !== undefined) return cross(saplingTiles[id], meta&8 ? 1 : .73, undefined, .05);
  if (id === 3968 || fruitTiles[id] !== undefined) {
    const stage = meta >= 7 && meta <= 8 ? 2 : meta >= 4 && meta <= 6 ? 1 : 0;
    // HarvestCraft cinnamon is solid. The hanging fruit use the original crossed squares.
    return id === 3968 ? uniform(3264 + stage) : cross(fruitTiles[id] + stage, 1, undefined, 0.05);
  }
  if (id === 2779 && meta === 7) return uniform(3298);
  if (id === 2835 && meta === 13) return uniform(3299);
  if (id === 2804 && meta === 12) return uniform(topSides(3300, 3301, 3302));
  if (id === 162 && meta === 1) return uniform(3653);
  if (id === 701 && meta === 1) return uniform(topSides(3654, 3655));
  if (id === 3943) return meta < 4 ? uniform(topSides(3645 + meta, 3641 + meta, 3649 + meta)) : uniform(3641);
  if (harvestCrops.has(id) || orchardFruit.has(id)) {
    const age=Math.min(meta,7), tile=creativeBlock(id,age)?.[0][4]??creativeBlock(id,0)?.[0][4];
    if (tile!==undefined) return cross(tile,orchardFruit.has(id)?1:.28+age*.08,undefined,.05);
  }
  if (id === 246) {
    const age=Math.min(meta,5);
    return cross(creativeBlock(id,age)?.[0][4]??320,.3+age*.11,undefined,.05);
  }
  const sapling=plantSapling(id,meta);
  if (sapling) {
    const tile=creativeBlock(id,sapling.variant)?.[0][4];
    if (tile!==undefined) return cross(tile,sapling.ready?.95:.68,undefined,.05);
  }
  if (id === 241) return cross(creativeBlock(id, meta)?.[0][4] ?? 4161, meta === 0 ? .625 : 1);
  if (id === 242) return uniform(tiles.redPowerWorld + 32 + meta);
  if (id === 243) return uniform(tiles.redPowerWorld + 49, { tint: WARM_LEAVES });
  if (id === 244) return uniform(tiles.redPowerWorld + 16 + meta);
  if (id === 245) return uniform(topSides(tiles.redPowerWorld + 50, tiles.redPowerWorld + 51));
  if (id === 213) return armchair(meta);
  if (id >= 214 && id <= 217) return sofa(id, meta);
  if (id >= 200 && id <= 220) return furniture(id, meta);
  if ([2250, 2252, 2253, 2254, 2255].includes(id)) return shelf(id, meta, data);
  if ([2240, 2248].includes(id)) {
    const options = { approximation: APPROX_BIBLIO };
    const angle = (3 - (data?.deskAngle ?? 3)) & 3;
    const wood = planks[meta & 3];
    return [
      turnedBox([0, 0.6875, 0.0625, 1, 0.875, 0.9375], wood, angle, options),
      ...[0.0625, 0.8125].map(x => turnedBox([x, 0, 0.125, x + 0.125, 0.6875, 0.875], wood, angle, options)),
    ];
  }
  if (id === 2249) return [
    box([0.125, 0, 0.125, 0.875, 0.0625, 0.875], 6, { approximation: APPROX_BIBLIO }),
    box([0.4375, 0.0625, 0.4375, 0.5625, 1, 0.5625], 4, { approximation: APPROX_BIBLIO }),
    box([0.1875, 0.875, 0.4375, 0.8125, 1, 0.5625], 4, { approximation: APPROX_BIBLIO }),
  ];
  return null;
}

function pistonShape(id,meta) {
  const side = meta & 7;
  const axis = [1,1,2,2,0,0][side] ?? 1;
  const forward = Boolean(side & 1);
  const face = axis * 2 + Number(forward);
  const front = (id === 29 || id === 34 && meta & 8) ? 106 : 107;
  if (id === 34) {
    const plate = [...CUBE], shaft = [.375,.375,.375,.625,.625,.625];
    plate[axis + (forward ? 0 : 3)] = forward ? .75 : .25;
    shaft[axis] = forward ? 0 : .25;
    shaft[axis + 3] = forward ? .75 : 1;
    const plateFaces = faceMaterial(faceMaterial(108,face,front),face ^ 1,front);
    return [box(plate,plateFaces),box(shaft,faceMaterial(108,face,front))];
  }
  const bounds = [...CUBE];
  if (meta & 8) bounds[axis + (forward ? 3 : 0)] = forward ? .75 : .25;
  const faces = faceMaterial(faceMaterial(108,face,meta & 8 ? 110 : front),face ^ 1,109);
  return [box(bounds,faces)];
}

function tripwire(meta, neighbors) {
  const directions = [[0,0,1],[-1,0,0],[0,0,-1],[1,0,0]];
  const connected = directions.map((direction,side) => {
    const [id,state] = unpack(neighbors?.(...direction));
    return id === 132 && (state & 2) === (meta & 2) || id === 131 && (state & 3) === ((side + 2) & 3);
  });
  if (!connected.some(Boolean)) connected[0] = connected[2] = true;
  const y = (meta & 2 ? 3.5 : 1.5) / 16;
  const low = .5 - 1 / 64, high = .5 + 1 / 64;
  const v = meta & 4 ? 2 / 16 : 0;
  const uv = [[0,v],[1,v],[1,v + 2 / 16],[0,v + 2 / 16]];
  return directions.flatMap(([dx,,dz],side) => {
    if (!connected[side]) return [];
    const transverse = dz ? [1,0] : [0,1];
    return [0,.25].map(start => {
      const point = (distance, across) => [.5 + dx * distance + transverse[0] * across,
        y, .5 + dz * distance + transverse[1] * across];
      const corners = [point(start,low - .5),point(start + .25,low - .5),
        point(start + .25,high - .5),point(start,high - .5)];
      const xs = corners.map(corner => corner[0]), zs = corners.map(corner => corner[2]);
      return box([Math.min(...xs),y - .02,Math.min(...zs),Math.max(...xs),y + .02,Math.max(...zs)],173,
        {mode:'blend',solid:false,kind:'strip',corners,uv});
    });
  });
}

const releaseFlowers = [
  [12,0xff806d],[12,0x71a1fa],[12,0xc58bfb],[13,0xe9f2ff],[12,0xfc6f6a],[12,0xffb873],
  [13,0xfff8f0],[12,0xffb3dd],[13,0xfff8e3],
];
const releaseTallPlants = [[13,0xffd350],[12,0xd78de8],[39,WARM_GRASS],
  [39,0x6bb049],[12,0xff7c7f],[12,0xffb6cc]];
const releaseBlockIds = new Set(Object.values(releaseBlock));

function releasedShape(id,meta,neighbors) {
  const type=releaseBlock;
  const material=[214,198][meta&1], wood={tint:releaseWoodTint[meta&1]};
  switch (id) {
    case type.trappedChest: return [box(chestCollision(id,neighbors),3660)];
    case type.lightPlate:
    case type.heavyPlate: return [box([.0625,0,.0625,.9375,meta?.03125:.0625,.9375],
      id===type.lightPlate?23:22,GROUND_DECOR)];
    case type.comparator:
    case type.poweredComparator: {
      const active=id===type.poweredComparator;
      const posts=[[.25,.25],[.75,.25],[.5,.75]].map(([x,z],i)=>turnedBox([
        x-.0625,.125,z-.0625,x+.0625,i===2&&!(meta&4)?.25:.4375,z+.0625,
      ],active&&(i<2||meta&4)?99:115,-(meta&3),GROUND_DECOR));
      return [box([0,0,0,1,.125,1],topSides(5,22),GROUND_DECOR),...posts];
    }
    case type.daylight: return [box([0,0,0,1,.375,1],topSides(4,49),{uv:'box'})];
    case type.redstone: return uniform(213,{tint:0xd54d43});
    case type.quartzOre: return uniform(33,{tint:0xbc7565});
    case type.hopper: {
      const facing=meta&7;
      const outlet=({2:[.375,.25,0,.625,.5,.5],3:[.375,.25,.5,.625,.5,1],
        4:[0,.25,.375,.5,.5,.625],5:[.5,.25,.375,1,.5,.625]})[facing] ??
        [.375,0,.375,.625,.25,.625];
      return [
        box([0,.625,0,1,1,.125],33),box([0,.625,.875,1,1,1],33),
        box([0,.625,.125,.125,1,.875],33),box([.875,.625,.125,1,1,.875],33),
        box([0,.625,.125,1,.75,.875],33),box([.25,.25,.25,.75,.625,.75],22),box(outlet,22),
      ];
    }
    case type.quartz: {
      const faces=topSides(meta===1?101:meta>=2?62:22,22);
      if (meta===3 || meta===4) {
        const [a,b]=meta===3?[0,1]:[4,5];
        faces[a]=faces[b]=22;
        faces[2]=faces[3]=62;
      }
      return uniform(faces,{tint:0xfff5e4});
    }
    case type.activatorRail: return [railShape(id,meta)];
    case type.dropper: return uniform(faceMaterial(topSides(45,62),
      [2,3,4,5,0,1][meta&7]??5,46),{tint:0xd3cacc});
    case type.stainedClay: return uniform(72,{tint:releaseDyeTint[meta]});
    case type.hay: {
      const ends=meta&12;
      const faces=Array(6).fill(176);
      const pair=ends===4?[0,1]:ends===8?[4,5]:[2,3];
      for (const face of pair) faces[face]=18;
      return uniform(faces,{tint:0xf2cc51});
    }
    case type.carpet: return [box([0,0,0,1,1/16,1],wool[meta])];
    case type.hardenedClay: return uniform(72,{tint:0xc38b73});
    case type.coal: return uniform(37,{tint:0x5d5855});
    case type.packedIce: return uniform(67,{tint:0xb6d6ff});
    case type.stainedGlass: return uniform(49,{mode:'blend',tint:releaseDyeTint[meta]});
    case type.stainedPane: return pane(id,neighbors,meta);
    case type.leaves: return uniform(meta&1?52:196,{mode:'cutout',tint:meta&1?0x659947:0x82ad5a});
    case type.log: return uniform(log((meta&12)|(meta&1?1:3)),wood);
    case type.planks:
    case type.doubleWoodSlab: return uniform(material,wood);
    case type.woodSlab:
    case type.quartzSlab: {
      const bottom=meta&8?.5:0;
      return [box([0,bottom,0,1,bottom+.5,1],id===type.woodSlab?material:22,
        id===type.woodSlab?wood:{tint:0xfff5e4})];
    }
    case type.doubleQuartzSlab: return uniform(22,{tint:0xfff5e4});
    case type.sapling: return cross(meta&1?15:30,meta&8?.9:.62,meta&1?0x699a48:0x96a953);
    case type.redSand: return uniform(18,{tint:0xdd955f});
    case type.flower: {
      const [tile,tint]=releaseFlowers[meta]??releaseFlowers[0];
      return cross(tile,.82,tint);
    }
    case type.tallPlant: {
      const [other,lower]=unpack(neighbors?.(0,-1,0));
      const variant=meta&8&&other===id?lower&7:meta&7;
      const [tile,tint]=releaseTallPlants[variant]??releaseTallPlants[0];
      return meta&8 ? cross(tile,1,tint) : cross(39,1,WARM_GRASS);
    }
    case type.infestedBrick: return uniform(stoneBrick[meta-2]??54);
    case type.dirt: return uniform(meta===2?topSides(2,77,2):2,{tint:0xbd9a76});
  }
}

function flowerPotShape(plant) {
  return [box([.3125,0,.3125,.6875,.375,.6875],186),
    ...(plant ? shapeFor(plant).map(part=>({...part,solid:false,
      x0:.25+part.x0*.5,x1:.25+part.x1*.5,z0:.25+part.z0*.5,z1:.25+part.z1*.5,
      y0:.31+part.y0*.64,y1:.31+part.y1*.64})) : [])];
}

function vanillaShape(id, meta, neighbors) {
  if (releaseBlockIds.has(id)) {
    const addition=releasedShape(id,meta,neighbors);
    if (addition) return addition;
  }
  if (isDoor(id)) return door(id,meta,neighbors);
  if (id === 1527) {
    const sourceSides = [4,5,0,1,2,3];
    const textures = [4198,5758,5759];
    const faces = FACES.map((offset,face) => {
      const neighbor = neighbors?.(...offset);
      const solid = neighbor && shapeFor(neighbor).some(part => part.solid && part.mode === 'opaque' &&
        part.x0===0 && part.y0===0 && part.z0===0 && part.x1===1 && part.y1===1 && part.z1===1);
      return solid ? textures[(meta + sourceSides[face]) % 3] : -1;
    });
    return [box([.01,.01,.01,.99,.99,.99],faces,{mode:'blend',solid:false,uv:'box',decal:true})];
  }
  if (isCandle(id)) return candleSprite(id, meta);
  if (stairTiles(id) !== undefined) return stairs(id, meta, neighbors);
  if (TERRAIN[id] !== undefined) return uniform(TERRAIN[id]);
  if (plants[id] !== undefined) {
    if (id===6) {
      const tile=[15,63,79,30,30,15][meta&7]??15;
      const tint=[undefined,undefined,undefined,undefined,0x96a953,0x699a48][meta&7];
      return cross(tile,meta&8?.9:.62,tint);
    }
    const age=meta&7;
    if (id===104||id===105) return cross(111,.125+age/8,age*32<<16|(255-age*8)<<8|age*4,.08);
    if (id===59||id===141||id===142||id===115) {
      const stage=id===115?Math.min(meta,3):age;
      const tile=creativeBlock(id,stage)?.[0][4]??plants[id];
      return cross(tile,.27+stage*(id===115?.16:.085),undefined,.06);
    }
    const tile=id===31?[55,39,56][meta]??39:plants[id];
    const height=id===30?1:id===39||id===40?meta&1?.85:.6:.84;
    return cross(tile,height,id===31?WARM_GRASS:undefined);
  }
  switch (id) {
    case 51: {
      const [sprite] = cross(31, 1, undefined, .04);
      return [{...sprite, mode:'fire', emissive:true}];
    }
    case 2: {
      const connected = neighbors && [[1,0],[-1,0],[0,1],[0,-1]].some(([x,z])=>
        unpack(neighbors(x,0,z))[0] === 2 || unpack(neighbors(x,-1,z))[0] === 2);
      return [box(CUBE,topSides(connected ? 0 : 3,0,2),{
        tintFaces:connected ? [WARM_GRASS,WARM_GRASS,null,WARM_GRASS,WARM_GRASS,WARM_GRASS] :
          [null,null,null,WARM_GRASS,null,null]})];
    }
    case 5: return uniform(planks[meta & 3]);
    case 8:
    case 9:
    case 4095: {
      const above = neighbors?.(0,1,0);
      const depth = above?.fluid === 'water' || [8, 9, 4095].includes(unpack(above)[0]) ? 1 : (meta < 8 ? 1 - (meta + 1) / 9 : 1);
      return [box([0, 0, 0, 1, depth, 1], tiles.water, { mode: 'blend', solid: false })];
    }
    case 10:
    case 11: {
      const above = neighbors?.(0,1,0);
      const depth = above?.fluid === 'lava' || [10,11].includes(unpack(above)[0]) ? 1 : (meta < 8 ? 1 - (meta + 1) / 9 : 1);
      return [box([0, 0, 0, 1, depth, 1], tiles.lava, { solid: false, emissive: true })];
    }
    case 17: return uniform(log(meta));
    case 18: return uniform([52, 132, 52, 196][meta & 3],
      {mode:'cutout', tint:[WARM_LEAVES, 0x619961, 0x80a755, WARM_LEAVES][meta & 3]});
    case 243: return uniform(304,{mode:'cutout', tint:creativeBlock(id,meta)?.[5]});
    case 20: return uniform(49, GLASS);
    case 23:
    case 61:
    case 62: return uniform(faceMaterial(topSides(45, 62), ({ 2: 4, 3: 5, 4: 0, 5: 1 })[meta] ?? 5,
      id === 23 ? 46 : id === 62 ? 61 : 44), id === 62 ? LIGHT : undefined);
    case 24: return uniform(sandstone(meta));
    case 25: return uniform(topSides(74, 75));
    case 26: return bed(meta);
    case 27:
    case 28:
    case 66: return [railShape(id, meta)];
    case 29:
    case 33:
    case 34: return pistonShape(id,meta);
    case 36: return [box(CUBE, 107, {solid:false, approximation:'Moving piston without a saved payload'})];
    case 35: return uniform(wool[meta]);
    case 43:
    case 44:
    case 125:
    case 126: {
      const faceTiles = id >= 125 ? planks[meta & 3] : stoneSlab[meta & 7] ?? 6;
      const bottom = meta & 8 ? 0.5 : 0;
      return id === 44 || id === 126 ? [box([0, bottom, 0, 1, bottom + 0.5, 1], faceTiles)] : uniform(faceTiles);
    }
    case 46: return uniform(topSides(8, 9, 10));
    case 47: return uniform(topSides(35, 4));
    case 50:
    case 75:
    case 76: {
      const tile = id === 50 ? 80 : id === 75 ? 115 : 99;
      return torch(tile, meta, id !== 75);
    }
    case 52: return uniform(65, {mode:'cutout'});
    case 54:
    case 130: return [box(chestCollision(id, neighbors), 3660 + Number(id === 130) * 18)];
    case 55: {
      const strength = (meta & 15) / 15;
      const tint = Math.round((strength ? .4 + .6 * strength : .3) * 255) << 16 |
        Math.round(Math.max(0,.7 * strength ** 2 - .5) * 255) << 8;
      return [box([0,0.0125,0,1,0.025,1],164,{mode:'cutout',solid:false,tint})];
    }
    case 58: return uniform(creativeBlock(58,0)[0]);
    case 60: return [box([0, 0, 0, 1, 0.9375, 1], topSides(2, meta > 0 ? 86 : 87))];
    case 63:
    case 68: return signGeometry(meta, id === 68);
    case 65: return [wallPlate(meta, 1, 0, 1, 0.125, 83, { mode: 'cutout', solid: false, climbable: true })];
    case 69: {
      const side = meta & 7;
      const pressed = Boolean(meta & 8);
      const base = [0.3125, 0, 0.25, 0.6875, 0.1875, 0.75];
      const shaft = pressed ? [0.4375, 0.125, 0.55, 0.5625, 0.38, 0.67] : [0.4375, 0.125, 0.33, 0.5625, 0.5, 0.45];
      if (side === 5 || side === 6) return [turnedBox(base, 16, side & 1, GROUND_DECOR), turnedBox(shaft, 4, side & 1, GROUND_DECOR)];
      if (side === 0 || side === 7) {
        const flip = ([x0, y0, z0, x1, y1, z1]) => [x0, 1 - y1, z0, x1, 1 - y0, z1];
        return [turnedBox(flip(base), 16, side & 1, GROUND_DECOR), turnedBox(flip(shaft), 4, side & 1, GROUND_DECOR)];
      }
      const mount = [5, 4, 3, 2][side - 1];
      return [wallPlate(mount, 0.375, 0.25, 0.75, 0.1875, 16, GROUND_DECOR),
        wallPlate(mount, 0.125, pressed ? 0.29 : 0.48, pressed ? 0.5 : 0.71, 0.375, 4, GROUND_DECOR)];
    }
    case 77:
    case 143: return [wallPlate(({1: 5, 2: 4, 3: 3, 4: 2})[meta & 7], 0.375, 0.375, 0.625,
      meta & 8 ? 0.0625 : 0.125, id === 77 ? 1 : 4, GROUND_DECOR)];
    case 70:
    case 72: return [box([0.0625, 0, 0.0625, 0.9375, meta & 1 ? 0.03125 : 0.0625, 0.9375], id === 70 ? 1 : 4, GROUND_DECOR)];
    case 78: return [box([0, 0, 0, 1, ((meta & 7) + 1) / 8, 1], 66, { solid: meta > 0 })];
    case 79: return uniform(67, { mode: 'blend' });
    case 81: return [box([0.0625, 0, 0.0625, 0.9375, 1, 0.9375], topSides(70, 69, 71))];
    case 84: return uniform(topSides(74, 75));
    case 85:
    case 113: return fence(id, neighbors);
    case 139: return wall(meta, neighbors);
    case 86:
    case 91: return uniform(creativeBlock(id,meta & 15)[0], id === 91 ? LIGHT : undefined);
    case 88: return [box([0, 0, 0, 1, 0.875, 1], 104)];
    case 89: return uniform(105, LIGHT);
    case 90: {
      const alongZ=meta===2 || meta===0 && [1,-1].some(dz=>unpack(neighbors?.(0,0,dz))[0]===90)
        && [1,-1].every(dx=>unpack(neighbors?.(dx,0,0))[0]!==90);
      const bounds=alongZ?[.375,0,0,.625,1,1]:[0,0,.375,1,1,.625];
      return [box(bounds,14,{mode:'blend',solid:false,emissive:true})];
    }
    case 92: return [box([0.0625 + (meta & 7) * 0.125, 0, 0.0625, 0.9375, 0.5, 0.9375], topSides(122, 121, 124))];
    case 93:
    case 94: return [box([0,0,0,1,.125,1],topSides(5,id === 94 ? 147 : 131),
      {...GROUND_DECOR,redPowerUv:[0,0,0,meta & 3,0,0]})];
    case 96: {
      const y = meta & 8 ? 0.8125 : 0;
      return [meta & 4 ? wallPlate([2, 3, 4, 5][meta & 3], 1, 0, 1, 0.1875, 84, GLASS)
        : box([0, y, 0, 1, y + 0.1875, 1], 84, GLASS)];
    }
    case 97: return uniform([1, 16, 54][meta] ?? 1);
    case 98: return uniform(stoneBrick[meta & 3]);
    case 99:
    case 100: return uniform(creativeBlock(id,meta & 15)[0]);
    case 103: return uniform(creativeBlock(103,0)[0]);
    case 101:
    case 102: return pane(id, neighbors);
    case 106: return vine(meta);
    case 107: return fenceGate(meta, neighbors);
    case 111: return [box([0.0625, 0, 0.0625, 0.9375, 0.015625, 0.9375], 76,
      { mode: 'cutout', solid: false, tint: WARM_LEAVES })];
    case 116: return [box([0, 0, 0, 1, 0.75, 1], topSides(182, 166, 37))];
    case 117: return [
      box([0.0625, 0, 0.0625, 0.9375, 0.125, 0.9375], 157),
      box([0.4375, 0.125, 0.4375, 0.5625, 0.9375, 0.5625], 156, { solid: false }),
    ];
    case 118: return [
      box([0.0625, 0, 0.0625, 0.9375, 0.3125, 0.9375], 154),
      box([0, 0.3125, 0, 1, 1, 0.125], 154), box([0, 0.3125, 0.875, 1, 1, 1], 154),
      box([0, 0.3125, 0.125, 0.125, 1, 0.875], 154), box([0.875, 0.3125, 0.125, 1, 1, 0.875], 154),
    ];
    case 119: return [box([0, 0, 0, 1, .75, 1], [-1, -1, -1, 37, -1, -1],
      {emissive:true, solid:false, approximation:'Static End portal surface'})];
    case 120: return [
      box([0, 0, 0, 1, .8125, 1], topSides(159, 158, 175)),
      ...(meta & 4 ? [box([.25, .8125, .25, .75, 1, .75], 174)] : []),
    ];
    case 122: {
      // The original RenderBlocks dragon egg draws eight centered tiers, from its top down.
      let top = 16;
      return [[2,1], [3,1], [4,1], [5,2], [6,3], [7,5], [6,2], [3,1]].map(([radius, height]) => {
        const bottom = top - height;
        const tier = box([(8 - radius) / 16, bottom / 16, (8 - radius) / 16,
          (8 + radius) / 16, top / 16, (8 + radius) / 16], 167);
        top = bottom;
        return tier;
      });
    }
    case 123:
    case 124: return uniform(id === 123 ? 211 : 212, id === 124 ? LIGHT : undefined);
    case 127: {
      const age = Math.min(meta >> 2, 2), radius = (4 + age * 2) / 32;
      return [turnedBox([.5 - radius, (7 - age * 2) / 16, .75 - 2 * radius, .5 + radius, .75, .75],
        [168, 169, 170][age], meta & 3, {mode:'cutout', solid:false, uv:'box'})];
    }
    case 131: return [
      wallPlate([2,5,3,4][meta & 3], .375, .25, .6, .125, 4, GROUND_DECOR),
      wallPlate([2,5,3,4][meta & 3], .1875, .375, .5625, .3125, 172, {mode:'cutout', solid:false, uv:'box'}),
    ];
    case 132: return tripwire(meta,neighbors);
    case 138: return [
      box([.125, .00625, .125, .875, .1875, .875], 37),
      box(CUBE, 49, GLASS),
      box([.1875, .1875, .1875, .8125, .875, .8125], 41),
    ];
    case 140: return flowerPotShape(pottedPlantKey(meta));
    case 145: return [
      turnedBox([0.125, 0, 0, 0.875, 0.25, 1], 215, meta & 1),
      turnedBox([0.25, 0.25, 0.1875, 0.75, 0.625, 0.8125], 215, meta & 1),
      turnedBox([0, 0.625, 0, 1, 1, 1], 215, meta & 1),
    ];
    case 2802:
    case 2803: return pane(id, neighbors, meta);
    default: return null;
  }
}

function registryShape(id, meta) {
  const source = creativeBlock(id, meta);
  if (!source) return null;
  const [faces, render, bounds, flags, emission, tint, hint] = source;
  const [opaque, normal, materialBlocks, liquid, tileEntity, blended] = [1, 2, 4, 8, 16, 32].map(bit => Boolean(flags & bit));
  const color = tint === 0xffffff ? undefined : tint;
  const twilightLeaves=id === 2164 || id === 2177;
  const material = {mode:blended ? 'blend' : opaque && !twilightLeaves ? 'opaque' : 'cutout', tint:color, emissive:emission > 0,
    solid:!liquid && (materialBlocks || normal || opaque)};
  if (render === 1 || render === 6 || render === 19 || hint === 'sprite') {
    return [box([.05, 0, .05, .95, 1, .95], faces[4], {...material, solid:false, mode:'cutout', kind:'cross', uv:'box'})];
  }
  if (render === 2) return torch(faces[4], meta, emission > 0);
  if (hint === 'slab') {
    const top = meta & 8 ? 1 : .5;
    return [box([0, top - .5, 0, 1, top, 1], faces, material)];
  }
  if (render === 67) return [box(bounds, [-1, -1, -1, faces[3], -1, -1], {...material, solid:false})];
  const exactBounds = bounds.every((value, i) => i < 3 || value > bounds[i - 3]) ? bounds : CUBE;
  const extended = render !== 0 && render !== 31 && ![71, 73, 81, 82].includes(render);
  const approximation = render < 0 || hint === 'model' || extended || tileEntity && !opaque
    ? 'Legacy renderer approximated from registered bounds and face textures' : undefined;
  return [box(exactBounds, faces, {...material, approximation})];
}

const simpleCache = new Map();
const neighborDependent = new Set([2, 8, 9, 10, 11, 54, 85, 90, 101, 102, 107, 113, 132, 139, 750, 1527, 2802, 2803, 4095,
  ...doorIds,releaseBlock.trappedChest,releaseBlock.stainedPane,releaseBlock.tallPlant,
  ...Array.from({length:24}, (_, i) => 2808 + i),
  ...Object.keys(STAIRS).map(Number), ...wool.map((_, color) => 4035 + color)]);
const dynamic = new Set([...neighborDependent, 144, 751, 753, 760, 761, 762, 763, 764, 765, 766, 767, 768, 2168,
  2240, 2248, 2250, 2252, 2253, 2254, 2255, 3254, 3255, 3256]);
const chiselMaterialShapes = new Map();
const jammyCubeTiles = 3880;
const chiselWater = box(CUBE, tiles.water, {mode:'blend', solid:false, fluid:'water'});
const chiselLava = box(CUBE, tiles.lava, {solid:false, emissive:true, fluid:'lava'});

function fullMaterialBox(shape) {
  return !shape.kind && !shape.angle && shape.x0 === 0 && shape.y0 === 0 && shape.z0 === 0 &&
    shape.x1 === 1 && shape.y1 === 1 && shape.z1 === 1 &&
    shape.faces.every(tile => Number.isInteger(tile) && tile >= 0 && tile < MAX_ATLAS_TILES);
}

export function chiselMaterialShape(key) {
  const match = typeof key === 'string' && key.length <= 24 && legacyKey.exec(key);
  if (!match) return null;
  const id = Number(match[1]), meta = Number(match[2]);
  if (key !== `legacy:${id}:${meta}` || meta > 15 || id > 4095 || id === 750) return null;
  // A fluid level controls the world surface, not the dimensions of a placed eighth.
  if (id === 8 || id === 9) return chiselWater;
  if (id === 10 || id === 11) return chiselLava;
  // The moving piston is a render fallback. Special models use independent UVs.
  if (id === 36 || id === 1526 || id === 3000 || id === 3001) return null;
  if (chiselMaterialShapes.has(key)) return chiselMaterialShapes.get(key);
  const result = jammyChiselCube(id, meta) ?? (id === 88 ? box(CUBE, shapeFor(key)[0].faces) :
    shapeFor(key).find(shape => fullMaterialBox(shape) && shape.approximation !== 'Unknown legacy block definition')) ?? null;
  chiselMaterialShapes.set(key, result);
  return result;
}

function jammyChiselCube(id, meta) {
  let variant;
  if (id === 201 && meta < 8) variant = meta >> 2;
  else if (id === 205 && meta >= 8 && meta < 12) variant = 2;
  else if (id === 206 && meta >= 4 && meta < 8) variant = 3;
  else if (id === 208 && meta === 12) variant = 4;
  else return null;
  const firstTile = jammyCubeTiles + variant * 12;
  const heading = meta & 3;
  const cap = firstTile + (heading ? 4 + heading * 2 : 2);
  return turnedBox(CUBE, [firstTile, firstTile + 1, cap, cap + 1, firstTile + 4, firstTile + 5], -heading, GLASS);
}

export function creativeIcon(entry) {
  const part = entry.part;
  if (part) return {tile:covers[part.material] ?? tiles.unknown};
  const key = entry.blockKey ?? entry.key;
  const [id, meta] = unpack(key);
  if (id === 768) return {tile:tiles.redPowerLighting + (entry.lit ? 32 : 16) + ((entry.data?.color ?? meta) & 15)};
  if (id === 119) return {tile:37};
  if (id >= 756 && id <= 759) return {tile:tiles.redPowerLighting + (id === 756 || id === 758 ? 32 : 16) + meta};
  if (id === 219 || id === 220) return {tile:tiles.furniture + (id === 219 ? 1 : 0)};
  if (id >= 213 && id <= 217) return {tile:tiles.armchair + (meta >> 2) * 64 + 1};
  const shape = (id === 79 && meta > 0 ? registryShape(id, meta) : null) ?? vanillaShape(id, meta) ?? specialShape(id, meta, key);
  const spec = creativeBlock(id, meta);
  const piece = shape?.[0];
  const face = piece?.kind === 'cross' ? 0 : [4, 5, 0, 1, 3, 2].find(f => (piece?.faces?.[f] ?? -1) >= 0) ?? 4;
  return {tile:piece?.faces?.[face] ?? spec?.[0][face] ?? tiles.unknown,
    top:piece?.faces?.[3] ?? spec?.[0][3], east:piece?.faces?.[1] ?? spec?.[0][1],
    tint:piece?.tintFaces?.[face] ?? piece?.tint ?? spec?.[5]};
}

export function shapeDependsOnNeighbors(cell) {
  const [id, meta] = unpack(cell);
  return neighborDependent.has(id) && (id !== 750 || meta !== 0);
}

export function neighborCollisionShapeDependsOn(cell) {
  const [id, meta] = unpack(cell);
  return id===54 || id===releaseBlock.trappedChest || isDoor(id) || isFence(id) || isPane(id) || id===139 ||
    stairTiles(id) !== undefined || id === 750 && meta !== 0 && meta !== 8 && !wireMetadata.has(meta);
}

export function shapeFor(cell, neighbors) {
  const key = keyOf(cell);
  const layered=layeredCoverVolume(cell);
  if (layered) return layeredSelection(layered);
  if (key === voxelKey) return voxelSelectionBoxes(cell.voxels);
  if (key === 'game:switch') return [box([0.375, 0.25, 0.75, 0.625, 0.65, 1], 96, GROUND_DECOR)];
  if (key === 'game:door') return [box([0, 0, 0.40625, 1, 1, 0.59375], 97, GLASS)];
  if (key === mailboxKey) return mailboxShapes[(cell?.object?.data?.Rot ?? 0)&3];
  if (key === 'air') return AIR;
  if (key.startsWith('cover-material:')) {
    const material = Number(key.slice(15));
    return uniform(covers[material] ?? cobble, material === 7 ? GLASS : undefined);
  }
  const [id, meta] = unpack(cell);
  if (id === 0) return AIR;
  if (id === 96 && hasHatchRung(cell)) {
    return [...vanillaShape(id, meta, neighbors), ...vanillaShape(65, westCellarLadder, neighbors)];
  }
  const pottedPlant=id===flowerPot && cell?.object && releasedPlantInPot(cell);
  if (pottedPlant) return flowerPotShape(pottedPlant);
  const cacheable = !dynamic.has(id) && !key.startsWith('cover:');
  if (cacheable && simpleCache.has(key)) return simpleCache.get(key);
  const result = (id === 79 && meta > 0 ? registryShape(id, meta) : null) ?? vanillaShape(id, meta, neighbors) ??
    specialShape(id, meta, cell, neighbors) ?? registryShape(id, meta)
    ?? uniform(tiles.unknown, { approximation: 'Unknown legacy block definition' });
  if (cacheable) simpleCache.set(key, result);
  return result;
}

export function itemShapeFor(cell) {
  const [id,meta]=unpack(cell);
  if (id === 751 && meta === 3) return rotatedRedPowerAppliance([3,0,1,2,1,1],0,3206);
  const shapes = shapeFor(cell);
  // The source inventory renderer can draw a decal without any world neighbors.
  return shapes[0]?.decal ? (registryShape(id,meta) ?? shapes) : shapes;
}

const frameCollision = [box(CUBE, tiles.redPowerMachine + 1)];
const brewingStandCollision = [box([0, 0, 0, 1, 0.125, 1], 157),
  box([0.4375, 0, 0.4375, 0.5625, 0.875, 0.5625], 156)];
const wireMetadata = new Set([1, 2, 3, 5]);
const wirePostCollision = box(jacketBounds, tiles.redPowerWire + 1);
const solidCache = new WeakMap();

function wallBounds(links, top) {
  if (straightWall(links)) return barrierBounds(links, .3125, .6875, top ?? .8125);
  return barrierBounds(links, .25, .75, top ?? 1);
}

export function selectionFor(cell, neighbors) {
  const [id, meta] = unpack(cell);
  if (id === 63) {
    const angle = meta * Math.PI / 8;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    return standingSignMesh(cell).map(({x0, x1, y0, y1, z0, z1}) => {
      const x = ((x1 - x0) * cos + (z1 - z0) * sin) / 2;
      const z = ((x1 - x0) * sin + (z1 - z0) * cos) / 2;
      return box([.5 - x, y0, .5 - z, .5 + x, y1, .5 + z], tiles.sign, GROUND_DECOR);
    });
  }
  if (isCandle(id)) return candleSelection(id, meta);
  if (isTwilightCritter(id) && (meta & 7) >= 1 && (meta & 7) <= 6) return shapeFor(cell, neighbors);
  if (isFence(id)) return [box(barrierBounds(barrierLinks(id, neighbors), .375, .625, 1), fenceTile(id))];
  if (id === 139) return [box(wallBounds(barrierLinks(id, neighbors)), wallTile(meta))];
  if (isPane(id)) return [box(barrierBounds(paneLinks(id, neighbors), .4375, .5625, 1), paneFace(id))];
  if (id === 107) return [turnedBox([0, 0, .375, 1, 1, .625], 4, meta & 1)];
  const source = creativeBlock(id, meta);
  if (source && source[6] === 'sprite' && source[1] !== 79) return [box([.375, .15, .375, .625, .4, .625], source[0], GROUND_DECOR)];
  // The legacy stair ray trace uses the six octants of the ordinary step even at corners.
  if (stairTiles(id) !== undefined) return stairs(id, meta);
  return shapeFor(cell, neighbors);
}

export function collisionFor(cell, neighbors) {
  const layered=layeredCoverVolume(cell);
  if (layered) return layeredCollision(layered);
  if (keyOf(cell) === voxelKey) return voxelCollisionBoxes(cell.voxels);
  const [id, meta] = unpack(cell);
  // BlockTFHedge lowers the hedge collision top by one sixteenth; darkwood leaves use a full cube.
  if (id === 2166 && meta === 0) return [{...shapeFor(cell)[0], y1: 15 / 16}];
  if (id === 2168) return [fireflyJarCollision];
  if (id === 765) return frameCollision;
  if (id === 768) return shapedLampCollision;
  if (id === 117) return brewingStandCollision;
  if (id === 122) return [box([.0625, 0, .0625, .9375, 1, .9375], 167)];
  if (id === 138) return [box(CUBE, 49)];
  if (id === 1526) return [box(CUBE, creativeBlock(id, meta)[0])];
  if (id === 92) {
    const [cake] = shapeFor(cell);
    return [{...cake, y1: 7 / 16}];
  }
  if (id === 3249) return [{...shapeFor(cell)[0], y1: 7 / 16}];
  if (isFence(id)) {
    const [west,east,north,south] = barrierLinks(id,neighbors);
    const tile = fenceTile(id);
    const result = [];
    if (north || south) result.push(box([.375,0,north ? 0 : .375,.625,1.5,south ? 1 : .625],tile));
    if (west || east || !result.length) result.push(box([west ? 0 : .375,0,.375,east ? 1 : .625,1.5,.625],tile));
    return result;
  }
  if (id === 139) return [box(wallBounds(barrierLinks(id, neighbors), 1.5), wallTile(meta))];
  if (isPane(id)) {
    const result = [];
    for (const [axis, [begin, end]] of paneArms(paneLinks(id, neighbors)).entries()) {
      if (begin < end) result.push(box(paneBounds(axis, begin, end), paneFace(id)));
    }
    return result;
  }
  if (id === 107) return meta & 4 ? AIR : [turnedBox([0,0,0.375,1,1.5,0.625], 4, meta & 1)];
  if (id === 750 && wireMetadata.has(meta)) {
    const parts = coverBoxes(Array.isArray(cell?.parts) ? cell.parts : AIR, false);
    const data = cell?.object?.data ?? cell?.object ?? cell?.data;
    // RedPower TileWiring exposes covers and the center post as solid parts.
    return data?.cons & 64 ? [...parts, wirePostCollision] : parts;
  }
  const shape = shapeFor(cell, neighbors);
  if (!solidCache.has(shape)) {
    solidCache.set(shape, shape.every(part => part.solid) ? shape : shape.filter(part => part.solid));
  }
  return solidCache.get(shape);
}
