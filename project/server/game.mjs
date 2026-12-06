import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { displayObject, cellAddress } from './base.mjs';
import { RequestError } from './errors.mjs';
import { createMovementChannel } from './movement-channel.mjs';
import {readEye} from './presence.mjs';
import { registerMechanics } from './mechanics.mjs';
import { PLAYER, physics } from './physics.mjs';
import { createMinecarts } from './minecarts.mjs';
import { createDroppedItems } from './dropped-items.mjs';
import {createReleaseStorage} from './vanilla-release-storage.mjs';
import {createFurnaces} from './furnaces.mjs';
import {isFurnace} from '../world/furnace-rules.mjs';
import {boneMeal} from '../world/release-trees.mjs';
import {logIds,plantSapling} from '../world/plant-life.mjs';
import {isPlantTickCell,knownPlantSupport,markLeavesForDecay,planBoneMeal,planPlantTick} from './plant-ticks.mjs';
import {createEnvironmentLight,createEnvironmentTicks,isEnvironmentTickCandidate} from './environment-ticks.mjs';
import {createFallingBlocks,isFallingBlock} from './falling-blocks.mjs';
import {createTntSimulation,explosionDamage,isTnt} from './explosions.mjs';
import {redstone} from './redstone.mjs';
import {createRandomWorldTicks} from './random-world-ticks.mjs';
import { createFluidSimulation } from './fluids.mjs';
import { createInventory, inventoryInput, isInventoryAction } from './inventory.mjs';
import {offhandAppearance} from '../world/item-appearance.mjs';
import {itemStackPortion} from '../world/item-stack.mjs';
import { containerActions, containerInput, createContainers } from './containers.mjs';
import {bagOpenInput,bagMoveInput,createBags} from './bags.mjs';
import { withoutContainerContents } from '../world/containers.mjs';
import {hasMailboxMail,mailboxKey,mailboxType} from '../world/mailbox.mjs';
import { basicRecipes,classifyTool,harvestRule,hoedCell,meleeDamage } from '../world/survival-tools.mjs';
import {createHeldItems} from './held-items.mjs';
import { createBoats } from './boats.mjs';
import { createItemFrames } from './item-frames.mjs';
import { guidedMicroblock, isMicroblockCell, isMicroPart, microblockAddition, microblockKey, microblockPattern,
  microblockRemoval, PART_SLOT_LIMIT, publicMicroPart } from '../world/microblocks.mjs';
import { BED_SURFACE_HEIGHT, chiselMaterialShape, coverBoxes } from '../world/geometry.mjs';
import { CRAWL_SPEED, FLIGHT_SPRINT_SPEED, FREE_FALL_START_SPEED, GROUND_SPRINT_SPEED, MINECRAFT_JUMP_HEIGHT, POSITION_BATCH_LIMIT, POSITION_FLIGHT_DROP_LIMIT, POSITION_STEP_LIMIT,
  POSITION_TRAIL_LIMIT, POSITION_VERTICAL_STEP_LIMIT, WORLD_GRAVITY, flightPositionCost, isPlayerStance,
  playerBody } from '../world/player-body.mjs';
import { bedMate, seatFor, SEATED_EYE, SEATED_HEIGHT } from '../world/seats.mjs';
import { isRideableMinecart, minecartHit, minecartSeat } from '../world/minecarts.mjs';
import { isRideableBoat,boatHeading,boatHit,boatSeat } from '../world/boats.mjs';
import { pistonHead } from './pistons.mjs';
import { orientedRail, railFor } from '../world/rails.mjs';
import { blockKey, blockState, buttonDuration, jammyAppliance, pressurePlate, relatedBlockStates, signalSides, weightedPlate } from '../world/block-interactions.mjs';
import {doorClearance,doorIds,doorItem,doorOrientation,doorPair,isDoor} from '../world/doors.mjs';
import {releaseBlock,releaseSlabMerge,vanillaReleaseStateKeys} from '../world/vanilla-release.mjs';
import { CREATIVE_BOAT_KEY,CREATIVE_FRAME_KEY,CREATIVE_INVISIBLE_FRAME_KEY,CREATIVE_MINECART_KEY,itemPlacementCells,shapedLampData,
  signItemKey,signPlacementCell } from '../world/creative-items.mjs';
import { fluidAt, fluidCurrent, liquidLevel, movementMedium } from '../world/block-movement.mjs';
import { canLogLiquid, liquidCavity, liquidCell, liquidKind } from '../world/logged-fluid.mjs';
import { FAKE_WATER, bucketKeys, fluidState, fluidSurface, plantBlock } from '../world/fluid-state.mjs';
import { isChiselMaterial, voxelBrush, voxelKey, voxelMaterialAt, voxelPieceAt, voxelRemovalBrush, voxelSelectionBoxes,
  VOXEL_COUNT, VOXEL_MATERIAL_LIMIT, writeVoxelBrush } from '../world/voxel-chisel.mjs';
import {chiselShapeRotationCount,isChiselShape,shapedChiselBrush} from '../world/chisel-shapes.mjs';
import {shapedChiselCut} from '../world/chisel-strokes.mjs';
import { chiselMaterialKey, chiselPlacementAtHit, chiselSourceVolume, chiselVoxelAtHit } from '../world/chisel-surface.mjs';
import {JUMP_CHARGE_BONUS,JUMP_CHARGE_LIMIT,JUMP_CHARGE_RECHARGE_MS,MAGIC_TELEPORT_COOLDOWN_MS,MAGIC_TELEPORT_HORIZONTAL,
  MAGIC_TELEPORT_VERTICAL,ponyAbilities} from '../world/pony-abilities.mjs';
import {grassBlock, isTreeLog, plainDirt} from '../world/tree-logs.mjs';
import {cakeBlock, decorationContents, flowerPot, glassJar, jarInsert,
  pottedPlantMeta,releasePottedPlantKey,workbenchBlock} from '../world/decorative-blocks.mjs';
import {orientPlacedBlock,orientWallAttachment,placementFace,placementHeading,placementRotation} from '../world/placement-heading.mjs';
import {orientedLightPlacement} from '../world/placement-lighting.mjs';
import {modWallPlacement,orientModBlock,orientModObject} from '../world/placement-mods.mjs';
import {craftingTableRecipe,matchWorkbench,workbenchRecipes} from '../world/workbench-recipes.mjs';
import {craftStack,craftingIngredientKey} from '../world/crafting-catalog.mjs';
import {craftWorkbenchGrid,craftingInventoryStack} from './workbench-grid.mjs';
import {paintingItemKey} from '../world/paintings.mjs';
import {seedPlant,seedSoil,seedSpiral} from '../world/seed-plants.mjs';
import {auditContainer,createWorldActionAudit} from './world-action-audit.mjs';

const partActions = new Set(['copy_part', 'place_part', 'remove_part']);
const voxelActions = new Set(['copy_voxel', 'place_voxel', 'remove_voxel']);
const liquidActions = new Set(['place_liquid', 'remove_liquid', 'copy_liquid', 'scoop_liquid']);
const dryOnlyActions = new Set(['remove', 'remove_microblocks', 'place_part', 'remove_part', 'place_voxel', 'remove_voxel']);
const frameActions = new Set(['frame_item','frame_use','frame_remove']);
const itemPlacements = new Set(['place','place_part','place_voxel','place_liquid','place_frame','frame_item','place_minecart','place_boat']);
const unlimitedActions = new Set(['inventory_copy','inventory_give','inventory_clone','copy','copy_part','copy_voxel','copy_liquid']);
const vehiclePlacements = new Map([['place_minecart',CREATIVE_MINECART_KEY],['place_boat',CREATIVE_BOAT_KEY]]);
const vehicleRemovals = new Map([['remove_minecart','not_a_minecart'],['remove_boat','not_a_boat']]);
const actions = new Set(['place', 'remove', 'remove_microblocks', 'copy', 'interact', 'edit_sign', ...containerActions,
  'bag_plant','plant_seed','place_frame', ...vehiclePlacements.keys(), ...vehicleRemovals.keys(), ...frameActions, ...partActions, ...voxelActions, ...liquidActions]);
const axes = ['x', 'y', 'z'];
const faceOffsets = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
const bedDirections = [[0,1], [-1,0], [0,-1], [1,0]];
const pairedBlocks = new Set([26,...doorIds]);
const signBlocks = new Set([63, 68]);
const mountingMeta = [0, 5, 4, 3, 2, 1];
const MOVEMENT_GRACE = 0.24;
const RUN_SPEED = FLIGHT_SPRINT_SPEED + 1;
const MAX_ACTIVE_IDLE_MS = 30000;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,100}$/;
const actionRate = {player:24,playerBurst:48,total:192,totalBurst:384};
const receiptCleanupInterval=60_000;
const lavaDamageInterval=1000;
const jumpValidationHeight=1.4; // The regular tick-based jump reaches 1.252 blocks.
const magicRetryMs=500;
function potentialLogGround({x,y,z,cell}) {
  if (cell===plainDirt) return {x,y,z};
  if (isTreeLog(cell)) return {x,y:y-1,z};
  return null;
}

function point(input, integers = false) {
  const valid = integers ? Number.isSafeInteger : Number.isFinite;
  if (!input || axes.some(axis => !valid(input[axis]))) throw new RequestError(400, 'invalid_coordinates');
  return { x: input.x, y: input.y, z: input.z };
}

function trailPoint(input) {
  if (!Array.isArray(input) || ![3,4,5].includes(input.length) || input.length >= 4 && !isPlayerStance(input[3]) ||
      input.length === 5 && input[4] !== true) {
    throw new RequestError(400, 'invalid_position_trail');
  }
  return {...point({x:input[0], y:input[1], z:input[2]}), stance:input[3], chargedJump:input[4]};
}

const samePoint = (left, right) => axes.every(axis => left[axis] === right[axis]);
const npcBody = ({scale}) => ({halfWidth:Math.min(.54,.26*scale),height:Math.min(3.6,1.38*scale)});
const slotNumber = value => Number.isInteger(value) && value >= 0 && value < PART_SLOT_LIMIT;

function normalizeAction(body) {
  if (typeof body.requestId !== 'string' || !REQUEST_ID.test(body.requestId)) throw new RequestError(400, 'invalid_request_id');
  if (body.type==='bag_open') return bagOpenInput(body,{type:body.type});
  if (body.type==='bag_move') return bagMoveInput(body,{type:body.type});
  if (isInventoryAction(body.type)) {
    return inventoryInput(body, {type:body.type, ...(body.eye !== undefined && {eye:readEye(body.eye)})});
  }
  if (!actions.has(body.type)) throw new RequestError(400, 'unknown_action');
  if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) throw new RequestError(400, 'invalid_revision');
  const input = { type: body.type, ...point(body, true), expectedRevision: body.expectedRevision };
  if (body.eye !== undefined) input.eye = readEye(body.eye);
  if (vehiclePlacements.has(body.type)) {
    if (body.creativeItem !== vehiclePlacements.get(body.type)) throw new RequestError(400,'unknown_cell_type');
    input.creativeItem = body.creativeItem;
  } else if (body.type === 'place_frame' || body.type === 'frame_item') {
    if (body.type === 'place_frame' && ![CREATIVE_FRAME_KEY,CREATIVE_INVISIBLE_FRAME_KEY,paintingItemKey].includes(body.creativeItem) ||
        body.creativeItem !== undefined && !/^creative:\d{1,5}:\d{1,5}$/.test(body.creativeItem)) {
      throw new RequestError(400,'unknown_cell_type');
    }
    if (body.creativeItem !== undefined) input.creativeItem = body.creativeItem;
    if (body.type === 'frame_item' && body.cell !== undefined) {
      if (typeof body.cell !== 'string' || !/^legacy:\d{1,4}:\d{1,2}$/.test(body.cell)) throw new RequestError(400,'invalid_cell');
      input.cell = body.cell;
    }
  } else if (body.creativeItem !== undefined) {
    const placeableItem=body.type==='place' && (body.creativeItem===signItemKey || itemPlacementCells.has(body.creativeItem));
    if (!placeableItem && (!['place','place_part'].includes(body.type) || typeof body.creativeItem !== 'string' ||
        !/^creative:(?:750|753|768):\d{1,5}$/.test(body.creativeItem))) throw new RequestError(400, 'unknown_cell_type');
    input.creativeItem = body.creativeItem;
  }
  if (body.hit !== undefined) input.hit = point(body.hit);
  if ((body.type==='bag_plant'||body.type==='plant_seed') && !input.hit) throw new RequestError(400,'invalid_coordinates');
  if (vehicleRemovals.has(body.type) || frameActions.has(body.type)) {
    if (typeof body.entity !== 'string' || body.entity.length > 160) {
      throw new RequestError(400,vehicleRemovals.get(body.type) ?? 'not_a_frame');
    }
    input.entity = body.entity;
  }
  if ((vehiclePlacements.has(body.type) || vehicleRemovals.has(body.type) ||
      body.type === 'place_frame' || frameActions.has(body.type)) && !input.hit) {
    throw new RequestError(400,'invalid_coordinates');
  }
  if (body.type === 'remove_microblocks' && !input.hit) throw new RequestError(400, 'invalid_coordinates');
  if (liquidActions.has(body.type)) {
    if (!input.hit) throw new RequestError(400, 'invalid_coordinates');
    if (body.type === 'place_liquid') {
      if (typeof body.cell !== 'string' || body.cell.length > 128 || !liquidKind(body.cell)) throw new RequestError(400, 'invalid_cell');
      input.cell = body.cell;
      if (body.creative === true) input.creative = true;
    }
  }
  if ((['interact','place','place_frame'].includes(body.type) || vehiclePlacements.has(body.type)) && body.yaw !== undefined) {
    if (!Number.isFinite(body.yaw)) throw new RequestError(400, 'invalid_heading');
    input.yaw = body.yaw % (2 * Math.PI);
  }
  if (body.type === 'place' && body.pitch !== undefined) {
    if (!Number.isFinite(body.pitch) || Math.abs(body.pitch) > Math.PI / 2) throw new RequestError(400,'invalid_heading');
    input.pitch = body.pitch;
  }
  if (body.type === 'interact' && body.sneaking !== undefined) {
    if (typeof body.sneaking !== 'boolean') throw new RequestError(400, 'invalid_modifier');
    if (body.sneaking) input.sneaking = true;
  }
  if (body.type === 'interact') {
    if (body.heldItem !== undefined) {
      if (typeof body.heldItem !== 'string' || !/^creative:\d{1,5}:\d{1,5}$/.test(body.heldItem)) {
        throw new RequestError(400,'unknown_cell_type');
      }
      input.heldItem = body.heldItem;
    }
    if (body.heldCell !== undefined) {
      if (typeof body.heldCell !== 'string' || !/^legacy:\d{1,4}:\d{1,2}$/.test(body.heldCell)) {
        throw new RequestError(400,'invalid_cell');
      }
      input.heldCell = body.heldCell;
    }
  }
  if (body.type === 'edit_sign') {
    if (!Array.isArray(body.lines) || body.lines.length !== 4 ||
        body.lines.some(line => typeof line !== 'string' || line.length > 80 || /[\u0000-\u001f\u007f]/.test(line))) {
      throw new RequestError(400, 'invalid_sign_text');
    }
    input.lines = body.lines;
  }
  if (body.type === 'place') {
    if (typeof body.cell !== 'string' || body.cell.length > 128) throw new RequestError(400, 'invalid_cell');
    input.cell = body.cell;
    if (body.creative === true) input.creative = true;
    if (body.turns !== undefined) {
      if (!Number.isInteger(body.turns) || body.turns < 0 || body.turns > 3) throw new RequestError(400, 'invalid_heading');
      if (body.turns) input.turns = body.turns;
    }
    if (body.against !== undefined) input.against = point(body.against, true);
  }
  if (partActions.has(body.type)) {
    if (!input.hit) throw new RequestError(400, 'invalid_coordinates');
    if (body.type === 'place_part') {
      if (!isMicroPart(body.part)) throw new RequestError(400, 'invalid_part');
      if (input.creativeItem && !body.part.bounds) throw new RequestError(400, 'invalid_part');
      input.part = publicMicroPart({...body.part, layer:0});
      if (body.part.bounds) {
        if (!Number.isInteger(body.orientation) || body.orientation < 0 || body.orientation >= 24) {
          throw new RequestError(400, 'invalid_heading');
        }
        input.orientation = body.orientation;
      }
      input.against = point(body.against, true);
      if (body.against.partSlot !== undefined) {
        if (!slotNumber(body.against.partSlot)) throw new RequestError(400, 'invalid_part');
        input.against.partSlot = body.against.partSlot;
      }
    } else {
      if (!slotNumber(body.partSlot)) throw new RequestError(400, 'invalid_part');
      input.partSlot = body.partSlot;
    }
  }
  if (voxelActions.has(body.type)) {
    if (!input.hit) throw new RequestError(400, 'invalid_coordinates');
    if (!Number.isInteger(body.voxel) || body.voxel < 0 || body.voxel >= VOXEL_COUNT) {
      throw new RequestError(400, 'invalid_voxel');
    }
    input.voxel = body.voxel;
    if (body.brush !== undefined) {
      const {id,size,rotation=0} = body.brush ?? {};
      if (body.type === 'copy_voxel' || body.size !== undefined || typeof id !== 'string' || !isChiselShape(id,size) ||
          !Number.isInteger(rotation) || rotation < 0 || rotation >= chiselShapeRotationCount(id)) {
        throw new RequestError(400,'invalid_voxel');
      }
      input.brush = {id,size,rotation};
    }
    if (body.type !== 'copy_voxel' && body.size !== undefined) {
      if (body.size !== 1 && body.size !== 2) throw new RequestError(400, 'invalid_voxel');
      if (body.size === 2) input.size = 2;
    }
    if (body.type === 'place_voxel') {
      if (typeof body.material !== 'string' || body.material.length > 128) throw new RequestError(400, 'invalid_material');
      input.material = body.material;
      input.against = point(body.against, true);
      if (body.against.partSlot !== undefined) {
        if (!slotNumber(body.against.partSlot)) throw new RequestError(400, 'invalid_part');
        input.against.partSlot = body.against.partSlot;
      }
    }
  }
  return containerActions.has(body.type) ? containerInput(body,input) : input;
}

function signObject(position, lines, original) {
  const text = Object.fromEntries(lines.map((line, index) => [`Text${index + 1}`, line]));
  return {type:'Sign', position, key:`tile:${position.join(':')}`, data:{...original?.data, ...text}};
}

export function newCreativeObject(key, position, input, item) {
  if (key===mailboxKey) return {type:mailboxType,position,key:`tile:${position.join(':')}`,
    data:{Rot:placementHeading(input.yaw??0)}};
  const [id, meta] = blockState(key);
  let type = jammyAppliance(id, meta) ? 'JammyAppliance' : id === 2255 ? 'WeaponCaseTile' : id === 23 ? 'Trap' : null;
  let data = {};
  if ([releaseBlock.trappedChest,releaseBlock.hopper,releaseBlock.dropper].includes(id)) {
    type = id===releaseBlock.trappedChest ? 'Chest' : id===releaseBlock.hopper ? 'Hopper' : 'Dropper';
    data={Items:[]};
  }
  if (id===glassJar) {
    type='FireflyJar';
    data={jarContent:'empty'};
  }
  const [x,y,z]=position;
  const face=placementFace({x,y,z},input.against);
  const mount = face >= 0 ? face ^ 1 : 0;
  if (id === 750 && [1,2,3,5,12].includes(meta)) {
    type = ({1:'Redwire',2:'InsRedwire',3:'RedCable',5:'Bluewire',12:'RPConRibbon'})[meta];
    data = item?.kind === 'jacket' ? {cons:64, post:item.damage & 255, md:0, pwr:0} :
      {cons:1 << mount, md:item?.damage & 255, pwr:0};
  }
  if (id === 750 && meta >= 7 && meta <= 11) type = (['RPPipe','RPTube','RPRSTube','RPRTube','RPMTube'])[meta - 7];
  if (id === 753) {
    type = 'RPLogic';
    data = {sid:item?.damage & 255, rot:mount << 2, ps:0};
  }
  if (id === 768) {
    type = 'RPShLamp';
    data = shapedLampData(item?.damage ?? meta, mount);
  }
  return type ? {type, position, key:`tile:${position.join(':')}`, data} : null;
}

export function createGame(base, store, geometry, {
  clock = () => performance.timeOrigin + performance.now(), modules, allowRemoval = false, models, creativeBlocks = new Set(),
  creativeItems = new Map(), playerSize = () => 'normal', playerPonyType = () => 'earth',
  survival, survivalChanged, persistPositions = false, auditItemName = key=>creativeItems.get(key)?.name,
  daylight, npcPlateEntities, canApproveText, growthTicks, randomWorld=Math.random, coldBiome,
} = {}) {
  const positions = new Map();
  const flightPreferences = new Map();
  const jumpReadyAt = new Map();
  const magicReadyAt = new Map();
  const magicAttempts = new Map();
  const movementChannel = createMovementChannel(player=>({
    position:playerAt(player), stance:stanceFor(player), seat:publicSeat(player),
    ...abilityState(player),
  }));
  const eyes = new Map();
  const spectators = new Set();
  const seats = new Map();
  const lavaDamageAt = new Map();
  const actionBudgets=new Map();
  const globalActionBudget={tokens:actionRate.totalBurst,at:clock()};
  let nextReceiptCleanup=0;
  let occupiedDetectors = new Map();
  const mechanics = modules ?? registerMechanics(base, store, geometry);
  const [sx, sy, sz] = base.manifest.spawn;
  const spawn = Object.freeze({ x: sx, y: sy, z: sz });
  const {minY,maxY} = base.manifest.bounds;
  const maximumFallSpeed = Math.sqrt(FREE_FALL_START_SPEED ** 2 + 2 * WORLD_GRAVITY * (maxY + 1 - minY));
  const diagnostic = mechanics.find(module => module.id === 'diagnostic');
  const catalog = new Set([...(base.catalog ?? []), ...creativeBlocks, ...vanillaReleaseStateKeys]);
  if ([...catalog].some(isFurnace)) {
    for (const id of [61,62]) for (let meta=0;meta<16;meta++) catalog.add(blockKey(id,meta));
  }
  catalog.add('legacy:9:0');
  catalog.add('legacy:11:0');
  for (const item of creativeItems.values()) if (item.blockKey) catalog.add(item.blockKey);
  for (const id of doorIds.slice(2)) for (let meta=0;meta<16;meta++) catalog.add(blockKey(id,meta));
  if (catalog.has(plainDirt)) catalog.add(grassBlock);
  for (const key of creativeBlocks) {
    const [id] = blockState(key);
    for (const variant of relatedBlockStates(key)) catalog.add(variant);
    if (pairedBlocks.has(id)) for (let meta = 0; meta < 16; meta++) catalog.add(blockKey(id, meta));
  }
  for (const id of [23,29,33,50,69,70,72,75,76,77,93,94,143]) {
    if ([...catalog].some(key => blockState(key)[0] === id)) {
      for (let meta = 0; meta < 16; meta++) catalog.add(blockKey(id,meta));
    }
  }
  for (let meta = 0; meta < 16; meta++) catalog.add(blockKey(34,meta));
  for (const id of [8,9,10,11]) for (let meta=0;meta<16;meta++) catalog.add(blockKey(id,meta));
  catalog.add(FAKE_WATER);
  if ([...catalog].some(key => signBlocks.has(blockState(key)[0]))) {
    for (let meta = 0; meta < 16; meta++) catalog.add(blockKey(63, meta));
    for (let meta = 2; meta <= 5; meta++) catalog.add(blockKey(68, meta));
  }
  const reserved = (x, y, z) => mechanics.some(module => module.reserved?.(x, y, z));
  const spawnProtected = (x, y, z) => x === Math.floor(sx) && z === Math.floor(sz)
    && y >= Math.floor(sy) && y <= Math.floor(sy + PLAYER.height);
  const originalAt = (x, y, z) => JSON.stringify(base.getCell(x, y, z));
  const conflicts = store.rebase({...base, catalog}, reserved, originalAt);
  const savedEdits = store.edits();
  occupiedDetectors = new Map(savedEdits.filter(cell => {
    const [id,meta] = blockState(cell);
    return id === 28 && Boolean(meta & 8);
  }).map(({x,y,z}) => [cellAddress(x,y,z),[x,y,z]]));

  const snapshotCells = () => mechanics.flatMap(module => module.snapshot?.() ?? []);
  // A recovered save may have a different history, even at the same revision.
  const snapshotEpoch = randomUUID();
  const releaseHoppers = new Map(savedEdits.filter(cell=>blockState(cell)[0]===releaseBlock.hopper)
    .map(({x,y,z})=>[cellAddress(x,y,z),[x,y,z]]));
  const worldStarted=clock();
  const candidate=cell=>isPlantTickCell(cell)||isEnvironmentTickCandidate(cell);
  const randomTicks=createRandomWorldTicks({ticks:growthTicks??(()=>Math.max(0,clock()-worldStarted)/100),
    clock,random:randomWorld,loadedSections:base.loadedTickSections,candidate});
  randomTicks.track(savedEdits);
  const pendingLeafDecay=new Map();
  const farmlandPeak=new Map(),pendingTrampling=new Map();
  const settlingSand=new Map(savedEdits.filter(isFallingBlock).map(({x,y,z})=>[cellAddress(x,y,z),[x,y,z]]));
  const fallingScope='falling-blocks';
  let fallingInFlight=store.getState(fallingScope,'','pending')?.value??[];
  const tntScope='primed-tnt';
  let primedTnt=store.getState(tntScope,'','pending')?.value??[];
  const tntSignals=new Map(savedEdits.filter(isTnt).map(({x,y,z})=>[cellAddress(x,y,z),[x,y,z]]));
  let fallingTick=settlingSand.size?clock()+100:Infinity;
  const daylightPoints = new Map(savedEdits.filter(cell=>blockState(cell)[0]===releaseBlock.daylight)
    .map(({x,y,z})=>[cellAddress(x,y,z),[x,y,z]]));
  const originalWeightedPlates=[...(base.catalog??[])].some(cell=>weightedPlate(blockState(cell)[0]));
  const placedWeightedPlates=new Set(savedEdits.filter(cell=>weightedPlate(blockState(cell)[0]))
    .map(({x,y,z})=>cellAddress(x,y,z)));
  const trappedViewers=new Map(), stoppedViewers=new Set();
  const staleTraps=new Map(savedEdits.filter(cell=>blockState(cell)[0]===146&&
    (cell.object?.data?.TrappedPower||cell.object?.data?.open)).map(({x,y,z})=>[cellAddress(x,y,z),[x,y,z]]));
  let mechanicCells = new Map();
  let furnaces;
  function refreshMechanicCells(changes=[]) {
    mechanicCells = new Map(snapshotCells().map(cell => [cellAddress(cell.x, cell.y, cell.z), cell]));
    furnaces?.track(changes);
    for (const cell of changes) {
      const {x,y,z}=cell,key=cellAddress(x,y,z);
      const [id]=blockState(cell);
      if (id===releaseBlock.hopper) releaseHoppers.set(key,[x,y,z]);
      else releaseHoppers.delete(key);
      if (id===releaseBlock.daylight) daylightPoints.set(key,[x,y,z]);
      else daylightPoints.delete(key);
      if (weightedPlate(id)) placedWeightedPlates.add(key);
      else placedWeightedPlates.delete(key);
      if (isFallingBlock(cell)) settlingSand.set(key,[x,y,z]);
      else settlingSand.delete(key);
      const above=cellAddress(x,y+1,z);
      if (isFallingBlock(getCurrent(x,y+1,z))) settlingSand.set(above,[x,y+1,z]);
    }
    randomTicks.track(changes);
    if (settlingSand.size && !Number.isFinite(fallingTick)) fallingTick=clock()+100;
  }
  refreshMechanicCells();

  function editObject(edit) {
    if (edit.object || (edit.cell !== 'legacy:96:8' && edit.cell !== 'legacy:96:12')) return edit.object;
    // Older saved hatch toggles predate the added rung and have no object.
    const original = base.getCell(edit.x, edit.y, edit.z).object;
    return original?.type === 'WestCellarHatch' ? original : null;
  }

  function getCurrent(x, y, z) {
    const edit = mechanicCells.get(cellAddress(x, y, z)) ?? store.getEdit(x, y, z);
    if (edit) return { x, y, z, cell: edit.cell, object: editObject(edit), revision: edit.revision,
      ...(edit.parts && {parts: edit.parts}), ...(edit.voxels && {voxels: edit.voxels}), ...(edit.fluid && {fluid: edit.fluid}) };
    const original = base.getCell(x, y, z);
    return { x, y, z, cell: original.key === 'air' ? null : original.key, object: original.object, revision: 0 };
  }

  function cellView(current) {
    const {cell, object, voxels, fluid} = current;
    return {key: cell, object, parts: current.parts ?? base.manifest.compositions?.[cell]?.parts, voxels, fluid};
  }

  const actionAudit=createWorldActionAudit({audit:store.audit,baseHash:base.hash,ownerAt:store.getEditOwner,
    actorName:store.auditPlayerName,nameFor:auditItemName,read(x,y,z) {
      const current=getCurrent(x,y,z);
      return {...current,parts:cellView(current).parts};
    }});
  let auditAction;

  function writePlayerEdit(change,...values) {
    auditAction?.beforeWrite(change);
    furnaces?.beforeWrite(change);
    store.writeEdit(change,...values);
  }

  function publicChange(change, object = change.object) {
    const parts = change.parts ?? (base.manifest.chunkPalettes ? base.manifest.compositions?.[change.cell]?.parts : undefined);
    return {...change, ...(parts && {parts}), object:displayObject(object)};
  }

  function logGroundChanges(candidates, read) {
    const changes=new Map();
    for (const {x,y,z} of candidates) {
      if (!base.inBounds(x,y,z) || !base.inBounds(x,y+1,z) || reserved(x,y,z) || spawnProtected(x,y,z) ||
          base.hasPlayableChunk && !base.hasPlayableChunk(x>>4,z>>4)) continue;
      const ground=read(x,y,z);
      if (ground.cell===plainDirt && !ground.object && !ground.parts && !ground.voxels && !ground.fluid &&
          isTreeLog(read(x,y+1,z).cell)) changes.set(cellAddress(x,y,z),{...ground,cell:grassBlock});
    }
    return changes;
  }

  function withLogGround(cells) {
    const candidates=cells.map(potentialLogGround).filter(Boolean);
    if (!candidates.length) return cells;
    const staged=new Map(cells.map(cell=>[cellAddress(cell.x,cell.y,cell.z),cell]));
    const changes=logGroundChanges(candidates,(x,y,z)=>staged.get(cellAddress(x,y,z)) ?? getCurrent(x,y,z));
    if (!changes.size) return cells;
    const updated=cells.map(cell=>{
      const address=cellAddress(cell.x,cell.y,cell.z);
      const grass=changes.get(address);
      changes.delete(address);
      return grass ?? cell;
    });
    return [...updated,...changes.values()];
  }

  function migrateLogGround(candidates) {
    const changes=logGroundChanges(candidates,getCurrent);
    if (!changes.size) return;
    return store.atomic(()=>{
      const worldRevision=store.nextRevision();
      const edits=[...changes.values()].map(cell=>{
        const edit={...cell,revision:worldRevision};
        store.writeEdit(edit,originalAt(edit.x,edit.y,edit.z));
        return publicChange(edit);
      });
      return {worldRevision,changes:edits,effects:[]};
    });
  }

  const pendingLogGround=new Map();
  const availableLogGround=[];
  for (const edit of savedEdits) {
    const candidate=potentialLogGround(edit);
    if (!candidate) continue;
    const cx=candidate.x>>4, cz=candidate.z>>4;
    if (!base.hasPlayableChunk || base.hasPlayableChunk(cx,cz)) availableLogGround.push(candidate);
    else if (base.worldCoverage?.(cx,cz)) {
      const key=`${cx}.${cz}`;
      if (!pendingLogGround.has(key)) pendingLogGround.set(key,[]);
      pendingLogGround.get(key).push(candidate);
    }
  }
  migrateLogGround(availableLogGround);

  const cellAt = (x, y, z) => {
    const current = getCurrent(x, y, z);
    return current.cell === null ? null : cellView(current);
  };
  const physical = physics(base, geometry, cellAt, models);
  const inventory = createInventory(store, creativeBlocks, creativeItems,{
    canOffhand:player=>abilitiesFor(player).horn,canApproveText,itemLabel:auditItemName,
  });
  const heldItems=survival && createHeldItems({inventory,survival,clock,
    eye(player) {
      const position=playerSight(player);
      return [position.x,position.y+(position.eye??PLAYER.eye),position.z];
    },
    body:player=>({id:player,...playerAt(player),...bodyFor(player)}),visible:physical.visiblePoint,
    canUse:checkHeldAction,damage:damagePlayer,changed:survivalChanged});
  const containers=createContainers({store,inventory,getCell:getCurrent,getOriginalCell:base.getCell,creativeBlocks,creativeItems});
  furnaces=createFurnaces({store,containers,clock});
  furnaces.track(savedEdits);
  const bags=createBags({inventory,creativeBlocks,creativeItems});
  const drops = createDroppedItems({base, store, clock, collides:physical.collides, visible:physical.visiblePoint,
    liquidAt:(x,y,z)=>fluidAt(cellAt,x,y,z,models),
    currentAt:(x,y,z,kind)=>fluidCurrent(cellAt,x,y,z,kind)});
  const releaseStorage=createReleaseStorage({containers,drops,clock});
  const fluids = createFluidSimulation({read:getCurrent,clock,model:models,shape:geometry.shapeFor,spreading:true,
    collision:geometry.collisionFor ?? geometry.shapeFor,
    topSupports:(x,y,z)=>faceSupports(x,y,z,1,.35),
    canWrite:(x,y,z)=>base.inBounds(x,y,z) && (!base.hasPlayableChunk || base.hasPlayableChunk(x>>4,z>>4)) &&
      !reserved(x,y,z) && !spawnProtected(x,y,z) && !seatsAt(x,y,z) &&
      (allowRemoval || base.getCell(x,y,z).key === 'air')});
  const frames = createItemFrames({base,store,physical,getCurrent,faceSupports,
    protectedCell:(x,y,z) => reserved(x,y,z) || spawnProtected(x,y,z)});
  function canNatureWrite(x,y,z) {
    return base.inBounds(x,y,z) && (!base.hasPlayableChunk || base.hasPlayableChunk(x>>4,z>>4)) &&
      !reserved(x,y,z) && !spawnProtected(x,y,z) && !seatsAt(x,y,z) && !frames.hasMountAt(x,y,z) &&
      (allowRemoval || base.getCell(x,y,z).key==='air');
  }

  const environmentLight=createEnvironmentLight({read:getCurrent,inBounds:base.inBounds,minY,maxY,
    skyLevel() {
      const hour=((daylight?.().tick??6000)+6000)%24000;
      return hour>=6000 && hour<=18000 ? 15 : 4;
    }});
  const environmentOptions={read:getCurrent,canWrite:canNatureWrite,random:randomWorld,clock,
    isCold:coldBiome,weather:()=>daylight?.().weather??'clear',
    skyExposed:environmentLight.skyExposed,blockLightAt:environmentLight.blockLightAt,
    topSupports:(x,y,z)=>faceSupports(x,y,z,1,.35)};
  const environmentTicks=createEnvironmentTicks(environmentOptions);
  environmentTicks.track(savedEdits);
  const tnt=createTntSimulation({read:getCurrent,canWrite:canNatureWrite,clock,random:randomWorld});
  const falling=createFallingBlocks({read:getCurrent,canWrite:canNatureWrite,clock,minY,
    isOccupied:(x,y,z,cell)=>playerOverlaps(x,y,z,cell)});
  const plantOptions={
    read:getCurrent,random:randomWorld,light:environmentLight.lightAt,
    rain:(x,y,z)=>daylight?.().weather==='rain' && environmentLight.skyExposed(x,y+1,z),
    solid:(x,y,z)=>{
      const boxes=geometry.collisionFor(cellView(getCurrent(x,y,z)));
      return boxes.some(box=>box.solid!==false && box.x0===0 && box.y0===0 && box.z0===0 &&
        box.x1===1 && box.y1===1 && box.z1===1);
    },
    canWrite(change,previous) {
      const {x,y,z,cell}=change;
      const keepsFluid=!previous?.fluid || previous.fluid===change.fluid &&
        blockState(previous)[0]===blockState(cell)[0];
      return canNatureWrite(x,y,z) && !previous?.object && keepsFluid &&
        !previous?.parts?.length && !previous?.voxels &&
        (!logIds.has(blockState(cell)[0]) || !playerOverlaps(x,y,z,cell));
    },
  };
  const carts = createMinecarts({
    base,store,clock,cellAt:getCurrent,
    canTouch:physical.visiblePoint,
    solidAt:(x,y,z) => (geometry.collisionFor ?? geometry.shapeFor)(cellView(getCurrent(x,y,z)))
      .some(box => box.solid !== false && box.x0 < .5 && box.x1 > .5 && box.z0 < .5 && box.z1 > .5),
    canMove(entity,rider,track,rail) {
      const [x,y,z] = entity.position;
      const feet = {x,y:y - 3 / 16,z};
      const raised = rail.ends.find(end => end[1] === 1);
      const ignored = raised ? [{x:track.x + raised[0] * 2 - 1,y:track.y,z:track.z + raised[2] * 2 - 1}] : [];
      const body = rider ? bodyAtSeat(rider.player,{}) : {halfWidth:.3,height:.44};
      return bodyWithinMap(feet,body) && !physical.collides(feet,body,ignored);
    },
  });
  const boats = createBoats({base,store,clock,cellAt:getCurrent,canMove(entity,rider) {
    const [x,y,z] = entity.position;
    const yaw = boatHeading(entity), cos = Math.cos(yaw), sin = Math.sin(yaw);
    const anchor = boatSeat(entity);
    const body = rider ? bodyAtSeat(rider.player,anchor) : {halfWidth:.3,height:.56};
    if (!bodyWithinMap(anchor,body) || rider && physical.collides(anchor,body)) return false;
    return [[0,0],[-.31,-.43],[-.31,.43],[.31,-.43],[.31,.43]].every(([side,end]) => {
      const sample = {x:x + side*cos + end*sin,y:y-.12,z:z - side*sin + end*cos};
      return base.inBounds(Math.floor(sample.x),Math.floor(sample.y),Math.floor(sample.z)) &&
        !physical.collides(sample,.56);
    });
  }});

  function initializePosition(player) {
    if (positions.has(player)) return;
    let position = spawn;
    let stance = 'stand';
    const saved = persistPositions && store.getState('movement',player,'pos');
    if (saved?.version === 1 && saved.value?.world === base.hash && isPlayerStance(saved.value.stance)) {
      const candidate = saved.value.position;
      const body = bodyFor(player,saved.value.stance);
      if (candidate && [candidate.x,candidate.y,candidate.z].every(Number.isFinite) &&
          bodyWithinMap(candidate,body) && !physical.collides(candidate,body)) {
        position = candidate;
        stance = saved.value.stance;
      }
    }
    positions.set(player,{position,stance,updated:clock(),budget:1});
  }

  function playerAt(player) {
    if (persistPositions) initializePosition(player);
    return positions.get(player)?.position ?? spawn;
  }

  const stanceFor = player => positions.get(player)?.stance ?? 'stand';
  const abilitiesFor = player => ponyAbilities(playerPonyType(player));
  const bodyFor = (player, stance = stanceFor(player)) => playerBody(playerSize(player), stance);
  const bodyAtSeat = (player, anchor) => anchor.bed ? bodyFor(player,'crawl') :
    {halfWidth:.3, height:Math.min(bodyFor(player,'stand').height,SEATED_HEIGHT)};

  function flightPreference(player) {
    if (!flightPreferences.has(player)) {
      flightPreferences.set(player,store.getState('movement',player,'flight')?.value ?? {enabled:false});
    }
    return flightPreferences.get(player);
  }

  function writeFlight(player, preference) {
    store.putState('movement',player,'flight',1,preference);
    flightPreferences.set(player,preference);
  }

  function forceFlight(player, enabled) {
    const previous=flightPreference(player);
    if (previous.enabled!==enabled) writeFlight(player,{...previous,enabled});
  }

  const creativeMode = player => !survival?.enabled || !survival.isGame(player);
  const flightAllowed = player => creativeMode(player) || abilitiesFor(player).winged;
  const activeFlight = player => flightAllowed(player) && flightPreference(player).enabled &&
    !publicSeat(player) && !survival?.dead(player);

  function reconcileFlight(player) {
    if (flightAllowed(player)) return;
    if (flightPreference(player).enabled) {
      forceFlight(player,false);
      movementChannel.invalidate(player);
    }
  }

  function reconcileRace(player) {
    if (abilitiesFor(player).winged) survival?.clearFall(player);
    reconcileFlight(player);
    movementChannel.invalidate(player);
  }

  function setFlight(player,deviceId,{enabled,sequence}) {
    if (typeof enabled!=='boolean' || !Number.isSafeInteger(sequence) || sequence<1) {
      throw new RequestError(400,'invalid_flight');
    }
    const previous=flightPreference(player);
    if (enabled && (!flightAllowed(player) || publicSeat(player) || survival?.dead(player))) {
      throw new RequestError(409,'flight_unavailable',{flight:activeFlight(player),flightAllowed:flightAllowed(player)});
    }
    if (previous.deviceId===deviceId && sequence<=previous.sequence) return activeFlight(player);
    writeFlight(player,{enabled,deviceId,sequence});
    if (enabled) survival?.clearFall(player);
    return enabled;
  }

  function spentJumps(player,now) {
    if (!jumpReadyAt.has(player)) {
      const saved=store.getState('pony-abilities',player,'jumps');
      const ready=(saved?.value??[]).filter(at=>at>now).sort((a,b)=>a-b);
      if (saved?.version===1 && ready.length>1) {
        for (let i=1;i<ready.length;i++) ready[i]=Math.max(ready[i],ready[i-1]+JUMP_CHARGE_RECHARGE_MS);
        store.putState('pony-abilities',player,'jumps',2,ready);
      }
      jumpReadyAt.set(player,ready);
    }
    return jumpReadyAt.get(player).filter(ready=>ready>now);
  }

  function jumpCharge(player,now) {
    if (!abilitiesFor(player).chargedJump) return {charges:0,readyInMs:[]};
    const ready=spentJumps(player,now);
    return {charges:Math.max(0,JUMP_CHARGE_LIMIT-ready.length),readyInMs:ready.map(at=>Math.ceil(at-now))};
  }

  function magicCooldownMs(player,now) {
    if (!abilitiesFor(player).horn) return 0;
    if (!magicReadyAt.has(player)) magicReadyAt.set(player,store.getState('pony-abilities',player,'magic')?.value ?? 0);
    return Math.max(0,Math.ceil(magicReadyAt.get(player)-now));
  }

  function abilityState(player) {
    const now=clock();
    return {flight:activeFlight(player),flightAllowed:flightAllowed(player),jumpCharge:jumpCharge(player,now),
      magicCooldownMs:magicCooldownMs(player,now)};
  }

  function playerSight(player,eye=eyes.get(player)) {
    const position = playerAt(player);
    if (eye) {
      const origin = [position.x,position.y + eye[1],position.z];
      const target = [origin[0] + eye[0],origin[1],origin[2] + eye[2]];
      if (physical.visiblePoint([target[0],target[1] + .02,target[2]],target) &&
          physical.visiblePoint(origin,target)) return {x:target[0],y:position.y,z:target[2],eye:eye[1]};
    }
    const seat = publicSeat(player);
    if (seat && !seat.bed) return {...position, eye:SEATED_EYE};
    const stance = seat?.bed ? 'crawl' : stanceFor(player);
    return stance === 'stand' ? position : {...position, eye:bodyFor(player,stance).height * .85};
  }

  function movePlayer(player, position, stance = 'stand') {
    const now = clock();
    farmlandPeak.delete(player);
    positions.set(player, {position, stance, updated:now, seen:now, budget:1});
    movementChannel.invalidate(player);
    trackLava(player,position,bodyFor(player,stance),now);
  }

  function seatsAt(x, y, z) {
    return [...seats.values()].some(seat => seat.blocks.some(block => block.x === x && block.y === y && block.z === z));
  }

  function publicSeat(player) {
    const seat = seats.get(player);
    return seat ? seat.anchor : null;
  }

  function offhandPose(player,state) {
    if (spectators.has(player) || !abilitiesFor(player).horn) return null;
    return offhandAppearance((state ?? inventory.read(player)).offhand);
  }

  function prepareOffhandDrop(player,yaw) {
    const state = inventory.read(player);
    if (!state.offhand) return;
    const entity = drops.drop(state.offhand,playerAt(player),playerSight(player),yaw);
    state.offhand = null;
    return {
      writeInventory: () => inventory.replace(player,state),
      publish: () => drops.accept(entity),
    };
  }

  function poseFor(player, pose) {
    if (pose?.eye) eyes.set(player,pose.eye);
    else if (pose) eyes.delete(player);
    const state = inventory.read(player);
    const armor = state.equipment;
    const equipment = armor?.some(Boolean) ? armor : undefined;
    const offhand = offhandPose(player,state);
    const invisible=survival?.effect(player,'invisibility') ? true:undefined;
    if (spectators.has(player)) return {...pose, equipment, offhand, invisible, spectator:true, stance:'stand'};
    const seat = publicSeat(player);
    if (!seat) return {...pose, equipment, offhand, invisible, stance:stanceFor(player), ...(pose?.motion === 'sit' && {motion:'idle'})};
    return {...pose, equipment, offhand,invisible, yaw:seat.yaw, lookYaw:pose?.yaw ?? seat.yaw, pitch:pose?.pitch ?? 0, motion:'sit', groundSeat:seat.kind === 'ground',
      stance:seat.bed ? 'crawl' : 'stand', boost:false};
  }

  function leaveSeat(player) {
    const seat = seats.get(player);
    if (!seat) return;
    if (seat.anchor.kind === 'ground') {
      const position = playerAt(player);
      const stance = ['stand','crouch','crawl'].find(name => {
        const body = bodyFor(player,name);
        return bodyWithinMap(position,body) && !physical.collides(position,body);
      });
      if (stance) {
        releaseSeat(player);
        movePlayer(player,position,stance);
        return position;
      }
    }
    const body = bodyFor(player,'stand');
    const standable = point => bodyWithinMap(point,body) && !physical.collides(point,body);
    const prior = seat.previous;
    const {x, y, z, yaw} = seat.anchor;
    const offsets = [[-Math.round(Math.sin(yaw)), -Math.round(Math.cos(yaw))], [1, 0], [-1, 0], [0, 1], [0, -1]];
    const nearby = offsets.flatMap(([dx, dz]) => [y, y + .5, y + 1].map(level =>
      ({x:x + dx, y:level, z:z + dz})));
    const stillNearby = !seat.ridden || Math.hypot(prior.x - x,prior.y - y,prior.z - z) < 2;
    const shore = seat.anchor.kind === 'boat' ? boatLanding(seat.anchor,body) : null;
    const position = shore ?? [...(stillNearby ? [prior] : []),...nearby,{x,y,z}].find(standable) ?? spawn;
    releaseSeat(player);
    movePlayer(player, position);
    return position;
  }

  function boatLanding({x,y,z},body) {
    const candidates = [];
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const distance = dx*dx + dz*dz;
      if (distance && distance <= 5) candidates.push({dx,dz,distance});
    }
    candidates.sort((a,b) => a.distance-b.distance);
    for (const {dx,dz} of candidates) {
      const stand = physical.standAbove({x:x+dx,y:y-.18,z:z+dz},y+1.12,body);
      if (!stand || !bodyWithinMap(stand,body)) continue;
      const floor = [stand.x,stand.y+.01,stand.z].map(Math.floor);
      if (liquidLevel(getCurrent(...floor).cell) !== null) continue;
      if (physical.visiblePoint([x,y+SEATED_EYE,z],[stand.x,stand.y+.85,stand.z])) return stand;
    }
    return null;
  }

  function releaseSeat(player) {
    const seat = seats.get(player);
    if (seat?.entity) {
      if (seat.anchor.kind === 'boat') boats.steering(seat.entity,null);
      else carts.steering(seat.entity,0);
    }
    seats.delete(player);
  }

  function takeSeat(player, previous, anchor, blocks, entity) {
    const {x, y, z} = anchor;
    const position = {x, y, z};
    if (physical.collides(position, bodyAtSeat(player,anchor), blocks)) throw new RequestError(409, 'seat_blocked');
    forceFlight(player,false);
    seats.set(player, {anchor, blocks, previous, entity});
    movePlayer(player, position);
    return {seat:anchor, position};
  }

  function visibleVehicle(player,address,hit,key,missing,vehicle) {
    const position = playerSight(player);
    const eye = [position.x, position.y + (position.eye ?? PLAYER.eye), position.z];
    const target = [hit.x, hit.y, hit.z];
    const delta = target.map((value,axis) => value - eye[axis]);
    const distance = Math.hypot(...delta);
    if (distance > 6 || distance < .00001) throw new RequestError(403, 'outside_reach');
    const validKey = typeof key === 'string' && key.length <= 160;
    const boat = validKey && vehicle !== 'minecart' ? boats.current(address.x,address.z,key) : null;
    const entity = boat ?? (validKey && vehicle !== 'boat' ? carts.current(address.x,address.z,key) : null);
    if (!isRideableBoat(entity) && !isRideableMinecart(entity)) throw new RequestError(409,missing);
    const hitVehicle = boat ? boatHit : minecartHit;
    const recent = boat ? boats.recent : carts.recent;
    const poses = recent(entity).filter(pose => axes.every((axis,index) => Math.floor(pose.position[index]) === address[axis]));
    if (!poses.length) throw new RequestError(409,missing);
    const direction = delta.map(value => value / distance);
    if (!physical.visiblePoint(eye,target) || !poses.some(pose =>
      Math.abs(hitVehicle(pose,eye,direction,distance + .08) - distance) <= .08)) {
      throw new RequestError(403, 'outside_reach');
    }
    return entity;
  }

  function sitInVehicle(player,previous,pose,address,hit,key) {
    const entity = visibleVehicle(player,address,hit,key,'not_a_seat');
    if ([...seats.values()].some(seat => seat.entity === entity.key)) throw new RequestError(409, 'seat_taken');
    const ship = isRideableBoat(entity);
    const anchor = ship ? boatSeat(entity) : minecartSeat(entity,pose.yaw);
    const result = takeSeat(player,previous,{...anchor,entity:entity.key},[],entity.key);
    (ship ? boats : carts).board(entity);
    seats.get(player).pose = pose;
    return result;
  }

  function supportedGroundSeat(position,body) {
    return physical.supported(position,body) && !movementMedium(cellAt,position.x,position.y,position.z,models);
  }

  function setGroundSeat(player, previous, existing, ground, pose) {
    if (!ground || existing) {
      const position = !ground && existing?.kind === 'ground' ? leaveSeat(player) : previous;
      return {seat:publicSeat(player),position,stance:stanceFor(player)};
    }
    const anchor = {...previous,yaw:pose.yaw,kind:'ground'};
    const body = bodyAtSeat(player,anchor);
    if (!bodyWithinMap(previous,body)) throw new RequestError(403,'outside_playable_area');
    if (physical.collides(previous,body)) throw new RequestError(409,'seat_blocked');
    if (!supportedGroundSeat(previous,body)) throw new RequestError(409,'seat_requires_ground');
    return {...takeSeat(player,previous,anchor,[]),stance:'stand'};
  }

  function sit(player, target, pose, ground) {
    if (pose?.eye) eyes.set(player,pose.eye);
    else eyes.delete(player);
    if (spectators.has(player)) throw new RequestError(403, 'spectator_action');
    const previous = playerAt(player);
    const existing = publicSeat(player);
    if (ground !== undefined) return setGroundSeat(player,previous,existing,ground,pose);
    if (existing || !target) {
      const position = target ? previous : leaveSeat(player) ?? previous;
      return {seat:publicSeat(player), position};
    }
    const address = point(target, true);
    const hit = point(target.hit);
    const {x, y, z} = address;
    if (!base.inBounds(x, y, z) || base.hasPlayableChunk && !base.hasPlayableChunk(x>>4,z>>4)) {
      throw new RequestError(403, 'outside_playable_area');
    }
    if (target.entity !== undefined) return sitInVehicle(player,previous,pose,address,hit,target.entity);
    const current = getCurrent(x, y, z);
    const profile = seatFor(cellView(current), models, pose.yaw,
      (dx, dy, dz) => cellView(getCurrent(x + dx, y + dy, z + dz)));
    if (!profile) throw new RequestError(409, 'not_a_seat');
    if (!physical.targetAtHit(playerSight(player), x, y, z, hit)) throw new RequestError(403, 'outside_reach');
    const other = profile.bed ? bedMate(current, address, getCurrent) : null;
    const blocks = other ? [address, other] : [address];
    if (blocks.some(block => seatsAt(block.x, block.y, block.z))) throw new RequestError(409, 'seat_taken');
    const anchor = {x:x + .5, y:y + profile.height, z:z + .5, yaw:profile.yaw};
    if (profile.bed) {
      anchor.bed = true;
      if (other) { anchor.x += (other.x-x) / 2; anchor.z += (other.z-z) / 2; }
    }
    return takeSeat(player, previous, anchor, blocks);
  }

  function activePositions(player, position) {
    const now = clock();
    const withBody = (id, feet) => {
      const seat = publicSeat(id);
      return {...feet, body:feet.body ?? (seat ? bodyAtSeat(id,seat) : bodyFor(id))};
    };
    const active = player ? [withBody(player,position ?? playerAt(player))] : [];
    for (const [id, entry] of positions) {
      if (id !== player && !spectators.has(id) && now - (entry.seen ?? entry.updated) < MAX_ACTIVE_IDLE_MS) active.push(withBody(id,entry.position));
    }
    return active;
  }

  function trappedMembers(cell) {
    const members=[cell];
    const other=bedDirections.map(([dx,dz])=>getCurrent(cell.x+dx,cell.y,cell.z+dz))
      .find(candidate=>blockState(candidate)[0]===146);
    if (other) members.push(other);
    return new Map(members.map(({x,y,z})=>[cellAddress(x,y,z),[x,y,z]]));
  }

  function trappedViewChanges(changed,subjects,viewerChanges) {
    const edits=new Map(changed.map(cell=>[cellAddress(cell.x,cell.y,cell.z),cell]));
    const viewers=new Map([...trappedViewers,...viewerChanges]);
    for (const [key,coordinates] of subjects) {
      const cell=edits.get(key)??getCurrent(...coordinates);
      if (blockState(cell)[0]!==146) continue;
      const power=Math.min(15,[...viewers.values()].filter(view=>view?.members.has(key)).length);
      const open=power>0;
      const object=cell.object??{type:'Chest',position:coordinates,key:`tile:${coordinates.join(':')}`};
      if ((object.data?.TrappedPower??0)===power&&Boolean(object.data?.open)===open) continue;
      edits.set(key,{...cell,object:{...object,data:{...object.data,open,TrappedPower:power}}});
    }
    return [...edits.values()];
  }

  function containerPlan(player,input,cell,plan,transport) {
    const opening=input.type==='container_open', closing=input.type==='container_close';
    if (!opening&&!closing) return plan;
    const previous=trappedViewers.get(player), isTrap=blockState(cell)[0]===146;
    const key=cellAddress(cell.x,cell.y,cell.z);
    const changesViewer=opening||previous?.members.has(key);
    if (!isTrap&&(!previous||!changesViewer)) return plan;
    const members=isTrap?trappedMembers(cell):new Map();
    const next=opening&&isTrap?{members,since:clock(),point:[cell.x,cell.y,cell.z]}:undefined;
    const viewerChanges=new Map();
    if (changesViewer) {
      transport.trappedView={next};
      viewerChanges.set(player,next);
    }
    const subjects=new Map([...(changesViewer?(previous?.members??[]):[]),...members]);
    const cells=trappedViewChanges(plan.cells,subjects,viewerChanges);
    // Closing a shared lid while another player reads it does not play the close sound.
    const stillOpen=closing&&cells.some(changed=>cellAddress(changed.x,changed.y,changed.z)===key&&changed.object?.data?.open);
    return {...plan,cells,effects:stillOpen?[]:plan.effects};
  }

  function writeContainerPlan(player,plan) {
    const controls=plan.cells.length&&mechanics.find(module=>module.prepareInventoryChange);
    const circuit=controls&&controls.prepareInventoryChange(moduleContext(controls,player,{changed:plan.cells,effects:plan.effects}));
    return writePlan(controls||{},circuit||plan);
  }

  function playerOverlaps(x, y, z, key, activePlayer, plannedNeighbor) {
    return activePositions(activePlayer).some(position => physical.overlaps(position, x, y, z, key, plannedNeighbor));
  }

  function moduleContext(module, player, fields) {
    const position = player ? fields.position ?? playerAt(player) : null;
    const active = activePositions(player, position);
    return {
      ...fields,
      ...(fields.position && {position:active[0]}),
      player,
      now: clock(),
      playerPosition: position,
      activePositions: active,
      daylight:daylight?.(),daylightPoints,
      weightedPlatesPresent:originalWeightedPlates||placedWeightedPlates.size>0,
      plateEntities:()=>[...drops.plateEntities(),...(npcPlateEntities?.()??[]),
        ...[...carts.snapshot(),...boats.snapshot()].map(({position:[x,y,z]})=>({x,y,z,body:{halfWidth:.49,height:.55}}))],
      getCell: getCurrent,
      runDropper:releaseStorage.dropper,
      readState: (owner, key) => store.getState(module.id, owner, key),
      ownerAt: ({x,y,z,moveOwner}) => moveOwner ?? store.getEditOwner(x,y,z),
      pistonDestination: ({x,y,z}) => base.inBounds(x,y,z) && !reserved(x,y,z) &&
        !spawnProtected(x,y,z) && !seatsAt(x,y,z) && !frames.hasMountAt(x,y,z) && !getCurrent(x,y,z).fluid,
      pistonMovable: cell => cell.cell!==mailboxKey && !cell.fluid && !reserved(cell.x,cell.y,cell.z) && !spawnProtected(cell.x,cell.y,cell.z) &&
        !seatsAt(cell.x,cell.y,cell.z) && !frames.hasMountAt(cell.x,cell.y,cell.z) &&
        (allowRemoval || cell.moveOwner || store.getEditOwner(cell.x,cell.y,cell.z)) &&
        geometry.collisionFor(cellView(cell)).some(box => box.solid !== false),
      playerOverlaps: (x, y, z, cell, plannedNeighbor) => active.some(position =>
        physical.overlaps(position, x, y, z, cell, plannedNeighbor)),
    };
  }

  function writePlan(module, plan, placement) {
    const planned=plan.cells ?? [];
    const cells=withLogGround(planned);
    const revision = cells.length ? store.nextRevision() : store.worldRevision();
    const changes = [];
    for (const [index,{moveOwner,preserveParts,...cell}] of cells.entries()) {
      const { x, y, z } = cell;
      const reservedCell = module.reserved?.(x, y, z);
      const previous = reservedCell ? null : store.getEdit(x,y,z);
      const keepLiquid = cell.fluid === undefined && previous?.fluid && cell.cell !== null && blockState(previous)[0] === blockState(cell)[0];
      const change = {...cell,revision, ...(keepLiquid && {fluid:previous.fluid})};
      changes.push(change);
      if (reservedCell) continue;
      const placed = change.cell !== null && (placement?.key === cellAddress(x, y, z) ||
        placement?.keys?.has(cellAddress(x, y, z)));
      const owner = moveOwner ?? (placed ? placement.player : null);
      if (index<planned.length) auditAction?.beforeWrite(change);
      furnaces.beforeWrite(change,placed && isFurnace(change));
      store.writeEdit(change, originalAt(x, y, z), owner, keepLiquid || preserveParts ? store.getMicroParts(x,y,z) : null);
    }
    for (const entry of plan.state ?? []) {
      const value = entry.useRevision ? { ...entry.value, revision } : entry.value;
      store.putState(module.id, entry.owner, entry.key, module.version, value);
    }
    return {
      worldRevision: revision,
      changes: changes.map(change => publicChange(change)),
      effects: plan.effects ?? [],
    };
  }

  function checkAdjacentCollisions(player, {x, y, z}, next, scheduled) {
    if (!geometry.neighborCollisionShapeDependsOn) return;
    const active = activePositions(player);
    for (const [dx, dy, dz] of faceOffsets) {
      const [ax, ay, az] = [x + dx, y + dy, z + dz];
      if (scheduled?.get(cellAddress(ax,ay,az))?.cell===null) continue;
      const adjacent = cellView(getCurrent(ax, ay, az));
      if (!geometry.neighborCollisionShapeDependsOn(adjacent)) continue;
      const plannedNeighbor = (nx, ny, nz) => dx + nx === 0 && dy + ny === 0 && dz + nz === 0 ? next : undefined;
      if (active.some(position => physical.overlaps(position, ax, ay, az, adjacent, plannedNeighbor)
          && !physical.overlaps(position, ax, ay, az, adjacent))) {
        throw new RequestError(409, 'occupied');
      }
    }
  }

  function writeCell(player, previous, cell, object, companion, adjusted = [], fluid) {
    const {x,y,z} = previous;
    const change = { x, y, z, cell, object, ...(fluid && {fluid}) };
    const replaced = companion ? [change, companion] : [change];
    const changed = [...replaced, ...adjusted];
    const scheduled = changed.length>1 ? new Map(changed.map(item=>[cellAddress(item.x,item.y,item.z),item])) : undefined;
    for (const item of changed) {
      checkAdjacentCollisions(player, item, {key:item.cell ?? 'air', object:item.object,
        parts:base.manifest.compositions?.[item.cell]?.parts},scheduled);
    }
    const placement = cell === null ? undefined : {keys:new Set(replaced.map(item => cellAddress(item.x, item.y, item.z))), player};
    const effects = cell === null ? [breakEffect(previous), ...(companion ? [breakEffect(getCurrent(companion.x,companion.y,companion.z))] : [])] :
      [{type:'sound', sound:'block.place', cell, position:[x,y,z]}];
    for (const module of mechanics) {
      const plan = module.prepareBlockChange?.(moduleContext(module, player, {change, changed}));
      if (plan) return writePlan(module, {...plan, effects: [...effects, ...plan.effects]}, placement);
    }
    return writePlan({}, {cells:changed, effects}, placement);
  }

  function placementAnchor(player, input) {
    const { x, y, z } = input;
    const position = playerSight(player);
    const distanceToCell = (value, minimum) => Math.max(minimum - value, value - minimum - 1, 0);
    if (Math.hypot(distanceToCell(position.x, x), distanceToCell(position.y + (position.eye ?? PLAYER.eye), y), distanceToCell(position.z, z)) > 6) return false;
    const adjacent = [
      [x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1],
    ];
    const candidates = input.against ? adjacent.filter(([ax, ay, az]) => ax === input.against.x && ay === input.against.y && az === input.against.z) : adjacent;
    return candidates.some(([ax, ay, az]) => physical.visible(position, ax, ay, az, input.hit));
  }

  function doorHinge(id,{x,y,z},dx,dz) {
    const side=(ax,az)=>{
      const levels=[y,y+1];
      return {
        door:levels.some(ay=>blockState(getCurrent(ax,ay,az))[0]===id),
        solid:levels.filter(ay=>solidDoorSurface(ax,ay,az,true)).length,
      };
    };
    const left=side(x-dx,z-dz), right=side(x+dx,z+dz);
    return Number(left.door&&!right.door || right.solid>left.solid);
  }

  function solidDoorSurface(x,y,z,fullCube=false) {
    const current=getCurrent(x,y,z);
    if (blockState(current)[0]===96) return false;
    const neighbors=(dx,dy,dz)=>cellView(getCurrent(x+dx,y+dy,z+dz));
    const boxes=geometry.shapeFor(cellView(current),neighbors);
    if (fullCube && boxes.length!==1) return false;
    return boxes.some(box=>box.mode==='opaque' && box.solid && box.y1===1 &&
      box.x0===0 && box.x1===1 && box.z0===0 && box.z1===1 && (!fullCube || box.y0===0));
  }

  function creativePlacement(input, current, player) {
    const {x, y, z} = current;
    const [id, meta] = blockState(input.cell);
    if (!pairedBlocks.has(id)) return {cell:geometry.isSofa?.(input.cell)?input.cell:
      orientModBlock(input.cell,input,current,models)??orientPlacedBlock(input.cell,input,current)};
    const isBed = id === 26;
    const orientation = input.yaw === undefined ? meta&3 : isBed ? (2-placementHeading(input.yaw))&3 : doorOrientation(input.yaw);
    if (!isBed) {
      if (input.against && placementFace(current,input.against)!==1) throw new RequestError(409,'invalid_mount_face');
      if (!solidDoorSurface(x,y-1,z)) throw new RequestError(409,'missing_support');
    }
    const [dx, dz] = bedDirections[orientation];
    const second = {x:x + (isBed ? dx : 0), y:y + (isBed ? 0 : 1), z:z + (isBed ? dz : 0)};
    if (!base.inBounds(second.x, second.y, second.z) || reserved(second.x, second.y, second.z) ||
        spawnProtected(second.x, second.y, second.z) ||
        !allowRemoval && base.getCell(second.x, second.y, second.z).key !== 'air') {
      throw new RequestError(403, 'protected_cell');
    }
    const secondCell=getCurrent(second.x,second.y,second.z);
    if (isBed ? secondCell.cell!==null : !doorClearance(secondCell)) throw new RequestError(409,'occupied');
    const cell = blockKey(id,orientation);
    const hinge = isBed ? 0 : doorHinge(id,current,dx,dz);
    const other = blockKey(id,8|(isBed?orientation:hinge));
    const atOther = (ax, ay, az) => x + ax === second.x && y + ay === second.y && z + az === second.z ? other : undefined;
    const atOrigin = (ax, ay, az) => second.x + ax === x && second.y + ay === y && second.z + az === z ? cell : undefined;
    if (playerOverlaps(x, y, z, cell, player, atOther) ||
        playerOverlaps(second.x, second.y, second.z, other, player, atOrigin)) throw new RequestError(409, 'occupied');
    return {cell, companion:{...second, cell:other, object:null}, paired:true};
  }

  function joinChest(current,cell) {
    const [id,meta]=blockState(cell);
    if (id!==54 && id!==releaseBlock.trappedChest) return {cell,adjusted:[]};
    const {x,y,z}=current;
    const adjacent=bedDirections.map(([dx,dz])=>getCurrent(x+dx,y,z+dz)).filter(near=>blockState(near)[0]===id);
    if (!adjacent.length) return {cell,adjusted:[]};
    const [partner]=adjacent;
    if (adjacent.length>1 || bedDirections.some(([dx,dz])=>blockState(getCurrent(partner.x+dx,y,partner.z+dz))[0]===id)) {
      throw new RequestError(409,'chest_already_joined');
    }
    if (reserved(partner.x,y,partner.z) || spawnProtected(partner.x,y,partner.z) ||
        !allowRemoval && !store.getEditOwner(partner.x,y,partner.z)) throw new RequestError(403,'protected_cell');
    const faces=partner.x!==x?[2,3]:[4,5];
    const previous=blockState(partner)[1];
    const facing=faces.includes(previous)?previous:faces.includes(meta)?meta:faces[1];
    cell=blockKey(id,facing);
    return {cell,adjusted:previous===facing?[]:[{...partner,cell,moveOwner:store.getEditOwner(partner.x,y,partner.z)}]};
  }

  function controlPlacement(input) {
    const [id, meta] = blockState(input.cell);
    if (!input.against || !input.creative && input.yaw === undefined) return null;
    if (id === 107 && input.yaw !== undefined) return blockKey(id,(2 - Math.round(input.yaw * 2 / Math.PI)) & 3);
    if ((id === 23 || id === 29 || id === 33) && input.yaw !== undefined) {
      const direction = [3,4,2,5][-Math.round(input.yaw * 2 / Math.PI) & 3];
      const pitch = input.pitch ?? 0;
      return blockKey(id,id === 23 || Math.abs(pitch) < Math.PI / 3 ? direction : Number(pitch < 0));
    }
    const button = Boolean(buttonDuration(id));
    const repeater = id === 93 || id === 94;
    const comparator=id===149||id===150;
    const floor = repeater || comparator || pressurePlate(id) || id === 55;
    if (!floor && !button && id !== 69) return null;
    const face=placementFace(input,input.against);
    if (face < 0 || floor && face !== 1 || button && face < 2) {
      throw new RequestError(409,'invalid_control_face');
    }
    const {x,y,z} = input.against;
    if (!faceSupports(x,y,z,face,.35)) throw new RequestError(409,'invalid_control_face');
    const heading = input.yaw === undefined ? meta & 3 : -Math.round(input.yaw * 2 / Math.PI) & 3;
    if (repeater) return blockKey(93,heading | (meta & 12));
    if (comparator) return blockKey(149,heading);
    if (floor) return blockKey(id,0);
    if (id === 69 && face <= 1) return blockKey(id,face ? 5 + (heading & 1) : (heading & 1) * 7);
    return blockKey(id,mountingMeta[face]);
  }

  function faceSupports(x,y,z,face,inset) {
    const neighbors = (dx,dy,dz) => cellView(getCurrent(x + dx,y + dy,z + dz));
    const axis = [1,1,2,2,0,0][face];
    const lower = face % 2 === 0;
    const minimum = ['x0','y0','z0'], maximum = ['x1','y1','z1'];
    return geometry.collisionFor(neighbors(0,0,0),neighbors).some(box =>
      (lower ? box[minimum[axis]] <= 0 : box[maximum[axis]] >= 1) &&
      minimum.every((key,index) => index === axis || box[key] <= inset && box[maximum[index]] >= 1 - inset));
  }

  function placeSign(player, current, input) {
    const {x, y, z, against, hit} = input;
    const face=against?placementFace(input,against):undefined;
    const fromItem = input.creativeItem === signItemKey;
    const orient = fromItem || input.creative || input.yaw !== undefined;
    if (orient && face === 0 || fromItem && face === undefined) throw new RequestError(409, 'invalid_sign_face');
    if (face === -1 || (!against && hit)) throw new RequestError(403, 'outside_reach');
    if (orient && against && !faceSupports(against.x,against.y,against.z,face,.35)) throw new RequestError(409,'missing_support');
    const standing = input.yaw === undefined ? blockState(input.cell)[1] : -Math.round(input.yaw * 8 / Math.PI) & 15;
    const cell = !orient ? input.cell : face === 1 ? blockKey(63, standing) : face >= 2 ? blockKey(68, face) : input.cell;
    const position = [x, y, z];
    const copied = input.creative || fromItem ? null : clipboardFor(player, input.cell);
    const original = copied?.cell === input.cell ? copied.object : null;
    const object = original ? (geometry.placementObject ? geometry.placementObject(cell, original, position) :
      {...original, position, key:`tile:${position.join(':')}`}) : signObject(position, ['', '', '', '']);
    return writeCell(player, current, cell, object);
  }

  function railSupport(x, y, z) {
    const get = (dx, dy, dz) => cellView(getCurrent(x + dx, y + dy, z + dz));
    return geometry.collisionFor(get(0, 0, 0), get).some(box =>
      box.y1 >= 1 && box.x0 <= .5 && box.x1 >= .5 && box.z0 <= .5 && box.z1 >= .5);
  }

  function orientRail({x, y, z}, track, read, preferred, flexible = false) {
    return orientedRail(track, (dx, rise, dz) => {
      const nx = x + dx, nz = z + dz, height = y + rise;
      if (rise && !railSupport(nx, height - 1, nz)) return false;
      return [height, height - 1].some(level => {
        const other = railFor(read(nx, level, nz));
        if (!other) return false;
        const edge = [.5 - dx * .5, height - level, .5 - dz * .5];
        if (other.ends.some(end => end.every((value, index) => edge[index] === value))) return true;
        return flexible && Boolean(store.getEditOwner(nx, level, nz)) &&
          (level === height || railSupport(x, y - 1, z));
      });
    }, preferred);
  }

  function updateRailNeighbors(current, replacement) {
    const {x, y, z} = current;
    const staged = new Map([[cellAddress(x, y, z), {...current, cell:replacement}]]);
    const read = (rx, ry, rz) => staged.get(cellAddress(rx, ry, rz)) ?? getCurrent(rx, ry, rz);
    const changes = [];
    for (const [dx, , dz] of signalSides.slice(2)) {
      for (let level = y - 1; level <= y + 1; level++) {
        const near = read(x + dx, level, z + dz);
        const rail = railFor(near);
        if (!rail || !store.getEditOwner(near.x, near.y, near.z) || reserved(near.x, near.y, near.z)) continue;
        const cell = orientRail(near, rail, read, rail.shape);
        if (cell === near.cell) continue;
        const change = {...near, cell};
        changes.push(change);
        staged.set(cellAddress(near.x, near.y, near.z), change);
      }
    }
    return changes;
  }

  function placeRail(player, current, input, rail) {
    const {x, y, z, yaw} = input;
    if (!railSupport(x, y - 1, z)) throw new RequestError(409, 'rail_needs_support');
    const preferred = yaw === undefined ? Number(rail.ends[0][0] !== rail.ends[1][0]) :
      Number(Math.abs(Math.sin(yaw)) > Math.abs(Math.cos(yaw)));
    const cell = orientRail(current, rail, getCurrent, preferred, true);
    return writeCell(player, current, cell, null, undefined, updateRailNeighbors(current, cell));
  }

  function breakCompanion(current) {
    const {x, y, z} = current;
    const [id, meta] = blockState(current);
    let mate;
    if (id === 26) mate = bedMate(current, current, getCurrent);
    else if (isDoor(id)) {
      const pair = doorPair(current,getCurrent);
      mate = pair && (meta & 8 ? pair.lower : pair.upper);
    } else if (id===releaseBlock.tallPlant) {
      const peer=getCurrent(x,y+(meta&8?-1:1),z);
      const [peerId,peerMeta]=blockState(peer);
      if (peerId===id && Boolean(peerMeta&8)!==Boolean(meta&8)) mate=peer;
    } else if (id === 34 && allowRemoval) {
      const side = signalSides[meta & 7];
      if (side) {
        const stem = getCurrent(x - side[0],y - side[1],z - side[2]);
        if (samePoint(pistonHead(stem,getCurrent) ?? {},current)) mate = stem;
      }
    }
    if (!mate || reserved(mate.x,mate.y,mate.z)) return undefined;
    const mateOwner = store.getEditOwner(mate.x, mate.y, mate.z);
    if (allowRemoval ? id !== 34 && !isDoor(id) && mateOwner !== store.getEditOwner(x,y,z) :
        !mateOwner || base.getCell(mate.x, mate.y, mate.z).key !== 'air') return undefined;
    if (seatsAt(mate.x, mate.y, mate.z)) throw new RequestError(409, 'seat_taken');
    if (mate.fluid) throw new RequestError(409, 'drain_liquid_first');
    return {x:mate.x, y:mate.y, z:mate.z, cell:null, object:null};
  }

  function releasePlantFloor(x,y,z) {
    return [2,3,60,releaseBlock.dirt].includes(blockState(getCurrent(x,y-1,z))[0]);
  }

  function inheritNaturalOwners(cells,source) {
    for (const cell of cells) {
      if (cell.cell) cell.moveOwner=store.getEditOwner(cell.x,cell.y,cell.z)??source;
    }
    return cells;
  }

  function naturalWorldPlan() {
    const time=daylight?.();
    const {points,columns}=randomTicks.sample(activePositions(),!time?.frozen);
    const changes=new Map();
    function include(cells,owner) {
      if (cells.some(cell=>changes.has(cellAddress(cell.x,cell.y,cell.z)))) return;
      for (const cell of inheritNaturalOwners(cells,owner)) changes.set(cellAddress(cell.x,cell.y,cell.z),cell);
    }
    for (const [key,ground] of pendingTrampling) {
      pendingTrampling.delete(key);
      if (canNatureWrite(ground.x,ground.y,ground.z) && blockState(getCurrent(ground.x,ground.y,ground.z))[0]===60) {
        include([{...ground,cell:'legacy:3:0',object:null}]);
      }
    }
    let leafAttempts=0;
    for (const [key,point] of pendingLeafDecay) {
      if (leafAttempts++>=3) break;
      pendingLeafDecay.delete(key);
      include(markLeavesForDecay(point,plantOptions));
    }
    for (const [x,y,z] of points) {
      const current=getCurrent(x,y,z);
      if (isPlantTickCell(current)) include(planPlantTick(current,plantOptions),store.getEditOwner(x,y,z));
      else if (isEnvironmentTickCandidate(current)) include(environmentTicks.sample([x,y,z])?.cells??[]);
      if (changes.size>=300) break;
    }
    for (const [x,z] of columns) {
      include(environmentTicks.precipitate([x,environmentLight.surfaceAt(x,z),z])?.cells??[]);
    }
    return changes.size ? {cells:[...changes.values()],effects:[]} : null;
  }

  function placeTallPlant(player,current,meta) {
    const {x,y,z}=current, upper=getCurrent(x,y+1,z);
    if (!releasePlantFloor(x,y,z)) throw new RequestError(409,'missing_support');
    if (!base.inBounds(x,y+1,z) || reserved(x,y+1,z) || spawnProtected(x,y+1,z) ||
        !allowRemoval && base.getCell(x,y+1,z).key!=='air') throw new RequestError(403,'protected_cell');
    if (upper.cell!==null) throw new RequestError(409,'occupied');
    return writeCell(player,current,blockKey(releaseBlock.tallPlant,meta&7),null,
      {x,y:y+1,z,cell:blockKey(releaseBlock.tallPlant,8),object:null});
  }

  function ignite(player,current,hit) {
    const {x,y,z}=current;
    const target=hit&&physical.targetAtHit(playerSight(player),x,y,z,hit);
    if (!target) throw new RequestError(403,'outside_reach');
    if (isTnt(current)) {
      const plan=tnt.prime([x,y,z],player);
      if (!plan) throw new RequestError(403,'protected_cell');
      const next=[...primedTnt,plan.pending];
      store.putState(tntScope,'','pending',1,next);
      return writePlan({},plan);
    }
    const at=[x,y,z].map((value,index)=>value+target.face[index]);
    const [nx,ny,nz]=at;
    const adjacent=getCurrent(...at);
    if (!canNatureWrite(...at) || adjacent.cell || adjacent.fluid) throw new RequestError(409,'occupied');
    return writePlan({},{cells:[{x:nx,y:ny,z:nz,cell:'legacy:51:0',object:null,moveOwner:player}],effects:[]});
  }

  function advanceTnt(now,written) {
    const current=store.getState(tntScope,'','pending')?.value??[];
    const next=[], blasts=[], detached=[];
    let updated=false;
    const signal=redstone(getCurrent,geometry,base.manifest.compositions??{});
    for (const [key,point] of tntSignals) {
      tntSignals.delete(key);
      if (!signal.powered(point,true)) continue;
      const plan=tnt.prime(point,store.getEditOwner(...point),now);
      if (!plan) continue;
      updated=true;
      next.push(plan.pending);
      written.push(writePlan({},plan));
    }
    let processed=0;
    for (const pending of current) {
      const plan=processed<4 ? tnt.explode(pending,now) : undefined;
      if (!plan) {next.push(pending);continue;}
      updated=true;
      processed++;
      next.push(...plan.chained);
      detached.push(...plan.drops);
      blasts.push({...plan.blast,owner:pending.owner});
      written.push(writePlan({},plan));
    }
    if (updated) store.putState(tntScope,'','pending',1,next);
    return {next,blasts,detached};
  }

  function doorOnSupport({x,y,z}) {
    const lower=getCurrent(x,y+1,z);
    const [id,meta]=blockState(lower);
    if (!isDoor(id) || meta & 8 || !solidDoorSurface(x,y,z) || reserved(x,y+1,z) || seatsAt(x,y+1,z) ||
        !allowRemoval && (!store.getEditOwner(x,y+1,z) || base.getCell(x,y+1,z).key!=='air')) return [];
    const upper=doorPair(lower,getCurrent)?.upper;
    if (!upper) return [lower];
    if (reserved(x,y+2,z) || seatsAt(x,y+2,z) ||
        !allowRemoval && (!store.getEditOwner(x,y+2,z) || base.getCell(x,y+2,z).key!=='air')) return [];
    return [lower,upper];
  }

  function advanceFallingBlocks(now,written) {
    const next=[], detached=[];
    let updated=false;
    for (const item of fallingInFlight) {
      const plan=falling.settle(item,now);
      if (!plan) {next.push(item);continue;}
      updated=true;
      if (plan.pending) next.push(plan.pending);
      if (plan.drops) detached.push(...plan.drops);
      if (plan.cells.length || plan.effects.length) written.push(writePlan({},plan));
    }
    if (now>=fallingTick) {
      const pending=[...settlingSand.values()].sort((a,b)=>a[1]-b[1]).slice(0,64);
      for (const [x,y,z] of pending) {
        const key=cellAddress(x,y,z);
        settlingSand.delete(key);
        const plan=falling.begin([x,y,z],store.getEditOwner(x,y,z),now);
        if (!plan) continue;
        updated=true;
        next.push(plan.pending);
        written.push(writePlan({},plan));
      }
      fallingTick=settlingSand.size ? now+50 : Infinity;
    }
    if (updated) store.putState(fallingScope,'','pending',1,next);
    return updated ? {next,detached} : null;
  }

  function breakEffect({x,y,z,cell}, material, voxelMaterial, boxes) {
    return {type:'break', sound:'block.break', cell, position:[x,y,z], material, voxelMaterial, boxes};
  }

  function writeMicroParts(current, ownedParts, placed, voxels = current.voxels, removed = []) {
    const {x, y, z} = current;
    const revision = store.nextRevision();
    const parts = ownedParts.map(publicMicroPart);
    const original = !voxels && parts.length && ownedParts.every(part => !part.owner) ? base.getCell(x, y, z) : null;
    const restored = original?.key === 'air' ? null : original;
    const cell = parts.length ? (restored?.key ?? microblockKey) : voxels ? voxelKey : null;
    const change = {x, y, z, cell, object:restored?.object ?? null, revision,
      ...(parts.length || !voxels ? {parts} : {}), ...(voxels && {voxels})};
    const owner = voxels ? store.getEditOwner(x, y, z) : null;
    writePlayerEdit(change, originalAt(x, y, z), owner, parts.length || !voxels ? ownedParts : null);
    const effects = placed ? [{type:'sound', sound:'block.place', cell, position:[x,y,z], material:placed.material}] : removed;
    return {worldRevision: revision, changes: [publicChange(change)], effects};
  }

  function microParts(current) {
    const {x, y, z} = current;
    const owner = store.getEditOwner(x, y, z);
    return store.getMicroParts(x, y, z) ?? (cellView(current).parts ?? []).map(part => ({...publicMicroPart(part), owner}));
  }

  function removeMicroblocks(player, input, current) {
    const {x, y, z, hit} = input;
    if (reserved(x, y, z) || !allowRemoval && spawnProtected(x, y, z)) throw new RequestError(403, 'protected_cell');
    if (!physical.targetAtHit(playerSight(player), x, y, z, hit, true)) throw new RequestError(403, 'outside_reach');
    const parts = microParts(current);
    const remaining = allowRemoval ? [] : parts.filter(part => !part.owner);
    const clearVoxels = current.voxels && (allowRemoval || store.getEditOwner(x, y, z));
    if (remaining.length === parts.length && !clearVoxels) throw new RequestError(403, 'part_not_owned');
    const effects = parts.filter(part => allowRemoval || part.owner).map(part => breakEffect(current,part.material,undefined,coverBoxes([part])));
    if (clearVoxels) effects.push(breakEffect(current,undefined,current.voxels.materials[0]));
    return writeMicroParts(current, remaining, null, clearVoxels ? null : current.voxels,effects);
  }

  function editMicroParts(player, input, current) {
    const {x, y, z, type, hit} = input;
    const view = cellView(current);
    const isMultipart = isMicroblockCell(view);
    const position = playerSight(player);
    if (type === 'copy_part') {
      const part = view.parts?.find(({slot}) => slot === input.partSlot);
      if (!part || !isMicroPart(part)) throw new RequestError(409, 'part_missing');
      if (!physical.visiblePart(position, x, y, z, part.slot, hit)) throw new RequestError(403, 'outside_reach');
      const boxes = coverBoxes(view.parts).filter(box => box.partSlot === part.slot);
      const pattern = microblockPattern(boxes);
      if (!pattern) throw new RequestError(409, 'incompatible_part');
      const copied = publicMicroPart({...part, layer:0});
      store.putClipboard(player, {part:copied, pattern});
      return {worldRevision: store.worldRevision(), changes: [], effects: [], part: copied, pattern};
    }

    if (reserved(x, y, z) || (type !== 'remove_part' || !allowRemoval) && spawnProtected(x, y, z)) {
      throw new RequestError(403, 'protected_cell');
    }
    const original = base.getCell(x, y, z).key;
    if (!isMultipart && !current.voxels && current.cell !== null || !allowRemoval && original !== 'air' &&
        (!isMultipart || !isMicroblockCell({key: original, parts: base.manifest.compositions?.[original]?.parts}))) {
      throw new RequestError(409, 'incompatible_part');
    }
    const parts = view.parts ?? [];
    // Copies placed by the older whole-cell API inherit their proven owner on the first part edit.
    const owned = microParts(current);

    if (type === 'remove_part') {
      const part = owned.find(({slot}) => slot === input.partSlot);
      if (!part) throw new RequestError(409, 'part_missing');
      if (!allowRemoval && !part.owner) throw new RequestError(403, 'part_not_owned');
      if (!physical.visiblePart(position, x, y, z, part.slot, hit)) throw new RequestError(403, 'outside_reach');
      const next = microblockRemoval(parts, part.slot, {
        mayReshape: slot => owned.some(remaining => remaining.slot === slot && remaining.owner),
      });
      if (!next) throw new RequestError(409, 'incompatible_part');
      if (next.reshaped && playerOverlaps(x, y, z, {key: microblockKey, parts: next.parts}, player)) {
        throw new RequestError(409, 'occupied');
      }
      const boxes = coverBoxes(parts).filter(box => box.partSlot === part.slot);
      return writeMicroParts(current, owned.filter(({slot}) => slot !== part.slot),null,current.voxels,
        [breakEffect(current,part.material,undefined,boxes)]);
    }

    const against = input.against;
    const anchor = physical.targetAtHit(position, against.x, against.y, against.z, hit);
    const sameCell = samePoint(input, against);
    if (!anchor || against.partSlot !== anchor.partSlot || (sameCell && against.partSlot === undefined && !input.part.bounds) ||
        (!sameCell && !axes.every((axis, index) => input[axis] === against[axis] + anchor.face[index]))) {
      throw new RequestError(403, 'outside_reach');
    }
    if (input.part.bounds) {
      const item = input.creativeItem && creativeItems.get(input.creativeItem);
      const copied = input.creativeItem ? item?.part && {part:item.part, pattern:item.part.pattern} : clipboardFor(player);
      if (!copied?.pattern || input.part.material !== copied.part.material || input.part.shape !== copied.part.shape ||
          input.part.sourceSlot !== (copied.part.sourceSlot ?? copied.part.slot)) throw new RequestError(409, 'nothing_to_copy');
      const normal = axes[anchor.face.findIndex(Boolean)];
      const verifiedHit = {...hit,[normal]:anchor.hit[normal]};
      const proposal = guidedMicroblock({...against, hit:verifiedHit, offset:anchor.face}, copied.part, copied.pattern, input.orientation);
      if (!proposal || !samePoint(proposal, input) ||
          JSON.stringify(proposal.part.bounds) !== JSON.stringify(input.part.bounds)) throw new RequestError(403, 'outside_reach');
    }
    const added = microblockAddition(parts, {...input.part, layer:store.worldRevision() + 1});
    if (!added) throw new RequestError(409, 'incompatible_part');
    const next = {key: microblockKey, object: null, parts: added.parts, voxels: current.voxels};
    if (playerOverlaps(x, y, z, next, player)) throw new RequestError(409, 'occupied');
    const nextOwners = [...owned, {...added.placed, owner: player}].sort((a, b) => a.slot - b.slot);
    return writeMicroParts(current, nextOwners, added.placed);
  }

  function chiselMaterial(cell) {
    return isChiselMaterial(cell.cell) && catalog.has(chiselMaterialKey(cell.cell));
  }

  function checkVoxelEditable({x, y, z, cell}, removing = false) {
    if (reserved(x, y, z) || !(allowRemoval && removing) && spawnProtected(x, y, z)) {
      throw new RequestError(403, 'protected_cell');
    }
    if (allowRemoval) return;
    const original = base.getCell(x, y, z).key;
    if ((original !== 'air' && !isMicroblockCell({key:original, parts:base.manifest.compositions?.[original]?.parts})) ||
        (cell !== null && !store.getEditOwner(x, y, z))) {
      throw new RequestError(403, 'voxel_not_owned');
    }
  }

  function writeVoxels(player, current, voxels, material, removed) {
    const {x, y, z} = current;
    const parts = cellView(current).parts;
    const cell = parts?.length ? microblockKey : voxels ? voxelKey : null;
    checkAdjacentCollisions(player, current, {key: cell ?? 'air', voxels, parts});
    const change = {x, y, z, cell, object: null, ...(voxels && {voxels})};
    const owner = store.getEditOwner(x,y,z) ?? (material ? player : null);
    const placement = voxels && owner ? {key: cellAddress(x,y,z), player:owner} : undefined;
    const effects = material ? [{type: 'sound', sound: 'block.place', cell: voxelKey,
      position: [x, y, z], voxelMaterial: material}] : [removed];
    if (parts?.length) {
      const owned = microParts(current);
      if (!voxels) return writeMicroParts(current, owned, null, null,effects);
      const revision = store.nextRevision();
      const combined = {...change, parts, revision};
      writePlayerEdit(combined, originalAt(x, y, z), owner, owned);
      return {worldRevision: revision, changes: [combined], effects};
    }
    // Re-evaluate neighbours if chiselling converts an ordinary solid block.
    if (current.cell !== null && current.cell !== voxelKey) {
      for (const module of mechanics) {
        const plan = module.prepareBlockChange?.(moduleContext(module, player, {change}));
        if (plan) return writePlan(module, {...plan, effects: [...effects, ...plan.effects]}, placement);
      }
    }
    return writePlan({}, {cells: [change], effects}, placement);
  }

  function editVoxels(player, input, current) {
    const {x, y, z, type, hit, voxel, size = 1, brush:form} = input;
    const position = playerSight(player);
    if (type === 'place_voxel') {
      const multipart = isMicroblockCell(cellView(current));
      if (!multipart || current.voxels) checkVoxelEditable(current);
      else if (reserved(x, y, z) || spawnProtected(x, y, z)) throw new RequestError(403, 'protected_cell');
      if (!chiselMaterial({cell: input.material})) throw new RequestError(400, 'invalid_material');
      const material = chiselMaterialKey(input.material);
      if (current.cell !== null && !current.voxels && !multipart) throw new RequestError(409, 'occupied');
      const against = input.against;
      const anchor = getCurrent(against.x, against.y, against.z);
      const surface = physical.targetAtHit(position, against.x, against.y, against.z, hit, true);
      if (!surface || against.partSlot !== surface.partSlot ||
          (!anchor.voxels && surface.partSlot === undefined && !chiselMaterial(anchor))) throw new RequestError(403, 'outside_reach');
      const next = chiselPlacementAtHit(against, surface.hit, surface.face,
        surface.partSlot === undefined ? anchor.voxels : undefined, surface.partSlot, surface.voxel);
      if (!next || !samePoint(next, input) || next.voxel !== voxel) throw new RequestError(403, 'outside_reach');
      const brush = form ? shapedChiselBrush(voxel,form.id,form.size,surface.face,form.rotation) : voxelBrush(voxel,size);
      if (!brush) throw new RequestError(409,'invalid_voxel');
      if (brush.indices.some(index => voxelMaterialAt(current.voxels, index))) throw new RequestError(409, 'occupied');
      const materials = current.voxels?.materials;
      if (materials?.length >= VOXEL_MATERIAL_LIMIT && !materials.includes(material)) {
        throw new RequestError(409, 'voxel_material_limit');
      }
      const boxes = brush.boxes ?? [brush.box];
      if (chiselMaterialShape(material).solid &&
          activePositions(player).some(feet => boxes.some(box => physical.overlapsBox(feet,x,y,z,box)))) {
        throw new RequestError(409, 'occupied');
      }
      const layer = multipart ? store.worldRevision() + 1 : 0;
      const nextVoxels = writeVoxelBrush(current.voxels,brush,material,layer,form);
      return writeVoxels(player, current, nextVoxels, material);
    }

    if (type === 'remove_voxel') checkVoxelEditable(current,true);
    if (!current.voxels && !chiselMaterial(current)) throw new RequestError(409, 'invalid_material');
    const surface = physical.targetAtHit(position, x, y, z, hit, true);
    if (!surface || surface.partSlot !== undefined ||
        (surface.voxel ?? chiselVoxelAtHit(current, surface.hit, surface.face, current.voxels, current.cell)) !== voxel) {
      throw new RequestError(403, 'outside_reach');
    }
    const material = chiselMaterialKey(current.voxels ? voxelMaterialAt(current.voxels, voxel) : current.cell);
    if (!material) throw new RequestError(409, 'empty_cell');
    if (type === 'copy_voxel') {
      const piece = voxelPieceAt(current.voxels,voxel);
      const size = current.voxels && voxelRemovalBrush(current.voxels, voxel, 2).indices.length === 8 ? 2 : 1;
      return {worldRevision: store.worldRevision(), changes: [], effects: [], material, size,
        ...(piece && {brush:{id:piece.id,size:piece.size}})};
    }
    const voxels = current.voxels ?? chiselSourceVolume(current.cell, geometry.shapeFor(cellView(current),
      (dx, dy, dz) => cellView(getCurrent(x + dx, y + dy, z + dz))));
    const brush = form ? shapedChiselCut(current.voxels,voxel,surface.face,form) : voxelRemovalBrush(current.voxels,voxel,size);
    if (!brush || !brush.indices.some(index => voxelMaterialAt(voxels,index))) throw new RequestError(409,'empty_cell');
    return writeVoxels(player,current,writeVoxelBrush(voxels,brush,null),null,
      breakEffect(current,undefined,material,brush.boxes ?? [brush.box]));
  }

  function editLiquid(player, input, current) {
    const {x, y, z, type, hit} = input;
    if (reserved(x, y, z) || spawnProtected(x, y, z)) throw new RequestError(403, 'protected_cell');
    const target = physical.targetAtHit(playerSight(player), x, y, z, hit, true);
    if (!target) throw new RequestError(403, 'outside_reach');
    if (type === 'scoop_liquid') {
      const existing=fluidState(current);
      if (!allowRemoval && !existing?.logged && base.getCell(x,y,z).key !== 'air') {
        throw new RequestError(403,'protected_cell');
      }
      const state=inventory.read(player);
      if (state.slots[state.selected]?.key !== bucketKeys.empty || !existing || existing.falling || existing.level) {
        throw new RequestError(409,'liquid_missing');
      }
      const key=bucketKeys[existing.kind];
      const items=inventory.replaceSelectedOne(player,key);
      const result=existing.logged ? editLiquid(player,{...input,type:'remove_liquid'},current) :
        writeCell(player,current,null,null);
      return {...result,inventory:items,effects:[{type:'sound',sound:'liquid.splash',position:[x,y,z],volume:.4}]};
    }
    if (type === 'copy_liquid') {
      if (!target.liquid) throw new RequestError(409, 'liquid_missing');
      const cell = liquidCell(target.liquid);
      store.putClipboard(player, {cell, object:null});
      return {worldRevision:store.worldRevision(), changes:[], effects:[], cell};
    }

    let fluid;
    if (type === 'place_liquid') {
      const kind = liquidKind(input.cell);
      if (input.cell === FAKE_WATER) throw new RequestError(409,'incompatible_liquid');
      if (!(input.creative ? creativeBlocks.has(input.cell) : catalog.has(input.cell) || store.getClipboard(player)?.cell === input.cell)) {
        throw new RequestError(400, 'unknown_cell_type');
      }
      if (current.fluid) throw new RequestError(409, 'drain_liquid_first');
      const neighbors = (dx, dy, dz) => cellView(getCurrent(x + dx, y + dy, z + dz));
      if (!canLogLiquid(cellView(current), neighbors, models)) throw new RequestError(409, 'incompatible_liquid');
      fluid = kind;
    } else if (!current.fluid) {
      throw new RequestError(409, 'liquid_missing');
    }

    const revision = store.nextRevision();
    const change = {...current, revision};
    delete change.fluid;
    if (fluid) change.fluid = fluid;
    // Keep the drained revision tied to its original host during a later map rebase.
    writePlayerEdit({...change, fluid:fluid ?? 'dry'}, originalAt(x, y, z),
      store.getEditOwner(x, y, z), store.getMicroParts(x, y, z));
    return {worldRevision:revision, changes:[publicChange(change)], effects:fluid ?
      [{type:'sound', sound:'block.place', cell:liquidCell(fluid), position:[x,y,z]}] : []};
  }

  function plantOne(player,{x,y,z,hit}) {
    const origin=physical.targetAtHit(playerSight(player),x,y,z,hit);
    if (!origin) throw new RequestError(403,'outside_reach');
    const seed=seedPlant(inventory.selected(player));
    const above=getCurrent(x,y+1,z);
    if (!seed || origin.face[1]!==1 || !seedSoil(seed,getCurrent(x,y,z)) ||
        !canNatureWrite(x,y+1,z) || above.cell || above.fluid || above.object ||
        playerOverlaps(x,y+1,z,seed.cell,player)) throw new RequestError(409,'seed_soil_required');
    const result=writePlan({},{cells:[{x,y:y+1,z,cell:seed.cell,object:null,moveOwner:player}],effects:[]});
    return creativeMode(player) ? result : {...result,inventory:inventory.take(player,{count:1}).inventory};
  }

  function plantFromBag(player,{x,y,z,hit}) {
    const origin=physical.targetAtHit(playerSight(player),x,y,z,hit);
    if (!origin) throw new RequestError(403,'outside_reach');
    if (origin.face[1]!==1) throw new RequestError(409,'seed_soil_required');
    const seeds=bags.seedContents(player);
    if (!seeds) throw new RequestError(409,'empty_seed_bag');
    const plant=seedPlant(seeds.key);
    if (!plant) throw new RequestError(409,'seed_soil_required');

    const consume=survival?.enabled && survival.isGame(player);
    const cells=[];
    const above=y+1;
    for (const [ax,az] of seedSpiral(x,z)) {
      const allowed=base.inBounds(ax,above,az) && (!base.hasPlayableChunk || base.hasPlayableChunk(ax>>4,az>>4)) &&
        !reserved(ax,above,az) && !spawnProtected(ax,above,az) &&
        (allowRemoval || base.getCell(ax,above,az).key==='air');
      const target=allowed&&getCurrent(ax,above,az);
      if (!target || target.cell!==null || target.parts?.length || target.voxels || target.fluid ||
          !seedSoil(plant,getCurrent(ax,y,az)) || playerOverlaps(ax,above,az,plant.cell,player)) {
        if (cells.length===0) throw new RequestError(409,'seed_soil_required');
        continue;
      }
      cells.push({x:ax,y:above,z:az,cell:plant.cell,object:null});
      if (consume && cells.length>=seeds.count) break;
    }
    const inventoryState=consume?bags.consumeSeeds(player,{...seeds,count:cells.length}):inventory.read(player);
    const keys=new Set(cells.map(cell=>cellAddress(cell.x,cell.y,cell.z)));
    const effects=[{type:'sound',sound:'block.place',cell:plant.cell,position:[x,above,z]}];
    return {...writePlan({}, {cells,effects}, {keys,player}),inventory:inventoryState};
  }

  function execute(player, input, transport) {
    const { x, y, z, type } = input;
    if (type==='bag_open' || type==='bag_move') {
      const result=type==='bag_open'?bags.open(player,input):bags.move(player,input);
      return {worldRevision:store.worldRevision(),changes:[],effects:[],...result};
    }
    if (isInventoryAction(type)) {
      const output = {worldRevision:store.worldRevision(), changes:[], effects:[]};
      if (type === 'drop_item') {
        const taken = inventory.take(player,input);
        transport.drop = drops.drop(taken.stack,playerAt(player),playerSight(player),input.yaw);
        return {...output, inventory:taken.inventory, droppedItem:transport.drop.key};
      }
      if (type === 'pickup_item') {
        const item = drops.nearest(playerAt(player),playerSight(player));
        if (!item) return {...output, inventory:inventory.read(player)};
        const state = inventory.put(player,itemStackPortion(item.stack,1));
        transport.drop = drops.pick(item);
        transport.removedDrop = !transport.drop && item.key;
        return {...output, inventory:state, pickedItem:item.key};
      }
      return {...output, inventory:inventory.edit(player,input)};
    }
    if (!base.inBounds(x, y, z) || base.hasPlayableChunk && !base.hasPlayableChunk(x>>4,z>>4)) {
      throw new RequestError(403, 'outside_playable_area');
    }
    if (frameActions.has(type)) {
      let stack;
      if (type === 'frame_item') {
        stack = heldStack(input.cell,input.creativeItem,player);
        if (!stack) throw new RequestError(400,'unknown_cell_type');
      }
      const {removedStack,...output}=frames.edit(input,playerSight(player),stack);
      if (removedStack && survival?.enabled && survival.isGame(player)) {
        transport.containerDrops=drops.prepareScatter([removedStack],[x,y,z]);
      }
      return output;
    }
    if (vehicleRemovals.has(type)) {
      const ship = type === 'remove_boat';
      const entity = visibleVehicle(player,input,input.hit,input.entity,vehicleRemovals.get(type),ship ? 'boat' : 'minecart');
      if ([...seats.values()].some(seat => seat.entity === entity.key)) throw new RequestError(409,'seat_taken');
      (ship ? boats : carts).remove(entity.key);
      return {worldRevision:store.worldRevision(),changes:[],effects:[],
        ...(ship ? {removedBoat:entity.key} : {removedMinecart:entity.key})};
    }
    const current = getCurrent(x, y, z);
    if (containerActions.has(type)) {
      if (!physical.visible(playerSight(player),x,y,z,input.hit)) throw new RequestError(403,'outside_reach');
      const plan=containerPlan(player,input,current,containers.prepare(player,current,input),transport);
      if (isFurnace(current) && type==='container_open') transport.openedFurnace=current;
      transport.storageEvents=plan.storageEvents;
      return {...writeContainerPlan(player,plan),...containers.response(player,input)};
    }
    if (input.expectedRevision !== current.revision) {
      throw new RequestError(409, 'stale_cell', {current:publicChange(current), worldRevision:store.worldRevision()});
    }
    if (type==='bag_plant') return plantFromBag(player,input);
    if (type==='plant_seed') return plantOne(player,input);
    if (type === 'place_frame') {
      const frame = creativeItems.get(input.creativeItem);
      if (input.creativeItem===paintingItemKey && frame) return frames.placePainting(input,playerSight(player));
      if (frame?.kind !== 'item-frame') throw new RequestError(400,'unknown_cell_type');
      return frames.place(input,playerSight(player),frame.invisible);
    }
    if (type === 'place_minecart') {
      if (creativeItems.get(input.creativeItem)?.kind !== 'minecart') throw new RequestError(400,'unknown_cell_type');
      const rail = railFor(current);
      if (!rail) throw new RequestError(409,'minecart_requires_rail');
      if (!physical.targetAtHit(playerSight(player),x,y,z,input.hit)) throw new RequestError(403,'outside_reach');
      transport.placed = carts.place(input,rail);
      return {worldRevision:store.worldRevision(),changes:[],effects:[],minecart:transport.placed.entity};
    }
    if (type === 'place_boat') {
      if (creativeItems.get(input.creativeItem)?.kind !== 'boat') throw new RequestError(400,'unknown_cell_type');
      if (liquidLevel(current.cell) === null) throw new RequestError(409,'boat_requires_water');
      if (!physical.targetAtHit(playerSight(player),x,y,z,input.hit)) throw new RequestError(403,'outside_reach');
      transport.placedBoat = boats.place(input);
      return {worldRevision:store.worldRevision(),changes:[],effects:[],boat:transport.placedBoat.entity};
    }
    if (liquidActions.has(type)) return editLiquid(player, input, current);
    const lockedLiquid = current.voxels || current.parts || isMicroblockCell(cellView(current));
    if (current.fluid && dryOnlyActions.has(type) && (type !== 'remove' || lockedLiquid)) {
      throw new RequestError(409, 'drain_liquid_first');
    }
    if (partActions.has(type)) return editMicroParts(player, input, current);
    if (voxelActions.has(type)) return editVoxels(player, input, current);
    if (type === 'remove_microblocks') return removeMicroblocks(player, input, current);
    if (type === 'place') {
      if (reserved(x, y, z) || spawnProtected(x, y, z)) throw new RequestError(403, 'protected_cell');
      const item = input.creativeItem && creativeItems.get(input.creativeItem);
      const signItem = input.creativeItem === signItemKey && input.cell === signPlacementCell;
      const allowed = signItem || (input.creativeItem ? item && !item.part && item.blockKey === input.cell :
        input.creative ? creativeBlocks.has(input.cell) : catalog.has(input.cell));
      if (!allowed || input.cell === 'air' || input.cell === voxelKey) {
        throw new RequestError(400, 'unknown_cell_type');
      }
      if (input.turns && !geometry.isSofa?.(input.cell)) throw new RequestError(400, 'invalid_heading');
      if (!allowRemoval && (input.cell === microblockKey ||
          isMicroblockCell({key: input.cell, parts: base.manifest.compositions?.[input.cell]?.parts}))) {
        throw new RequestError(409, 'part_required');
      }
      const placeState=blockState(input.cell);
      const mergedSlab=releaseSlabMerge(...blockState(current),...placeState);
      if (mergedSlab) {
        const sameAnchor=input.against && samePoint(current,input.against);
        const hit=sameAnchor && physical.targetAtHit(playerSight(player),x,y,z,input.hit);
        const face=hit?.face?.[1]===0?2:Number(hit?.face?.[1]>0);
        if (sameAnchor ? !hit || !releaseSlabMerge(...blockState(current),...placeState,face) : !placementAnchor(player,input)) {
          throw new RequestError(403,'outside_reach');
        }
        if (current.fluid) throw new RequestError(409,'drain_liquid_first');
        if (!allowRemoval && !store.getEditOwner(x,y,z)) throw new RequestError(403,'protected_cell');
        if (playerOverlaps(x,y,z,mergedSlab,player)) throw new RequestError(409,'occupied');
        return writeCell(player,current,mergedSlab,null);
      }
      const neighbors = (dx, dy, dz) => cellView(getCurrent(x + dx, y + dy, z + dz));
      const fluid = liquidKind(current.cell);
      const intoLiquid = fluid && current.cell !== FAKE_WATER && (allowRemoval || store.getEditOwner(x, y, z) && base.getCell(x,y,z).key === 'air')
        && canLogLiquid(input.cell, neighbors, models);
      const placingDoor=isDoor(blockState(input.cell)[0]);
      if (current.cell !== null && !intoLiquid && !(placingDoor && !fluid && doorClearance(current))) {
        throw new RequestError(409,'occupied');
      }
      if (!allowRemoval && base.getCell(x, y, z).key !== 'air') throw new RequestError(403, 'protected_cell');
      if (intoLiquid ? !physical.targetAtHit(playerSight(player), x, y, z, input.hit, true)
        : !placementAnchor(player, input)) throw new RequestError(403, 'outside_reach');
      if (placeState[0]===releaseBlock.tallPlant) {
        if (intoLiquid) throw new RequestError(409,'occupied');
        return placeTallPlant(player,current,placeState[1]);
      }
      if (signBlocks.has(blockState(input.cell)[0])) return placeSign(player, current, input);
      const rail = railFor(input.cell);
      if (rail) return placeRail(player, current, input, rail);
      const interactive=placingDoor || input.creative || input.yaw!==undefined || Boolean(item);
      const mounting=interactive ? orientedLightPlacement(input.cell,input,current,models) ??
        orientWallAttachment(input.cell,input,current) ?? modWallPlacement(input.cell,input,current,models) : undefined;
      if (mounting?.error) throw new RequestError(409,mounting.error);
      if (mounting?.requireSupport!==undefined) {
        const anchor=input.against;
        if (!faceSupports(anchor.x,anchor.y,anchor.z,mounting.requireSupport,.35)) throw new RequestError(409,'missing_support');
        if (mounting.jungleLog) {
          const [supportId,supportMeta]=blockState(getCurrent(anchor.x,anchor.y,anchor.z));
          if (supportId!==17 || (supportMeta&3)!==3) throw new RequestError(409,'missing_support');
        }
      }
      const oriented=mounting?.cell ?? controlPlacement(input);
      const actual=oriented?{cell:oriented}:interactive?creativePlacement(input,current,player):{cell:input.cell};
      const chest=joinChest(current,actual.cell);
      actual.cell=chest.cell;
      const [actualId] = blockState(actual.cell);
      if ([releaseBlock.flower,releaseBlock.sapling].includes(actualId) && !releasePlantFloor(x,y,z) ||
          actualId===releaseBlock.carpet && getCurrent(x,y-1,z).cell===null ||
          (plantSapling(actual.cell)||[81,83,127].includes(actualId)) &&
          knownPlantSupport({cell:actual.cell},x,y,z,getCurrent)===false) throw new RequestError(409,'missing_support');
      const isGroundSprite = geometry.shapeFor?.(actual.cell,neighbors).some(box=>box.kind === 'cross');
      const plant = plantBlock.ground.includes(actualId) || plantBlock.aquatic.includes(actualId) || isGroundSprite && actualId > 255;
      const floor = faceSupports(x,y-1,z,1,.35);
      const jarCeiling=actualId===glassJar && input.against?.y===y+1 && faceSupports(x,y+1,z,0,.35);
      const supportiveAnchor=placementFace(input,input.against);
      const backedLiquid = floor || allowRemoval && supportiveAnchor >= 0 && input.against &&
        faceSupports(input.against.x,input.against.y,input.against.z,supportiveAnchor,.35);
      if ([cakeBlock,flowerPot,glassJar].includes(actualId) && !floor && !jarCeiling || !mounting && (
          plant && !intoLiquid && !floor && ![8,9,18,60,243,4095].includes(blockState(getCurrent(x,y-1,z))[0]) ||
          ((!allowRemoval && isGroundSprite) || actualId === 51) && !floor) || liquidKind(actual.cell) && !backedLiquid) {
        throw new RequestError(409,'missing_support');
      }
      const copied=input.creative?null:clipboardFor(player,input.cell);
      const position=[x,y,z];
      let copiedObject=copied?.cell===input.cell?withoutContainerContents(actual.cell,copied.object):null;
      if (actual.cell===mailboxKey || !copiedObject &&
          (input.creative || item || oriented || [releaseBlock.hopper,releaseBlock.dropper,releaseBlock.trappedChest].includes(actualId))) {
        copiedObject=newCreativeObject(actual.cell,position,input,item);
      }
      if (actualId===768 && mounting?.mountFace!==undefined && copiedObject) {
        copiedObject={...copiedObject,data:{...copiedObject.data,rot:mounting.mountFace^1}};
      }
      if (actualId===144 && mounting) {
        copiedObject={type:'Skull',key:`tile:${position.join(':')}`,position,data:{...copiedObject?.data,
          SkullType:item?.damage??copiedObject?.data?.SkullType??0,Rot:mounting.requireSupport===1?placementRotation(input.yaw??0):0}};
      }
      const orientedObject=orientModObject(actual.cell,copiedObject,position,input,models);
      const object = geometry.placementObject
        ? geometry.placementObject(actual.cell, orientedObject, [x, y, z], input.turns, input.yaw)
        : orientedObject ? { ...orientedObject, position: [x, y, z], key: `tile:${x}:${y}:${z}` } : null;
      const parts = base.manifest.compositions?.[actual.cell]?.parts;
      if (!actual.paired && playerOverlaps(x, y, z, {key:actual.cell, object, parts}, player)) throw new RequestError(409, 'occupied');
      return writeCell(player, current, actual.cell, object, actual.companion, chest.adjusted, intoLiquid ? fluid : undefined);
    }

    if (type === 'remove' && reserved(x, y, z)) throw new RequestError(403, 'protected_cell');
    if (type === 'remove' && current.cell===mailboxKey && store.getEditOwner(x,y,z)!==player) {
      throw new RequestError(403,'mailbox_owner_required');
    }
    if (type === 'remove' && !allowRemoval && blockState(current)[0] === 34) throw new RequestError(403,'protected_cell');
    if (type === 'remove' && seatsAt(x, y, z)) throw new RequestError(409, 'seat_taken');
    if (current.cell === null) throw new RequestError(409, 'empty_cell');
    if ((type === 'remove' || type === 'copy') && current.cell === voxelKey) throw new RequestError(409, 'voxel_required');
    if ((type === 'remove' || type === 'copy') &&
        (current.parts || (!allowRemoval && isMicroblockCell(cellView(current))))) {
      throw new RequestError(409, 'part_required');
    }
    if (type === 'remove' && !allowRemoval) {
      if (!store.getEditOwner(x, y, z) || base.getCell(x, y, z).key !== 'air') {
        throw new RequestError(403, 'block_not_owned');
      }
    }
    if (!physical.visible(playerSight(player), x, y, z, input.hit)) throw new RequestError(403, 'outside_reach');
    if (type === 'edit_sign') {
      if (!signBlocks.has(blockState(current)[0])) throw new RequestError(409, 'not_a_sign');
      if ((!allowRemoval && !store.getEditOwner(x, y, z)) || reserved(x, y, z) || spawnProtected(x, y, z)) {
        throw new RequestError(403, 'protected_cell');
      }
      const change = {...current, moveOwner:store.getEditOwner(x,y,z), object:signObject([x, y, z], input.lines, current.object)};
      return writePlan({}, {cells:[change]});
    }
    if (type === 'interact') {
      if (!input.sneaking && /^creative:259:\d+$/.test(inventory.selected(player)?.key??'')) return ignite(player,current,input.hit);
      if (!input.sneaking && inventory.selected(player)?.key===boneMeal && isPlantTickCell(current)) {
        const cells=planBoneMeal(current,plantOptions);
        if (!cells.length) throw new RequestError(409,'cannot_fertilize');
        const result=writePlan({},{cells:inheritNaturalOwners(cells,player),effects:[]});
        return creativeMode(player) ? result : {...result,inventory:inventory.take(player,{count:1}).inventory};
      }
      const decoration=interactDecoration(player,current,input,transport);
      if (decoration) return decoration;
      for (const module of mechanics) {
        const plan = module.prepareInteraction?.(moduleContext(module,player,{x,y,z,current,input,
          stack:heldStack(input.heldCell,input.heldItem,player)}));
        if (plan) return writePlan(module, plan);
      }
      throw new RequestError(409, 'no_interaction');
    }
    if (type === 'copy') {
      if (reserved(x, y, z)) throw new RequestError(403, 'protected_cell');
      const object = current.object?.type === 'WestCellarHatch' ? null :
        withoutContainerContents(current.cell,displayObject(current.object));
      store.putClipboard(player, { cell: current.cell, object });
      return { worldRevision: store.worldRevision(), changes: [], effects: [], cell: current.cell };
    }
    if (hasMailboxMail(current)) throw new RequestError(409,'mailbox_not_empty');
    const storedStacks = [...containers.contents(player,current),...[decorationContents(current)].filter(Boolean)];
    if (type === 'remove' && current.fluid) {
      const mate=isDoor(blockState(current)[0]) ? breakCompanion(current) : undefined;
      const effects=[breakEffect(current)];
      if (mate) effects.push(breakEffect(getCurrent(mate.x,mate.y,mate.z)));
      const replacement = writeCell(player,current,liquidCell(current.fluid),null,mate);
      transport.containerDrops = drops.prepareScatter(storedStacks,[x,y,z]);
      const remaining=mate && frames.removeSupportedMany([current,mate]);
      return {...replacement,effects,...(remaining!==undefined && {frames:remaining})};
    }
    const adjusted = railFor(current) ? updateRailNeighbors(current, null) : [];
    const mate = breakCompanion(current);
    const fallenDoor=doorOnSupport(current);
    const result = writeCell(player,current,null,null,mate,[...adjusted,...fallenDoor.map(({x,y,z,fluid})=>
      ({x,y,z,cell:fluid ? liquidCell(fluid) : null,object:null}))]);
    result.effects.push(...fallenDoor.map(cell=>breakEffect(cell)));
    const doorDrops=fallenDoor.length && survival?.enabled && survival.isGame(player)
      ? drops.prepareScatter([doorItem(blockState(fallenDoor[0])[0])],[x,y+1,z]) : [];
    transport.containerDrops = [...drops.prepareScatter(storedStacks,[x,y,z]),...doorDrops];
    const remaining = frames.removeSupportedMany([current,...(mate?[mate]:[]),...fallenDoor]);
    return remaining === undefined ? result : {...result,frames:remaining};
  }

  function survivalAction(player,input,transport) {
    if (!survival?.enabled || !survival.isGame(player)) {
      const output = execute(player,input,transport);
      if (input.type !== 'copy' && input.type !== 'copy_part' && input.type !== 'copy_liquid') return output;
      return {...output,...inventory.copyToFreeSlot(player,inventory.read(player).selected)};
    }
    const {type,x,y,z}=input;
    if (input.brush || unlimitedActions.has(type)||type==='drop_item'&&(input.key!==undefined||input.clone)) {
      throw new RequestError(403,'creative_only');
    }
    if (type==='remove_liquid') throw new RequestError(403,'bucket_required');
    if (type==='interact'&&(input.heldCell||input.heldItem)&&blockState(getCurrent(x,y,z))[0]===23) {
      return execute(player,{...input,heldCell:undefined,heldItem:undefined},transport);
    }
    const selected=inventory.selected(player);
    let rule;
    if (type==='remove') {
      const current=getCurrent(x,y,z);
      const [id,meta]=blockState(current);
      const source=id===releaseBlock.tallPlant && meta&8 ? getCurrent(x,y-1,z) : current;
      rule=source!==current&&blockState(source)[0]!==id ? {drops:[]} :
        harvestRule(source,selected,creativeItems.get(selected?.key));
      if (!rule&&current.cell) throw new RequestError(403,'tool_required');
      if (rule && isDoor(id) && (meta & 8) && !doorPair(current,getCurrent)) rule={drops:[]};
    }
    if (['remove_voxel','remove_part','remove_microblocks'].includes(type)&&
        classifyTool(selected,creativeItems.get(selected?.key)).tool!=='saw') throw new RequestError(403,'tool_required');
    if (itemPlacements.has(type)) {
      const bucket=liquidKind(input.cell);
      const matched=selected&&(input.creativeItem ? selected.key===input.creativeItem :
        type==='place_part' ? selected.part?.slot===input.part?.slot&&selected.part?.material===input.part?.material :
        type==='place_voxel' ? chiselMaterialKey(selected.cell)===input.material :
        bucket ? selected.key===bucketKeys[bucket] : selected.cell===input.cell);
      if (!matched) throw new RequestError(403,'held_item_required');
    }
    const output=execute(player,input,transport);
    if (rule?.drops.length) transport.containerDrops=[...(transport.containerDrops??[]),...drops.prepareScatter(rule.drops,[x,y,z])];
    if (!itemPlacements.has(type)) return output;
    const kind=liquidKind(input.cell);
    const next=kind&&selected.key===bucketKeys[kind] ? inventory.replaceSelectedOne(player,bucketKeys.empty) :
      inventory.take(player,{count:1}).inventory;
    return {...output,inventory:next};
  }

  function interactDecoration(player,current,input,transport) {
    if (input.sneaking) return;
    const [id,meta]=blockState(current);
    if (![cakeBlock,flowerPot,glassJar].includes(id)) return;
    const {x,y,z}=current;
    const living=survival?.enabled && survival.isGame(player);
    if (reserved(x,y,z) || spawnProtected(x,y,z)) throw new RequestError(403,'protected_cell');
    if (id===cakeBlock) {
      const state=living && survival.heal(player,2);
      if (living && !state) throw new RequestError(409,'full_health');
      const output=writeCell(player,current,meta>=5?null:blockKey(id,meta+1),null);
      if (state) transport.survival=state;
      return output;
    }
    const selected=inventory.selected(player);
    const inside=decorationContents(current);
    const newPlant=id===flowerPot?releasePottedPlantKey(selected?.cell??selected?.key):null;
    const content=id===flowerPot?(newPlant??pottedPlantMeta(selected)):jarInsert(selected);
    if (selected && (!content || inside)) throw new RequestError(409,inside?'decoration_occupied':'invalid_decoration');
    if (!selected && !inside) throw new RequestError(409,'no_interaction');
    const cell=id===flowerPot?blockKey(id,newPlant?0:content||0):current.cell;
    let object=id===glassJar ? {type:'FireflyJar',key:`tile:${x}:${y}:${z}`,position:[x,y,z],
      data:{jarContent:content??'empty'}} : current.object;
    if (id===flowerPot && (newPlant || Object.hasOwn(object?.data??{},'pottedPlant'))) {
      const data={...object?.data};
      if (newPlant) data.pottedPlant=newPlant;
      else delete data.pottedPlant;
      object={...(object??{type:'FlowerPot',key:`tile:${x}:${y}:${z}`,position:[x,y,z]}),data};
    }
    const result=writePlan({}, {cells:[{...current,cell,object,moveOwner:store.getEditOwner(x,y,z)}],
      effects:[{type:'sound',sound:'block.place',cell,position:[x,y,z]}]});
    const {type:container,title:containerName}=auditContainer(current);
    transport.storageEvents=[{position:[x,y,z],container,containerName,slot:0,
      kind:content?'deposit':'withdraw',stack:content?itemStackPortion(selected,1):inside}];
    if (content && living) return {...result,inventory:inventory.take(player,{count:1}).inventory};
    if (inside) transport.containerDrops=drops.prepareScatter([inside],[x,y,z]);
    return result;
  }

  function craft(player,id,station,grid,options) {
    if (survival?.dead(player)) throw new RequestError(409,'player_dead');
    if (spectators.has(player)) throw new RequestError(403,'spectator_action');
    const native=grid!==undefined;
    const recipe=native?null:[craftingTableRecipe,...basicRecipes,...workbenchRecipes].find(entry=>entry.id===id);
    if (native?id!==undefined:!recipe) throw new RequestError(400,'invalid_recipe');
    if (native && (!Array.isArray(grid) || ![4,9].includes(grid.length) || station!==undefined && grid.length!==9)) {
      throw new RequestError(400,'invalid_craft_grid');
    }
    if (station!==undefined) {
      const {x,y,z}=point(station,true);
      const table=getCurrent(x,y,z);
      if (!base.inBounds(x,y,z) || blockState(table)[0]!==workbenchBlock) throw new RequestError(409,'workbench_required');
      if (station.expectedRevision!==table.revision) throw new RequestError(409,'stale_cell');
      const hit=station.hit===undefined?undefined:point(station.hit);
      if (!physical.visible(playerSight(player),x,y,z,hit)) throw new RequestError(403,'workbench_too_far');
    } else if (native?grid.length===9:recipe.station==='workbench') throw new RequestError(409,'workbench_required');
    if (native) {
      chargeAction(player,clock());
      return store.atomic(()=>craftWorkbenchGrid(player,grid,inventory,creativeItems,matchWorkbench,options));
    }
    return store.atomic(()=>{
      const state=inventory.read(player);
      for (const ingredient of recipe.ingredients) {
        let need=ingredient.count;
        for (let slot=0;slot<state.slots.length&&need;slot++) {
          const stack=state.slots[slot];
          const [block,meta]=blockState(stack?.cell??stack?.key);
          if (!stack || (ingredient.key ? craftingIngredientKey(stack)!==ingredient.key :
            block!==ingredient.block || ingredient.meta!==undefined && ingredient.meta!==meta)) continue;
          const count=Math.min(need,stack.count);
          need-=count;
          state.slots[slot]=count===stack.count ? null : {...stack,count:stack.count-count};
        }
        if (need) throw new RequestError(409,'missing_ingredients');
      }
      const stack=craftingInventoryStack(craftStack([recipe.output,recipe.count]),creativeItems);
      if (inventory.insert(state,stack)) throw new RequestError(409,'inventory_full');
      for (const returned of recipe.returns??[]) {
        if (inventory.insert(state,craftingInventoryStack(craftStack(returned),creativeItems))) throw new RequestError(409,'inventory_full');
      }
      return inventory.replace(player,state);
    });
  }

  function touchesLava(position,body) {
    const {x,y,z}=position;
    const {halfWidth,height}=body;
    const epsilon=.00001;
    const bottom=y+epsilon, top=y+height-epsilon;
    for (let bx=Math.floor(x-halfWidth+epsilon);bx<=Math.floor(x+halfWidth-epsilon);bx++) {
      for (let bz=Math.floor(z-halfWidth+epsilon);bz<=Math.floor(z+halfWidth-epsilon);bz++) {
        for (let by=Math.floor(bottom);by<=Math.floor(top);by++) {
          const cell=cellAt(bx,by,bz);
          const fluid=fluidState(cell);
          if (fluid?.kind==='lava') {
            if (!fluid.logged && bottom<by+fluidSurface(fluid,fluidState(cellAt(bx,by+1,bz)))) return true;
            if (fluid.logged) {
              const neighbors=(dx,dy,dz)=>cellAt(bx+dx,by+dy,bz+dz);
              if (liquidCavity(cell,neighbors,models).some(box=>physical.overlapsBox({...position,body},bx,by,bz,box))) return true;
            }
          }
          if (cell?.voxels?.materials.some(material=>chiselMaterialShape(material)?.fluid==='lava') &&
              voxelSelectionBoxes(cell.voxels).some(box=>box.fluid==='lava' &&
                physical.overlapsBox({...position,body},bx,by,bz,box))) return true;
        }
      }
    }
    return false;
  }

  function trackLava(player,position,body,now) {
    if (!survival?.enabled || spectators.has(player) || !survival.isGame(player) || survival.dead(player) ||
        !touchesLava(position,body)) {
      lavaDamageAt.delete(player);
      return;
    }
    if (!lavaDamageAt.has(player)) lavaDamageAt.set(player,now+lavaDamageInterval);
  }

  function advanceLava(onlinePlayers) {
    const now=clock();
    const active=new Set(onlinePlayers);
    for (const player of lavaDamageAt.keys()) if (!active.has(player)) lavaDamageAt.delete(player);
    for (const player of active) {
      const seat=publicSeat(player);
      trackLava(player,playerAt(player),seat ? bodyAtSeat(player,seat) : bodyFor(player),now);
      settleLavaDamage(player,now);
    }
  }

  function settleLavaDamage(player,now) {
    const due=lavaDamageAt.get(player);
    if (due===undefined || now<due) return;
    // Keep the schedule anchored to contact so delayed server ticks do not compound the delay.
    const amount=1+Math.floor((now-due)/lavaDamageInterval);
    lavaDamageAt.set(player,due+amount*lavaDamageInterval);
    return damagePlayer(player,amount,'lava');
  }

  function damagePlayer(player,amount,cause) {
    if (!survival?.enabled||!survival.isGame(player)||spectators.has(player)) return;
    const point=playerAt(player),body=bodyFor(player);
    let floor=point.y;
    if (cause!=='lava' && survival.status(player).health<=amount && !physical.supported(point,body)) {
      for (let y=Math.floor(point.y);y>=base.manifest.bounds.minY;y--) {
        const found=physical.standAbove({...point,y},Math.min(point.y,y+1),{height:.3,halfWidth:.23});
        if (found) { floor=found.y; break; }
      }
    }
    const state=survival.damage(player,amount,point,floor,cause);
    if (state) {
      if (state.death) {
        lavaDamageAt.delete(player);
        forceFlight(player,false);
        releaseSeat(player);
        movementChannel.invalidate(player);
      }
      survivalChanged?.(player,state);
    }
    return state;
  }

  function checkHeldAction(player) {
    if (survival?.dead(player)) throw new RequestError(409,'player_dead');
    if (spectators.has(player)) throw new RequestError(403,'spectator_action');
  }

  function heldDamage(player) {
    const selected=inventory.selected(player);
    return Math.max(0,meleeDamage(selected,creativeItems.get(selected?.key))+(survival?.meleeModifier(player)??0));
  }

  function heldUse(player,input,onlinePlayers,ranged) {
    chargeAction(player,clock());
    if (input?.type!=='hoe') return heldItems.use(player,input,onlinePlayers,ranged);
    checkHeldAction(player);
    const selected=inventory.selected(player);
    if (classifyTool(selected,creativeItems.get(selected?.key)).tool!=='hoe') throw new RequestError(409,'held_item_changed');
    const {x,y,z}=input;
    if (![x,y,z].every(Number.isSafeInteger)||!base.inBounds(x,y,z)) throw new RequestError(400,'invalid_coordinates');
    const hit=input.hit===undefined ? undefined : point(input.hit);
    if (!physical.visible(playerSight(player),x,y,z,hit)) throw new RequestError(403,'outside_reach');
    if (reserved(x,y,z)||!allowRemoval&&spawnProtected(x,y,z)) throw new RequestError(403,'protected_cell');
    const current=getCurrent(x,y,z), above=getCurrent(x,y+1,z);
    const next=hoedCell(current,above);
    if (!next || current.parts?.length || current.voxels || current.fluid || above.parts?.length || above.voxels || above.fluid) {
      throw new RequestError(409,'cannot_till');
    }
    const result=store.atomic(()=>writeCell(player,current,next,null));
    if (result.changes.length) refreshMechanicCells(result.changes);
    return result;
  }

  function clipboardFor(player, cell) {
    const selected = inventory.selected(player);
    if (selected?.copied && (cell ? selected.cell === cell : selected.part)) return selected;
    return store.getClipboard(player);
  }

  function heldStack(cell,itemKey,player) {
    const item = creativeItems.get(itemKey);
    const selected=player && inventory.selected(player);
    const matches=selected && (itemKey ? selected.key===itemKey : selected.cell===cell);
    const tags=matches ? {...selected.legacyNbt,...(selected.nbt!==undefined&&{tag:selected.nbt})} : {};
    if (item) return {...tags,id:item.id,Damage:item.damage ?? item.meta ?? 0,...(item.blockKey && {Block:true})};
    if (matches && /^creative:\d{1,5}:\d{1,5}$/.test(itemKey??'')) {
      const [,id,damage]=itemKey.split(':').map(Number);
      return {...tags,id,Damage:damage};
    }
    const [id,meta] = blockState(cell);
    if (id && !itemKey && catalog.has(cell)) return {...tags,id,Damage:meta,Block:true};
  }

  function chargeAction(player,at) {
    const local=actionBudgets.get(player)??{tokens:actionRate.playerBurst,at};
    function replenish(bucket,rate,capacity) {
      bucket.tokens=Math.min(capacity,bucket.tokens+Math.max(0,at-bucket.at)*rate/1000);
      bucket.at=Math.max(at,bucket.at);
    }
    replenish(local,actionRate.player,actionRate.playerBurst);
    replenish(globalActionBudget,actionRate.total,actionRate.totalBurst);
    if (local.tokens<1||globalActionBudget.tokens<1) throw new RequestError(429,'action_rate_limit',{retryAfter:1});
    local.tokens--;
    globalActionBudget.tokens--;
    actionBudgets.set(player,local);
  }

  function action(player, body) {
    if (survival?.dead(player)) throw new RequestError(409,'player_dead');
    if (spectators.has(player)) throw new RequestError(403, 'spectator_action');
    const input = normalizeAction(body);
    const encoded = JSON.stringify(input);
    const { requestId } = body;
    const at=clock();
    function replay(receipt) {
      if (receipt.input!==encoded) throw new RequestError(409,'request_id_reused');
      return {status:receipt.status,output:receipt.output,replay:true};
    }
    const existing=store.getReceipt(player,requestId,at);
    if (existing) return replay(existing);
    chargeAction(player,at);
    if (input.eye) eyes.set(player,input.eye);
    else eyes.delete(player);
    const transport = {};
    const result = store.atomic(() => {
      const receipt = store.getReceipt(player,requestId,at);
      if (receipt) return replay(receipt);

      let status = 200;
      let output;
      // A rejected action can record a receipt, but may never leave partial writes.
      store.db.exec('SAVEPOINT action');
      auditAction=actionAudit.begin(player,input.type,at);
      try {
        output = survivalAction(player, input, transport);
        auditAction.finish(transport.storageEvents);
      } catch (error) {
        store.db.exec('ROLLBACK TO action');
        if (!(error instanceof RequestError)) throw error;
        status = error.status;
        output = { error: error.code, ...error.details };
      } finally {
        auditAction=undefined;
      }
      store.db.exec('RELEASE action');
      store.putReceipt(player, requestId, encoded, status, output,at);
      return { status, output, replay: false };
    });
    if (!result.replay && result.status === 200) {
      if (transport.trappedView) {
        if (transport.trappedView.next) trappedViewers.set(player,transport.trappedView.next);
        else trappedViewers.delete(player);
        stoppedViewers.delete(player);
      }
      store.audit.maintain();
      if (result.output.changes.length) refreshMechanicCells(result.output.changes);
      if (transport.openedFurnace) furnaces.track([transport.openedFurnace]);
      carts.accept(transport.placed,result.output.removedMinecart);
      boats.accept(transport.placedBoat,result.output.removedBoat);
      drops.accept(transport.drop,transport.removedDrop);
      for (const drop of transport.containerDrops ?? []) drops.accept(drop);
      if (transport.survival) survivalChanged?.(player,transport.survival);
    }
    return result;
  }

  function bodyWithinMap({x, y, z}, {halfWidth,height} = PLAYER) {
    const bounds = base.manifest.bounds;
    const inBox=x - halfWidth >= bounds.minX && x + halfWidth <= bounds.maxX + 1
      && z - halfWidth >= bounds.minZ && z + halfWidth <= bounds.maxZ + 1
      && y >= bounds.minY && y + height <= bounds.maxY + 1;
    if (!inBox || !base.hasPlayableChunk) return inBox;
    const margin=Math.max(0,halfWidth-.00001);
    return [x-margin,x+margin].every(xx=>[z-margin,z+margin].every(zz=>
      base.hasPlayableChunk(Math.floor(xx/16),Math.floor(zz/16))));
  }

  function teleport(player, body) {
    if (survival?.dead(player)) throw new RequestError(409,'player_dead');
    const target = point(body);
    const dimensions = bodyFor(player,'stand');
    if (!bodyWithinMap(target,dimensions)) throw new RequestError(403, 'outside_playable_area');
    if (base.hasPlayableChunk) {
      const chunk = value => Math.floor(value / 16);
      for (const x of [chunk(target.x - dimensions.halfWidth), chunk(target.x + dimensions.halfWidth - 1e-6)]) {
        for (const z of [chunk(target.z - dimensions.halfWidth), chunk(target.z + dimensions.halfWidth - 1e-6)]) {
          if (!base.hasPlayableChunk(x, z)) throw new RequestError(403, 'outside_playable_area');
        }
      }
    }
    const observing = spectators.has(player);
    if (!observing && physical.collides(target,dimensions)) throw new RequestError(409, 'teleport_blocked');
    if (settleLavaDamage(player,clock())?.death) throw new RequestError(409,'player_dead');
    const entry = observing ? passivePosition(target) : enterPosition(player, target, playerAt(player),'stand');
    releaseSeat(player);
    lavaDamageAt.delete(player);
    movePlayer(player, target);
    survival?.clearFall(player);
    return {...entry, seat:null, stance:'stand'};
  }

  function magicTeleport(player,{yaw,pitch}) {
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch) || Math.abs(pitch)>Math.PI/2) {
      throw new RequestError(400,'invalid_heading');
    }
    if (!abilitiesFor(player).horn || spectators.has(player) || publicSeat(player) || survival?.dead(player)) {
      throw new RequestError(409,'magic_unavailable');
    }
    const now=clock(), remaining=magicCooldownMs(player,now);
    if (remaining) throw new RequestError(409,'magic_cooldown',{magicCooldownMs:remaining});
    if (now<(magicAttempts.get(player)??0)) throw new RequestError(429,'magic_retry');
    magicAttempts.set(player,now+magicRetryMs);

    const origin=playerAt(player), body=bodyFor(player,'stand');
    const planar=Math.cos(pitch), vertical=Math.sin(pitch);
    const direction=[-Math.sin(yaw)*planar,vertical,-Math.cos(yaw)*planar];
    const length=Math.min(MAGIC_TELEPORT_HORIZONTAL/Math.abs(planar),MAGIC_TELEPORT_VERTICAL/Math.abs(vertical));
    // Looking toward the ground traces from eye height so the starting floor isn't a wall.
    const eyeOffset=vertical<0 ? Math.min(body.eye,playerSight(player).eye??body.eye) : 0;
    const surveyOrigin={...origin,y:origin.y+eyeOffset};
    const surveyBody={...body,height:Math.max(.02,Math.max(body.height,body.eye)-eyeOffset)};
    const distance=physical.unobstructedDistance(surveyOrigin,direction,length,surveyBody,bodyWithinMap);
    for (let offset=distance; offset>Math.max(.2,distance-2); offset-=.2) {
      const approximate={x:origin.x+direction[0]*offset,y:origin.y+direction[1]*offset,z:origin.z+direction[2]*offset};
      let position=physical.standAbove({...approximate,y:Math.max(origin.y-MAGIC_TELEPORT_VERTICAL,approximate.y-.5)},
        Math.min(origin.y+MAGIC_TELEPORT_VERTICAL,approximate.y+eyeOffset+.02),body) ?? approximate;
      if (eyeOffset && !physical.movementAllowed(origin,position,body)) {
        const delta=[position.x-origin.x,position.y-origin.y,position.z-origin.z];
        const range=Math.hypot(...delta);
        if (range<.15) continue;
        const clear=physical.unobstructedDistance(origin,delta.map(value=>value/range),range,body,bodyWithinMap)/range;
        position={x:origin.x+delta[0]*clear,y:origin.y+delta[1]*clear,z:origin.z+delta[2]*clear};
      }
      if (!bodyWithinMap(position,body) || physical.collides(position,body) || touchesLava(position,body)) continue;
      if (Math.hypot(position.x-origin.x,position.y-origin.y,position.z-origin.z)<.15) continue;
      const result=teleport(player,position);
      const ready=now+MAGIC_TELEPORT_COOLDOWN_MS;
      store.putState('pony-abilities',player,'magic',1,ready);
      magicReadyAt.set(player,ready);
      return {...result,...abilityState(player)};
    }
    throw new RequestError(409,'teleport_blocked');
  }

  function teleportNear(player, anchorPlayer) {
    const origin=playerAt(anchorPlayer);
    const body=bodyFor(player,'stand');
    const others=activePositions(player).slice(1);
    const clear=position=>bodyWithinMap(position,body) && !physical.collides(position,body) &&
      !others.some(other=>Math.abs(position.x-other.x)<body.halfWidth+other.body.halfWidth &&
        Math.abs(position.z-other.z)<body.halfWidth+other.body.halfWidth &&
        position.y<other.y+other.body.height && position.y+body.height>other.y) &&
      ![.06,body.height-.03].some(height=>{
        const cell=cellAt(Math.floor(position.x),Math.floor(position.y+height),Math.floor(position.z));
        return blockState(cell)[0]===51 || fluidAt(cellAt,position.x,position.y+height,position.z,models);
      });
    const directions=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]];
    const flight=[];
    for (const distance of [1.4,2.4]) {
      for (const [dx,dz] of directions) {
        const x=origin.x+dx*distance,z=origin.z+dz*distance;
        for (const [low,high] of [[-.12,.55],[.55,1.3],[-1.5,-.12]]) {
          const position=physical.standAbove({x,y:origin.y+low,z},origin.y+high,body);
          if (position && clear(position)) return teleport(player,position);
        }
        flight.push({x,y:origin.y,z});
      }
    }
    const air=flight.find(clear);
    if (air) {
      const result=teleport(player,air);
      const canHover=spectators.has(player) || flightAllowed(player);
      if (!spectators.has(player)) forceFlight(player,canHover);
      return {...result,flight:canHover};
    }
    throw new RequestError(409,'teleport_blocked');
  }

  function passivePosition(position) {
    return {position, effects:[], changes:[], worldRevision:store.worldRevision()};
  }

  function setSpectator(player, body) {
    if (typeof body?.enabled !== 'boolean') throw new RequestError(400, 'invalid_spectator');
    if (body.enabled && survival?.dead(player)) throw new RequestError(409,'player_dead');
    const previous = playerAt(player);
    if (spectators.has(player) === body.enabled) {
      return {...passivePosition(previous), seat:publicSeat(player), stance:stanceFor(player), spectator:body.enabled, relocated:false};
    }
    let position = previous;
    let relocated = false;
    if (body.enabled) {
      releaseSeat(player);
      spectators.add(player);
    } else {
      const dimensions = bodyFor(player,'stand');
      if (physical.collides(previous,dimensions)) {
        const highest = base.manifest.bounds.maxY + 1 - dimensions.height;
        const center = {...previous, x:Math.floor(previous.x) + .5, z:Math.floor(previous.z) + .5};
        position = physical.standAbove(previous, highest,dimensions) ?? physical.standAbove(center, highest,dimensions) ?? spawn;
        relocated = !samePoint(position, previous);
      }
      spectators.delete(player);
    }
    survival?.clearFall(player);
    lavaDamageAt.delete(player);
    movePlayer(player, position);
    return {...passivePosition(position),seat:null,stance:'stand',spectator:body.enabled,relocated,...abilityState(player)};
  }

  function enterPosition(player, position, previous, stance) {
    const results = store.atomic(() => {
      const entries = [];
      for (const module of mechanics) {
        const plan = module.prepareEntry?.(moduleContext(module, player, {position:{...position,body:bodyFor(player,stance)}, previous}));
        if (plan) entries.push(writePlan(module, plan));
      }
      return entries;
    });
    const effects = results.flatMap(result => result.effects);
    const changes = results.flatMap(result => result.changes);
    if (changes.length) refreshMechanicCells(changes);
    return { position, effects, changes, worldRevision: store.worldRevision() };
  }

  function position(player, body) {
    const target = point(body);
    const previous = playerAt(player);
    const seat = publicSeat(player);
    const groundSeat = seat?.kind === 'ground';
    if (survival?.dead(player)) return {...passivePosition(previous),seat:null,stance:stanceFor(player)};
    if (seat && !groundSeat) {
      const stance = seat.bed ? 'crawl' : 'stand';
      if (!samePoint(previous, target)) throw new RequestError(409, 'movement_blocked', {position:previous, seat, stance});
      return {...passivePosition(previous), seat, stance};
    }
    const now = clock();
    const old = positions.get(player);
    const sequenced = body.page !== undefined;
    const race=abilitiesFor(player), observing=spectators.has(player);
    // Movement and flight-preference requests can arrive out of order. Entitlement comes
    // from the saved race/mode, while the preference controls what a reconnect resumes.
    const flight = body.pose?.motion === 'fly' && stanceFor(player) === 'stand' && (observing || flightAllowed(player));
    const elapsed = Math.min(sequenced && !groundSeat ? 1.5 : .65, (now - (old?.updated ?? now - 100)) / 1000);
    const mobility=observing?1:survival?.movementScale(player)??1;
    const limit = (sequenced ? RUN_SPEED * 1.5 : POSITION_BATCH_LIMIT + .4)*Math.max(1,mobility);
    const gravityDrop = sequenced && !flight && !groundSeat;
    const dropBudget = gravityDrop ? Math.min(POSITION_FLIGHT_DROP_LIMIT + maximumFallSpeed * 1.5,
      (old?.fallBudget ?? POSITION_FLIGHT_DROP_LIMIT) + elapsed * maximumFallSpeed) : POSITION_FLIGHT_DROP_LIMIT;
    const seatedLimit = .65 * CRAWL_SPEED + .14;
    const budget = groundSeat ? Math.min(seatedLimit,Math.min(sequenced ? seatedLimit : .14,old?.budget ?? 0) + elapsed * CRAWL_SPEED) :
      Math.min(limit, (old?.budget ?? 1) + elapsed * RUN_SPEED * Math.max(1,mobility));
    const groundRate=GROUND_SPRINT_SPEED*race.sprintMultiplier*mobility+.35;
    const groundBudget=Math.min(groundRate*1.5,(old?.groundBudget??.75)+elapsed*groundRate);
    const hasTrail = body.trail !== undefined || body.from !== undefined;
    const reject = () => {
      throw new RequestError(409, 'movement_blocked', {position:previous, stance:stanceFor(player), ...(groundSeat && {seat})});
    };
    let steps = [target];
    let requestId;
    if (hasTrail) {
      if (!Array.isArray(body.trail) || body.trail.length < 1 || body.trail.length > POSITION_TRAIL_LIMIT) {
        throw new RequestError(400, 'invalid_position_trail');
      }
      requestId = body.requestId;
      if (typeof requestId !== 'string' || !REQUEST_ID.test(requestId)) throw new RequestError(400, 'invalid_request_id');
      const from = trailPoint(body.from);
      steps = body.trail.map(trailPoint);
      if (!samePoint(steps.at(-1), target)) throw new RequestError(400, 'invalid_position_trail');
      // A response can be lost after the server has already applied the batch.
      if (old?.requestId === requestId) {
        if (!samePoint(previous, target)) reject();
        return {...passivePosition(previous), stance:stanceFor(player)};
      }
      if (!samePoint(previous, from) || from.stance !== undefined && from.stance !== stanceFor(player)) reject();
    }

    let distance = 0, groundDistance=0, drop = 0, from = previous;
    let stance = stanceFor(player);
    const size = playerSize(player);
    let dimensions = groundSeat ? bodyAtSeat(player,seat) : playerBody(size,stance);
    let segmentStart = previous, segment = [];
    const validateJump=survival?.enabled && !flight && !observing && !groundSeat;
    // Retain the takeoff across transport batches. Clamp rises that have no flight or jump capacity.
    let ascent=old?.ascent??{y:previous.y,charged:false};
    let chargesSpent=0;
    let leftLava=false;
    const wasInLava=lavaDamageAt.has(player);
    const validateSegment = () => {
      if (!segment.length || observing) return;
      if (!(hasTrail ? physical.movementTrailAllowed(segmentStart,segment,dimensions) :
        physical.movementAllowed(segmentStart,segment[0],dimensions))) reject();
    };
    for (const step of steps) {
      const nextStance = observing ? 'stand' : step.stance ?? stance;
      if (groundSeat && (nextStance !== 'stand' || Math.abs(step.y - previous.y) > .002 ||
          !supportedGroundSeat(step,dimensions))) reject();
      if (nextStance !== stance) {
        validateSegment();
        segmentStart = from;
        segment = [];
        const next = playerBody(size,nextStance);
        const medium = movementMedium(cellAt,from.x,from.y,from.z,models);
        const valid = nextStance === 'swim' ? medium === 'water' : nextStance === 'stand' ||
          !medium && physical.supported(from,dimensions);
        if (!samePoint(from,step) || physical.collides(from,next) || !valid) reject();
        stance = nextStance;
        dimensions = next;
      }
      const planar = Math.hypot(step.x - from.x, step.z - from.z);
      const vertical = step.y - from.y;
      if (!bodyWithinMap(step,dimensions) || hasTrail && (planar > POSITION_STEP_LIMIT ||
          Math.abs(vertical) > POSITION_VERTICAL_STEP_LIMIT)) reject();
      if (stance === 'crouch' && planar > 0 && vertical <= .02 && physical.supported(from,dimensions) &&
          !physical.supported({...step,y:from.y},dimensions,.5)) reject();
      if (step.chargedJump && (!validateJump || vertical<=0)) reject();
      if (validateJump) {
        const medium=movementMedium(cellAt,from.x,from.y,from.z,models);
        if (!medium) groundDistance+=planar;
        if (step.chargedJump && medium) reject();
        if (medium) ascent={y:step.y,charged:false};
        else if (vertical<0 && ascent.chargeable) ascent={...ascent,chargeable:false};
        else if (vertical>0) {
          if (physical.supported(from,dimensions,.04)) {
            ascent={y:from.y,charged:false,chargeable:stance==='stand'};
          }
          if (step.chargedJump) {
            // Only a new ascent at the apex of the current grounded jump may spend a charge.
            if (!race.chargedJump || !ascent.chargeable || ascent.charged || from.y-ascent.y<MINECRAFT_JUMP_HEIGHT-.04 ||
                spentJumps(player,now).length+chargesSpent>=JUMP_CHARGE_LIMIT) reject();
            ascent={...ascent,charged:true,chargeable:false};
            chargesSpent++;
          }
          const maximumJump=jumpValidationHeight+(ascent.charged ? JUMP_CHARGE_BONUS : 0);
          if (step.y>ascent.y+maximumJump) reject();
        }
      }
      distance += flightPositionCost(planar,from.y,step.y,flight && nextStance === 'stand');
      drop += Math.max(-vertical, 0);
      if (distance > budget + (groundSeat ? .035 : MOVEMENT_GRACE) ||
          drop > dropBudget + (gravityDrop ? MOVEMENT_GRACE : 0) ||
          groundDistance > groundBudget+MOVEMENT_GRACE) reject();
      if (wasInLava && !leftLava && !touchesLava(step,dimensions)) leftLava=true;
      segment.push(step);
      from = step;
    }
    validateSegment();
    if (leftLava) {
      if (settleLavaDamage(player,now)?.death) throw new RequestError(409,'player_dead');
      lavaDamageAt.delete(player);
    }

    if (groundSeat) {
      Object.assign(seat,target);
      positions.set(player,{position:target,stance,updated:now,seen:now,budget:budget-distance,requestId});
      if (!sequenced) movementChannel.invalidate(player);
      trackLava(player,target,dimensions,now);
      return {...passivePosition(target),seat,stance};
    }
    const entry = observing ? passivePosition(target) : enterPosition(player, target, previous,stance);
    if (chargesSpent) {
      const ready=spentJumps(player,now);
      for (let i=0;i<chargesSpent;i++) ready.push((ready.at(-1)??now)+JUMP_CHARGE_RECHARGE_MS);
      store.putState('pony-abilities',player,'jumps',2,ready);
      jumpReadyAt.set(player,ready);
    }
    positions.set(player, {position:target, stance, updated:now, seen:now, budget:budget-distance, requestId,
      ...(gravityDrop && {fallBudget:dropBudget-drop}), ...(validateJump && {ascent,groundBudget:groundBudget-groundDistance})});
    if (!sequenced) movementChannel.invalidate(player);
    if (survival?.enabled&&survival.isGame(player)) {
      const medium=movementMedium(cellAt,target.x,target.y,target.z,models);
      trackLava(player,target,dimensions,now);
      const fall=survival.observe(player,previous,target,{grounded:physical.supported(target,dimensions,.08),
        protectedFall:observing||Boolean(medium)||flight||race.winged});
      if (fall) damagePlayer(player,fall,'fall');
    }
    if (!observing && !flight && !seat) {
      const highest=Math.max(farmlandPeak.get(player)??previous.y,...steps.map(step=>step.y));
      if (physical.supported(target,dimensions,.08)) {
        farmlandPeak.delete(player);
        const ground={x:Math.floor(target.x),y:Math.floor(target.y-.04),z:Math.floor(target.z)};
        if (highest-target.y>.5 && blockState(getCurrent(ground.x,ground.y,ground.z))[0]===60 &&
            randomWorld()<Math.min(1,highest-target.y-.5)) {
          pendingTrampling.set(cellAddress(ground.x,ground.y,ground.z),ground);
        }
      } else farmlandPeak.set(player,highest);
    } else farmlandPeak.delete(player);
    if (!observing) carts.pushAlongPath(previous,steps.map(step => ({...step,body:playerBody(size,step.stance ?? stance)})));
    return {...entry, stance};
  }

  function advance() {
    const now=clock();
    if (now>=nextReceiptCleanup) {
      store.pruneReceipts(now);
      for (const [uid,budget] of actionBudgets) if (now-budget.at>=receiptCleanupInterval) actionBudgets.delete(uid);
      for (const [uid,after] of magicAttempts) if (now>=after) magicAttempts.delete(uid);
      nextReceiptCleanup=now+receiptCleanupInterval;
    }
    const expiredViewers=new Map(), trappedSources=new Map(staleTraps);
    for (const [player,view] of trappedViewers) {
      const position=playerAt(player), seen=positions.get(player)?.seen??view.since;
      if (!stoppedViewers.has(player)&&!spectators.has(player)&&now-Math.max(seen,view.since)<MAX_ACTIVE_IDLE_MS&&
          blockState(getCurrent(...view.point))[0]===146&&
          Math.hypot(position.x-view.point[0]-.5,position.y-view.point[1]-.5,position.z-view.point[2]-.5)<=8) continue;
      expiredViewers.set(player,undefined);
      for (const [key,point] of view.members) trappedSources.set(key,point);
    }
    const plans = mechanics.flatMap(module => {
      const plan = module.prepareTick?.(moduleContext(module, null, {}));
      return plan ? [[module, plan]] : [];
    });
    const active = new Map(carts.trackCells().filter(point => blockState(getCurrent(...point))[0] === 28)
      .map(point => [cellAddress(...point),point]));
    const detectors = [...active].filter(([key]) => !occupiedDetectors.has(key))
      .map(([,point]) => ({point,occupied:true}));
    detectors.push(...[...occupiedDetectors].filter(([key]) => !active.has(key)).map(([,point]) => ({point,occupied:false})));
    const nature=naturalWorldPlan();
    const fire=environmentTicks.ready(now);
    const explosive=tntSignals.size>0 || primedTnt.some(item=>item.at<=now);
    const fallDue=now>=fallingTick || fallingInFlight.some(item=>item.at<=now);
    if (!plans.length && !detectors.length && !trappedSources.size && !fluids.ready() && !releaseStorage.ready(releaseHoppers,now) &&
        !furnaces.ready(now) && !fallDue && !nature && !fire && !explosive) return null;
    let fallingResult,tntResult;
    let fluidPlan;
    let hopperPlan;
    let furnacePlan;
    let results;
    try {
      results = store.atomic(() => {
        const written = plans.map(([module,plan]) => writePlan(module,plan));
        if (trappedSources.size) {
          const cells=trappedViewChanges([],trappedSources,expiredViewers);
          if (cells.length) written.push(writeContainerPlan(null,{cells,effects:[]}));
        }
        if (detectors.length) {
          for (const module of mechanics) {
            const plan = module.prepareCartChange?.(moduleContext(module,null,{detectors}));
            if (plan) written.push(writePlan(module,plan));
          }
        }
        hopperPlan=releaseStorage.tick(releaseHoppers,getCurrent,now);
        if (hopperPlan) {
          const controls=mechanics.find(module=>module.prepareInventoryChange);
          const plan=controls?.prepareInventoryChange(moduleContext(controls,null,{changed:hopperPlan.cells}));
          written.push(writePlan(controls??{},plan??hopperPlan));
        }
        furnacePlan=furnaces.tick(getCurrent,now);
        if (furnacePlan?.cells.length) {
          const controls=mechanics.find(module=>module.prepareInventoryChange);
          const plan=controls?.prepareInventoryChange(moduleContext(controls,null,{changed:furnacePlan.cells}));
          written.push(writePlan(controls??{},plan??furnacePlan));
        }
        if (fallDue) fallingResult=advanceFallingBlocks(now,written);
        if (nature) written.push(writePlan({},nature));
        const firePlan=fire && environmentTicks.advance(now);
        if (firePlan) written.push(writePlan({},firePlan));
        if (explosive) tntResult=advanceTnt(now,written);
        fluidPlan = fluids.advance();
        if (fluidPlan) written.push(writePlan({},fluidPlan));
        return written;
      });
    } catch (error) {
      if (fluidPlan) fluids.retry(fluidPlan);
      throw error;
    }
    for (const [player] of expiredViewers) {trappedViewers.delete(player);stoppedViewers.delete(player);}
    staleTraps.clear();
    if (fluidPlan) for (const {at,cell} of fluidPlan.detached) drops.scatter(cell,at);
    if (tntResult) {
      primedTnt=tntResult.next;
      for (const {cell,position} of tntResult.detached) drops.scatter(cell,position);
      for (const blast of tntResult.blasts) {
        if (blast.owner && survival?.protectedAfterRespawn(blast.owner)) continue;
        for (const [player,{position}] of positions) {
          const eye=[position.x,position.y+bodyFor(player).height*.65,position.z];
          if (Math.hypot(...eye.map((value,axis)=>value-blast.position[axis]))>=blast.radius) continue;
          if (physical.visiblePoint(blast.position,eye)) damagePlayer(player,explosionDamage(blast,position),'explosion');
        }
      }
    }
    if (fallingResult) {
      fallingInFlight=fallingResult.next;
      for (const {cell,position} of fallingResult.detached) drops.scatter(cell,position);
    }
    for (const [,plan] of plans) for (const item of plan.spawned??[]) drops.accept(item);
    if (hopperPlan) for (const [key,item] of hopperPlan.collected) drops.accept(item,item?undefined:key);
    occupiedDetectors = active;
    const changes = results.flatMap(result => result.changes);
    if (changes.length) refreshMechanicCells(changes);
    if (furnacePlan) furnaces.accept(furnacePlan);
    if (!results.length) return null;
    return {changes, effects: results.flatMap(result => result.effects), worldRevision: store.worldRevision()};
  }

  function advanceMinecarts() {
    const riders = new Map([...seats].filter(([,seat]) => seat.entity)
      .map(([player,seat]) => [seat.entity,{player,yaw:seat.anchor.yaw}]));
    const updates = [];
    function updateRider(player,entity) {
      const seat = seats.get(player);
      let position;
      if (entity) {
        const anchor = {...(isRideableBoat(entity) ? boatSeat(entity) : minecartSeat(entity,seat.anchor.yaw)),entity:entity.key};
        seat.anchor = anchor;
        seat.ridden = true;
        position = {x:anchor.x,y:anchor.y,z:anchor.z};
        movePlayer(player,position);
      } else position = leaveSeat(player);
      updates.push({player,position,pose:poseFor(player,seat.pose)});
    }
    const cartsChanged = carts.advance(riders,updateRider);
    const boatsChanged = boats.advance(riders,updateRider);
    return cartsChanged || boatsChanged ? updates : null;
  }

  const descriptions = player => diagnostic?.describe(player) ?? null;

  function reconcileProfile(player) {
    if (!positions.has(player)) return movementChannel.invalidate(player);
    const previous = playerAt(player);
    const seat = publicSeat(player);
    const body = seat ? bodyAtSeat(player,seat) : bodyFor(player);
    const observing = spectators.has(player);
    if (bodyWithinMap(previous,body) && (observing || !physical.collides(previous,body,seats.get(player)?.blocks))) {
      movementChannel.invalidate(player);
      return;
    }

    const standing = bodyFor(player,'stand');
    const highest = base.manifest.bounds.maxY + 1 - standing.height;
    let position;
    let stance='stand';
    if (observing) position = {...previous,y:Math.min(previous.y,highest)};
    else if (seat) {
      position=leaveSeat(player);
      stance=stanceFor(player);
    }
    else {
      const nearby = {...previous,y:Math.min(previous.y,highest)};
      const center = {x:Math.floor(nearby.x)+.5,y:nearby.y,z:Math.floor(nearby.z)+.5};
      const candidates = [nearby, center,
        ...faceOffsets.filter(([,dy]) => !dy).map(([dx, ,dz]) => ({...center,x:center.x+dx,z:center.z+dz}))];
      for (const candidate of candidates) {
        if (bodyWithinMap(candidate,standing) && !physical.collides(candidate,standing)) {
          position = candidate;
          break;
        }
        const above = physical.standAbove(candidate,Math.min(highest,previous.y+2),standing);
        if (above && bodyWithinMap(above,standing)) { position = above; break; }
      }
    }
    position ??= spawn;
    if (!seat || observing) movePlayer(player,position,stance);
    if (persistPositions) store.putState('movement',player,'pos',1,{world:base.hash,position,stance});
    return {position, stance, seat:null};
  }

  function respawn(player) {
    releaseSeat(player);
    forceFlight(player,false);
    lavaDamageAt.delete(player);
    movePlayer(player,spawn);
    survival?.clearFall(player);
    return {...passivePosition(spawn),seat:null,stance:'stand'};
  }

  return {
    action,
    resolveLogGround(cx,cz) {
      const key=`${cx}.${cz}`;
      if (!pendingLogGround.has(key) || !base.hasPlayableChunk(cx,cz)) return;
      const result=migrateLogGround(pendingLogGround.get(key));
      pendingLogGround.delete(key);
      return result;
    },
    approveItemText(player) {
      if (survival?.dead(player)) throw new RequestError(409,'player_dead');
      if (spectators.has(player)) throw new RequestError(403,'spectator_action');
      return inventory.approveText(player);
    },
    clearInventory(player) {
      const {slots,equipment,selected}=inventory.read(player);
      return inventory.replace(player,{slots:Array(slots.length).fill(null),equipment:Array(equipment.length).fill(null),
        selected,offhand:null});
    },
    craft,
    heldUse,heldDamage,
    damageFromNpc:(player,amount)=>damagePlayer(player,amount),
    healFromNpc(player) {
      const state=survival?.enabled&&survival.heal(player);
      if (state) survivalChanged?.(player,state);
    },
    hitPlayer(attacker,defender) {
      if (attacker===defender||survival?.dead(attacker)||spectators.has(attacker)) throw new RequestError(403,'attack_blocked');
      if (!survival?.enabled||!survival.isGame(defender)||survival.dead(defender)||spectators.has(defender)) return;
      const eye=playerSight(attacker),point=playerAt(defender);
      const origin=[eye.x,eye.y+(eye.eye??PLAYER.eye),eye.z];
      const target=[point.x,point.y+bodyFor(defender).height*.6,point.z];
      if (Math.hypot(...target.map((coordinate,index)=>coordinate-origin[index]))>4.2||!physical.visiblePoint(origin,target)) {
        throw new RequestError(403,'outside_reach');
      }
      if (survival.canStrike(attacker)) return damagePlayer(defender,heldDamage(attacker));
    },
    position,
    movementChannel,
    abilityState,
    magicTeleport,
    teleport,
    teleportNear,
    setSpectator,
    isSpectator:player=>spectators.has(player),
    advance,
    releaseTrappedViewer:player=>{if (trappedViewers.has(player)) stoppedViewers.add(player);},
    advanceLava,
    clearLavaContact:player=>lavaDamageAt.delete(player),
    advanceMinecarts,
    advanceDroppedItems: drops.advance,
    clearDroppedItems: drops.clear,
    droppedItemSnapshot: player => drops.snapshot(playerAt(player)),
    watchTarget(player,body) {
      const {x,y,z}=point(body,true);
      const anchor=[x,y,z];
      const destination=body.destination===undefined ? null : point(body.destination,true);
      const position=destination ? axes.map(axis=>destination[axis]) : anchor;
      const valid=([cx,cy,cz])=>base.inBounds(cx,cy,cz) && (!base.hasPlayableChunk || base.hasPlayableChunk(cx>>4,cz>>4));
      if (!valid(anchor) || !valid(position)) throw new RequestError(403,'outside_playable_area');
      const hit=point(body.hit);
      const sight=playerSight(player,body.eye===undefined?undefined:readEye(body.eye));
      const matches=target=>target && (anchor.every((value,index)=>value===position[index]) ||
        anchor.every((value,index)=>value+target.face[index]===position[index]));
      if (!matches(physical.targetAtHit(sight,x,y,z,hit)) && !matches(physical.targetAtHit(sight,x,y,z,hit,true))) {
        throw new RequestError(403,'outside_reach');
      }
      const positions=containers.positions(getCurrent(...position)).filter(valid);
      return {position,positions};
    },
    worldEdit:{
      position:playerAt,
      inBounds:({x,y,z})=>base.inBounds(x,y,z) && (!base.hasPlayableChunk || base.hasPlayableChunk(x>>4,z>>4)),
      heldWoodenAxe:player=>inventory.selected(player)?.key.split(':')[1]==='271',
      canSelect:(player,{x,y,z},hit,eye)=>!spectators.has(player) &&
        Boolean(physical.targetAtHit(playerSight(player,readEye(eye)),x,y,z,hit,true)),
      read({x,y,z}) {
        const current=getCurrent(x,y,z);
        const {parts}=cellView(current);
        return {...current,...(parts&&{parts})};
      },
      resolve:key=>catalog.has(key),
      makeObject:(key,{x,y,z})=>newCreativeObject(key,[x,y,z],{}),
      write(player,cells) {
        for (const {x,y,z} of cells) {
          if (reserved(x,y,z) || !allowRemoval&&spawnProtected(x,y,z)) throw new RequestError(403,'protected_cell');
          if (seatsAt(x,y,z)) throw new RequestError(409,'seat_taken');
        }
        const result=store.atomic(()=>{
          const audit=actionAudit.begin(player,'world_edit',clock());
          const revision=cells.length?store.nextRevision():store.worldRevision();
          const changes=withLogGround(cells).map((cell,index)=>{
            const {x,y,z,parts}=cell;
            const edit={...cell,revision};
            const explicit=index<cells.length;
            const owned=parts?.map(part=>({...publicMicroPart(part),owner:player})) ?? null;
            if (explicit) audit.beforeWrite(edit);
            furnaces.beforeWrite(edit,explicit);
            store.writeEdit(edit,originalAt(x,y,z),explicit && edit.cell!==null?player:null,owned,!explicit);
            return publicChange(edit);
          });
          const framesView=frames.removeSupportedMany(cells.filter(cell=>cell.cell===null));
          audit.finish();
          return {worldRevision:revision,changes,effects:[],...(framesView&&{frames:framesView})};
        });
        store.audit.maintain();
        if (result.changes.length) refreshMechanicCells(result.changes);
        return result;
      },
    },
    npcPlayerView:player=>({position:playerAt(player),spectator:spectators.has(player)}),
    isSleeping:player=>Boolean(publicSeat(player)?.bed),
    wakePlayer(player) {
      if (!publicSeat(player)?.bed) return null;
      const position=leaveSeat(player);
      return {...passivePosition(position),seat:null,stance:'stand'};
    },
    prepareNpcLoot(position,stacks) {
      const pending=drops.prepareScatter(stacks,[position.x-.5,position.y,position.z-.5]);
      return ()=>{for (const item of pending) drops.accept(item);};
    },
    npcReach(player,point,height) {
      const eye=playerSight(player);
      const origin=[eye.x,eye.y+(eye.eye??PLAYER.eye),eye.z];
      const target=[point.x,point.y+height,point.z];
      return Math.hypot(...target.map((value,axis)=>value-origin[axis]))<=6 && physical.visiblePoint(origin,target);
    },
    npcBedPosition(npc) {
      const {x,y,z}=npc.position;
      const layer=Math.floor(y-BED_SURFACE_HEIGHT);
      if (blockState(cellAt(Math.floor(x),layer,Math.floor(z)))[0]!==26) return;
      const target={x,y:layer+BED_SURFACE_HEIGHT,z};
      if (y-target.y>.5 || y===target.y) return;
      if (physical.movementAllowed(npc.position,target,npcBody(npc))) return target;
    },
    npcWalk(from,target,npc) {
      const {x,y,z}=target;
      if (!base.inBounds(x,y,z) || base.hasPlayableChunk && !base.hasPlayableChunk(x>>4,z>>4)) return;
      const body=npcBody(npc);
      if (physical.supported(target,body) && physical.movementAllowed(from,target,body)) return target;
      const next=physical.standAbove({x,y:y-1.01,z},y+1.01,body);
      if (next && physical.movementAllowed(from,next,body)) return next;
    },
    npcVisibility(from,to) {
      return physical.visiblePoint([from.x,from.y+.9,from.z],[to.x,to.y+.9,to.z]);
    },
    droppedItemView: player => {
      const {x,y,z} = playerAt(player);
      return cellAddress(x >> 4, y >> 4, z >> 4);
    },
    driveMinecart(player,pose,direction,boatDrive) {
      const seat = seats.get(player);
      if (!seat?.entity) return;
      seat.pose = pose;
      if (seat.anchor.kind === 'boat') {
        if (boatDrive !== undefined) boats.steering(seat.entity,boatDrive);
      } else if (direction !== undefined) carts.steering(seat.entity,direction);
    },
    minecartSnapshot(player) {
      return {entities:carts.snapshot(),boats:boats.snapshot(),position:playerAt(player),seat:publicSeat(player)};
    },
    flushMinecarts() { carts.flush(); boats.flush(); },
    checkpointPositions() {
      if (!persistPositions || !positions.size) return;
      store.atomic(() => {
        for (const [player, {position, stance}] of positions) {
          store.putState('movement',player,'pos',1,{world:base.hash,position,stance:stance ?? 'stand'});
        }
      });
    },
    sit,
    leaveSeat,
    poseFor,
    offhandPose,
    prepareOffhandDrop,
    initializePosition,
    reconcileProfile,
    reconcileFlight,
    reconcileRace,
    setFlight,
    touch(player) {
      const entry = positions.get(player);
      if (entry) entry.seen = clock();
    },
    respawn,
    revive(player,death) {
      if (death.cause==='lava') return respawn(player);
      const body=bodyFor(player,'stand');
      const point={...death.position,y:death.floor};
      const position=bodyWithinMap(point,body)&&physical.supported(point,body)&&!physical.collides(point,body) ? point :
        physical.standAbove({...point,y:point.y-.05},Math.min(base.manifest.bounds.maxY,point.y+12),body)??spawn;
      releaseSeat(player);
      forceFlight(player,false);
      movePlayer(player,position);
      survival.clearFall(player);
      return {...passivePosition(position),seat:null,stance:'stand'};
    },
    conflicts,
    contentHash: base.hash,
    worldEpoch: snapshotEpoch,
    worldRevision: store.worldRevision,
    session(playerId) {
      initializePosition(playerId);
      const ground = publicSeat(playerId);
      if (ground?.kind === 'ground' && !supportedGroundSeat(ground,bodyAtSeat(playerId,ground))) leaveSeat(playerId);
      return {
        playerId, spawn: base.manifest.spawn, position: playerAt(playerId), worldRevision: store.worldRevision(),
        catalogVersion: base.manifest.catalogVersion ?? 1, importVersion: base.manifest.importVersion, contentHash: base.hash,
        mechanics: descriptions(playerId), seat:publicSeat(playerId), spectator:spectators.has(playerId),
        ...abilityState(playerId),
        stance:publicSeat(playerId)?.bed ? 'crawl' : stanceFor(playerId),
        inventory:inventory.read(playerId),
      };
    },
    snapshot(player, delta) {
      const worldRevision = store.worldRevision();
      const resumed = delta?.epoch === snapshotEpoch && Number.isSafeInteger(delta.since) &&
        delta.since >= 0 && delta.since <= worldRevision;
      const edits = (resumed ? store.editsSince(delta.since) : store.edits())
        .map(edit => publicChange(edit, editObject(edit)));
      const mechanicOverrides = snapshotCells();
      return {
        bounds: base.manifest.bounds, spawn: base.manifest.spawn, worldRevision, contentHash: base.hash,
        ...(delta ? {epoch:snapshotEpoch, complete:!resumed, edits, mechanicOverrides} :
          {overrides:[...edits, ...mechanicOverrides]}),
        frames:frames.snapshot(),
        droppedItems:drops.snapshot(playerAt(player)),
        inventory:inventory.read(player),
        mechanics: descriptions(player),
      };
    },
    didCommit(event) {
      environmentLight.invalidate(event.changes);
      environmentTicks.track(event.changes);
      if (event.effects?.some(effect=>effect.type==='tnt-fuse')) {
        primedTnt=store.getState(tntScope,'','pending')?.value??[];
      }
      for (const {x,y,z} of event.changes) {
        for (const [dx,dy,dz] of [[0,0,0],...faceOffsets]) {
          const point=[x+dx,y+dy,z+dz];
          if (isTnt(getCurrent(...point))) tntSignals.set(cellAddress(...point),point);
        }
      }
      for (const effect of event.effects??[]) {
        if (effect.type==='break' && logIds.has(blockState(effect.cell)[0])) {
          const [x,y,z]=effect.position;
          pendingLeafDecay.set(cellAddress(x,y,z),{x,y,z});
        }
      }
      drops.terrainChanged(event.changes);
      fluids.changed(event.changes);
      for (const module of mechanics) module.onCommitted?.(event);
    },
  };
}
