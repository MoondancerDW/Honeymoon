import {Display} from './display.mjs';
import {Movement, EYE, movementSpeed, overlapsPlacement, pick, pickItemFrame, pickVehicle} from './movement.mjs';
import {World, chunkKey, json,readJson} from './world-data.mjs';
import {WorldAudio,audioDefaults} from './audio.mjs';
import {bindAltitudeMusic} from './altitude-music-settings.mjs';
import {createAltitudeMap} from './altitude-map.mjs';
import {createPauseMenu} from './pause-ui.mjs';
import {createKeyBindingsUi} from './key-bindings-ui.mjs';
import {WorldActivityEffects} from './world-activity-effects.mjs';
import {formatClock} from '../world/world-time.mjs';
import {keyBindingCodes,keyBindingDefinitions,keyBindingDisplay,keyBindingLabel,validKeyBindings} from '../world/key-bindings.mjs';
import {createPonyAbilityUi} from './pony-ability-ui.mjs';
import {ponyAbilities} from '../world/pony-abilities.mjs';
import {createSoloDownloadUi} from './solo-download-ui.mjs';
import {windAt} from './wind.mjs';
import {PlayerProfile, skinDescription, skinTooLarge} from './player-profile.mjs';
import {createSocialHud} from './social-hud.mjs';
import {createCreativeMenu} from './creative-menu.mjs';
import {offhandAppearance} from '../world/item-appearance.mjs';
import {bagKind,canvasBagSize,offhandSlot,seedBagSize} from '../world/item-stack.mjs';
import {createItemDocuments} from './item-documents.mjs';
import {createContainerMenu} from './container-menu.mjs';
import {createAccessUi} from './access-ui.mjs';
import {createAdminUi} from './admin-ui.mjs';
import {createNpcUi} from './npc-ui.mjs';
import {isNpcEditorWand,npcNameVisible} from '../world/npc-editor-wand.mjs';
import {createWorldEdit,isWoodAxe} from './world-edit.mjs';
import {renderCreativeIcon,inventoryItemEntry} from './creative-icons.mjs';
import {renderInventoryPreview} from './inventory-preview.mjs';
import {recordLocalDiagnostics} from './local-diagnostics.mjs';
import {blockState, jammyUseSound} from '../world/block-interactions.mjs';
import {seatFor, SEATED_EYE, SEATED_HEIGHT} from '../world/seats.mjs';
import {extractedModel, isJammyConnectableSeat, placementModelObject} from '../world/extracted-models.mjs';
import {jammyBenchState} from '../world/jammy-benches.mjs';
import {CRAWL_SPEED,FLIGHT_VERTICAL_MULTIPLIER,HIGH_FLIGHT_Y,WORLD_GRAVITY,playerBody} from '../world/player-body.mjs';
import {guidedMicroblockHitKey,isMicroblockCell,microblockPlacement,publicMicroPart} from '../world/microblocks.mjs';
import {minecartSeat} from '../world/minecarts.mjs';
import {boatSeat} from '../world/boats.mjs';
import {canLogLiquid, liquidKind} from '../world/logged-fluid.mjs';
import {FAKE_WATER,bucketCell,bucketKeys,fluidState} from '../world/fluid-state.mjs';
import {detailCoverage} from '../world/full-detail.mjs';
import {bookType,itemTooltipParts,plainMinecraftText,stackRevision} from '../world/item-text.mjs';
import {formattedItemLines,formattedItemText,unapprovedItemStar} from './item-text-format.mjs';
import {blockedPlaceTargets, cakeBlock, flowerPot, glassJar, workbenchBlock} from '../world/decorative-blocks.mjs';
import {isWoodenDoor} from '../world/doors.mjs';
import {releaseBlock,releaseSlabMerge} from '../world/vanilla-release.mjs';
import {paintingItemKey} from '../world/paintings.mjs';
import {placementHeading} from '../world/placement-heading.mjs';
import {formatMinecraftId,minecraftItemCode,minecraftTargetCode} from '../world/minecraft-id.mjs';
import {containerSpec} from '../world/containers.mjs';
import {seedPlant,seedSoil} from '../world/seed-plants.mjs';
import {consumableProfile,hasEffect,movementEffect} from '../world/held-consumables.mjs';
import {classifyTool} from '../world/survival-tools.mjs';
import {createItemFlights} from './item-flight.mjs';
import {chiselMaterialShape, signFor} from '../world/geometry.mjs';
import {creativeMicroblock,signItemKey,signPlacementCell} from '../world/creative-items.mjs';
import {isChiselMaterial, voxelBrush, voxelKey, voxelMaterialAt, voxelRemovalBrush, VOXEL_MATERIAL_LIMIT} from '../world/voxel-chisel.mjs';
import {chiselShapeGroups,chiselShapeIcon,chiselShapeRotationCount,isChiselShape,shapedChiselBrush} from '../world/chisel-shapes.mjs';
import {shapedChiselCut} from '../world/chisel-strokes.mjs';
import {createChiselWheel} from './chisel-wheel.mjs';
import {chiselMaterialKey, chiselPlacementAtHit, chiselVoxelAtHit} from '../world/chisel-surface.mjs';
import {createMovementSync} from './movement-sync.mjs';
import {supportsFarTerrain} from './far-terrain.mjs';
import {bindTouchControls,bindTouchLook} from './touch-controls.mjs';
import {createPlayerModeUi} from './player-mode-ui.mjs';
import {handsawBaseKey} from '../world/redpower-workbench.mjs';
import {createConnectionStatus} from './connection-status.mjs';
import {connectionFailure,createConnectionReport} from './connection-report.mjs';
import {createPlayerDiagnostics} from './player-diagnostics.mjs';
import {startupDiagnostics} from './startup-diagnostics.mjs';
import {createTerrainNetwork} from './terrain-network.mjs';
import {configureTerrainCache,readTerrain,terrainCacheUsage} from './terrain-cache.mjs';
import {createTerrainPreload} from './terrain-preload.mjs';
import {createWorldCheckpoint,worldCheckpointUsage} from './world-checkpoint.mjs';

const element = id => document.getElementById(id);
const game = element('game');
const heldInstrument=document.createElement('output');
heldInstrument.id='held-world-instrument';
heldInstrument.hidden=true;
heldInstrument.setAttribute('aria-live','off');
const compassNeedle=document.createElement('span');
compassNeedle.className='compass-needle';
compassNeedle.textContent='↑';
const instrumentLabel=document.createElement('span');
heldInstrument.append(compassNeedle,instrumentLabel);
game.querySelector('.hud-hotbar-row').append(heldInstrument);
const watchMode = element('watch-mode');
const terrainNetwork = createTerrainNetwork();
const connectionReport=createConnectionReport();
const diagnostics=createPlayerDiagnostics();
const connection=createConnectionStatus({element,report:connectionReport,diagnostics,onRecover:reconnect,
  onLatency:ms=>terrainNetwork.sample(ms),onRecovery:active=>terrainNetwork.setRecovery(active),
  onStreamStale:reopenFeed,active:()=>Boolean(view) && !document.hidden});
const entry = element('entry');
const loading = element('loading');
const button = element('play');
const startupReconnect=element('startup-reconnect');
const surface = element('scene');
const toast = element('toast');
const selectionStatus = element('selected-label');
const selectionDetails = element('selected-details');
const selectionAction = element('selected-action');
const selectionId = element('selected-id');
const coordinateStatus = element('coords');
const creativeToggle = element('creative-toggle');
const inventoryToggle = element('inventory-toggle');
const heldItemEdit = element('held-item-edit');
const microHint = element('micro-hint');
const touchRotate = element('touch-rotate');
const chiselHint = element('chisel-hint');
const touchChisel = element('touch-chisel');
const touchChiselSize = element('touch-chisel-size');
const chiselWheel = createChiselWheel(element('chisel-wheel'),{icon:chiselShapeIcon,commit:setChiselBrush});
const touchCopy = element('touch-copy');
const signEditor = element('sign-editor');
const signFields = [...element('sign-form').querySelectorAll('input')];
const signStatus = element('sign-status');
const signSave = element('sign-save');
const audioSettings = element('audio-settings');
const fullscreenHelp=element('fullscreen-help');
const teleportLoading = element('teleport-loading');
const keys = new Map();
const movementControls=new Set(['forward','backward','left','right']);
const inputsFor=bindings=>new Map(keyBindingDefinitions.flatMap(({id})=>keyBindingCodes(bindings,id).map(code=>[code,id])));
const defaultInputs=inputsFor({});
const touchKeyEvents=new WeakSet();
let keyBindings={}, controlInputs=defaultInputs;
const controlLabel=id=>keyBindingDisplay(keyBindings,id);
function heldControl(id) {
  for (const pressed of keys.values()) if (pressed===id) return true;
  return false;
}
const slotForControl=id=>/^hotbar[1-9]$/.test(id ?? '') ? Number(id.slice(-1))-1 : -1;
const touchMode = matchMedia('(pointer: coarse)').matches;
const pauseMenu = createPauseMenu(game,touchMode);
const controlsSettings=createKeyBindingsUi(element('key-bindings'),{
  async save(bindings) {
    try {
      const result=await post('player-controls',{bindings},AbortSignal.timeout(8000));
      if (!result.ok || !validKeyBindings(result.body.bindings)) return false;
      setKeyBindings(result.body.bindings);
      return true;
    } catch {return false;}
  },
});
const ponyUi = createPonyAbilityUi(element);
const detailPreference=touchMode?'honeymoon-touch-detail-distance':'honeymoon-detail-distance';
const lowDevicePreference='honeymoon-low-device';
const altitudeBuild=Number(document.querySelector('meta[name="honeymoon-build"]').content);
const heading = {yaw: 0, pitch: -.045};
let orbitHeading = null, orbitReturn = 0;
const stick = {x: 0, z: 0};
let world, view, movement, position, selection, clipboard, worldRevision = 0;
let worldCheckpoint, terrainPreload, terrainCacheConfiguration;
let heldPart = null, heldPonyPart, partRotation = 0, placement = null, placementKey = '';
let heldSofa = null, sofaTurns = 0;
let chiseling = false, chiselMaterial = null, chiselSize = 1, chiselShape = 'cube-1', chiselRotation = 0;
let heldVersion = 0;
let fromCreative = false;
let heldCreativeItem = null;
let creativeAvailable = false;
const creativeNames = new Map();
const creativeEntries = new Map();
let catalogRequest, inventoryRequest = Promise.resolve();
let inventory = {slots:Array(36).fill(null),selected:0}, offhandProp = null;
let emote=null;
let heldSignature = '';
let selectionInputs, selectionRevision = 0, solidSelectionDistance;
let seatTarget = null;
let frameTarget = null, rayFrameTarget;
let dropTarget;
let npcTarget, npcEditorAvailable = false;
const npcBards=new Map();
let nextBardCheck=0;
let npcActionQueue=Promise.resolve();
const positionInterval = 130;
const afkDelay = 5 * 60_000;
const presenceHeartbeat = 15_000;
const physicsStep=.016;
const mobileFrameMs = 1000/32;
let nextMobileFrame;
const positionMetrics = {requests: 0, corrections: 0, errors: 0};
let playing = false, jump = false, lastFrame = 0, physicsTime = 0, timer;
let profileSwapPending=false;
let profileUid;
let nightVisionRevision=0, personalNightVision=false, potionEffects;
let bowDraw, bowGauge, itemFlights, worldActivity, worldSpawn;
const nightVisionPreference='honeymoon-night-vision';
let autoMovement=null;
let previousFramePosition, framePosition, correctionOffset;
let feedReopenAt=-Infinity;
let flying = false;
let flightStorageKey, pendingFlight, flightRequest;
let flightSequence=0;
let crawlRequested = false;
let touchCrouching = false;
let spectator = false, spectatorReturn = null;
let seat = null, seatPending = false, seatEpoch = 0;
let seatedMoveSince;
let signTarget;
let acting = false, resetting = false;
let arrivalVersion = 0;
let metrics = {started: performance.now(), playable: 0, chunksLoaded: 0, visualChunksLoaded: 0, lastEdit: 0, breakParticles:0};
let feed,feedRetry;
let nearbyStream;
let entered = false, multiplayer = false, presenceDirty = true, presenceRequest = null, lastSentPose, nextPresence = 0;
let activeAt = 0, activityTimer, lastPresenceActivity, nextPresenceHeartbeat = 0, lastPoseSequence = 0;
let nextFallbackPresence=0;
let horizontalSpeed = 0;
let ponySpeed = 0, lastPonyPosition;
let nextSprintDust = 0;
const movementSync=createMovementSync({
  post,
  pose(wasFlying) {
    if (!entered && !wasFlying) return;
    const pose=playerPose();
    if (wasFlying) pose.motion='fly';
    else if (pose.motion==='fly') pose.motion='idle';
    return pose;
  },
  correct(state) {
    const dx=position.x-state.position.x, dy=position.y-state.position.y, dz=position.z-state.position.z;
    if (state.seat || seat) setSeat(state.seat,state.position,state.stance);
    else {
      const blendCorrection = Math.hypot(dx,dy,dz)<.7;
      setAuthoritativePosition(state.position,state.stance,blendCorrection);
      if (blendCorrection) correctionOffset={x:dx,y:dy,z:dz,started:performance.now()};
    }
  },
  commit(data) {
    if (data.changes?.length) changes(data.changes,data.worldRevision);
    effects(data);
  },
  reopen:reopenFeed,
  onAck(pose,state) {
    connection.positionConfirmed();
    diagnostics.positionAck();
    if (pose && (!lastSentPose || pose.seq>=lastSentPose.seq)) lastSentPose=pose;
    ponyUi.sync(state);
  },
  onReady() {
    connection.positionConfirmed();
    startupDiagnostics.complete('position');
  },
  report:connectionReport, metrics:positionMetrics,
});
const positionTrail=movementSync.queued;
let crouchUntil = 0;
let hoofSwing = 0;
let localActionSwing = 0;
let nextAttack = Infinity;
let repeatPlacement = false, nextPlacement = 0, resumeOnEscape = false, resuming = false;
let watchActive = false, watchGeneration = 0;
let pointerReleasedAt = -Infinity;
let touchControls;
let hitPlayer, deathOrbit, reviving = false;
let nextClockUpdate = 0;
const audio = new WorldAudio();
const profile = new PlayerProfile({nickname:element('nickname'), skin:element('pony-skin'), status:element('skin-status'),
  clear:element('clear-skin'), label:element('player-name')}, notice);
const accessUi=createAccessUi({element,post});
const pause = () => {
  chiselWheel.cancel();
  finishBow(false);
  nextAttack = Infinity;
  repeatPlacement = false;
  keys.clear();
  jump = false;
  movement?.releaseJumpCharge();
  stick.x = stick.z = 0;
  touchControls?.clear();
  if (document.pointerLockElement) document.exitPointerLock();
};
function resume() {
  if (touchMode || !view || !entered || modeUi.death && !reviving) return;
  const canvas = view.renderer.domElement;
  if (document.pointerLockElement === canvas || resuming) return;
  resuming = true;
  audio.enable();
  const rejected = () => {
    resuming = false;
    setPlaying(false);
    element('resume-help').hidden = false;
    element('resume-help').textContent = 'Нажмите Enter или «Продолжить», чтобы вернуть управление мышью';
    button.focus({preventScroll:true});
  };
  try { Promise.resolve(canvas.requestPointerLock()).catch(rejected); }
  catch { rejected(); }
}
const social = createSocialHud({post,notice,pause,resume,teleport,teleportPlayer:teleportFromRoster,placeWarp,weatherChanged:updateWeather,
  commandResult:applyAdminCommand,controlLabel,
  worldEditCommand:command=>worldEdit.command(command),
  loadWarps:()=>json('/api/warps',{signal:AbortSignal.timeout(5000)})});
pauseMenu.setSocialDock(social.setPauseDock);
const inventoryStackAt=slot=>slot===offhandSlot ? inventory.offhand :
  slot<36 ? inventory.slots[slot] : inventory.equipment?.[slot-36];
const holdingNpcWand=()=>isNpcEditorWand(inventoryStackAt(inventory.selected)) ||
  hasOffhand() && isNpcEditorWand(inventory.offhand);
const itemDocuments=createItemDocuments({stackAt:inventoryStackAt,describeItem:entryForInventoryStack,act:inventoryAction,pause,resume});
const storage=createContainerMenu({action:containerAction,bagAction,entryFor:entryForInventoryStack,
  draw:drawCreativeIcon,inventory:()=>inventory,pause,resume});
const npcUi=createNpcUi({command:npcCommand,onTeleport:receiveNpcTeleport,
  nameVisible:npc=>npcNameVisible(npc,holdingNpcWand()),
  loadEditor:()=>getNpc('/api/npcs/editor'),edit:payload=>post('npcs/editor',payload,AbortSignal.timeout(10000)),
  unlock:key=>post('npcs/admin',{key},AbortSignal.timeout(5000)),
  loadModels:()=>import('../world/npc-model-catalog.mjs').then(module=>module.loadNpcModelManifest()),
  loadCatalog:loadCreative,entryFor:npcItemEntry,drawItem:drawCreativeIcon,inventory:()=>inventory,
  position:()=>position,lookYaw:()=>heading.yaw,isPlaying:()=>playing,
  preview:(canvas,appearance)=>view.npcs?.preview(canvas,appearance,performance.now()),
  clearPreview:canvas=>view.npcs?.clearPreview(canvas),pause,resume,notice});
const modeUi=createPlayerModeUi({element,notice,pause,resume,changed:updateGameMode,revive:revivePlayer,receiveSpectator:applySpectatorState,
  inventory:()=>inventory,entryFor:entryForInventoryStack,drawItem:drawCreativeIcon,
  moveInventory:(from,to)=>inventoryAction('inventory_move',{from,to}),
  fetchModes:()=>json('/api/modes',{signal:AbortSignal.timeout(5000)}),
  changeMode:fields=>post('modes',fields,AbortSignal.timeout(5000)),
  async craft(recipe,station,grid,options) {
    if (station && !await flushPosition()) return {ok:false,body:{error:'workbench_too_far'}};
    const result=await post('craft',{recipe,station,grid,options},AbortSignal.timeout(5000));
    if (result.body?.inventory) applyInventory(result.body.inventory);
    return result;
  }});
const adminUi=createAdminUi({element,load:()=>getNpc('/api/admin/access'),loadUids:()=>getNpc('/api/admin/uids'),
  async post(path,fields) {
    if (path==='admin/teleport' && fields.direction==='bring' && !await flushPosition()) {
      return {ok:false,body:{error:'movement_blocked'}};
    }
    const result=await post(path,fields,AbortSignal.timeout(10000));
    if (result.ok && (path==='admin/profiles/race' || path==='admin/profiles/size')) applyRaceUpdate(result.body);
    if (result.ok && path==='admin/profiles/night-vision') applyNightVision(result.body);
    return result;
  },pause,teleport:receiveAdminTeleport,
  worldSettings:()=>({
    weather:view.weather,weatherChanged:updateWeather,
    open(section) {element({npcs:'npc-editor-toggle',modes:'mode-toggle',clock:'clock-toggle'}[section]).click();},
  }),
});
const worldEditEnabled=()=>modeUi.active && modeUi.creative && modeUi.admin && !spectator;
const worldEdit=createWorldEdit({
  scene:()=>view.scene,enabled:worldEditEnabled,getState:()=>getNpc('/api/worldedit'),
  send:async payload=>{
    if (!await flushPosition()) return {ok:false,body:{error:'movement_blocked'}};
    return post('worldedit',{...payload,eye:view.eyeOffset()},AbortSignal.timeout(12000));
  },
  apply:body=>{changes(body.changes,body.worldRevision,body.frames); effects(body);},
  notice,
});
const wieldWorldEdit=()=>worldEditEnabled() && isWoodAxe(inventoryStackAt(inventory.selected));
const creative = createCreativeMenu({load:loadCreative,
  choose:(entry,slot,count)=>inventoryAction('inventory_give',{key:entry.key,slot,count}),
  select:slot=>inventoryAction('inventory_select',{slot}),
  move:(from,to,count)=>inventoryAction('inventory_move',{from,to,count}),
  clone:(from,to,count)=>inventoryAction('inventory_clone',{from,to,count}),
  trash:slot=>inventoryAction('inventory_trash',{slot}),
  drop:fields=>inventoryAction('drop_item',{...fields,yaw:heading.yaw,eye:view.eyeOffset()}),
  preview:(canvas,equipment)=>renderInventoryPreview(canvas,equipment,view?.localSkin),
  editItem:itemDocuments.openItem,readBook:itemDocuments.openBook,openBag,
  swap:swapHands,
  canCopy:()=>modeUi.creative&&!spectator,
  pause() { social.close(false); pause(); }, resume, notice, icon:drawCreativeIcon});
const soloDownloadUi=createSoloDownloadUi({element});
let soloStreaming=false, unavailableSoloTerrainUntil=0, switchingSoloWorld=false;
const menuOpen = () => social.isOpen() || creative.isOpen() || signEditor.open || audioSettings?.open || fullscreenHelp.open ||
  itemDocuments.isOpen() || storage.isOpen() || npcUi.isOpen() || modeUi.isOpen() || adminUi.isOpen() ||
  soloDownloadUi.isOpen() || switchingSoloWorld;

let worldAdmin = false;
let currentAccess, spectatorRevision=-1, nightVisionPending=false;
function setWorldAdmin(allowed) {
  worldAdmin = Boolean(allowed);
  element('weather').disabled = !worldAdmin;
  social.setAdmin(worldAdmin);
  updateInventoryControls();
}

function applyAccess({uid,role}) {
  if (uid!==profileUid || !currentAccess || !['admin','player'].includes(role)) return;
  currentAccess={...currentAccess,role};
  adminUi.setAccess(currentAccess);
  npcUi.setAccess(role==='admin');
  modeUi.setAdmin(role==='admin');
  setWorldAdmin(role==='admin');
}

function updateInventoryControls() {
  const mode=element('inventory-mode-toggle'), observing=element('inventory-spectator-toggle');
  mode.hidden=observing.hidden=element('inventory-clear').hidden=!worldAdmin;
  element('inventory-night-vision').hidden=false;
  mode.setAttribute('aria-pressed',String(modeUi.creative&&!spectator));
  observing.setAttribute('aria-pressed',String(spectator));
}

function updateGameMode(next) {
  potionEffects=next.effects;
  if (next.protectionMs>0) worldActivity?.sparkle(profile.confirmed?.id,position,next.protectionMs,performance.now());
  creative.setCatalogEnabled(modeUi.creative&&!spectator);
  creativeToggle.disabled=spectator||!creativeAvailable||!modeUi.creative;
  creativeToggle.hidden=modeUi.active&&!modeUi.creative;
  element('touch-catalog').hidden=modeUi.active&&!modeUi.creative;
  touchCopy.hidden=modeUi.active&&!modeUi.creative;
  if (!modeUi.creative && hasShapedChisel()) setChiselBrush({id:'cube-1',size:1});
  if (!modeUi.creative || next.death) chiselWheel.cancel();
  updateChiselHint();
  element('touch-spectator').hidden=!next.admin;
  inventoryToggle.disabled=spectator&&!next.admin;
  setWorldAdmin(next.admin);
  if (!next.admin && watchActive) setWatchMode(false);
  game.classList.toggle('dead',Boolean(next.death));
  if (!view) return;
  showNightVision();
  element('touch-flight').hidden=!canFly();
  if (!spectator && !canFly() && (flying || pendingFlight?.enabled)) stopFlight();
  if (next.death&&!deathOrbit) {
    deathOrbit={perspective:view.perspective,heading:orbitHeading};
    orbitHeading={...heading,pitch:-.22};
    view.perspective=1;
    keys.clear();
    jump=repeatPlacement=false;
    touchControls?.clear();
    stopFlight();
    Object.assign(position,next.death.position);
    if (document.pointerLockElement) document.exitPointerLock();
    setPlaying(true);
    updateCameraHint();
  } else if (!next.death&&deathOrbit) {
    view.perspective=deathOrbit.perspective;
    orbitHeading=deathOrbit.heading;
    deathOrbit=null;
    updateCameraHint();
  }
}

async function revivePlayer() {
  if (resetting) return;
  reviving=resetting=true;
  if (!touchMode) resume();
  try {
    await movementSync.inFlight();
    const {ok,body}=await post('respawn',{},AbortSignal.timeout(5000));
    if (!ok) throw new Error(body.error);
    await arriveAt(body.position,body.stance);
    modeUi.update(body.gameMode);
  } finally {
    reviving=resetting=false;
    if (modeUi.death && document.pointerLockElement) document.exitPointerLock();
  }
}

function npcItemEntry(stack) {
  const key=stack.key??(Number.isInteger(stack.id)?'creative:'+stack.id+':'+(stack.damage??stack.meta??0):null);
  return key?entryForInventoryStack({...stack,key}):null;
}

function entryForInventoryStack(stack) {
  const known=creativeEntries.get(stack?.key)??creativeEntries.get(handsawBaseKey(stack?.key));
  return inventoryItemEntry(stack,known,labelFor);
}

async function loadCreative() {
  catalogRequest ??= json('/generated/creative/catalog.json').then(catalog=>{
    for (const entry of catalog.entries) if (entry.key) {
      creativeEntries.set(entry.key,entry);
      if (entry.name) creativeNames.set(entry.key,entry.name);
    }
    return catalog;
  }).catch(error=>{catalogRequest=undefined; throw error;});
  return catalogRequest;
}

function setKeyBindings(bindings,{refreshSettings=false}={}) {
  keyBindings=validKeyBindings(bindings) ? bindings : {};
  controlInputs=inputsFor(keyBindings);
  keys.clear();
  nextAttack=Infinity;
  repeatPlacement=false;
  movement?.releaseJumpCharge();
  finishBow(false);
  if (refreshSettings) controlsSettings.setBindings(keyBindings);
  if (view) {
    updateCameraHint();
    updateChiselHint();
    updatePlacementHints();
    updateSeatHint();
    updateAutoMovementHint();
  }
}

function inventoryAction(type,fields = {}) {
  const run = inventoryRequest.then(async()=>{
    if (['drop_item','pickup_item'].includes(type) && !await flushPosition()) return false;
    const result = await postAction({requestId:requestId(),type,...fields});
    if (!result.ok) {
      applyInventory(result.body.inventory);
      if (result.body.error !== 'no_dropped_item') notice(messages[result.body.error] || result.body.error);
      return false;
    }
    applyInventory(result.body.inventory);
    return true;
  }).catch(error=>{console.error(error); notice('Не удалось обновить инвентарь'); return false;});
  inventoryRequest = run;
  return run;
}

async function containerAction(type,target,fields={}) {
  const opening = type==='container_open';
  if (opening) {
    let synced;
    try { synced=await flushPosition(); }
    catch (error) {
      connectionReport.fail('storage',{why:'position_pending'});
      throw error;
    }
    if (!synced) {
      connectionReport.fail('storage',{why:'position_pending'});
      return {ok:false,body:{error:'movement_blocked'}};
    }
  }
  const {x,y,z,hit}=target;
  let result;
  try {
    result=await postAction({type,requestId:requestId(),x,y,z,hit,eye:view.eyeOffset(),
      expectedRevision:world.revisionAt(x,y,z),...fields});
  } catch (error) {
    if (opening) connectionReport.fail('storage',connectionFailure(error));
    throw error;
  }
  const body=result.body;
  if (result.ok) {
    if (opening) connectionReport.recover('storage');
    if (type==='container_read' && fields.containerView) return result;
    changes(body.changes,body.worldRevision,body.frames);
    applyInventory(body.inventory);
    effects(body);
  } else {
    body.message=messages[body.error]??body.error;
    if (opening) {
      connectionReport.fail('storage',{why:'http',status:result.status});
      notice(body.message);
    }
  }
  return result;
}

function bagAction(type,fields) {
  const run=inventoryRequest.then(async()=>{
    const result=await postAction({requestId:requestId(),type,...fields});
    applyInventory(result.body.inventory);
    if (!result.ok) result.body.message=messages[result.body.error]??result.body.error;
    return result;
  });
  inventoryRequest=run.catch(()=>{});
  return run;
}

function openBag(slot) {
  const kind=bagKind(inventoryStackAt(slot??inventory.selected)?.key);
  if (!kind || spectator || resetting || modeUi.death) return;
  const seed=kind==='seed';
  return storage.openBag({slot,fromInventory:slot!==undefined,
    title:seed?'Мешочек с семенами':'Холщовая сумка',size:seed?seedBagSize:canvasBagSize});
}

function bagSneaking(modifier=false) {
  return modifier || touchCrouching || heldControl('crouch') ||
    heldControl('sprint') || movement?.stance==='crouch';
}

function applyInventory(value) {
  if (!value || !Array.isArray(value.slots)) return;
  if (value.offhand && profile.confirmed && !hasOffhand()) value = {...value,offhand:null};
  inventory = value;
  modeUi.refreshCraftInventory();
  offhandProp = offhandAppearance(value.offhand);
  creative.setInventory(value);
  const stack = value.slots[value.selected];
  heldItemEdit.disabled=!stack || watchActive;
  const signature = `${stackRevision(stack)}:${Boolean(stack?.copied)}`;
  if (signature === heldSignature) return;
  heldSignature = signature;
  const entry = stack && (creativeEntries.get(stack.key) ??
    (stack.key.startsWith('creative:')?{...entryForInventoryStack(stack),kind:'flat-item'}:null));
  heldVersion++;
  fromCreative = Boolean(stack && !stack.copied);
  heldCreativeItem = entry?.kind && !stack.copied ? entry : null;
  clipboard = stack?.part ? null : stack?.key === signItemKey ? signPlacementCell : stack?.cell ?? entry?.blockKey ?? bucketCell(stack?.key);
  heldSofa = isJammyConnectableSeat(world.models?.jammy,clipboard) ? {object:stack.object} : null;
  sofaTurns = 0;
  chiselMaterial = isChiselMaterial(clipboard) ? chiselMaterialKey(clipboard) : null;
  if (chiseling) toggleChisel();
  setHeldPart(entry?.kind === 'microblock' && !stack.copied ? creativeMicroblock(entry) :
    stack?.part ? {...stack.part,pattern:stack.pattern} : null);
  presenceDirty = true;
}

const hasOffhand = () => ponyAbilities(profile.confirmed.ponyType).horn;

function refreshOffhand() {
  const available = hasOffhand();
  creative.setOffhandAvailable(available);
  element('touch-swap-hands').hidden = !available;
}

function swapHands(fromInventory = false) {
  if (!hasOffhand() || spectator || modeUi.death || resetting || orbitHeading ||
      !teleportLoading.hidden || (!fromInventory && (!playing || menuOpen()))) return false;
  return inventoryAction('inventory_swap_hands');
}

async function drawCreativeIcon(entry, canvas) {
  return renderCreativeIcon(entry,canvas,world?.models);
}

if (touchMode) {
  game.classList.add('touch');
  element('entry-help').textContent = 'Стик — движение · Смахивание — обзор · Тап — поставить или взаимодействовать';
}

function notice(message) {
  clearTimeout(timer);
  const label = document.createElement('span');
  label.textContent = message;
  toast.replaceChildren(label);
  timer = setTimeout(() => toast.replaceChildren(), 3800);
}

const messages = {
  respawn_protected:'Во время защиты после возрождения нельзя атаковать',
  cannot_fertilize:'Этому растению сейчас некуда расти',
  admin_required:'Это действие доступно администратору', creative_only:'Предметы из каталога доступны в креативе',
  tool_required:'Нужен подходящий инструмент', held_item_required:'Выбери нужный предмет в панели',
  bucket_required:'Для удаления жидкости нужно ведро', player_dead:'Сначала нажми «Ожить»',
  occupied: 'Здесь уже есть блок или игрок', stale_cell: 'Ячейка изменилась. Повторите действие.',
  out_of_reach: 'Цель вне досягаемости', not_visible: 'Блок закрыт', outside_bounds: 'Граница района',
  reserved: 'Это часть контрольной механики', nothing_to_copy: 'Выбранный блок больше недоступен',
  full_health: 'Здоровье уже полное', decoration_occupied: 'Сначала выньте содержимое',
  invalid_decoration: 'Этот предмет сюда не подходит', chest_already_joined: 'Можно соединить только два сундука',
  empty_cell: 'В ячейке нет блока', cannot_interact: 'С этим объектом нельзя взаимодействовать',
  movement_blocked: 'Позиция скорректирована сервером', outside_reach: 'Цель вне досягаемости',
  watch_active: 'Включён просмотр истории', watch_inactive: 'Сначала включите просмотр командой /watch',
  teleport_blocked: 'У цели нет свободного места для телепорта',
  magic_unavailable: 'Магический телепорт сейчас недоступен',
  magic_cooldown: 'Магия ещё восстанавливается',
  block_not_owned: 'Исходный блок карты защищён', part_not_owned: 'Исходные детали карты защищены',
  part_missing: 'Деталь уже убрана', invalid_part: 'Эта форма или материал недоступны',
  part_required: 'Наведите прицел на отдельную деталь',
  incompatible_part: 'Деталь здесь не помещается',
  voxel_required: touchMode ? 'Откройте «Ещё» и нажмите «Резец»' : 'Нажмите K, чтобы взять резец',
  voxel_not_owned: 'Резцом можно менять блоки, установленные игроками',
  invalid_voxel: 'Наведите прицел на нужную часть блока',
  invalid_material: 'Резец берёт материал с полного блока, жидкости или уже вырезанной части',
  voxel_material_limit: 'В кубе уже слишком много разных материалов',
  outside_playable_area: 'Граница района', protected_cell: 'Это часть контрольной механики',
  no_interaction: 'С этим объектом нельзя взаимодействовать',
  dark_oak_needs_square: 'Для тёмного дуба нужны четыре саженца квадратом 2 × 2',
  tree_obstructed: 'Дереву не хватает свободного места',
  stale_container: 'Хранилище изменилось. Повторите действие',
  not_a_container: 'Хранилище больше недоступно',
  wrong_container_item: 'Этот предмет не подходит для ячейки',
  mailbox_deposit_only: 'Забрать письма и посылки может владелец почтового ящика',
  mailbox_owner_required: 'Убрать почтовый ящик может его владелец',
  mailbox_slot_occupied: 'Выберите свободную почтовую ячейку',
  mailbox_not_empty: 'Заберите содержимое перед тем, как убрать почтовый ящик',
  mailbox_unavailable: 'Владелец почтового ящика неизвестен',
  not_a_bag:'Сумка больше недоступна', stale_bag:'Содержимое сумки изменилось. Повторите действие',
  invalid_bag_contents:'Содержимое сумки не удалось прочитать', bag_slot_locked:'Открытую сумку нельзя переместить',
  bag_nesting:'Эту сумку нельзя положить внутрь', wrong_bag_item:'В этот мешочек можно класть только подходящие семена',
  empty_seed_bag:'В мешочке нет семян', seed_soil_required:'Здесь нельзя посадить эти семена',
  stale_inventory_item: 'Предмет изменился. Откройте его снова',
  invalid_item_text: 'Проверьте текст предмета',
  book_already_signed: 'Книга уже подписана',
  not_a_seat: 'На этот блок нельзя сесть', seat_taken: 'Место уже занято',
  seat_blocked: 'Над сиденьем недостаточно места',
  seat_requires_ground: 'Сесть можно на твёрдую поверхность',
  invalid_sign_face: 'Табличку можно поставить сверху или сбоку блока',
  invalid_sign_text: 'Каждая строка должна содержать до 80 символов без переноса',
  not_a_sign: 'Здесь больше нет таблички',
  not_a_frame: 'Здесь больше нет рамки',
  stale_frame: 'Рамка изменилась. Повторите действие.',
  invalid_frame_face: 'Для рамки нужна широкая сторона прочного блока',
  frame_limit: 'Достигнут предел рамок',
  invalid_control_face: 'Этот механизм нельзя закрепить на выбранной грани',
  invalid_mount_face: 'Выберите подходящую грань опоры',
  rail_needs_support: 'Рельсам нужна опора снизу',
  minecart_requires_rail: 'Поставьте вагонетку на рельсы',
  not_a_minecart: 'Здесь больше нет вагонетки',
  minecart_limit: 'Достигнут предел числа вагонеток',
  boat_requires_water: 'Поставьте лодку на поверхность воды',
  not_a_boat: 'Здесь больше нет лодки',
  boat_limit: 'Достигнут предел числа лодок',
  drain_liquid_first: 'Сначала уберите воду или лаву',
  incompatible_liquid: 'Здесь нет места для жидкости',
  liquid_missing: 'Здесь больше нет жидкости',
  invalid_equipment: 'Этот предмет нельзя надеть в эту ячейку',
  offhand_unavailable:'Вторая рука доступна единорогам и аликорнам',
  missing_support: 'Для этого блока нужна твёрдая опора',
  empty_inventory_slot: 'Активная ячейка пуста',
  inventory_full: 'В инвентаре нет места',
  occupied_inventory_slot: 'Освободите ячейку для этой стопки',
  too_many_dropped_items: 'Рядом слишком много выброшенных предметов',
  action_rate_limit:'Слишком много действий подряд. Попробуйте через секунду.',
  action_result_expired:'Состояние мира и инвентаря обновлено.',
  drop_obstructed: 'Здесь нельзя выбросить предмет',
  invalid_nickname: 'Проверьте ник · от 2 до 24 символов',
  invalid_skin: 'Скин должен быть изображением PNG поддерживаемого размера',
  invalid_skin_size: skinDescription,
  skin_too_large: skinTooLarge
};

async function post(path, payload, signal, keepalive = false) {
  const trace=diagnostics.request(path,payload?.requestId);
  try {
    const response = await fetch('/api/' + path, {
      method: 'POST', headers: {'Content-Type': 'application/json',...(trace&&{'X-Honeymoon-Trace':trace.id})},
      body: JSON.stringify(payload), signal, keepalive
    });
    trace?.headers(response);
    if ([502,503,504].includes(response.status)) {
      const error=new Error('Сервер недоступен');
      error.status=response.status;
      throw error;
    }
    const body = await response.json();
    trace?.finish();
    return {ok: response.ok, status:response.status, body};
  } catch (error) {
    trace?.finish(error);
    throw error;
  }
}

async function getNpc(path) {
  const response=await fetch(path,{signal:AbortSignal.timeout(8000)});
  return {ok:response.ok,body:await response.json()};
}

function applyNpcs(payload) {
  if (!payload || !Array.isArray(payload.npcs)) return;
  npcBards.clear();
  for (const npc of payload.npcs) if (npc.bard?.sound) npcBards.set(npc.id,npc);
  view.npcs?.replace(payload.npcs);
  npcEditorAvailable=payload.editorAvailable!==false;
  npcUi.setAvailable(entered && npcEditorAvailable);
  npcUi.setAccess(payload.editor);
}

function moveNpcs({updates}) {
  if (!Array.isArray(updates)) return;
  for (const update of updates) {
    const bard=npcBards.get(update.id);
    if (bard) npcBards.set(update.id,{...bard,...update});
  }
  view.npcs?.motion(updates);
}

async function refreshNpcs() {
  try {
    const {ok,body}=await getNpc('/api/npcs');
    if (ok) applyNpcs(body);
  } catch (error) {console.warn('Не удалось обновить список NPC',error);}
}

function npcCommand(npcId,action,parameters={}) {
  const request=npcActionQueue.then(async()=>{
    if (resetting || seatPending) return {ok:false,body:{error:'action_pending'}};
    if (!await flushPosition()) return {ok:false,body:{error:'movement_blocked'}};
    const result=await post('npcs/action',{npcId,action,eye:view.eyeOffset(),...parameters},
      AbortSignal.timeout(soloStreaming && action==='transport' ? 120000 : 8000));
    if (result.ok) applyInventory(result.body.inventory);
    return result;
  });
  npcActionQueue=request.catch(()=>{});
  return request;
}

function requestId() {
  return [...crypto.getRandomValues(new Uint32Array(4))].map(value => value.toString(16).padStart(8, '0')).join('');
}

async function postAction(request) {
  let result;
  const send=()=>post('action',request,AbortSignal.timeout(5000));
  try { result=await send(); }
  catch { result=await send(); }
  if (result.body.error==='action_result_expired') await refresh();
  if (result.body.error==='watch_active') void syncWatchMode();
  return result;
}

function effects(data, showMessages = true) {
  audio.effects(data.effects ?? [], world);
  for (const effect of data.effects || []) {
    if (effect.type === 'dispense') view.dispense(effect);
    if (effect.type==='falling-block' || effect.type==='tnt-fuse') {
      const flight=effect.type==='tnt-fuse' ? {...effect,toY:effect.position[1]} : effect;
      worldActivity?.falling(flight,view.heldItemAssets(),performance.now());
    }
    if (effect.type==='explosion') worldActivity?.burst(effect.position,performance.now());
    if (effect.type === 'break') metrics.breakParticles+=view.breakBlock(effect)??0;
    if (showMessages && effect.message) notice(effect.message);
  }
}

function changes(list = [], revision = 0, frames) {
  const changed = [];
  for (const change of list) {
    if (world.setOverride(change)) changed.push(change);
  }
  if (frames) world.setFrames(frames,revision);
  if (changed.length || frames) selectionRevision++;
  if (changed.length) storage.changed(changed);
  if (seat?.kind === 'ground' && changed.length) presenceDirty = true;
  view.remeshLighting(world.updateLighting());
  for (const change of changed) {
    if (world.hasChunk(change.x, change.z)) view.remesh(change.x, change.y, change.z, change.revision);
  }
  worldRevision = Math.max(worldRevision, revision);
}

async function refresh(signal) {
  const snapshot = worldCheckpoint ? await worldCheckpoint.refresh(signal) : await json('/api/world',{signal});
  if (snapshot.restart || snapshot.contentHash && snapshot.contentHash !== world.manifest.contentHash) {
    location.reload();
    return;
  }
  changes(snapshot.overrides, snapshot.worldRevision, snapshot.frames);
  applyInventory(snapshot.inventory);
  if (snapshot.droppedItems) world.setDroppedItems(snapshot.droppedItems,performance.now());
}

function reopenFeed(delay=15000) {
  const now=performance.now();
  if (now-feedReopenAt<delay) return;
  feedReopenAt=now;
  stream();
}

function stream() {
  clearTimeout(feedRetry);
  feed?.close();
  connection.streamConnecting();
  const page=diagnostics.page();
  const epoch=worldCheckpoint?.epoch();
  startupDiagnostics.begin('sse');
  const source=feed=new EventSource('/api/events?since=' + worldRevision + '&presence=1&social=1&minecarts=1&droppedItems=1&npcs=1&movement='+movementSync.page+
    (page?'&diag='+page:'')+(epoch?'&epoch='+encodeURIComponent(epoch):''));
  source.addEventListener('movement-ack',event=>{
    if (feed!==source) return;
    connection.streamActivity();
    movementSync.received(JSON.parse(event.data).movement);
  });
  source.addEventListener('stream-heartbeat',()=>{
    if (feed===source) connection.streamActivity();
  });
  if (page) source.addEventListener('diagnostics-heartbeat',event=>{
    if (feed===source) diagnostics.heartbeat(JSON.parse(event.data));
  });
  feed.addEventListener('open', () => {
    if (feed!==source) return;
    connection.stream(true);
    startupDiagnostics.complete('sse');
    presenceDirty = true;
    if (multiplayer && document.hidden) sendPresence(performance.now(),{immediate:true});
    social.refreshWarps();
    flushFlightPreference();
  });
  feed.addEventListener('error',()=>{
    if (feed!==source) return;
    const why=source.readyState===EventSource.CLOSED ? 'closed' : connectionFailure().why;
    connection.stream(false,why);
    startupDiagnostics.fail('sse',{why});
    if (source.readyState===EventSource.CLOSED) feedRetry=setTimeout(stream,2500);
  });
  feed.addEventListener('presence', event => {
    if (feed!==source) return;
    const {players, selfOnline} = JSON.parse(event.data);
    view.players.replace(players);
    social.roster(players, selfOnline && profile.confirmed);
  });
  source.addEventListener('profile-access',event=>{
    if (feed===source) applyAccess(JSON.parse(event.data));
  });
  source.addEventListener('profile-spectator',event=>{
    if (feed===source) applySpectatorState(JSON.parse(event.data)).catch(error=>notice(error.message));
  });
  source.addEventListener('profile-inventory',event=>{
    if (feed===source) applyInventory(JSON.parse(event.data));
  });
  feed.addEventListener('presence-motion', event => {
    if (feed===source) view.players.update(JSON.parse(event.data).players);
  });
  feed.addEventListener('npcs',event=>applyNpcs(JSON.parse(event.data)));
  feed.addEventListener('npc-motion',event=>moveNpcs(JSON.parse(event.data)));
  feed.addEventListener('dropped-items',event=>world.setDroppedItems(JSON.parse(event.data).entities,performance.now()));
  feed.addEventListener('minecarts', event => {
    const {entities,boats,seat:reportedSeat,position:feet} = JSON.parse(event.data);
    world.setMinecarts(entities,performance.now(),boats);
    if (seat?.entity && !seatPending && !resetting && feet) {
      if (reportedSeat?.entity !== seat.entity) setSeat(reportedSeat, feet);
    }
  });
  source.addEventListener('chat-history', event => {
    if (feed===source) social.history(JSON.parse(event.data));
  });
  source.addEventListener('chat', event => {
    if (feed===source) social.message(JSON.parse(event.data));
  });
  feed.addEventListener('world-time', event => {
    const time = JSON.parse(event.data);
    view.setWorldTime(time);
    social.clockState(time);
  });
  feed.addEventListener('weather',event=>updateWeather(JSON.parse(event.data)));
  feed.addEventListener('game-mode',event=>modeUi.update(JSON.parse(event.data)));
  feed.addEventListener('item-flight',event=>addItemFlight(JSON.parse(event.data)));
  feed.addEventListener('revive-sparkle',event=>{
    if (feed!==source) return;
    const {id,position:at,duration}=JSON.parse(event.data);
    worldActivity?.sparkle(id,at,duration,performance.now());
  });
  feed.addEventListener('profile-race',event=>{
    if (feed===source) applyRaceUpdate(JSON.parse(event.data));
  });
  feed.addEventListener('profile-night-vision',event=>{
    if (feed===source) applyNightVision(JSON.parse(event.data));
  });
  feed.addEventListener('access-revoked',()=>location.reload());
  feed.addEventListener('admin-teleport',event=>{
    receiveAdminTeleport(JSON.parse(event.data)).catch(error=>notice(error.message));
  });
  feed.addEventListener('warps',event=>social.warpsChanged(JSON.parse(event.data)));
  feed.addEventListener('commit', event => {
    const data = JSON.parse(event.data);
    changes(data.changes, data.worldRevision, data.frames);
    effects(data,false);
  });
  feed.addEventListener('reset', () => refresh().catch(error => notice(error.message)));
  feed.addEventListener('ready', event => {
    if (feed!==source) return;
    connection.streamActivity();
    const {contentHash} = JSON.parse(event.data);
    if (contentHash && contentHash !== world.manifest.contentHash) location.reload();
  });
}

function heldPonyItem() {
  const item = heldCreativeItem;
  if (item?.kind === 'shaped-lamp') return {kind:'block',key:item.key};
  if (item && ['flat-item','item-frame','minecart','boat'].includes(item.kind)) {
    return {kind:'item', key:`${item.id}:${item.invisible ? 0 : item.damage ?? 0}`};
  }
  const partKey = heldPart ? `cover-material:${heldPart.material}` : null;
  const key = chiseling ? chiselMaterial : partKey ?? clipboard;
  return key && /^(?:legacy|cover-material):[\d:]+$/.test(key)
    ? {kind:'block',key,...(!chiseling && heldPonyPart && {part:heldPonyPart})} : null;
}

function playerPose() {
  const moving=playing || automaticTravelEnabled();
  const activePose=moving || multiplayer && entered && !modeUi.death;
  const motion = seat ? 'sit' : !activePose ? 'idle' : flying ? 'fly' : movement.stance === 'swim' ? 'swim' :
    !movement.grounded && !movement.medium && movement.stance === 'stand' ? 'air' : moving && ponySpeed > .15 ?
      (sprinting() && movement.stance === 'stand' ? 'run' : 'walk') : 'idle';
  return {yaw: Math.atan2(Math.sin(heading.yaw), Math.cos(heading.yaw)), pitch:heading.pitch, motion,
    stance:seat?.bed ? 'crawl' : movement.stance, boost:!seat && flying && moving && sprinting(), eye:view.eyeOffset(),
    typing:social.isChatOpen(), swing:hoofSwing, held:heldPonyItem(), groundSeat:seat?.kind === 'ground',
    offhand:hasOffhand() ? offhandProp : null,
    equipment:inventory.equipment,emote,
    seq:lastPoseSequence=Math.max(lastPoseSequence+1,Math.round(performance.timeOrigin + performance.now()))};
}

function checkPlayerActivity() {
  clearTimeout(activityTimer);
  activityTimer=undefined;
  if (document.hidden || !entered || !multiplayer) return;
  const now=performance.now();
  if (playing && (stick.x || stick.z)) activeAt=now;
  const remaining=activeAt+afkDelay-now;
  if (remaining>0) activityTimer=setTimeout(checkPlayerActivity,remaining);
  else sendPresence(now,{immediate:true});
}

function notePlayerActivity() {
  if (document.hidden || !entered || !multiplayer) return;
  const now=performance.now();
  const wasAway=now-activeAt>=afkDelay;
  activeAt=now;
  if (wasAway) sendPresence(now,{immediate:true});
  if (activityTimer===undefined) checkPlayerActivity();
}

function updatePresenceVisibility(hidden=document.hidden) {
  if (!entered || !multiplayer) return;
  const now=performance.now();
  clearTimeout(activityTimer);
  activityTimer=undefined;
  if (!hidden) {
    activeAt=now;
    checkPlayerActivity();
  }
  sendPresence(now,{immediate:true, hidden});
}

function sendPresence(now, {immediate=false, hidden=document.hidden} = {}) {
  if (!entered || !immediate && (presenceRequest || now < nextPresence)) return;
  const disconnected=multiplayer && !connection.streamReady();
  const fallback=disconnected && connection.canMove() && movementSync.inspect().status==='ready';
  if (!immediate && (disconnected ? !fallback : feed?.readyState!==EventSource.OPEN)) return;
  const {offhand,...pose} = playerPose();
  const afk=multiplayer && (hidden || now-activeAt>=afkDelay);
  if (seat?.kind === 'boat') {
    pose.boatDrive = playing && !menuOpen() ? [Math.sign(forwardInput()),Math.sign(turnInput())] : [0,0];
  } else if (seat?.entity) {
    pose.cartDrive = playing && !menuOpen() ? Math.sign(forwardInput()) : 0;
  }
  const changed = !lastSentPose || pose.motion !== lastSentPose.motion || pose.stance !== lastSentPose.stance || pose.boost !== lastSentPose.boost ||
    pose.typing !== lastSentPose.typing || pose.swing !== lastSentPose.swing ||
    pose.emote?.id!==lastSentPose.emote?.id || pose.emote?.started!==lastSentPose.emote?.started ||
    pose.held?.key !== lastSentPose.held?.key || pose.held?.kind !== lastSentPose.held?.kind ||
    pose.held?.part !== lastSentPose.held?.part ||
    pose.cartDrive !== lastSentPose.cartDrive || Boolean(pose.cartDrive) ||
    pose.boatDrive?.[0] !== lastSentPose.boatDrive?.[0] || pose.boatDrive?.[1] !== lastSentPose.boatDrive?.[1] ||
    pose.boatDrive?.some(Boolean) ||
    Math.abs(pose.yaw - lastSentPose.yaw) > .03 || Math.abs(pose.pitch - lastSentPose.pitch) > .03;
  const activityChanged=multiplayer && (lastPresenceActivity?.afk!==afk || now>=nextPresenceHeartbeat);
  if (!immediate && !presenceDirty && !changed && !activityChanged && !(fallback && now>=nextFallbackPresence)) return;
  nextPresence = now + positionInterval;
  if (fallback) nextFallbackPresence=now+1500;
  if (multiplayer) nextPresenceHeartbeat=now+presenceHeartbeat;
  presenceDirty = false;
  const epoch = seatEpoch;
  const payload={...pose,...(fallback&&{fallbackPage:movementSync.page}),...(multiplayer&&{page:movementSync.page,afk})};
  const request=post('presence',payload,AbortSignal.timeout(3000),immediate&&hidden).then(({ok, body}) => {
    if (ok && multiplayer && (!lastPresenceActivity || pose.seq>=lastPresenceActivity.seq)) {
      lastPresenceActivity={seq:pose.seq,afk};
    }
    if (ok && (!lastSentPose || pose.seq >= lastSentPose.seq)) {
      lastSentPose = pose;
      if (epoch === seatEpoch && !acting && !resetting && Boolean(body.seat) !== Boolean(seat)) {
        setSeat(body.seat, body.position,body.stance);
      }
    }
    else presenceDirty = true;
  }).catch(() => { presenceDirty = true; }).finally(() => {
    if (presenceRequest===request) presenceRequest=null;
  });
  presenceRequest=request;
}

function updateCamera() {
  const stance = seat?.bed ? 'crawl' : movement.stance;
  const lowCeiling = !spectator && stance !== 'stand' ? playerBody(movement.size,stance).height : undefined;
  const focus=modeUi.death ? {...position,y:position.y-(view.localAvatar?.ragdollDrop??0)} : framePosition??position;
  view.updateCamera(focus,orbitHeading ?? heading,modeUi.death?.position ? .55 : seat ? SEATED_EYE : EYE,lowCeiling);
}

function cameraMode() {
  const camera = view.perspectiveView();
  return orbitHeading ? {...camera, mode:'orbit'} : camera;
}

function updateCameraHint() {
  element('aim').style.display = spectator || orbitHeading || !view.showsTargetOverlay ? 'none' : '';
  const orbit=element('orbit-status');
  orbit.hidden=!orbitHeading;
  orbit.textContent=touchMode ? 'Свободный обзор' : `Свободный обзор · ${controlLabel('orbit')} — выйти`;
  element('spectator-status').textContent=touchMode ? 'Наблюдатель' :
    `Наблюдатель · ${controlLabel('jump')} — вверх · ${controlLabel('descend')} — вниз · ${controlLabel('spectator')} — выйти`;
}

function toggleOrbit() {
  if (orbitHeading) {
    orbitHeading = null;
    view.perspective = orbitReturn;
  } else {
    orbitHeading = {...heading};
    orbitReturn = view.perspective;
    view.perspective = 1;
    view.viewBob.reset();
    keys.clear();
    jump = false;
  }
  updateCameraHint();
}

function setAutoMovement(mode) {
  if (mode===autoMovement) return;
  autoMovement=mode;
  presenceDirty=true;
  updateAutoMovementHint();
}

function updateAutoMovementHint() {
  const status=element('auto-move-status');
  status.hidden=!autoMovement;
  status.textContent=`Автодвижение${autoMovement==='sprint'?' · спринт':''} · ${controlLabel('autoMove')}`;
}

function automaticTravelEnabled(openMenu) {
  return Boolean(autoMovement && entered && !seat && !seatPending && !modeUi.death && !resetting &&
    teleportLoading.hidden && !switchingSoloWorld && (!(openMenu ?? menuOpen()) || social.isChatOpen()));
}

function sprinting() {
  return autoMovement ? autoMovement==='sprint' : Boolean(touchControls?.sprinting || heldControl('sprint'));
}

function forwardInput() {
  return Number(heldControl('forward')) - Number(heldControl('backward')) - stick.z;
}

function turnInput() {
  return Number(heldControl('right')) - Number(heldControl('left')) + stick.x;
}

function look(dx, dy, sensitivity = .0023) {
  if (orbitHeading) {
    orbitHeading.yaw -= dx * sensitivity;
    orbitHeading.pitch = Math.min(1.52, Math.max(-1.52, orbitHeading.pitch - dy * sensitivity));
    return;
  }
  heading.yaw -= dx * sensitivity;
  if (seat) {
    const difference = heading.yaw - seat.yaw;
    const offset = Math.atan2(Math.sin(difference), Math.cos(difference));
    heading.yaw = seat.yaw + Math.min(1.35, Math.max(-1.35, offset));
  }
  heading.pitch = Math.min(1.55, Math.max(-1.55, heading.pitch - dy * sensitivity));
}

function enterWorld() {
  entered = true;
  activeAt=performance.now();
  checkPlayerActivity();
  audio.setPlaying(true);
  presenceDirty = true;
  creativeToggle.disabled = spectator || !creativeAvailable || !modeUi.creative;
  inventoryToggle.disabled = spectator&&!modeUi.admin;
  npcUi.setAvailable(npcEditorAvailable);
}

function setPlaying(active) {
  playing = active;
  if (active && !entered && !button.disabled) enterWorld();
  game.classList.toggle('playing', active);
  game.classList.toggle('paused', !active && entered);
  if (active) {
    element('keys').open=false;
    element('resume-help').hidden=true;
  }
  entry.hidden = active;
  pauseMenu.show(!active && entered);
  if (!active) {
    chiselWheel.cancel();
    repeatPlacement = false;
    keys.clear();
    jump = false;
    movement?.releaseJumpCharge();
    button.textContent = 'Продолжить';
  }
}

function canFly() {
  return modeUi.creative || ponyAbilities(movement?.ponyType).winged;
}

function applyPonyTraits(payload) {
  const {size='normal',ponyType='earth'} = profile.confirmed;
  movement.size=size;
  if (movement.ponyType!==ponyType) movement.cancelSlowFall();
  movement.ponyType=ponyType;
  if (view.setLocalSkin(profile.confirmed.skin)) creative.refreshPreview();
  ponyUi.setTraits(ponyType,size);
  ponyUi.sync(payload);
  if (inventory.offhand && !hasOffhand()) applyInventory({...inventory,offhand:null});
  refreshOffhand();
  element('touch-flight').hidden=!canFly();
  if (!canFly() && (flying || pendingFlight?.enabled)) stopFlight();
}

function applyRaceUpdate(body) {
  const current=profile.confirmed;
  if (!current || body.uid!==profileUid || !Number.isSafeInteger(body.raceRevision) || body.raceRevision<=(current.raceRevision??0)) return;
  const {size=current.size,skin=current.skin,ponyType,raceOverride,sizeOverride,raceRevision}=body;
  const changed=current.ponyType!==ponyType || current.size!==size;
  profile.confirmed={...current,skin,size,ponyType,raceOverride,sizeOverride,raceRevision};
  if (!changed && current.skin===skin) return;
  if (current.skin!==skin) profile.showSelection();
  if (changed) {
    if (body.position) setSeat(body.seat,body.position,body.stance);
    else movementSync.reset(position,movement.stance);
  }
  applyPonyTraits(body);
  if (body.gameMode) modeUi.update(body.gameMode);
  if (!spectator && !seat && typeof body.flight==='boolean' && body.flight!==flying) setFlight(body.flight);
  presenceDirty=true;
}

function showNightVision(enabled=personalNightVision) {
  personalNightVision=enabled;
  view.setNightVision(enabled || hasEffect({effects:potionEffects},'nightVision'));
  element('night-vision').setAttribute('aria-pressed',String(enabled));
  element('inventory-night-vision').setAttribute('aria-pressed',String(enabled));
}

async function toggleNightVision() {
  if (nightVisionPending || !view) return;
  const previous=personalNightVision, before=nightVisionRevision;
  const buttons=[element('night-vision'),element('inventory-night-vision')];
  nightVisionPending=true;
  for (const button of buttons) button.disabled=true;
  showNightVision(!previous);
  try {
    const result=await post('night-vision',{enabled:!previous},AbortSignal.timeout(5000));
    if (!result.ok) throw new Error('night vision update rejected');
    applyNightVision(result.body);
  } catch {
    if (before===nightVisionRevision) showNightVision(previous);
    notice('Не удалось сохранить ночное зрение');
  } finally {
    nightVisionPending=false;
    for (const button of buttons) button.disabled=false;
  }
}

function applyNightVision(state) {
  if (typeof state?.enabled!=='boolean' || (state.uid!==undefined && state.uid!==profileUid) ||
      !Number.isSafeInteger(state.revision) || state.revision<=nightVisionRevision) return;
  nightVisionRevision=state.revision;
  showNightVision(state.enabled);
  try {localStorage.setItem(nightVisionPreference,state.enabled?'1':'0');} catch {}
}

function restoreNightVision(state) {
  if (state) { applyNightVision(state); return; }
  let previous;
  try {previous=localStorage.getItem(nightVisionPreference);} catch {}
  if (previous!=='1' && previous!=='0') return;
  const enabled=previous==='1';
  showNightVision(enabled);
  void post('night-vision',{enabled,initialize:true},AbortSignal.timeout(4000)).then(result=>{
    if (result.ok) applyNightVision(result.body);
  }).catch(()=>{});
}

function setFlight(active) {
  if (active && !spectator && !canFly()) return;
  if (active && !spectator && movement.stance !== 'stand') {
    const stance = movement.setStance(position,'stand');
    if (stance !== 'stand') return;
    crawlRequested = false;
    recordPosition(position);
  }
  if (active) touchCrouching = false;
  flying = active;
  movement.resetFall();
  movement.grounded = false;
  jump = false;
  element('flight-status').hidden = !active || spectator;
}

function finishFlightPreference(update) {
  if (pendingFlight!==update) return;
  pendingFlight=undefined;
  try {
    if (localStorage.getItem(flightStorageKey)===JSON.stringify(update)) localStorage.removeItem(flightStorageKey);
  } catch {}
}

function flushFlightPreference() {
  if (!pendingFlight || flightRequest) return;
  const update=pendingFlight;
  flightRequest=post('flight',update,AbortSignal.timeout(5000),true).then(({ok,body})=>{
    if (ok && pendingFlight===update && typeof body.flight==='boolean' && body.flight!==update.enabled) {
      if (spectator) spectatorReturn.flying=body.flight;
      else if (!seat && !modeUi.death) setFlight(body.flight);
    }
    if (ok || body.error==='flight_unavailable' || body.error==='flight_forbidden') {
      if (!ok && pendingFlight===update && update.enabled && !spectator) setFlight(false);
      finishFlightPreference(update);
    }
  }).catch(()=>{}).finally(()=>{
    flightRequest=undefined;
    if (pendingFlight && pendingFlight!==update) flushFlightPreference();
  });
}

function rememberFlight(enabled) {
  if (!flightStorageKey) return;
  flightSequence=Math.max(Date.now(),flightSequence+1);
  pendingFlight={enabled,sequence:flightSequence};
  try { localStorage.setItem(flightStorageKey,JSON.stringify(pendingFlight)); }
  catch {}
  flushFlightPreference();
}

function restoreFlight(session) {
  flightStorageKey=`honeymoon.flight.pending:${session.soloWorld??'world'}:${session.access?.uid??session.playerId}`;
  try {
    const saved=JSON.parse(localStorage.getItem(flightStorageKey));
    if (typeof saved?.enabled==='boolean' && Number.isSafeInteger(saved.sequence) && saved.sequence>0) {
      pendingFlight=saved;
      flightSequence=saved.sequence;
    }
  } catch {}
  if (seat || modeUi.death || !canFly()) {
    if (pendingFlight) finishFlightPreference(pendingFlight);
  } else if (!session.spectator) {
    setFlight(pendingFlight?.enabled ?? session.flight===true);
  }
  if (session.spectator) setSpectator(true);
  flushFlightPreference();
}

function stopFlight() {
  const wasFlying=spectator ? spectatorReturn.flying : flying;
  if (spectator) spectatorReturn.flying=false;
  setFlight(spectator);
  if (wasFlying || pendingFlight?.enabled) rememberFlight(false);
}

function setSpectator(active) {
  if (active === spectator) return;
  if (active) {
    if (orbitHeading) toggleOrbit();
    spectatorReturn = {perspective:view.perspective, flying};
    view.perspective = 0;
  } else {
    view.perspective = spectatorReturn.perspective;
  }
  spectator = active;
  setFlight(active || spectatorReturn.flying&&canFly());
  keys.clear();
  game.classList.toggle('spectating', active);
  element('touch-spectator').setAttribute('aria-pressed',String(active));
  creative.setCatalogEnabled(modeUi.creative&&!active);
  element('spectator-status').hidden = !active;
  creativeToggle.disabled = active || !creativeAvailable||!modeUi.creative;
  inventoryToggle.disabled = active&&!modeUi.admin;
  updateInventoryControls();
  updateCameraHint();
}

async function applySpectatorState(body) {
  if (body?.uid!==profileUid || typeof body.spectator!=='boolean' || !Number.isSafeInteger(body.spectatorRevision) ||
      body.spectatorRevision<=spectatorRevision || !view) return;
  spectatorRevision=body.spectatorRevision;
  setSpectator(body.spectator);
  modeUi.setSpectator(body.spectator);
  if (body.relocated) await receiveNpcTeleport(body);
  else setSeat(body.seat,body.position,body.stance);
}

async function toggleSpectator() {
  if (!modeUi.admin || resetting || acting || seatPending) return;
  resetting = true;
  try {
    await flushPosition();
    const {ok, body} = await post('spectator', {enabled:!spectator, pose:playerPose()}, AbortSignal.timeout(5000));
    if (!ok) {
      notice(messages[body.error] ?? body.error);
      return;
    }
    await applySpectatorState(body);
  } catch {
    notice('Связь с сервером прервалась');
  } finally {
    resetting = false;
  }
}

function recordPosition(feet, chargedJump = false) {
  movementSync.record(feet,movement.stance,flying && !seat,chargedJump);
}

function setAuthoritativePosition(feet, stance = 'stand', retainHeading = false) {
  Object.assign(position, feet);
  view?.viewBob.reset();
  movementSync.reset(feet,stance);
  previousFramePosition=framePosition={...position};
  lastPonyPosition = undefined;
  if (!retainHeading) ponySpeed = 0;
  view?.resetLocalPonyFacing(feet,retainHeading);
  correctionOffset=undefined;
  physicsTime=0;
  jump=false;
  movement.stance = stance;
  crawlRequested = stance === 'crawl' && !seat;
  touchCrouching = touchMode && stance === 'crouch' && !seat;
  movement.resetFall();
  movement.grounded = false;
}

function updateSeatHint() {
  const status=element('seat-status');
  status.hidden=!seat;
  if (!seat) return;
  const exit=touchMode ? 'Действие' : controlLabel('interact');
  const advance=touchMode ? 'Стик' : [controlLabel('forward'),controlLabel('backward')].join(' · ');
  status.textContent=seat.kind==='boat' || seat.entity ?
    `${seat.kind==='boat'?'Лодка':'Вагонетка'} · ${advance} — движение · ${exit} — выйти` :
    `${seat.bed?'Лежите':'Сидите'} · ${seat.kind==='ground' && !touchMode ? controlLabel('sit') : exit} — встать`;
}

function setSeat(next, feet, stance) {
  seatEpoch++;
  seatedMoveSince = undefined;
  seat = next;
  setAuthoritativePosition(feet,stance);
  game.classList.toggle('seated', Boolean(seat));
  updateSeatHint();
  if (seat) {
    stopFlight();
    heading.yaw = seat.yaw;
    heading.pitch = -.045;
  }
  presenceDirty = true;
}

async function teleport(coordinates) {
  if (resetting || acting || seatPending) return {ok:false, body:{error:'action_pending'}};
  resetting = true;
  try {
    await movementSync.inFlight();
    const result = await post('teleport', coordinates, AbortSignal.timeout(soloStreaming ? 120000 : 5000));
    if (result.ok) await acceptTeleport(result.body);
    return result;
  } finally {
    resetting = false;
  }
}

async function acceptTeleport(body) {
  const arriving=arriveAt(body.position,body.stance);
  if (!spectator && typeof body.flight==='boolean') {
    if (body.flight!==flying) setFlight(body.flight);
    if (pendingFlight && pendingFlight.enabled!==body.flight) rememberFlight(body.flight);
  }
  changes(body.changes,body.worldRevision,body.frames);
  effects(body);
  presenceDirty=true;
  selectionInputs=null;
  placementKey='';
  await arriving;
}

const canUsePonyAbility = () => playing && !menuOpen() && !spectator && !orbitHeading && !modeUi.death &&
  !seat && !seatPending && !resetting && !acting && !profileSwapPending && teleportLoading.hidden;

function showMagicCooldown(seconds) {
  const duration=seconds===1 ? '1 секунда' : `${seconds} ${seconds<=4 ? 'секунды' : 'секунд'}`;
  notice(`До перезарядки ${seconds===1 ? 'осталась' : 'осталось'} ${duration}`);
}

async function magicTeleport() {
  if (!canUsePonyAbility() || !ponyAbilities(movement.ponyType).horn) return;
  const remaining=ponyUi.cooldown(performance.now());
  if (remaining) { showMagicCooldown(remaining); return; }
  const {yaw,pitch}=heading;
  resetting=true;
  try {
    if (!await flushPosition()) { notice(messages.movement_blocked); return; }
    const result=await post('magic-teleport',{yaw,pitch},AbortSignal.timeout(5000));
    ponyUi.sync(result.body);
    if (result.ok) await acceptTeleport(result.body);
    else if (result.body.error==='magic_cooldown') showMagicCooldown(Math.max(1,ponyUi.cooldown(performance.now())));
    else notice(messages[result.body.error] ?? 'Не удалось телепортироваться');
  } catch { notice('Связь с сервером прервалась'); }
  finally { resetting=false; }
}

function pressJump() {
  if (flying || seat || resetting || modeUi.death || profileSwapPending) return;
  if (!movement.grounded) {
    movement.cancelSlowFall();
    return;
  }
  jump=true;
}

function chargeAvailable() {
  return canUsePonyAbility() && movement.stance==='stand' && ponyAbilities(movement.ponyType).chargedJump &&
    ponyUi.chargeCount(performance.now())>positionTrail.filter(step=>step[4]===true).length;
}

async function receiveNpcTeleport(body) {
  resetting=true;
  const arrival=acceptTeleport(body),version=arrivalVersion;
  try {await arrival;}
  finally {if (version===arrivalVersion) resetting=false;}
}

const handledAdminTeleports=new Set();
async function receiveAdminTeleport(body) {
  const id=body?.teleportId;
  if (!id || handledAdminTeleports.has(id)) return;
  handledAdminTeleports.add(id);
  if (handledAdminTeleports.size>32) handledAdminTeleports.delete(handledAdminTeleports.values().next().value);
  await receiveNpcTeleport(body);
}

async function teleportFromRoster(uid) {
  if (!modeUi.admin) return;
  if (resetting || acting || seatPending) {
    notice('Дождитесь завершения текущего действия');
    return;
  }
  try {
    const result=await post('admin/teleport',{target:uid,direction:'to'},AbortSignal.timeout(8000));
    if (result.ok) await receiveAdminTeleport(result.body.teleport);
    else notice(messages[result.body.error]??'Не удалось телепортироваться к игроку');
  } catch { notice('Не удалось телепортироваться к игроку'); }
}

function setWatchMode(enabled) {
  watchActive=enabled;
  watchGeneration++;
  watchMode.hidden=!enabled;
  heldItemEdit.disabled=enabled || !inventoryStackAt(inventory.selected);
  if (enabled) {
    nextAttack=Infinity;
    repeatPlacement=false;
    chiselWheel.cancel();
    finishBow(false);
  }
}

async function syncWatchMode() {
  if (!modeUi.admin) return;
  const generation=watchGeneration;
  try {
    const response=await fetch('/api/admin/watch',{cache:'no-store',signal:AbortSignal.timeout(5000)});
    if (!response.ok) return;
    const {enabled}=await response.json();
    if (generation===watchGeneration && modeUi.admin && typeof enabled==='boolean' && enabled!==watchActive) {
      setWatchMode(enabled);
    }
  } catch { /* The next chat command can synchronize the mode. */ }
}

function aimAtWatchBlock() {
  if (!entered || !view || !position || spectator || orbitHeading || modeUi.death) return null;
  return pick(world,view.sightOrigin(position,seat ? SEATED_EYE : EYE),itemAim(),chiseling);
}

async function watchRequest(target,{place=false,download=false}={}) {
  if (!target) {notice('Наведите прицел на блок'); return;}
  const {x,y,z,hit}=target;
  const payload={x,y,z,hit,eye:view.eyeOffset()};
  const generation=watchGeneration;
  if (place) {
    updatePlacement(target);
    const next=placement ?? blockPlacementCell(target,clipboard,true);
    payload.destination={x:next.x,y:next.y,z:next.z};
  }
  async function showHistory(before) {
    if (!watchActive || generation!==watchGeneration) return;
    const {ok,body}=await post('admin/watch',{...payload,before},AbortSignal.timeout(8000));
    if (!watchActive || generation!==watchGeneration) return;
    if (!ok) {
      if (body.error==='watch_inactive') void syncWatchMode();
      notice(messages[body.error] ?? 'Не удалось прочитать историю');
      return;
    }
    social.showCellHistory(body,{
      recent:!before,
      more:cursor=>void showHistory(cursor).catch(()=>notice('Не удалось прочитать историю')),
    });
  }
  try {
    if (!await flushPosition({urgent:true})) {notice(messages.movement_blocked); return;}
    if (!download) {await showHistory(); return;}
    const response=await fetch('/api/admin/watch',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...payload,export:true}),signal:AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      const body=await response.json();
      notice(messages[body.error] ?? 'Не удалось скачать историю');
      return;
    }
    const url=URL.createObjectURL(await response.blob());
    const link=document.createElement('a');
    link.href=url;
    link.download=`honeymoon-watch-${x}-${y}-${z}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  } catch {notice(download ? 'Не удалось скачать историю' : 'Не удалось прочитать историю');}
}

async function applyAdminCommand({command,result}) {
  if (!result) return;
  if (command==='watch') {
    setWatchMode(result.enabled);
    notice(result.enabled ? `Просмотр включён · ${controlLabel('attack')} — блок, ${controlLabel('place')} — ячейка установки` : 'Просмотр истории выключен');
  } else if (command==='watch-export') await watchRequest(aimAtWatchBlock(),{download:true});
  else if (command==='approve') applyInventory(result.inventory);
  else if (command==='tp' && result.uid===profileUid) await receiveAdminTeleport(result.teleport);
  else if (command==='vanish' && result.uid===profileUid) await applySpectatorState(result);
  else if (command==='creative' && result.uid===profileUid) {
    modeUi.update(result.gameMode);
    if (result.observing) await applySpectatorState(result.observing);
  } else if (command==='time') {
    view.setWorldTime(result);
    social.clockState(result);
  } else if (command==='weather') updateWeather(result);
}

function clearInventory() {
  if (!modeUi.admin || !confirm('Удалить все предметы из инвентаря и экипировки?')) return;
  const button=element('inventory-clear');
  button.disabled=true;
  inventoryRequest=inventoryRequest.then(async ()=>{
    const result=await post('admin/inventory/clear',{},AbortSignal.timeout(5000));
    if (!result.ok) throw new Error(result.body.error);
    applyInventory(result.body.inventory);
    notice('Инвентарь очищен');
  }).catch(()=>notice('Не удалось очистить инвентарь')).finally(()=>{button.disabled=false;});
}

async function placeWarp(title) {
  if (resetting || acting || seatPending) return {ok:false,body:{error:'action_pending'}};
  if (!await flushPosition()) return {ok:false,body:{error:'movement_blocked'}};
  return post('warps',{title},AbortSignal.timeout(5000));
}

async function arriveAt(feet, stance) {
  const version=++arrivalVersion;
  const cx = Math.floor(feet.x / 16), cz = Math.floor(feet.z / 16);
  const high=view.usesOverview(feet);
  const visible = world.playableAround(cx,cz,high ? 1 : Math.min(view.detailedDistance,2));
  if (high) void view.altitudeOverview.prepare(performance.now());
  const covered = !view.chunksReady(visible,feet);
  teleportLoading.hidden = !covered;
  if (covered) {
    element('teleport-loading-text').textContent = 'Загрузка, подождите...';
    element('teleport-reload').hidden = true;
  }
  setSeat(null, feet,stance);
  nearbyStream?.update();
  if (!covered) return;
  try {
    await view.whenReady(visible,{position:feet,isCurrent:()=>version===arrivalVersion});
    await new Promise(resolve => requestAnimationFrame(resolve));
    if (version===arrivalVersion) teleportLoading.hidden = true;
  } catch (error) {
    if (version!==arrivalVersion) return;
    element('teleport-loading-text').textContent = 'Не удалось загрузить локацию';
    element('teleport-reload').hidden = false;
    throw error;
  }
}

async function toggleSeat(ground) {
  const {x, y, z, hit, entity} = seatTarget ?? selection ?? {};
  const target = seat || ground !== undefined ? undefined : {x, y, z, hit, ...(entity && {entity})};
  acting = true;
  seatPending = true;
  seatEpoch++;
  try {
    if (!await flushPosition()) return;
    const {ok, body} = await post('seat', {...playerPose(), target,ground}, AbortSignal.timeout(4000));
    if (ok) setSeat(body.seat, body.position,body.stance);
    else notice(messages[body.error] ?? body.error);
  } catch {
    presenceDirty = true;
    notice('Связь с сервером прервалась');
  } finally {
    seatPending = false;
    acting = false;
  }
}

function interact(sneaking = false) {
  if (!playing || acting || resetting || spectator || menuOpen()) return;
  if (watchActive) {void watchRequest(aimAtWatchBlock()); return;}
  if (npcTarget && !seat) {
    if (npcTarget.entity?.ambient) return;
    if (holdingNpcWand() && modeUi.admin) void npcUi.editTarget(npcTarget.id);
    else void npcUi.interact(npcTarget);
    return;
  }
  if (seat || seatTarget) return toggleSeat();
  if (frameTarget && frameTarget.kind!=='painting') return action('interact');
  const cell = selection?.cell;
  if (!sneaking && blockState(cell)[0]===workbenchBlock) return openWorkbench();
  if (!sneaking && containerSpec(cell)) {
    acting=true;
    void storage.open(selection).catch(()=>notice('Не удалось открыть хранилище')).finally(()=>{acting=false;});
    return;
  }
  if (seatFor(cell, world.models) && !(sneaking && jammyUseSound(...blockState(cell)))) return toggleSeat();
  const sign = signFor(cell);
  if (!sign) return action('interact', sneaking);
  const {x, y, z, hit} = selection;
  showSignEditor({x,y,z,hit},sign.lines);
}

function openWorkbench() {
  if (!selection) return;
  const {x,y,z,hit}=selection;
  modeUi.openWorkbench({x,y,z,hit,revision:world.revisionAt(x,y,z)});
}

function tapWorld() {
  if (!playing || menuOpen() || modeUi.death || spectator || orbitHeading || resetting || !teleportLoading.hidden) return;
  updateSelection();
  const item = heldCreativeItem;
  const rightClickItem = item?.kind === 'item-frame' || item?.kind === 'minecart' || item?.kind === 'boat' || item?.key===paintingItemKey ||
    (item?.key === bucketKeys.empty && fluidState(selection?.cell)) || (frameTarget && item) ||
    bookType(inventoryStackAt(inventory.selected)) || bagKind(inventoryStackAt(inventory.selected)?.key) ||
    consumableProfile(inventoryStackAt(inventory.selected)) ||
    classifyTool(inventoryStackAt(inventory.selected),item).tool==='hoe';
  const canPlace = chiseling ? chiselMaterial : heldPart || clipboard || rightClickItem;
  if (!seat && (wieldWorldEdit() || canPlace)) {
    void action('place');
  } else interact();
}

function showSignEditor({x,y,z,hit},lines) {
  const expectedRevision = world.revisionAt(x, y, z);
  signTarget = {x, y, z, hit, expectedRevision};
  signFields.forEach((field, index) => { field.value = lines[index]; });
  signStatus.textContent = '';
  signEditor.showModal();
  pause();
  signFields[0].focus();
}

function closeSign() {
  if (acting) return;
  signEditor.close();
  signTarget = undefined;
  resume();
}

async function saveSign(event) {
  event.preventDefault();
  if (!signTarget || acting || resetting) return;
  const request = {requestId:requestId(), type:'edit_sign', ...signTarget, lines:signFields.map(field => field.value),
    eye:view.eyeOffset()};
  signStatus.textContent = '';
  signSave.disabled = true;
  acting = true;
  try {
    if (!await flushPosition()) { signStatus.textContent = messages.movement_blocked; return; }
    const {ok, body} = await postAction(request);
    if (!ok) {
      if (body.current) changes([body.current], body.worldRevision);
      signStatus.textContent = body.error === 'stale_cell' ? 'Табличка изменилась. Закройте редактор и откройте её снова.' :
        messages[body.error] || 'Не удалось сохранить текст';
      return;
    }
    changes(body.changes, body.worldRevision);
  } catch {
    signStatus.textContent = 'Связь с сервером прервалась';
    return;
  } finally {
    acting = false;
    signSave.disabled = false;
  }
  closeSign();
}

const flushPosition = options => movementSync.flush(options);

const getKey = cell => typeof cell === 'string' ? cell : cell?.key;
const labelFor = key => {
  if (!key) return '';
  if (key === voxelKey) return 'Резной блок';
  if (key === 'game:switch') return 'Переключатель';
  if (key === 'game:door') return 'Дверь';
  if (creativeNames.has(key)) return creativeNames.get(key);
  const id = Number(key.split(':')[1]);
  const sofas = world.models?.jammy?.sofaIds;
  if (sofas && id === sofas.chair) return 'Кресло';
  if (sofas && (id === sofas.left || id === sofas.right || id === sofas.center || id === sofas.corner)) return 'Секция дивана';
  if (jammyBenchState(world.models?.jammy, key)) return 'Секция скамьи';
  return world.manifest.legacyRegistry?.[id]?.name || ({1:'Камень',2:'Дёрн',3:'Земля',4:'Булыжник',
    5:'Доски',8:'Вода',9:'Вода',10:'Лава',11:'Лава',17:'Бревно',20:'Стекло',35:'Шерсть',44:'Плита',63:'Табличка',68:'Табличка'})[id] ||
    (key.startsWith('cover:') ? 'Микроблоки' : 'Блок ' + id);
};

function partLabel({slot, sourceSlot = slot, shape}) {
  slot = sourceSlot;
  if (slot < 6) return [3, 4, 5, 10, 11, 12, 13].includes(shape) ? 'Полая панель' : 'Пластина';
  if (slot < 14) return 'Уголок';
  if (slot < 26) return 'Ребро';
  return 'Стойка';
}

function blockPlacementCell(target,key,allowLiquidOverlay=false) {
  const {x,y,z,cell,offset:[dx,dy,dz]}=target;
  const neighbor=(ox,oy,oz)=>world.cellAt(x+ox,y+oy,z+oz);
  const slabFace=dy===0 ? 2 : Number(dy>0);
  if (key && (
    allowLiquidOverlay && key!==FAKE_WATER && liquidKind(key) && canLogLiquid(cell,neighbor,world.models) ||
    getKey(cell)!==FAKE_WATER && liquidKind(cell) && canLogLiquid(key,neighbor,world.models) ||
    releaseSlabMerge(...blockState(cell),...blockState(key),slabFace)
  )) return {x,y,z};
  return {x:x+dx,y:y+dy,z:z+dz};
}

function updatePlacement(target) {
  if (!(chiseling ? chiselMaterial && (target?.voxel !== undefined || target?.partSlot !== undefined) :
      (heldPart || heldSofa) && target)) {
    placement = null;
    placementKey = '';
    return;
  }
  if (!chiseling && heldSofa) {
    const [dx, dy, dz] = target.offset;
    const x = target.x + dx, y = target.y + dy, z = target.z + dz;
    const key = `sofa,${x},${y},${z},${sofaTurns},${placementHeading(heading.yaw)},${selectionRevision},${metrics.chunksLoaded}`;
    if (key !== placementKey) {
      placementKey = key;
      const object = placementModelObject(world.models, clipboard, heldSofa.object, [x, y, z], sofaTurns, heading.yaw);
      const model = extractedModel(world.models, {key: clipboard, object},
        (ox, oy, oz) => world.cellAt(x + ox, y + oy, z + oz));
      placement = model && {x, y, z, boxes: model.collision, surfaces: model.surfaces,
        unavailable: !world.hasChunk(x, z) || world.cellAt(x, y, z)};
    }
    if (placement) placement.blocked = Boolean(placement.unavailable) || overlapsPlacement(position,placement,movement.body);
    return;
  }
  const {x, y, z, hit, partSlot, offset: [dx, dy, dz]} = target;
  const adjacentRevision = world.revisionAt(x+dx,y+dy,z+dz);
  const adjacentLoaded = world.hasChunk(x+dx,z+dz);
  const revision = world.revisionAt(x,y,z);
  if (chiseling) {
    const key = `voxel,${chiselShape},${chiselSize},${chiselRotation},${x},${y},${z},${target.voxel},${partSlot},${target.offset},${revision},${adjacentRevision},${adjacentLoaded},` +
      `${Math.floor(hit.x * 8)},${Math.floor(hit.y * 8)},${Math.floor(hit.z * 8)}`;
    if (key !== placementKey) {
      placementKey = key;
      placement = previewVoxel(target);
    }
  } else {
    const hitKey = heldPart.pattern ? guidedMicroblockHitKey(target) :
      [Math.floor(hit.x * 8),Math.floor(hit.y * 8),Math.floor(hit.z * 8)].join(',');
    const key = [x,y,z,partSlot,dx,dy,dz,hitKey,
      revision,adjacentRevision,adjacentLoaded,partRotation].join(',');
    if (key !== placementKey) {
      placementKey = key;
      placement = microblockPlacement(world, target, heldPart, {rotation:partRotation});
    }
  }
  if (placement) placement.blocked = Boolean(placement.unavailable) ||
    placement.solid !== false && overlapsPlacement(position,placement,movement.body);
}

function previewVoxel(target) {
  const next = chiselPlacementAtHit(target, target.hit, target.offset,
    target.partSlot === undefined ? target.cell.voxels : undefined, target.partSlot,
    target.cell.voxels ? target.voxel : undefined);
  if (!next) return null;
  const {x,y,z,voxel} = next;
  const {minX,maxX,minY,maxY,minZ,maxZ} = world.manifest.bounds;
  if (x < minX || x > maxX || y < minY || y > maxY || z < minZ || z > maxZ || !world.hasChunk(x,z)) return null;
  const old = world.cellAt(x,y,z);
  const brush = hasShapedChisel() ?
    shapedChiselBrush(voxel,chiselShape,chiselSize,target.offset,chiselRotation) : voxelBrush(voxel,chiselSize);
  if (!brush) return null;
  let unavailable = null;
  if (old?.fluid) unavailable = 'drain_liquid_first';
  else if (old && (!old.voxels && !isMicroblockCell(old) ||
      brush.indices.some(index => voxelMaterialAt(old.voxels, index)))) unavailable = 'occupied';
  else if (old?.voxels?.materials.length >= VOXEL_MATERIAL_LIMIT && !old.voxels.materials.includes(chiselMaterial)) {
    unavailable = 'voxel_material_limit';
  }
  const against = {x:target.x,y:target.y,z:target.z};
  if (target.partSlot !== undefined) against.partSlot = target.partSlot;
  return {...next,boxes:brush.boxes ?? [brush.box],against,unavailable,solid:chiselMaterialShape(chiselMaterial).solid};
}

function cyclePlacement() {
  if (acting || chiselWheel.active) return;
  if (chiseling) {
    chiselRotation = (chiselRotation + 1) % chiselShapeRotationCount(chiselShape);
    return;
  }
  if (heldPart) partRotation++;
  if (heldSofa) sofaTurns = (sofaTurns + 1) & 3;
}

function updatePlacementHints() {
  microHint.hidden = !(heldPart || heldSofa) || chiseling;
  touchRotate.hidden = chiseling ? chiselShapeRotationCount(chiselShape) === 1 : microHint.hidden;
  touchRotate.setAttribute('aria-label', chiseling ? 'Повернуть форму резца' :
    heldSofa ? 'Повернуть сиденье' : 'Сменить позицию детали');
  microHint.textContent = heldSofa ? `${controlLabel('place')} — поставить сиденье · ${controlLabel('rotate')} — повернуть` :
    `${controlLabel('place')} — поставить деталь · ${controlLabel('rotate')} — выбрать позицию · ${controlLabel('interact')} — действие`;
}

function setHeldPart(part) {
  heldPart = part;
  heldPonyPart = part ? publicMicroPart(part) : undefined;
  partRotation = 0;
  placementKey = '';
  updatePlacementHints();
}

function updateWeather(weather) {
  view.setWeather(typeof weather==='string' ? weather : weather.mode);
  element('weather').value = view.weather;
  adminUi.weatherChanged(view.weather);
  if (typeof weather.dynamic==='boolean') social.weatherState(weather);
}

function toggleChisel() {
  chiseling = !chiseling;
  if (!chiseling) chiselWheel.cancel();
  if (chiseling && !chiselMaterial && isChiselMaterial(clipboard)) chiselMaterial = chiselMaterialKey(clipboard);
  placementKey = '';
  placement = null;
  chiselHint.hidden = !chiseling;
  updateChiselHint();
  updatePlacementHints();
  touchChisel.setAttribute('aria-pressed', String(chiseling));
}

const hasShapedChisel = () => isChiselShape(chiselShape,chiselSize);
const selectedChiselBrush = () => ({id:chiselShape,size:chiselSize,rotation:chiselRotation});

function updateChiselHint() {
  const label = chiselShapeGroups.find(group=>group.id===chiselShape).label;
  const form = hasShapedChisel() ? `${label} ${chiselSize}/8` : label;
  const alternate = 'Shift+'+controlLabel('chisel');
  const control = modeUi.creative ? `удерживайте ${alternate} — колесо форм` : `${alternate} — сменить размер`;
  const rotate = chiselShapeRotationCount(chiselShape) > 1 ? ` · ${controlLabel('rotate')} — повернуть` : '';
  chiselHint.textContent = `Резец · ${form} · ${control}${rotate} · ${controlLabel('attack')} — убрать · ${controlLabel('place')} — добавить · ${controlLabel('copy')} — взять кусок`;
  touchCopy.title = chiseling ? 'Взять кусок' : 'Копировать';
  touchCopy.setAttribute('aria-label',touchCopy.title);
  touchChiselSize.textContent = `${modeUi.creative ? 'Форма резца' : 'Размер резца'} · ${form}`;
  touchChiselSize.disabled = !chiseling;
}

function setChiselBrush({id,size}) {
  const group = chiselShapeGroups.find(entry=>entry.id===id);
  if (!group?.sizes.includes(size) || !modeUi.creative && isChiselShape(id,size)) return;
  if (id !== chiselShape) chiselRotation = 0;
  chiselShape = id;
  chiselSize = size;
  placementKey = '';
  updateChiselHint();
  updatePlacementHints();
}

function toggleChiselSize() {
  if (!chiseling || acting) return;
  const size = chiselSize === 1 ? 2 : 1;
  setChiselBrush({id:`cube-${size}`,size});
}

const canChooseChiselShape = () => !watchActive && chiseling && modeUi.creative && playing && !spectator && !orbitHeading &&
  !acting && !resetting && !modeUi.death && !menuOpen() && teleportLoading.hidden;

function openChiselWheel(touch) {
  if (!canChooseChiselShape() || !chiselWheel.open({selection:selectedChiselBrush(),touch})) return false;
  keys.clear();
  setAutoMovement(null);
  movement?.releaseJumpCharge();
  jump = repeatPlacement = false;
  nextAttack = Infinity;
  return true;
}

function updateSelection(force = false) {
  if (!playing || spectator || orbitHeading || modeUi.death) {
    selection = null;
    seatTarget = null;
    frameTarget = null;
    dropTarget = null;
    npcTarget = null;
    hitPlayer = null;
    selectionInputs = null;
    return;
  }
  const {x,y,z} = position;
  const {yaw,pitch} = heading;
  const origin = view.sightOrigin(position,seat ? SEATED_EYE : EYE);
  const stamp = [x,y,z,yaw,pitch,...origin,view.perspective,selectionRevision,metrics.chunksLoaded,chiseling,
    chiselShape,chiselSize,chiselRotation,seat,movement.stance];
  const changed = force || !selectionInputs || stamp.some((value, index) => value !== selectionInputs[index]);
  const vehicleChanged=changed || world.minecarts.size || world.boats.size || seatTarget;
  if (!vehicleChanged && !view.npcs && !modeUi.active && !world.droppedItems.size && !dropTarget) return;
  selectionInputs = stamp;
  const cp = Math.cos(pitch);
  const direction = [-Math.sin(yaw) * cp,Math.sin(pitch),-Math.cos(yaw) * cp];
  if (changed) {
    selection = pick(world, origin, direction, chiseling);
    solidSelectionDistance=undefined;
  }
  if (vehicleChanged) seatTarget = pickVehicle(world,origin,direction,selection);
  if (changed) rayFrameTarget = pickItemFrame(world,origin,direction,selection);
  frameTarget = rayFrameTarget;
  if (frameTarget && (seatTarget?.length ?? Infinity) < frameTarget.length) frameTarget = null;
  else if (frameTarget) seatTarget = null;
  npcTarget = !seat && view.npcs?.pick(origin,direction,
    Math.min(6,selection?.length??6,seatTarget?.length??6,frameTarget?.length??6));
  hitPlayer=modeUi.active&&!seat&&view.players.pick(origin,direction,Math.min(4.2,selection?.length??Infinity,
    seatTarget?.length??Infinity,frameTarget?.length??Infinity,npcTarget?.distance??Infinity));
  dropTarget=!seat && view.droppedItemView?.pick(origin,direction,Math.min(6,frameTarget?.length??Infinity,
    seatTarget?.length??Infinity,npcTarget?.distance??Infinity,hitPlayer?.length??Infinity));
  if (dropTarget && (selection?.length??Infinity)<=dropTarget.depth) {
    solidSelectionDistance??=pick(world,origin,direction,false,true)?.length??Infinity;
    if (solidSelectionDistance<=dropTarget.depth) dropTarget=null;
  }
  if (changed && chiseling && selection?.voxel !== undefined) {
    const {cell,voxel,offset} = selection;
    if (hasShapedChisel()) {
      const cut = shapedChiselCut(cell.voxels,voxel,offset,selectedChiselBrush());
      if (cut) {
        selection.chiselBrushKey = [chiselShape,chiselSize,chiselRotation,...offset].join(',');
        selection.boxes = cut.boxes;
      }
    } else if (chiselSize === 2) {
      selection.chiselSize = chiselSize;
      selection.boxes = [voxelRemovalBrush(cell.voxels,voxel,chiselSize).box];
    }
  }
}

function framedItemStack({id,Damage=0,Block,tag}={}) {
  if (!Number.isInteger(id)) return null;
  return {key:`creative:${id}:${Damage}`,...((Block || id<256) && {cell:`legacy:${id}:${Damage & 15}`}),nbt:tag};
}

function setTargetDetail(node,text) {
  if (node.textContent===text) return;
  node.textContent=text;
  node.hidden=!text;
}

let targetTextSignature;
function setTargetItemText(label,stack,entry) {
  const parts=entry && itemTooltipParts(stack,entry.defaultName ?? label,{entry,withLore:true});
  const signature=JSON.stringify(parts ?? label);
  if (signature===targetTextSignature) return;
  targetTextSignature=signature;
  const tag=selectionStatus.parentElement;
  tag.querySelector('.item-text-unapproved')?.remove();
  tag.classList.toggle('has-unapproved-item-text',Boolean(parts?.unapproved));
  if (parts?.unapproved) tag.append(unapprovedItemStar());
  if (!parts) {
    selectionStatus.textContent=label;
    setTargetDetail(selectionDetails,'');
    return;
  }
  selectionStatus.replaceChildren(formattedItemText(parts.name));
  const lines=[...parts.lore,...parts.enchantments,...parts.details];
  selectionDetails.replaceChildren(formattedItemLines(lines));
  selectionDetails.hidden=!lines.length;
}

function updateHeldInstrument(now) {
  const mainHand=inventoryStackAt(inventory.selected)?.key;
  const held=/^creative:(345|347):\d+$/.test(mainHand??'') ? mainHand : inventory.offhand?.key;
  const clock=/^creative:347:\d+$/.test(held ?? '');
  const compass=/^creative:345:\d+$/.test(held ?? '');
  heldInstrument.hidden=!clock&&!compass || spectator || Boolean(modeUi.death);
  if (heldInstrument.hidden) return;
  let label;
  compassNeedle.hidden=!compass;
  if (clock) label=formatClock(view.dayTick(now));
  else {
    const [x,,z]=worldSpawn;
    const dx=x-position.x,dz=z-position.z;
    compassNeedle.style.transform=`rotate(${Math.atan2(dx,-dz)+heading.yaw}rad)`;
    label=`Спаун · ${Math.round(Math.hypot(dx,dz))} бл.`;
  }
  if (instrumentLabel.textContent!==label) instrumentLabel.textContent=label;
}

function addItemFlight(projectile) {
  itemFlights ??= createItemFlights(view.scene);
  itemFlights.add(projectile);
}

function itemAim() {
  const {yaw,pitch}=heading, horizontal=Math.cos(pitch);
  return [-Math.sin(yaw)*horizontal,Math.sin(pitch),-Math.cos(yaw)*horizontal];
}

async function useHeldItem(type,details={}) {
  const result=await post('held-use',{type,...details},AbortSignal.timeout(5000));
  if (!result.ok) {
    const error=result.body.error;
    if (type!=='cancel' && error!=='item_use_cooldown') notice(({arrows_required:'В инвентаре нет стрел',
      full_health:'Здоровье уже полное',cannot_till:'Здесь нельзя вспахать землю',
      held_item_changed:'Предмет в копыте изменился'})[error] ?? messages[error] ?? 'Не удалось использовать предмет');
    return false;
  }
  if (result.body.inventory) applyInventory(result.body.inventory);
  if (result.body.changes) changes(result.body.changes,result.body.worldRevision,result.body.frames);
  if (result.body.effects) effects(result.body);
  if (result.body.projectile) addItemFlight(result.body.projectile);
  return true;
}

function startBow() {
  if (bowDraw) return;
  if (!bowGauge) {
    bowGauge=document.createElement('progress');
    bowGauge.id='bow-draw';
    bowGauge.max=1000;
    bowGauge.setAttribute('aria-label','Натяжение лука');
    Object.assign(bowGauge.style,{position:'absolute',left:'50%',top:'calc(50% + 25px)',width:'90px',
      transform:'translateX(-50%)',accentColor:'#eabb63',pointerEvents:'none'});
    game.append(bowGauge);
  }
  bowGauge.hidden=false;
  bowGauge.value=0;
  const draw={at:performance.now(),slot:inventory.selected};
  bowDraw=draw;
  draw.ready=useHeldItem('bow-start').catch(()=>{notice('Связь с сервером прервалась');return false;});
  void draw.ready.then(ok=>{if (!ok && bowDraw===draw) finishBow(false);});
}

function finishBow(release) {
  const draw=bowDraw;
  if (!draw) return;
  bowDraw=undefined;
  bowGauge.hidden=true;
  const look=itemAim();
  const fired=release && draw.slot===inventory.selected && inventoryStackAt(draw.slot)?.key==='creative:261:0' && playing && !menuOpen();
  void draw.ready.then(ok=>ok&&useHeldItem(fired?'bow-release':'cancel',{look}))
    .catch(()=>{if (fired) notice('Связь с сервером прервалась');});
}

async function action(type, sneaking = false, tapTool = false) {
  if (modeUi.death || chiselWheel.active) return;
  if (type==='copy'&&!modeUi.creative) {notice('Копирование доступно в креативе'); return;}
  if (acting || resetting || spectator || !playing) return;
  updateCamera();
  updateSelection(true);
  if (watchActive) {
    if (type==='place' || type==='remove') await watchRequest(selection,{place:type==='place'});
    return;
  }
  const held=inventoryStackAt(inventory.selected);
  const heldBag=type==='place' && !chiseling && bagKind(held?.key);
  if (heldBag) {
    repeatPlacement=false;
    const crouched=bagSneaking(sneaking);
    if (heldBag==='canvas' || crouched) {
      if (heldBag==='seed' || !crouched) await openBag();
      return;
    }
    if (selection?.offset?.[1]!==1) return;
    type='bag_plant';
  }
  if (wieldWorldEdit() && (type==='remove' || type==='place' || type==='copy' && tapTool)) {
    repeatPlacement=false;
    await worldEdit.tool(type,selection);
    return;
  }
  if (type==='remove'&&hitPlayer&&!chiseling&&!menuOpen()) {
    acting=true;
    try {
      const result=await post('combat',{target:hitPlayer.id},AbortSignal.timeout(5000));
      if (result.ok&&result.body.hit) {
        hoofSwing=(hoofSwing+1)&0x7fffffff;
        localActionSwing=(localActionSwing+1)&0x7fffffff;
        presenceDirty=true;
      }
    } catch {notice('Связь с сервером прервана');}
    finally {acting=false;}
    return;
  }
  const seed=type==='place' && !chiseling && selection?.offset[1]===1 && seedPlant(held);
  if (seed && seedSoil(seed,selection.cell) && !frameTarget) {
    type='plant_seed';
    repeatPlacement=false;
  }
  const usingItem=modeUi.active && type==='place' && !chiseling;
  const heldTool=usingItem?classifyTool(held,heldCreativeItem).tool:undefined;
  const edible=usingItem&&consumableProfile(held);
  if (npcTarget && heldTool!=='bow' && !edible) {
    if (type==='remove' && !chiseling) {
      acting=true;
      try {
        const result=await npcCommand(npcTarget.id,'attack');
        if (result.ok) {
          hoofSwing=(hoofSwing+1)&0x7fffffff;
          localActionSwing=(localActionSwing+1)&0x7fffffff;
          presenceDirty=true;
        } else if (result.body.error!=='npc_attack_cooldown') {
          notice(messages[result.body.error]??'Не удалось атаковать NPC');
        }
      } catch {notice('Связь с сервером прервалась');}
      finally {acting=false;}
    }
    return;
  }
  const frame = frameTarget && !chiseling && ['place','remove','interact'].includes(type) &&
    (frameTarget.kind!=='painting' || type==='remove') ? frameTarget : null;
  const selectedBlock=heldTool==='bow' && (npcTarget||hitPlayer)?0:blockState(selection?.cell)[0];
  if (!frame && !chiseling && type==='place' && !bagSneaking(sneaking) &&
      [releaseBlock.hopper,releaseBlock.dropper,releaseBlock.trappedChest,releaseBlock.comparator,releaseBlock.poweredComparator]
        .includes(selectedBlock)) {
    repeatPlacement=false;
    return interact();
  }
  const useDoor=isWoodenDoor(selectedBlock) && !bagSneaking(sneaking);
  const fertilize=Boolean(selection) && held?.key==='creative:351:15';
  const flint=Boolean(selection) && /^creative:259:\d+$/.test(held?.key??'');
  if (!frame && !chiseling && !sneaking && type==='place' && (useDoor || fertilize || flint || blockedPlaceTargets.has(selectedBlock))) {
    repeatPlacement=false;
    if (selectedBlock===workbenchBlock) return openWorkbench();
    type='interact';
  }
  if (modeUi.active && type==='place' && !frame && !chiseling) {
    if (heldTool==='bow') {
      repeatPlacement=false;
      startBow();
      return;
    }
    if (heldTool==='hoe' || edible) {
      repeatPlacement=false;
      acting=true;
      try {
        if (heldTool==='hoe') {
          if (!selection) return;
          const {x,y,z,hit}=selection;
          if (await flushPosition({urgent:true})) await useHeldItem('hoe',{x,y,z,hit});
        } else await useHeldItem('consume',{key:held.key,look:itemAim()});
      } catch { notice('Связь с сервером прервалась'); }
      finally { acting=false; }
      return;
    }
  }
  if (type==='place' && !frame && !chiseling && bookType(inventoryStackAt(inventory.selected))) {
    itemDocuments.openBook(inventory.selected,{world:true});
    return;
  }
  const placingFrame = !frame && type === 'place' && (heldCreativeItem?.kind === 'item-frame' || heldCreativeItem?.key===paintingItemKey);
  const placingCart = !frame && type === 'place' && heldCreativeItem?.kind === 'minecart';
  const placingBoat = !frame && type === 'place' && heldCreativeItem?.kind === 'boat';
  const removingVehicle = type === 'remove' && !chiseling && seatTarget;
  const target = frame || removingVehicle || selection;
  if (!target) return;
  const selectedVersion = heldVersion;
  const cell = getKey(target.cell);
  const bucket = bucketCell(heldCreativeItem?.key);
  const neighbors = (dx,dy,dz) => world.cellAt(target.x+dx,target.y+dy,target.z+dz);
  let pendingPlacement;
  if (frame) {
    type = {place:'frame_item',remove:'frame_remove',interact:'frame_use'}[type];
  } else if (placingFrame) {
    type = 'place_frame';
  } else if (placingCart) {
    type = 'place_minecart';
  } else if (placingBoat) {
    type = 'place_boat';
  } else if (removingVehicle) {
    type = target.kind === 'boat' ? 'remove_boat' : 'remove_minecart';
  } else if (type === 'place' && heldCreativeItem?.key === bucketKeys.empty && fluidState(target.cell)) {
    type = 'scoop_liquid';
  } else if (type === 'remove' && target.cell?.fluid &&
      (target.liquid || target.cell.voxels || isMicroblockCell(target.cell))) {
    type = 'remove_liquid';
  } else if (type === 'copy' && target.liquid && target.cell?.fluid) {
    type = 'copy_liquid';
  } else if (type === 'place' && !chiseling && clipboard !== FAKE_WATER && liquidKind(clipboard) && canLogLiquid(target.cell,neighbors,world.models)) {
    type = 'place_liquid';
  } else if (type === 'remove' && target.part && !isMicroblockCell(target.cell) && !target.cell?.voxels) {
    type = 'remove';
  } else if (target.part && type === 'copy') {
    type = 'copy_part';
  } else if (type === 'copy' && target.cell?.voxels) {
    type = 'copy_voxel';
  } else if (chiseling && target.part && type === 'remove') {
    type = 'remove_part';
  } else if (chiseling && type !== 'interact') {
    if (target.voxel === undefined && !(type === 'place' && target.partSlot !== undefined)) {
      notice(messages.invalid_material);
      return;
    }
    if (type === 'place' && !chiselMaterial) { notice(`Сначала скопируйте материал · ${controlLabel('copy')}`); return; }
    type += '_voxel';
  } else {
    if (type === 'remove' && (target.part || target.cell?.voxels)) {
      type = target.part ? 'remove_part' : 'remove_voxel';
    }
    if (heldPart && type === 'place') type = 'place_part';
  }
  const request = {requestId: requestId(), type, x: target.x, y: target.y, z: target.z, hit: target.hit};
  request.eye = view.eyeOffset();
  if (placingCart || placingBoat || placingFrame) Object.assign(request,{creativeItem:heldCreativeItem.key,yaw:heading.yaw});
  if (frame) request.entity = frame.entity;
  if (type === 'frame_item') {
    if (heldCreativeItem) request.creativeItem = heldCreativeItem.key;
    else if (clipboard) request.cell = clipboard;
    else return;
  }
  if (removingVehicle) request.entity = target.entity;
  if (type === 'copy_part' || type === 'remove_part') request.partSlot = target.partSlot;
  if (type === 'copy_voxel' || type === 'remove_voxel') {
    request.voxel = target.voxel ?? chiselVoxelAtHit(target, target.hit, target.offset, target.cell.voxels, cell);
    if (request.voxel == null) { notice(messages.invalid_voxel); return; }
  }
  if (type === 'remove_voxel' || type === 'place_voxel') {
    if (chiseling && hasShapedChisel()) request.brush = selectedChiselBrush();
    else request.size = chiseling ? chiselSize : 1;
  }
  if (type === 'interact') {
    request.yaw = heading.yaw;
    if (sneaking) request.sneaking = true;
    if (blockState(target.cell)[0] === 23) {
      if (heldCreativeItem) request.heldItem = heldCreativeItem.key;
      else if (clipboard?.startsWith('legacy:')) request.heldCell = clipboard;
    }
  }
  if (type === 'place') {
    if (heldCreativeItem?.kind === 'flat-item' && heldCreativeItem.key !== signItemKey && !bucket) {
      notice('Наведите прицел на рамку'); return;
    }
    if (!clipboard) return;
    request.against = {x: target.x, y: target.y, z: target.z};
    Object.assign(request,blockPlacementCell(target,clipboard));
    request.cell = clipboard;
    request.yaw = heading.yaw;
    request.pitch = heading.pitch;
    if (fromCreative && !bucket) request.creative = true;
    if (heldCreativeItem && !bucket) request.creativeItem = heldCreativeItem.key;
    if (heldSofa) {
      updatePlacement(target);
      if (!placement || placement.blocked) { notice(messages.occupied); return; }
      request.turns = sofaTurns;
      pendingPlacement = placement;
    }
  }
  if (type === 'place_liquid') {
    request.cell = clipboard;
    if (fromCreative && !bucket) request.creative = true;
  }
  if (type === 'place_part') {
    updatePlacement(target);
    if (!placement || placement.blocked) { notice(messages[placement ? 'occupied' : 'incompatible_part']); return; }
    const {x, y, z, part, against, orientation, boxes} = placement;
    Object.assign(request, {x, y, z, part, against, orientation});
    if (heldCreativeItem) request.creativeItem = heldCreativeItem.key;
    pendingPlacement = {x, y, z, boxes};
  }
  if (type === 'place_voxel') {
    updatePlacement(target);
    if (!placement || placement.blocked) { notice(messages[placement?.unavailable ?? 'occupied']); return; }
    const {x,y,z,voxel,against,boxes} = placement;
    Object.assign(request, {x,y,z,voxel,against,material:chiselMaterial});
    if (placement.solid) pendingPlacement = {x,y,z,boxes};
  }
  request.expectedRevision = frame?.revision ?? world.revisionAt(request.x, request.y, request.z);
  const started = performance.now();
  const blockEdit = type==='bag_plant' || type==='plant_seed' || /^(?:place|remove)(?:_|$)/.test(type);
  if (blockEdit) localActionSwing=(localActionSwing+1)&0x7fffffff;
  acting = true;
  try {
    if (pendingPlacement) movement.pendingPlacement = pendingPlacement;
    if (!await flushPosition({urgent:blockEdit})) { notice(messages.movement_blocked); return; }
    if (pendingPlacement && overlapsPlacement(position,pendingPlacement,movement.body)) { notice(messages.occupied); return; }
    const result = await postAction(request);
    if (!result.ok) {
      if (result.body.current || result.body.frames) {
        changes(result.body.current ? [result.body.current] : [],result.body.worldRevision,result.body.frames);
      }
      notice(messages[result.body.error] || result.body.error || 'Действие отклонено');
      return;
    }
    if (blockEdit) {
      hoofSwing = (hoofSwing + 1) & 0x7fffffff;
      presenceDirty = true;
    }
    if (type === 'copy_voxel' && selectedVersion === heldVersion) {
      chiselMaterial = result.body.material;
      if (!chiseling) {
        const size = result.body.size === 2 ? 2 : 1;
        setChiselBrush(result.body.brush ?? {id:'cube-' + size,size});
        toggleChisel();
      }
      placementKey = '';
      notice('Кусок · ' + labelFor(chiselMaterial));
    }
    if ((type === 'copy' || type === 'copy_part' || type === 'copy_liquid') && selectedVersion === heldVersion) {
      const name = type === 'copy_part' ? partLabel(result.body.part) : labelFor(result.body.cell || cell);
      notice((result.body.copiedToBackpack ? 'Скопировано в рюкзак · ' : 'Скопировано · ') + name);
    }
    changes(result.body.changes, result.body.worldRevision, result.body.frames);
    applyInventory(result.body.inventory);
    effects(result.body);
    if (type === 'place' && request.creativeItem === signItemKey) showSignEditor(request,['','','','']);
    metrics.lastEdit = performance.now() - started;
  } catch (error) {
    notice('Связь с сервером прервалась');
    console.error(error);
  } finally {
    if (pendingPlacement) movement.pendingPlacement = null;
    acting = false;
  }
}

function tick(now) {
  if (touchMode || view.lowDevice) {
    const deadline=nextMobileFrame??now;
    if (now+1<deadline) {
      requestAnimationFrame(tick);
      return;
    }
    // Recover cadence after a late frame without scheduling another immediately.
    nextMobileFrame=Math.max(deadline+mobileFrameMs,now+mobileFrameMs/2);
  }
  const dt = Math.min(.05, (now - (lastFrame || now)) / 1000);
  ponyUi.paint(now);
  const hasPredictionRoom=movementSync.canPredict(now);
  if (autoMovement && (stick.x || stick.z)) setAutoMovement(null);
  const openMenu=menuOpen();
  if (chiselWheel.active && !canChooseChiselShape()) chiselWheel.cancel();
  const manualTravel=playing && !openMenu && !chiselWheel.active && !orbitHeading && !profileSwapPending;
  const automaticTravel=!profileSwapPending && automaticTravelEnabled(openMenu);
  const travelling=manualTravel || automaticTravel;
  // Multiplayer menus capture controls, but gravity and moving fluids still act on the player.
  const passivePhysics=!travelling && multiplayer && entered && !flying && !spectator && !seat && !seatPending &&
    !profileSwapPending && !modeUi.death && !switchingSoloWorld && teleportLoading.hidden;
  const simulatePhysics=travelling || passivePhysics;
  movement.waitingForTerrain=false;
  physicsTime=simulatePhysics && !resetting && hasPredictionRoom ? Math.min(physicsTime+dt,.064) : 0;
  const liveActionsReady=connection.canMove();
  let seatedSpeed = 0;
  if (emote && (automaticTravel || flying || seat || jump || forwardInput() || turnInput() || movement.stance!=='stand' ||
      emote.id==='wave'&&Date.now()-emote.started>2200)) {
    emote=null;
    presenceDirty=true;
  }
  lastFrame = now;
  world.stepMinecarts(now);
  const vehicle = seat?.entity && (seat.kind === 'boat' ? world.boats : world.minecarts).get(seat.entity)?.entity;
  if (vehicle && !resetting && connection.streamReady()) {
    const anchor = seat.kind === 'boat' ? boatSeat(vehicle) : minecartSeat(vehicle,seat.yaw);
    const turn = anchor.yaw - seat.yaw;
    heading.yaw += Math.atan2(Math.sin(turn), Math.cos(turn));
    Object.assign(position, {x:anchor.x, y:anchor.y, z:anchor.z});
    Object.assign(seat, anchor);
  }
  if (seat?.kind === 'ground' && manualTravel && liveActionsReady && (forwardInput() || turnInput())) {
    seatedMoveSince ??= now;
    if (!acting && !seatPending && !resetting) {
      if (now-seatedMoveSince >= 500) {
        seatedMoveSince = now;
        void toggleSeat(false);
      } else if (hasPredictionRoom) {
        const forward = forwardInput(), strafe = turnInput();
        const speed = CRAWL_SPEED / Math.max(1,Math.hypot(forward,strafe));
        const sin = Math.sin(heading.yaw), cos = Math.cos(heading.yaw);
        const startX=position.x, startZ=position.z;
        const body = {...movement.body,height:Math.min(movement.body.height,SEATED_HEIGHT)};
        while (physicsTime>=physicsStep && movementSync.canPredict(now)) {
          previousFramePosition={...position};
          physicsTime-=physicsStep;
          movement.slideSeated(position,(-sin*forward+cos*strafe)*speed,(-cos*forward-sin*strafe)*speed,physicsStep,body,recordPosition);
        }
        if (dt) seatedSpeed=Math.hypot(position.x-startX,position.z-startZ)/dt;
      }
    }
  } else seatedMoveSince = undefined;
  if (simulatePhysics && !seat && !seatPending && teleportLoading.hidden) {
    const startX = position.x, startZ = position.z;
    const fallSpeed = movement.fall;
    const forward = automaticTravel ? 1 : manualTravel ? forwardInput() : 0;
    const strafe = manualTravel && !automaticTravel ? turnInput() : 0;
    const rising = manualTravel && heldControl('jump');
    const descending = manualTravel && (heldControl('descend') || heldControl('crouch'));
    const vertical = flying ? Number(rising) - Number(descending) : 0;
    const sin = Math.sin(heading.yaw), cos = Math.cos(heading.yaw);
    if (!resetting && hasPredictionRoom) {
      if (!flying && travelling) {
        const previous = movement.stance;
        const crouching=touchCrouching || manualTravel && (heldControl('crouch') || now < crouchUntil);
        const stance = movement.wantsSwim(position,sprinting()) ? 'swim' :
          crawlRequested ? 'crawl' : crouching ? 'crouch' : 'stand';
        if (movement.setStance(position,stance) !== previous) recordPosition(position);
      }
      const inputSize=Math.max(1,Math.hypot(forward,strafe,vertical));
      while (physicsTime>=physicsStep && movementSync.canPredict(now)) {
        previousFramePosition={...position};
        physicsTime-=physicsStep;
        const speed = movementSpeed({flying,sprint:sprinting(),stance:movement.stance,y:position.y,
          ponyType:spectator ? undefined : movement.ponyType})*(spectator?1:movementEffect(potionEffects)) / inputSize;
        const dx = (-sin * forward + cos * strafe) * speed;
        const dz = (-cos * forward - sin * strafe) * speed;
        if (flying) movement.fly(position, dx, vertical * speed * FLIGHT_VERTICAL_MULTIPLIER, dz, physicsStep, recordPosition, spectator, automaticTravel);
        else movement.update(position, dx, dz, manualTravel && jump, physicsStep,
          {rise: manualTravel && jump || rising, descend: descending || travelling && movement.medium === 'ladder' && sprinting(),
            swimPitch: -Math.sin(heading.pitch)*forward, recordStep: recordPosition, automatic:automaticTravel,
            chargeHeld:rising, availableCharge:chargeAvailable});
        jump=false;
      }
    }
    horizontalSpeed = dt > 0 ? Math.hypot(position.x - startX, position.z - startZ) / dt : 0;
    if (!resetting && !flying && movement.grounded && !movement.medium) {
      if (fallSpeed < -Math.sqrt(2*WORLD_GRAVITY*3)) view.groundDust(position,movement.body,[0,0],-fallSpeed,now);
      else if (sprinting() && movement.stance === 'stand' && horizontalSpeed > 4 && now >= nextSprintDust) {
        nextSprintDust = now + 70;
        view.groundDust(position,movement.body,[(position.x-startX)/dt,(position.z-startZ)/dt],0,now);
      }
    }
  } else {
    if (!seat || seat.kind!=='ground' || !liveActionsReady || (!forwardInput() && !turnInput())) physicsTime=0;
    jump=false;
    horizontalSpeed = seatedSpeed;
  }
  if (!hasPredictionRoom || resetting || !simulatePhysics || seat?.entity) {
    previousFramePosition={...position};
    physicsTime=0;
    if (!hasPredictionRoom && movementSync.inspect().status!=='binding') jump=false;
  }
  const blend=Math.min(1,physicsTime/physicsStep);
  const previous=previousFramePosition??position;
  const fade=correctionOffset ? Math.max(0,1-(now-correctionOffset.started)/150) : 0;
  const ponyPosition = {
    x:previous.x+(position.x-previous.x)*blend,
    y:previous.y+(position.y-previous.y)*blend,
    z:previous.z+(position.z-previous.z)*blend,
  };
  // Pose follows continuous physics interpolation, without counting reconciliation as walking.
  const distance = lastPonyPosition && Math.hypot(ponyPosition.x-lastPonyPosition.x,ponyPosition.z-lastPonyPosition.z);
  const poseSpeed = seat ? seatedSpeed : dt > 0 && distance ? distance / dt : 0;
  ponySpeed += (poseSpeed-ponySpeed)*(1-Math.exp(-dt*24));
  lastPonyPosition = ponyPosition;
  framePosition={
    x:ponyPosition.x+(correctionOffset?.x??0)*fade,
    y:ponyPosition.y+(correctionOffset?.y??0)*fade,
    z:ponyPosition.z+(correctionOffset?.z??0)*fade,
  };
  if (!fade) correctionOffset=undefined;
  if (entered) {
    const hour = view.dayTick(now);
    if (now>=nextBardCheck) {
      audio.npcMusic(npcBards.values(),position,now);
      nextBardCheck=now+200;
    }
    audio.frame(world,position,{grounded:movement.grounded && !seat && !flying,
      altitudeOverview:view.overviewMode==='high',
      yaw:heading.yaw,body:movement.body,climbing:movement.medium === 'ladder',swimming:movement.medium === 'water',
      precipitation:view.precipitationKind,sheltered:view.rain?.listenerSheltered,weatherAudio:view.weatherAudio,
      biome:view.climate?.biomeAt(position.x,position.z),night:hour > 13000 && hour < 23000,
      windStrength:windAt(now,view.weather).strength});
  }
  if (!resetting && teleportLoading.hidden && !acting) {
    movementSync.pump();
    if (multiplayer && entered && !document.hidden && !connection.streamReady()) movementSync.verifyConnection();
  }
  if (!movementSync.busy() || presenceDirty) sendPresence(now);
  const intended=Boolean(automaticTravel || forwardInput() || turnInput() || heldControl('jump') || flying &&
    (heldControl('descend') || heldControl('crouch')));
  const waiting=simulatePhysics && !resetting && (intended || positionTrail.length) && !hasPredictionRoom;
  const needsTerrain=(travelling && intended || passivePhysics) && movement.waitingForTerrain;
  connection.movementWaiting(Boolean(waiting),needsTerrain && (now < unavailableSoloTerrainUntil ? 'solo-unavailable' : true));
  if (travelling && !seat && !flying && movement.stance === 'stand') {
    view.viewBob.step(horizontalSpeed * dt, dt, movement.grounded && !movement.medium, movement.fall);
  } else {
    view.viewBob.step(0, dt, true, 0);
  }
  view.updateVehicles();
  const bowTension=bowDraw?Math.max(0,Math.min(1,(now-bowDraw.at)/1000)):0;
  view.updateLocalAvatar(now,dt,framePosition,{...playerPose(),swing:localActionSwing,bowTension},ponySpeed,seat,spectator,modeUi.death,ponyPosition);
  updateCamera();
  view.players.frame(now, dt);
  if (bowDraw) {
    if (modeUi.death||!playing||menuOpen()||inventory.selected!==bowDraw.slot||inventoryStackAt(bowDraw.slot)?.key!=='creative:261:0') finishBow(false);
    else bowGauge.value=bowTension*1000;
  }
  itemFlights?.update(now);
  updateSelection();
  worldEdit.frame();
  updatePlacement(npcTarget||hitPlayer?null:selection);
  if (nextAttack !== Infinity) {
    if (!manualTravel || spectator || modeUi.death || resetting || !teleportLoading.hidden ||
        (!touchMode && document.pointerLockElement !== view.renderer.domElement) || wieldWorldEdit()) {
      nextAttack = Infinity;
    } else if (liveActionsReady && now >= nextAttack && !acting) {
      nextAttack = now + (npcTarget ? 325 : hitPlayer ? 450 : 175);
      void action('remove');
    }
  }
  if (repeatPlacement && liveActionsReady && now >= nextPlacement && !acting && !resetting && !menuOpen() && playing &&
      !spectator && !orbitHeading && (touchMode || document.pointerLockElement === view.renderer.domElement)) {
    nextPlacement = now + 150;
    if ((clipboard || heldPart || chiseling) && !frameTarget && !seatTarget && !npcTarget) void action('place');
  }
  const useHint = touchMode ? 'Ладонь' : controlLabel('interact');
  const attackHint = touchMode ? 'Меч' : controlLabel('attack');
  const placeHint = touchMode ? 'Тап' : controlLabel('place');
  const wandHeld=holdingNpcWand();
  view.npcs?.setRevealHiddenNames(wandHeld);
  const npcEdit=wandHeld && modeUi.admin;
  const targetNpcName=npcNameVisible(npcTarget?.entity,wandHeld) ? plainMinecraftText(npcTarget.entity.name) : '';
  const selected = hitPlayer ? hitPlayer.name : npcTarget ? targetNpcName :
    frameTarget ? `Рамка · ${placeHint} — вложить предмет · ${useHint} — повернуть` :
    seatTarget ? `${seatTarget.kind === 'boat' ? 'Лодка' : 'Вагонетка'} · ${useHint} — сесть` :
    selection?.voxelMaterial ? labelFor(selection.voxelMaterial) :
    selection?.part ? partLabel(selection.part) : labelFor(getKey(selection?.cell));
  const targetSeat = !npcTarget && !seat && !seatTarget && !frameTarget && seatFor(selection?.cell,world.models);
  const propId=blockState(selection?.cell)[0];
  const propHint=({[workbenchBlock]:'открыть верстак',[cakeBlock]:'съесть кусок',[flowerPot]:'посадить или вынуть растение',
    [glassJar]:'поместить или вынуть содержимое'})[propId];
  const interaction = npcTarget ? `${useHint} — ${npcEdit?'настроить NPC':'разговор'}` : targetSeat ? `${useHint} — ${targetSeat.bed?'лечь':'сесть'}` :
    !frameTarget && propHint ? `${placeHint} — ${propHint}` :
    !seat && !seatTarget && !frameTarget && selection && signFor(selection.cell) ? `${useHint} — редактировать` : '';
  const fluidHint = npcTarget?'':selection?.cell?.fluid === 'water' ? `${attackHint} — убрать воду` :
    selection?.cell?.fluid === 'lava' ? `${attackHint} — убрать лаву` : '';
  const editing=!watchActive && wieldWorldEdit();
  const framedItem=!hitPlayer && !npcTarget && framedItemStack(frameTarget?.item);
  const showTarget=view.showsTargetOverlay && !editing && !chiselWheel.active;
  const aimedItem=showTarget && !watchActive && (dropTarget?.item || framedItem);
  const entry=aimedItem && entryForInventoryStack(aimedItem);
  const status = editing ? worldEdit.hint(touchMode,{
    attack:attackHint,place:placeHint,copy:keyBindingLabel(keyBindingCodes(keyBindings,'copy')[0]),
  }) : !showTarget ? '' : watchActive ? labelFor(getKey(selection?.cell)) :
    frameTarget?.kind==='painting' ? `Картина · ${attackHint} — снять` :
    entry ? entry.name : [selected,interaction,fluidHint].filter(Boolean).join('  /  ');
  const sourceId=entry ? formatMinecraftId(minecraftItemCode(aimedItem,entry)) :
    !showTarget || !watchActive && (hitPlayer || npcTarget || frameTarget || seatTarget?.entity) ? '' :
      formatMinecraftId(minecraftTargetCode(selection));
  setTargetItemText(status,aimedItem,entry);
  setTargetDetail(selectionAction,entry && framedItem && !dropTarget ? `${useHint} — повернуть` : '');
  setTargetDetail(selectionId,sourceId);
  const coordinates = `X ${position.x.toFixed(2)}  Y ${position.y.toFixed(2)}  Z ${position.z.toFixed(2)}`;
  if (coordinateStatus.textContent !== coordinates) coordinateStatus.textContent = coordinates;
  if (now >= nextClockUpdate) {
    social.updateClock(view.dayTick(now),view.worldTime);
    nextClockUpdate = now + 200;
  }
  updateHeldInstrument(now);
  worldActivity?.update(now,id=>id===profile.confirmed?.id ? framePosition : view.players.entries.get(id)?.object.position);
  nearbyStream?.update();
  const eye=view.sightOrigin(position,movement.body.eye);
  touchControls?.update({flying,spectator,stance:movement.stance,crawlRequested,touchCrouching,seated:seat?.kind==='ground',
    orbit:Boolean(orbitHeading),chisel:chiseling,actionLabel:!chiseling && bagKind(inventoryStackAt(inventory.selected)?.key)?'Открыть сумку':
      seat?'Встать':npcTarget?(npcEdit?'Настроить NPC':'Диалог'):
      containerSpec(selection?.cell)?'Открыть':targetSeat?(targetSeat.bed?'Лечь':'Сесть'):undefined});
  view.render(now,npcTarget||hitPlayer||chiselWheel.active?null:selection,playing && !openMenu || automaticTravel,
    chiselWheel.active?null:placement,document.hasFocus(),{x:eye[0],y:eye[1],z:eye[2]});
  connection.frames(view.renderedFrames,now);
  if (diagnostics.active(now)) {
    const reason=!playing&&!automaticTravel?'paused':openMenu&&!automaticTravel?'menu':resetting || !teleportLoading.hidden?'teleport':
      orbitHeading&&!automaticTravel?'camera':seat || seatPending?'seated':!hasPredictionRoom?'queue_full':movement.waitingForTerrain?'terrain':undefined;
    diagnostics.frame(now,intended,reason,positionTrail.length,position);
  }
  requestAnimationFrame(tick);
}

function holdAttack(held) {
  if (!held) {
    nextAttack=Infinity;
    return;
  }
  if (spectator || orbitHeading || resetting || modeUi.death || !teleportLoading.hidden) return;
  if (!watchActive && !wieldWorldEdit()) nextAttack=performance.now()+300;
  void action('remove');
}

function bindCacheStatus() {
  if (!worldCheckpoint) return;
  const output=element('game-cache-usage');
  const preload=element('game-cache-preload');
  const numbers=new Intl.NumberFormat('ru',{maximumFractionDigits:1});
  const size=bytes=>numbers.format(bytes/1024/1024);
  const messages={
    limited:'часть слоёв превышает лимит игры',
    unavailable:'предзагрузка рельефа недоступна',
    quota:'браузер ограничил хранилище',
    storage:'не удалось записать кеш',
    retry:'ожидание повторной загрузки рельефа',
  };
  output.hidden=false;
  let pending=false;
  async function update() {
    if (pending || !game.classList.contains('paused')) return;
    pending=true;
    try {
      const [terrain,edits]=await Promise.all([terrainCacheUsage(),worldCheckpointUsage()]);
      const job=terrainPreload?.status();
      preload.hidden=!touchMode || !job || job.blocked || job.phase==='ready' || job.phase==='limited';
      preload.disabled=['starting','loading','retry'].includes(job?.phase);
      const lowDevice=view.lowDevice;
      const actionLabel=lowDevice?'Загрузить панораму':'Загрузить дальний рельеф';
      if (preload.textContent!==actionLabel) preload.textContent=actionLabel;
      const detail=job?.phase==='loading' ? `загрузка ${lowDevice?'панорамы':'рельефа'} ${job.loaded}/${job.total}` :
        job?.phase==='ready' ? (lowDevice?'панорама сохранена':'дальний рельеф сохранён') : messages[job?.phase];
      const incomplete=job?.phase==='limited' && job.unavailable?.length
        ? 'часть слоёв недоступна' : undefined;
      const usage=terrain&&edits ?
        `${size(terrain.bytes+edits.bytes)} из ${size(terrain.maxBytes+edits.maxBytes)} МиБ` : undefined;
      const summary=['Кэш игры',usage,detail??(!usage?'недоступен':undefined),incomplete].filter(Boolean).join(' · ');
      if (summary!==output.textContent) output.textContent=summary;
    } finally {
      pending=false;
    }
  }
  preload.addEventListener('click',()=>{
    preload.disabled=true;
    terrainPreload?.request();
    void update();
  });
  new MutationObserver(()=>void update()).observe(game,{attributes:true,attributeFilter:['class']});
  setInterval(()=>void update(),2500);
}

function bindControls() {
  const canvas = view.renderer.domElement;
  heldItemEdit.addEventListener('click',async ()=>{
    await inventoryRequest;
    await loadCreative().catch(()=>{});
    if (heldItemEdit.disabled || menuOpen()) return;
    itemDocuments.openItem(inventory.selected);
  });
  const recordTrustedActivity=event=>{if (event.isTrusted) notePlayerActivity();};
  for (const type of ['pointerdown','pointermove','keydown','wheel','input']) {
    document.addEventListener(type,recordTrustedActivity,{capture:true,passive:true});
  }
  document.addEventListener('visibilitychange',()=>updatePresenceVisibility());
  window.addEventListener('pagehide',()=>updatePresenceVisibility(true));
  window.addEventListener('pageshow',()=>{if (!document.hidden) updatePresenceVisibility(false);});
  window.addEventListener('focus',()=>{if (!document.hidden) notePlayerActivity();});
  const pickUpNearbyItem = () => {
    if (world.droppedItems.size) void inventoryAction('pickup_item',{eye:view.eyeOffset()});
  };
  const controls=element('keys');
  controls.addEventListener('toggle',()=>{
    if (controls.open && !controls.closest('#pause-commands')) controls.querySelector('summary').scrollIntoView({block:'start'});
  });
  const altitudeMap=createAltitudeMap({
    game,openButton:element('altitude-map'),backButton:element('altitude-map-back'),
    manifest:world.manifest,palette:view.terrainTextures?.average?.image,
    persistentTerrain:Boolean(worldCheckpoint),altitudeBuild,
    localMarker:()=>({x:position.x,z:position.z,name:profile.confirmed.nickname}),
    remoteMarkers:()=>view.players.mapMarkers(),
    pause:()=>{if (playing) setPlaying(false);},
  });
  button.addEventListener('click', () => {
    if (modeUi.death) return;
    let pending;
    try {
      pending = profile.changes();
    } catch (error) {
      pauseMenu.focusProfile();
      notice(error.message);
      return;
    }
    if (Object.keys(pending).length) {
      if (button.disabled) return;
      button.disabled = true;
      profile.setSaving(true);
      profileSwapPending=pending.skin!==undefined;
      const save=async()=>{
        if (profileSwapPending && !await flushPosition()) throw new Error(messages.movement_blocked);
        return post('profile',pending,AbortSignal.timeout(5000));
      };
      save().then(({ok, body}) => {
        if (!ok) {
          throw new Error(messages[body.error] || 'Не удалось сохранить профиль');
        }
        const {skin,size,ponyType,raceOverride,sizeOverride,raceRevision=0}=profile.confirmed;
        const staleRace=(body.raceRevision??0)<raceRevision;
        const next=staleRace ? {...body,skin,size,ponyType,raceOverride,sizeOverride,raceRevision} : body;
        const changedTraits=movement.size!==next.size || movement.ponyType!==next.ponyType;
        profile.saved(next, pending);
        if (!staleRace && body.gameMode) modeUi.update(body.gameMode);
        applyPonyTraits(staleRace ? {} : body);
        if (!staleRace && body.position) setSeat(body.seat,body.position,body.stance);
        else if (changedTraits) movementSync.reset(position,movement.stance);
        if (!staleRace && !spectator && !seat && typeof body.flight==='boolean' && body.flight!==flying) setFlight(body.flight);
        social.profileUpdated(profile.confirmed);
        if (playing && !entered) enterWorld();
        else if (playing) presenceDirty = true;
      }).catch(error => {
        if (touchMode) setPlaying(false);
        else if (document.pointerLockElement === canvas) document.exitPointerLock();
        notice(error.message);
      }).finally(() => {
        profileSwapPending=false;
        button.disabled = false;
        profile.setSaving(false);
      });
    }
    social.close(false);
    audio.enable();
    if (touchMode) setPlaying(true);
    else {
      try {
        Promise.resolve(canvas.requestPointerLock()).catch(error => notice(error.message));
      } catch (error) { notice(error.message); }
    }
  });
  document.addEventListener('pointerlockchange', () => {
    resuming = false;
    if (modeUi.death && !reviving && document.pointerLockElement === canvas) document.exitPointerLock();
    if (document.pointerLockElement !== canvas) {
      nextAttack = Infinity;
      if (!touchMode) chiselWheel.cancel();
    }
    if (!document.pointerLockElement) pointerReleasedAt = performance.now();
    if (!touchMode && !menuOpen() && !modeUi.death) setPlaying(document.pointerLockElement === canvas);
  });
  document.addEventListener('pointerlockerror', () => {
    resuming = false;
    if (!playing) {
      element('resume-help').hidden = false;
      element('resume-help').textContent = 'Нажмите Enter или «Продолжить», чтобы вернуть управление мышью';
    }
  });
  document.addEventListener('mousemove', event => {
    if (chiselWheel.active) {
      chiselWheel.move(event.movementX,event.movementY);
      return;
    }
    if (!touchMode && playing && !menuOpen() && (document.pointerLockElement === canvas || event.target === canvas)) {
      look(event.movementX, event.movementY);
    }
  });
  function actionForInput(event,input) {
    return (touchKeyEvents.has(event) ? defaultInputs : controlInputs).get(input);
  }

  function controlDown(event,input,pointer=false) {
    if (event.defaultPrevented || event.isComposing) return;
    const control=actionForInput(event,input);
    const inputId=touchKeyEvents.has(event) ? 'touch:'+input : input;
    const shift=event.shiftKey && !input?.startsWith('Shift');
    const ctrl=event.ctrlKey && !input?.startsWith('Control');
    const alt=event.altKey && !input?.startsWith('Alt');
    if (chiselWheel.active) {
      event.preventDefault();
      if (event.code==='Escape') chiselWheel.cancel();
      else if (!pointer) chiselWheel.keydown(event);
      return;
    }
    const formControl=event.target?.isContentEditable || event.target?.closest?.('input, textarea, select');
    if (event.code==='Enter' && entered && event.target?.closest?.('#entry :is(button,input,select,summary)')) return;
    if (entered && !modeUi.death && !formControl && !ctrl && !alt && !event.metaKey) {
      const movementHotkeys=teleportLoading.hidden && (playing && !menuOpen() || social.isChatOpen());
      if (control==='autoMove' && (autoMovement || movementHotkeys && !seat && !resetting)) {
        event.preventDefault();
        if (!event.repeat) setAutoMovement(autoMovement ? null : (shift || sprinting() ? 'sprint' : 'walk'));
        return;
      }
      if (movementHotkeys && !event.repeat && movementControls.has(control)) setAutoMovement(null);
    }
    if ((!teleportLoading.hidden && event.target!==element('teleport-reload')) || modeUi.death) return;
    if (signEditor.open || audioSettings?.open || itemDocuments.isOpen() || storage.isOpen() || npcUi.isOpen() ||
        modeUi.isOpen() || adminUi.isOpen() || soloDownloadUi.isOpen()) return;
    if ((control==='perspective' || control==='orbit') && playing && !menuOpen()) {
      event.preventDefault();
      if (!spectator && !event.repeat) {
        if (control==='orbit') toggleOrbit();
        else {
          if (orbitHeading) toggleOrbit();
          view.cyclePerspective();
          updateCameraHint();
        }
      }
      return;
    }
    if (!pointer && (creative.keydown(event,control) || creative.isOpen())) return;
    if (social.keydown(event,playing,control)) return;
    if (event.code==='Enter' && entered && !playing && !menuOpen() && !formControl) {
      event.preventDefault();
      if (!event.repeat) button.click();
      return;
    }
    if (event.code==='Escape' && entered) {
      event.preventDefault();
      if (!event.repeat) {
        if (playing) {
          pause();
          setPlaying(false);
        } else if (performance.now()-pointerReleasedAt>150) resumeOnEscape=true;
      }
      return;
    }
    if (!playing || formControl || !control) return;
    if (control==='spectator' && modeUi.admin && !menuOpen()) {
      event.preventDefault();
      if (!event.repeat) toggleSpectator();
      return;
    }
    if (orbitHeading) return;
    const slot=slotForControl(control);
    if (!spectator && slot>=0) {
      event.preventDefault();
      if (!event.repeat) creative.selectSlot(slot);
      return;
    }
    if (control==='catalog' && (!spectator || modeUi.admin)) {
      event.preventDefault();
      if (!event.repeat) {
        if (creativeToggle.disabled) creative.openInventory();
        else creative.open();
      }
      return;
    }
    if (control==='inventory') {
      event.preventDefault();
      if (!event.repeat && (!spectator || modeUi.admin)) creative.openInventory();
      return;
    }
    if (pointer || !ctrl && !alt && !event.metaKey || control==='drop') event.preventDefault();
    keys.set(inputId,control);
    if (event.repeat) return;
    if (control==='jump') pressJump();
    if (spectator) return;
    if (control==='attack') return holdAttack(true);
    if (control==='place') {
      repeatPlacement=!watchActive;
      nextPlacement=performance.now()+350;
      void action('place',shift && Boolean(bagKind(inventoryStackAt(inventory.selected)?.key)));
      return;
    }
    if (control==='flight' && !resetting && !seat) {
      if (!canFly()) {notice('В игровом режиме для полёта нужны крылья'); return;}
      const previous=flying;
      setFlight(!previous);
      if (flying!==previous) rememberFlight(flying);
    }
    if (control==='teleportAbility') void magicTeleport();
    if (control==='crawl' && !resetting && !acting && !flying && !seat) {
      if (crawlRequested) crawlRequested=false;
      else if (movement.setStance(position,'crawl')==='crawl') {
        crawlRequested=true;
        touchCrouching=false;
        recordPosition(position);
      }
    }
    if (control==='chisel' && !resetting && !acting && !ctrl && !alt && !event.metaKey) {
      if (!shift) toggleChisel();
      else if (modeUi.creative) openChiselWheel();
      else toggleChiselSize();
      return;
    }
    if (control==='swapHands' && !ctrl && !alt && !event.metaKey && hasOffhand()) void swapHands();
    if ((control==='wave' || control==='dance') && !flying && !seat && movement.grounded && movement.stance==='stand') {
      emote=emote?.id===control ? null : {id:control,started:Date.now()};
      presenceDirty=true;
    }
    if (control==='drop' && inventory.slots[inventory.selected]) {
      void inventoryAction('drop_item',{yaw:heading.yaw,all:ctrl,eye:view.eyeOffset()});
    }
    if (control==='crouch' && !flying && !seat && !resetting) {
      crouchUntil=performance.now()+180;
      pickUpNearbyItem();
    }
    if (control==='sit' && !flying && !acting && !resetting && (!seat || seat.kind==='ground')) {
      void toggleSeat(seat?.kind!=='ground');
    }
    if (control==='copy') void action('copy',false,pointer || Object.hasOwn(keyBindings,'copy'));
    if (control==='rotate') cyclePlacement();
    if (control==='interact') interact(shift);
  }

  function controlUp(event,input) {
    const inputId=touchKeyEvents.has(event) ? 'touch:'+input : input;
    const pressed=keys.get(inputId);
    keys.delete(inputId);
    if (chiselWheel.active && (pressed==='chisel' || input==='ShiftLeft' || input==='ShiftRight')) {
      chiselWheel.release();
      return;
    }
    if (pressed==='jump' && !heldControl('jump')) movement?.releaseJumpCharge();
    if (pressed==='attack' && !heldControl('attack')) holdAttack(false);
    if (pressed==='place' && !heldControl('place')) {
      repeatPlacement=false;
      finishBow(true);
    }
    social.keyup(event,pressed ?? actionForInput(event,input));
    if (event.code==='Escape' && resumeOnEscape) {
      resumeOnEscape=false;
      resume();
    }
  }

  document.addEventListener('keydown',event=>controlDown(event,event.code));
  document.addEventListener('keyup',event=>controlUp(event,event.code));
  document.addEventListener('mouseup',event=>controlUp(event,'Mouse'+event.button),{capture:true});
  window.addEventListener('blur', () => {
    chiselWheel.cancel();
    finishBow(false);
    nextAttack = Infinity;
    repeatPlacement = resumeOnEscape = resuming = false;
    movement?.releaseJumpCharge();
    keys.clear();
    touchControls?.clear();
    social.blur();
  });
  canvas.addEventListener('mousedown', event => {
    if (touchMode || menuOpen() || modeUi.death || chiselWheel.active) return;
    if (!playing) {
      if (entered && event.button === 0) button.click();
      return;
    }
    if (document.pointerLockElement !== canvas) { resume(); return; }
    if (orbitHeading) return;
    controlDown(event,'Mouse'+event.button,true);
  });
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  document.addEventListener('wheel',event=>{
    if (!chiselWheel.active) return;
    event.preventDefault();
    event.stopPropagation();
    chiselWheel.scroll(event.deltaY,event.deltaMode);
  },{capture:true,passive:false});
  canvas.addEventListener('wheel',event=>{
    if (!playing || menuOpen() || spectator || orbitHeading || !event.deltaY) return;
    event.preventDefault();
    creative.scrollHotbar(Math.sign(event.deltaY));
  },{passive:false});
  element('teleport-reload').addEventListener('click', () => location.reload());
  element('touch-magic').addEventListener('click',()=>void magicTeleport());
  element('sign-form').addEventListener('submit', saveSign);
  element('sign-cancel').addEventListener('click', closeSign);
  element('touch-swap-hands').addEventListener('click',()=>void swapHands());
  signEditor.addEventListener('cancel', event => { event.preventDefault(); closeSign(); });

  bindTouchLook(canvas,{
    enabled:()=>Boolean((touchMode||modeUi.death) && playing && !menuOpen() && !chiselWheel.active),
    look:(dx,dy)=>look(dx,dy,.006),
    tap:touchMode?tapWorld:undefined,
  });
  if (touchMode) touchControls=bindTouchControls({element,stick,
    enabled:()=>playing&&!menuOpen()&&teleportLoading.hidden&&!modeUi.death&&!chiselWheel.active,
    shapeWheel:{enabled:canChooseChiselShape,open:openChiselWheel},
    sendKey:(code,pressed,modifiers)=>{
      const event=new KeyboardEvent(pressed?'keydown':'keyup',{code,cancelable:true,...modifiers});
      touchKeyEvents.add(event);
      document.dispatchEvent(event);
    },
    crouch() {
      if (flying || seat || spectator || resetting || orbitHeading) return;
      touchCrouching=!touchCrouching;
      if (touchCrouching) crawlRequested=false;
      pickUpNearbyItem();
    },
    use(sneaking) {
      if (watchActive) return interact(sneaking);
      const kind=!chiseling && bagKind(inventoryStackAt(inventory.selected)?.key);
      if (kind) {
        if (kind==='seed' || !bagSneaking(sneaking)) void openBag();
        return;
      }
      updateSelection();
      interact(sneaking);
    },
    block(type) { if (type==='rotate') cyclePlacement(); else void action(type,false,true); },
    attack:holdAttack,
    repeat(held,released) {
      if (!held) finishBow(released);
      repeatPlacement=held&&!spectator&&!watchActive;
      if (held) nextPlacement=performance.now()+350;
    },
    pause() { pause(); setPlaying(false); },
  });
  element('detail-distance').addEventListener('change', event => {
    const distance = Number(event.target.value);
    view.setDetailedLodDistance(distance).then(() => {
      localStorage.setItem(detailPreference,String(distance));
    }).catch(error => notice(error.message));
  });
  const night = element('night-vision');
  const lowDevice = element('low-device');
  const detail = element('detail-distance');
  const paintLowDevice = ()=>{
    lowDevice.setAttribute('aria-pressed',String(view.lowDevice));
    detail.disabled=view.farTerrain?.lod.maxDistance!==32 || view.lowDevice;
  };
  paintLowDevice();
  bindCacheStatus();
  lowDevice.addEventListener('click',async()=>{
    lowDevice.disabled=true;
    try {
      const enabled=!view.lowDevice;
      localStorage.setItem(lowDevicePreference,enabled?'1':'0');
      if (worldCheckpoint) {
        terrainCacheConfiguration='configuring';
        terrainPreload?.setMode(enabled,terrainCacheConfiguration);
      }
      const budget=worldCheckpoint ? configureTerrainCache({mobile:touchMode,lowDevice:enabled})
        .then(configuration=>{
          terrainCacheConfiguration=configuration;
          terrainPreload?.setMode(enabled,configuration);
        }) : undefined;
      await Promise.all([view.setLowDevice(enabled),budget]);
      nearbyStream?.update();
    } catch (error) {notice(error.message);}
    finally {paintLowDevice(); lowDevice.disabled=false;}
  });
  night.addEventListener('click',toggleNightVision);
  element('inventory-night-vision').addEventListener('click',toggleNightVision);
  element('inventory-mode-toggle').addEventListener('click',()=>modeUi.changeSelf(modeUi.creative&&!spectator?'game':'creative'));
  element('inventory-spectator-toggle').addEventListener('click',toggleSpectator);
  element('inventory-clear').addEventListener('click',clearInventory);
  const weather = element('weather');
  weather.addEventListener('change',async()=>{
    weather.disabled = true;
    try {
      const {ok,body} = await post('weather',{mode:weather.value});
      if (ok) updateWeather(body);
      else notice(messages[body.error] || 'Не удалось изменить погоду');
    } catch (error) {
      console.error(error);
      notice('Не удалось изменить погоду');
    } finally {
      weather.value = view.weather;
      weather.disabled = !worldAdmin;
    }
  });
  const masterAudio=element('audio-master'), muteAudio=element('audio-mute-toggle');
  const soundLevel=element('audio-volume'), musicLevel=element('music-volume');
  const settingsKey='honeymoon-audio-settings';
  const settings={...audioDefaults,soundVolume:.13,musicVolume:.16};
  try { Object.assign(settings,JSON.parse(localStorage.getItem(settingsKey)) ?? {}); } catch {}
  if (typeof settings.muted!=='boolean') {
    settings.muted=localStorage.getItem('honeymoon-muted')==='1';
    const legacyMusic=localStorage.getItem('honeymoon-music');
    if (legacyMusic==='0') settings.musicVolume=0;
    else if (legacyMusic==='1') settings.musicVolume=settings.musicVolume||.16;
  }
  audio.setEnvironment(settings);
  audio.setVolume(settings.soundVolume);
  audio.setMusicVolume(settings.musicVolume);
  soundLevel.value=String(Math.round(settings.soundVolume*100));
  musicLevel.value=String(Math.round(settings.musicVolume*100));
  const environmentProfileSelect=element('audio-profile');
  environmentProfileSelect.value=settings.profile;
  const persist=()=>localStorage.setItem(settingsKey,JSON.stringify(settings));
  element('audio-settings-toggle').addEventListener('click',()=>audioSettings.showModal());
  element('audio-settings-close').addEventListener('click',()=>audioSettings.close());
  element('altitude-music-choose').addEventListener('click',()=>element('altitude-music-file').click());
  bindAltitudeMusic({input:element('altitude-music-file'),clear:element('altitude-music-clear'),
    status:element('altitude-music-status'),setSource:source=>audio.setAltitudeMusic(source)});
  environmentProfileSelect.addEventListener('change',()=>{
    settings.profile=environmentProfileSelect.value;
    audio.setEnvironment(settings);
    persist();
  });
  for (const group of ['nature','animals','other']) for (const type of ['Volume','Frequency']) {
    const range=element(group+'-'+type.toLowerCase());
    const key=group+type;
    range.value=String(Math.round(settings[key]*100));
    range.addEventListener('input',()=>{settings[key]=Number(range.value)/100; audio.setEnvironment(settings); persist();});
  }
  const updateMasterAudio=()=>{
    masterAudio.textContent=settings.muted ? 'Весь звук: выкл.' : 'Весь звук: вкл.';
    masterAudio.setAttribute('aria-pressed', String(!settings.muted));
    muteAudio.setAttribute('aria-pressed',String(settings.muted));
    muteAudio.title=settings.muted ? 'Включить весь звук' : 'Выключить весь звук';
    audio.setMuted(settings.muted);
  };
  updateMasterAudio();
  const toggleMasterAudio=()=>{
    settings.muted=!settings.muted;
    updateMasterAudio();
    persist();
  };
  for (const control of [masterAudio,muteAudio]) control.addEventListener('click',toggleMasterAudio);
  soundLevel.addEventListener('input',()=>{
    settings.soundVolume=Number(soundLevel.value)/100;
    audio.setVolume(settings.soundVolume);
    persist();
  });
  musicLevel.addEventListener('input',()=>{
    settings.musicVolume=Number(musicLevel.value)/100;
    audio.setMusicVolume(settings.musicVolume);
    persist();
  });
  element('reset').addEventListener('click', async () => {
    if (resetting || acting) return;
    resetting = true;
    try {
      await movementSync.inFlight();
      const {ok, body} = await post('respawn', {});
      if (ok) {
        await arriveAt(body.position,body.stance);
        stopFlight();
        presenceDirty = true;
      }
      else notice(messages[body.error] || body.error);
    } catch {
      notice('Связь с сервером прервалась');
    } finally {
      resetting = false;
    }
  });
  return altitudeMap;
}

function distanceToChunk([x, z]) {
  return Math.max(Math.abs(x - Math.floor(position.x / 16)), Math.abs(z - Math.floor(position.z / 16)));
}

async function addChunk([x, z], visualOnly = false, isNeeded, signal, highOnly=false, urgent=false) {
  const version = world.manifest.chunkCacheVersion;
  const directory = version ? `/generated/world/chunks/${version}` : '/generated/world/chunks';
  metrics.lastChunk=[x,z,highOnly];
  const url=`${directory}/${x}.${z}.json${highOnly ? '?height=upper' : ''}`;
  const chunk = highOnly && world.manifest.upperChunksEmpty
    ? {x,z,sections:[],palette:['air'],objects:[],entities:[],highOnly:true}
    : await readTerrain(url,{signal,priority:urgent?'high':'low'},Boolean(worldCheckpoint),async response=>{
      const data=await readJson(url,response);
      if (data?.x!==x || data.z!==z || !Array.isArray(data.sections)) throw new Error('Invalid terrain chunk');
      return data;
    },{isStale:data=>!data.frameItemText && data.entities?.some(entity=>entity.type==='ItemFrame' && entity.data?.Item)});
  if (isNeeded && !isNeeded()) return;
  if (highOnly && world.chunks.has(chunkKey(x,z))) return;
  view.addChunk(world.addChunk(chunk, visualOnly));
  if (visualOnly) metrics.visualChunksLoaded++;
  else metrics.chunksLoaded++;
}

async function streamChunks(chunks, scenery) {
  const remaining = [...chunks.map(chunk => ({chunk, visualOnly:false})),
    ...scenery.map(chunk => ({chunk, visualOnly:true}))];
  const priority = ({chunk, visualOnly}) => distanceToChunk(chunk) + (visualOnly ? 4 : 0);
  while (remaining.length) {
    const paused=terrainNetwork.backgroundPaused();
    let best=-1;
    for (let i=0;i<remaining.length;i++) {
      if (paused && distanceToChunk(remaining[i].chunk)>2) continue;
      if (best===-1 || priority(remaining[i])<priority(remaining[best])) best=i;
    }
    if (best===-1) {
      await new Promise(resolve=>setTimeout(resolve,80));
      continue;
    }
    const next=remaining[best];
    await view.waitForStreamSlot(!next.visualOnly && distanceToChunk(next.chunk) <= 2);
    if (terrainNetwork.backgroundPaused() && distanceToChunk(next.chunk)>2) continue;
    try {
      await addChunk(next.chunk, next.visualOnly);
      remaining.splice(best, 1);
    } catch (error) {
      console.error(error);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
}

function streamNearby(scenery) {
  const visual = new Set(scenery.map(([x, z]) => chunkKey(x, z)));
  const inFullWorld=detailCoverage(world.manifest.fullChunks);
  const inFlight = new Map();
  const retryAt = new Map();
  let area, planned = [], lastBackgroundRequest = -Infinity;
  const ready=key=>{
    const chunk=world.chunks.get(key);
    return chunk && (!chunk.highOnly || area.highOnly);
  };

  function status() {
    const missing = planned.filter(({key}) => !ready(key)).length;
    return {...area, loading:inFlight.size, missing, ready:!missing && view.streamSettled()};
  }

  function updateArea() {
    const x = Math.floor(position.x / 16), z = Math.floor(position.z / 16);
    view.updateAltitude(position,performance.now());
    const landingLead = .6;
    const landingAhead = !flying && movement.fall < 0 &&
      position.y + movement.fall * landingLead - .5 * WORLD_GRAVITY * landingLead ** 2 <= HIGH_FLIGHT_Y;
    const highOnly=Boolean(view.altitudeOverview?.supported && !landingAhead && position.y >= (area?.highOnly ? 291 : 308));
    const radius = highOnly ? (view.lowDevice?3:5) : view.detailedDistance + 1;
    if (area?.x === x && area.z === z && area.radius === radius && area.highOnly===highOnly) return;
    const forwardX = area ? Math.sign(x - area.x) : 0;
    const forwardZ = area ? Math.sign(z - area.z) : 0;
    area = {x, z, radius, highOnly};
    view.streamAround(x, z, radius);
    for (const {coordinate, controller, highOnly:requestedHigh} of inFlight.values()) {
      if (!needed(coordinate) || requestedHigh && !highOnly) controller.abort();
    }
    const expired = [...world.chunks.values()].filter(chunk => distanceToChunk([chunk.x, chunk.z]) > radius + 1);
    world.removeChunks(expired);
    view.removeChunks(expired);
    planned = [];
    for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
      const coordinate = [x + dx, z + dz];
      const key = chunkKey(...coordinate);
      const visualOnly = !world.isPlayableChunk(...coordinate);
      if (visualOnly && !visual.has(key) && !inFullWorld(...coordinate) || ready(key)) continue;
      planned.push({coordinate, key, visualOnly, distance:Math.max(Math.abs(dx), Math.abs(dz)),
        order:dx * dx + dz * dz - (dx * forwardX + dz * forwardZ)*2});
    }
    planned.sort((a, b) => a.distance - b.distance || Number(a.visualOnly) - Number(b.visualOnly) || a.order - b.order);
    const wanted = new Set(planned.map(entry => entry.key));
    for (const key of retryAt.keys()) if (!wanted.has(key)) retryAt.delete(key);
  }

  const needed = coordinate => distanceToChunk(coordinate) <= area.radius;
  async function run() {
    while (!view.workerFailure) {
      updateArea();
      const now = performance.now();
      const available = ({key}) => !ready(key) && (retryAt.get(key) ?? 0) <= now;
      const prioritizeNearby=terrainNetwork.backgroundPaused() || touchMode && terrainPreload?.prioritizing();
      const next = planned.find(entry => (!prioritizeNearby || entry.distance<=2) && !inFlight.has(entry.key) && available(entry));
      terrainNetwork.urgent = planned.some(entry => entry.distance <= 2 && available(entry));
      if (!next || terrainNetwork.constrained(now) &&
          (inFlight.size > 0 || next.distance > 2 && now - lastBackgroundRequest < 200)) {
        await new Promise(resolve => setTimeout(resolve, 80));
        continue;
      }
      const controller = new AbortController();
      const requestHigh=area.highOnly;
      inFlight.set(next.key, {coordinate:next.coordinate, controller,highOnly:requestHigh});
      try {
        await view.waitForStreamSlot(!next.visualOnly && needed(next.coordinate) && next.distance <= 2);
        updateArea();
        const nearby=distanceToChunk(next.coordinate)<=2;
        if (!controller.signal.aborted && (nearby || !terrainNetwork.backgroundPaused())) {
          if (!nearby) lastBackgroundRequest = performance.now();
          await addChunk(next.coordinate, next.visualOnly, () => !controller.signal.aborted && needed(next.coordinate),
            AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),requestHigh,nearby);
        }
        retryAt.delete(next.key);
      } catch (error) {
        if (view.workerFailure) throw error;
        if (!controller.signal.aborted) {
          const missingLocalArea=soloStreaming && error.status===503;
          retryAt.set(next.key, performance.now() + (missingLocalArea ? 6000 : 1500));
          if (missingLocalArea && next.distance<=2) unavailableSoloTerrainUntil=performance.now()+6500;
          else if (!missingLocalArea) console.error(error);
        }
      } finally {
        inFlight.delete(next.key);
      }
    }
  }
  return {status, update:updateArea, done:Promise.all([run(), run()])};
}

function bindSoloWorld(kind) {
  if (kind!=='equestria' && kind!=='test-range') return;
  const toggle=element('solo-world-switch'), status=element('solo-world-status');
  if (kind==='test-range') {
    toggle.textContent='Вернуться в Эквестрию';
    loading.textContent='Загружаем тестовый полигон…';
    document.title='Lilium Moonlight — Тестовый полигон';
    heading.yaw=Math.PI;
  }
  toggle.hidden=false;
  toggle.addEventListener('click',async()=>{
    if (switchingSoloWorld || resetting || acting) return;
    switchingSoloWorld=toggle.disabled=true;
    status.textContent='Сохраняем мир и готовим переход…';
    status.hidden=false;
    try {
      if (!entered || await flushPosition()) {
        const result=await post('solo-world/switch',{},AbortSignal.timeout(15000));
        if (!result.ok) throw new Error('World switch rejected');
        const destination=new URL(result.body.url);
        if (destination.protocol!=='http:' || destination.hostname!=='127.0.0.1' || !destination.port ||
            destination.origin===location.origin || destination.username || destination.password ||
            destination.pathname!=='/' || destination.search || destination.hash) throw new Error('Invalid world switch URL');
        location.replace(destination.href);
        return;
      }
      status.textContent='Не удалось сохранить позицию. Попробуйте ещё раз.';
    } catch {
      status.textContent='Не удалось открыть другой мир. Попробуйте ещё раз.';
    }
    switchingSoloWorld=toggle.disabled=false;
  });
}

let startupSession, startupManifest, startupManifestRequestedAt, startupMap;
let startupStep=0, startupRequest, failedStartupStep;
const startupModels=new Map();

async function acquireStartupSession() {
  startupSession=await accessUi.acquire();
  if (!startupSession) return false;
}

function initializeStartupSession() {
  const sessionBody=startupSession;
  multiplayer=!sessionBody.access?.singlePlayer;
  if (multiplayer && sessionBody.access?.authenticated) startupDiagnostics.enable(sessionBody.playerDiagnostics?.serverAt);
  profileUid=sessionBody.access?.uid ?? sessionBody.playerId;
  setKeyBindings(sessionBody.controls?.bindings ?? {},{refreshSettings:true});
  social.setChatProfile(profileUid,sessionBody.profile?.id);
  audio.setDefaultAltitudeMusic(sessionBody.altitudeMusic);
  soloStreaming=Boolean(sessionBody.soloDownload);
  soloDownloadUi.enable(soloStreaming);
  bindSoloWorld(sessionBody.soloWorld);
  connection.setLocal(Boolean(sessionBody.access?.singlePlayer));
  connectionReport.enable(sessionBody.access?.uid);
  diagnostics.enable(sessionBody.playerDiagnostics,sessionBody.access?.uid,()=>{
    const terrain=terrainNetwork.status(), chunks=nearbyStream?.status();
    const acknowledgement=movementSync.inspect();
    return {queued:positionTrail.length,pending:acknowledgement.pending,sse:connection.streamReady(),queueAgeMs:acknowledgement.queueAgeMs,
      sseMovementAcks:acknowledgement.acks.sse,httpMovementAcks:acknowledgement.acks.http,stateMovementAcks:acknowledgement.acks.state,
      positionRequests:positionMetrics.requests,positionErrors:positionMetrics.errors,positionCorrections:positionMetrics.corrections,
      ...(Number.isFinite(terrain.rtt)&&{rttMs:terrain.rtt}),...(Number.isFinite(terrain.baseline)&&{baselineMs:terrain.baseline}),
      terrainUrgent:terrain.urgent,terrainConstrained:terrain.constrained,
      ...(chunks&&{chunksMissing:chunks.missing,chunksLoading:chunks.loading})};
  });
  currentAccess=sessionBody.access;
  adminUi.setAccess(currentAccess);
  modeUi.setSelf(sessionBody.access?.uid??sessionBody.profile?.id);
  setWorldAdmin(sessionBody.access?.role==='admin');
  if (sessionBody.access?.role==='admin') npcUi.setAccess(true);
  startupDiagnostics.begin('world');
}

async function loadStartupManifest() {
  const requestedAt=performance.timeOrigin+performance.now();
  const manifest=await json('/generated/world/world.json',{signal:AbortSignal.timeout(15000)});
  startupManifest=manifest;
  startupManifestRequestedAt=requestedAt;
}

async function createStartupWorld() {
  const session=startupSession;
  const manifest=startupManifest;
  const requestedAt=startupManifestRequestedAt;
  const lowDevice=localStorage.getItem(lowDevicePreference)==='1';
  const models=await Promise.allSettled((session.modelFamilies ?? []).filter(family=>!startupModels.has(family)).map(async family=>{
    const model=await json(`/generated/models/${family}.json`,{signal:AbortSignal.timeout(15000)});
    startupModels.set(family,model);
  }));
  const failed=models.find(result=>result.status==='rejected');
  if (failed) throw failed.reason;
  if (!session.access?.singlePlayer && manifest.chunkCacheVersion) {
    terrainCacheConfiguration=await configureTerrainCache({mobile:touchMode,lowDevice,altitudeBuild,manifest,requestedAt});
    worldCheckpoint=createWorldCheckpoint(manifest.chunkCacheVersion);
  }
  world = new World(manifest);
  world.boatTexture = session.boatTexture === true;
  world.models = Object.fromEntries(startupModels);
  const p = session.position;
  worldSpawn=session.spawn ?? manifest.spawn;
  const [x,y,z]=worldSpawn;
  position = p ? {...p} : {x, y, z};
  movement = new Movement(world);
  movement.stance = session.stance ?? 'stand';
  movementSync.reset(position,movement.stance);
  crawlRequested = movement.stance === 'crawl';
  touchCrouching = touchMode && movement.stance === 'crouch';
  view = new Display(surface, world, session.dayTick,{mobile:touchMode,
    lowDevice,terrainNetwork,persistentTerrain:Boolean(worldCheckpoint),altitudeBuild});
  worldActivity=new WorldActivityEffects(view.scene);
  startupModels.clear();
  creativeAvailable = session.creative;
  profile.initialize(session.profile);
  if (session.sounds) void audio.load();
  restoreNightVision(session.nightVision);
  modeUi.update(session.gameMode);
  void syncWatchMode();
  applyPonyTraits(session);
  if (new URLSearchParams(location.search).get('occlusion') === '1') view.setOcclusion(true);
  if (session.seat) setSeat(session.seat, p,session.stance);
  if (session.time) {
    view.setWorldTime(session.time);
    social.clockState(session.time);
  }
  const weather=session.weatherSettings??session.weather;
  if (weather) updateWeather(weather);
  const reportLocalError = session.access?.singlePlayer && recordLocalDiagnostics(view.renderer.domElement,()=>({
    position:[position.x,position.y,position.z],mesh:view.renderer.info.render.triangles,chunks:world.chunks.size,
    lastChunk:metrics.lastChunk,
  }));
  view.onError = error => {
    if (reportLocalError) reportLocalError(error);
    notice('Ошибка построения участка карты');
    console.error(error);
  };
  updateCamera();
  const farSupported = supportsFarTerrain(manifest) && manifest.lod.maxDistance === 32;
  const distance = element('detail-distance');
  if (touchMode) for (const option of [...distance.options]) if (Number(option.value)>24) option.remove();
  const savedDetail = Number(localStorage.getItem(detailPreference));
  if ([...distance.options].some(option => Number(option.value) === savedDetail)) distance.value = String(savedDetail);
  else if (touchMode) distance.value='12';
  distance.disabled = !farSupported || view.lowDevice;
}

async function loadStartupTextures() {
  await Promise.all([view.loadTextures(),creativeAvailable ? loadCreative().catch(console.error) : null]);
  void refreshNpcs();
}

function startScene() {
  startupMap=bindControls();
  stream();
  startupDiagnostics.begin('position');
  movementSync.pump();
  requestAnimationFrame(tick);
  globalThis.honeymoon = Object.freeze({
    stats: () => ({...metrics, ...view.statistics(), residentChunks:world.chunks.size, streaming:nearbyStream?.status(),
      revision: worldRevision, position: {...position}, localActionSwing, seat, audio:audio.stats(),
      potionEffects,bowDraw:bowGauge?.hidden===false?(bowGauge.value/1000):0,reviveSparkles:worldActivity?.shields.size??0,
      terrainPreload:terrainPreload?.status(),
      terrainNetwork:terrainNetwork.status(),
      flying, spectator, autoMovement, stance:movement.stance, body:movement.body, chiseling, chiselMaterial,
      chiselShape,chiselSize,chiselRotation,perspective:cameraMode(),
      ponyType:movement.ponyType, fallSpeed:movement.fall, gliding:Boolean(movement.gliding), grounded:movement.grounded,
      jumpCharges:ponyUi.chargeCount(performance.now()), magicCooldown:ponyUi.cooldown(performance.now()),
      movementSync: {...positionMetrics,...movementSync.inspect(),queued:positionTrail.length,confirmed:movementSync.inspect().pos},
      renderer: view.renderer.getContext().getParameter(view.renderer.getContext().RENDERER)}),
    look: (yaw, pitch = 0) => { heading.yaw = yaw; heading.pitch = pitch; updateCamera(); },
    perspective: cameraMode,
    localAvatar: () => view.inspectLocalAvatar(),
    setOcclusion: enabled => view.setOcclusion(enabled),
    target: () => selection && {...selection},
    targetNpc: () => npcTarget,
    health: () => ({mode:modeUi.creative?'creative':'game',death:modeUi.death,
      health:Number(element('health').getAttribute('aria-valuenow')),maxHealth:Number(element('health').getAttribute('aria-valuemax'))}),
    placement: () => placement && {...placement},
    setDistance: distance => view.setDistance(distance),
    setDetailedDistance: distance => view.setDetailedLodDistance(distance),
    getCell: (x, y, z) => world.cellAt(x, y, z),
    players: () => view.players.inspect(),
    online: social.names,
    time: () => ({tick:view.dayTick(performance.now()), frozen:view.worldTime.frozen,
      sun:view.sky.material.uniforms.sunDirection.value.toArray()}),
  });
}

async function prepareFirstArea(retrying) {
  const spawnChunk=[Math.floor(position.x/16),Math.floor(position.z/16)];
  const upperStart=view.usesOverview(position);
  if (upperStart) void view.altitudeOverview.prepare(performance.now());
  const near = world.playableAround(...spawnChunk,1);
  const highOnly=upperStart && position.y>=308;
  const missing=near.filter(([x,z])=>{
    const chunk=world.chunks.get(chunkKey(x,z));
    return !chunk || chunk.highOnly && !highOnly;
  }).sort((a,b)=>distanceToChunk(a)-distanceToChunk(b));
  let failure;
  await Promise.all(Array.from({length:Math.min(4,missing.length)},async ()=>{
    while (missing.length && !failure) {
      try { await addChunk(missing.shift(),false,undefined,AbortSignal.timeout(15000),highOnly,true); }
      catch (error) { failure??=error; }
    }
  }));
  if (failure) throw failure;
  loading.textContent = 'Подготавливаем графику…';
  if (retrying) view.retryGraphics(near,{position});
  await view.whenReady(near,{position});
}

function finishStartup() {
  const manifest=startupManifest;
  const farSupported=supportsFarTerrain(manifest) && manifest.lod.maxDistance===32;
  startupDiagnostics.complete('world');
  restoreFlight(startupSession);
  const mapWarmup=startupMap?.prepare();
  const horizon = farSupported ? view.setDetailedLodDistance(Number(element('detail-distance').value)) : view.setDistance(4);
  horizon.catch(console.error);
  if (worldCheckpoint && (manifest.vista || manifest.lod)) {
    terrainPreload=createTerrainPreload({manifest,build:altitudeBuild,mobile:touchMode,
      backgroundBusy:()=>document.hidden || terrainNetwork.urgent || terrainNetwork.constrained()});
    const setPreloadMode=()=>terrainPreload.setMode(view.lowDevice,terrainCacheConfiguration);
    if (mapWarmup && !touchMode) void mapWarmup.then(setPreloadMode);
    else setPreloadMode();
  }
  if (manifest.chunkPalettes) nearbyStream = streamNearby(manifest.visualChunks ?? []);
  const pending = nearbyStream?.done ?? streamChunks(manifest.chunks.filter(([x,z])=>!world.chunks.has(chunkKey(x,z))),manifest.visualChunks ?? []);
  pending.catch(console.error);
  loading.textContent = 'Можно войти в мир';
  button.hidden=false;
  button.disabled=false;
  startupReconnect.hidden=true;
  metrics.playable = performance.now() - metrics.started;
  connection.startupFinished();
  if (startupSession.access?.authenticated && startupSession.access?.inviteRequired) {
    document.addEventListener('pointerdown',()=>audio.enable(),{once:true,capture:true});
    setPlaying(true);
    if (!touchMode) notice('Нажмите на игру, чтобы управлять обзором мышью');
  }
}

const startupSteps=[
  ['Подключаемся к серверу…',acquireStartupSession],
  ['Открываем игровой профиль…',initializeStartupSession],
  ['Загружаем карту мира…',loadStartupManifest],
  ['Подготавливаем модели…',createStartupWorld],
  ['Загружаем текстуры…',loadStartupTextures],
  ['Сверяем состояние мира…',()=>refresh(AbortSignal.timeout(15000))],
  ['Подготавливаем графику…',()=>view.prepareGraphics()],
  ['Запускаем игру…',startScene],
  ['Загружаем ближайший район…',prepareFirstArea],
  ['Открываем мир…',finishStartup],
];

async function start() {
  while (startupStep<startupSteps.length) {
    const [message,step]=startupSteps[startupStep];
    loading.textContent=message;
    if (await step(startupStep===failedStartupStep)===false) return;
    startupStep++;
  }
}

function reconnect() {
  if (metrics.playable) {
    if (!connection.streamReady()) reopenFeed(1500);
    movementSync.pump();
    movementSync.verifyConnection();
    void connection.check();
    return;
  }
  if (startupRequest) return startupRequest;
  connection.startupResumed();
  startupReconnect.disabled=true;
  if (feed && !connection.streamReady()) reopenFeed(1500);
  startupRequest=start().then(()=>{
    startupReconnect.hidden=true;
    button.hidden=false;
  }).catch(async error=>{
    console.error(error);
    failedStartupStep=startupStep;
    startupDiagnostics.failPending(error);
    button.hidden=true;
    startupReconnect.hidden=false;
    loading.textContent=startupSession ? 'Не удалось закончить загрузку. Можно продолжить.' : 'Не удалось подключиться к серверу.';
    if (!await connection.check()) connection.startupFailed(true);
  }).finally(()=>{
    startupRequest=undefined;
    startupReconnect.disabled=false;
  });
  return startupRequest;
}

startupReconnect.addEventListener('click',reconnect);
startupDiagnostics.complete('bootstrap');
void connection.check();
void reconnect();
