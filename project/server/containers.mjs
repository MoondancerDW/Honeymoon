import {createHash} from 'node:crypto';
import {RequestError} from './errors.mjs';
import {containerSpec,containerVisualState} from '../world/containers.mjs';
import {blockKey,blockState} from '../world/block-interactions.mjs';
import {paneOpaqueBlocks} from '../world/block-geometry-properties.mjs';
import {itemStackLimit,itemStackPortion} from '../world/item-stack.mjs';
import {stackType} from '../world/item-text.mjs';
import {ponyArmor} from '../world/pony-armor.mjs';
import {releaseBlock} from '../world/vanilla-release.mjs';
import {emptyBucket,furnaceFuelTicks,furnaceRecipe,isFurnace} from '../world/furnace-rules.mjs';

export const containerActions = new Set(['container_open','container_read','container_move','container_close']);
const maxStacks = {inventory:36, storage:64};
const chestNeighbors = [[0,-1],[-1,0],[1,0],[0,1]];
const coordinates = cell => [cell.x,cell.y,cell.z];
const compound = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const inSlot = (slot,size) => Number.isInteger(slot) && slot >= 0 && slot < size;
const nativeKey = /^(?:creative|legacy):(\d+):(\d+)$/;
const STACK_EXTENSION = 'HoneymoonStack';
const automationContainers = new Set([23,54,61,62,releaseBlock.trappedChest,releaseBlock.hopper,releaseBlock.dropper]);

function endpoint(input) {
  const {side,slot} = input ?? {};
  if (!Object.hasOwn(maxStacks,side) || !inSlot(slot,maxStacks[side])) throw new RequestError(400,'invalid_inventory_slot');
  return {side,slot};
}

export function containerInput(body, input) {
  const {containerView} = body;
  if (containerView !== undefined) {
    const valid = containerView === 'summary' && ['container_open','container_read','container_close'].includes(body.type) ||
      containerView === 'details' && ['container_read','container_move'].includes(body.type);
    if (!valid) throw new RequestError(400,'invalid_container_view');
    input = {...input,containerView};
  }
  if (body.type !== 'container_move') return input;
  const {version,count} = body;
  if (typeof version !== 'string' || !/^[0-9:,-]{1,160}$/.test(version)) throw new RequestError(400,'invalid_container_version');
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 64)) {
    throw new RequestError(400,'invalid_inventory_count');
  }
  return {...input,version,from:endpoint(body.from),to:endpoint(body.to),...(count !== undefined && {count})};
}

function rawSlot(item, single) {
  return single ? 0 : item?.Slot;
}

export function rawContainerStack(stack, slot, single = false) {
  const fields = nativeKey.exec(stack.key);
  const {count,nbt,legacyNbt,...extension} = stack;
  const retainExtension = !fields || Boolean(extension.object || extension.copied);
  return {...legacyNbt,id:Number(fields?.[1] ?? 750),Damage:Number(fields?.[2] ?? 0),Count:count,
    ...(!single && {Slot:slot}),...(Object.hasOwn(stack,'nbt') && {tag:nbt}),
    ...(retainExtension && {[STACK_EXTENSION]:extension})};
}

function permits(spec, slot, stack) {
  if (!stack) return true;
  const id = Number(nativeKey.exec(stack.key)?.[1]);
  switch (spec.filter) {
    case 'armor': return ponyArmor(stack.key)?.slot === 3-slot;
    case 'record': return id >= 2256 && id <= 2267;
    default: return true;
  }
}

function withData(cell, spec, data) {
  const position = coordinates(cell);
  const object = cell.object ?? {type:spec.type,position,key:`tile:${position.join(':')}`};
  return {...cell,object:{...object,data}};
}

export function stackFromRaw(item,creativeBlocks,creativeItems) {
  const {id,Damage:damage=0,Count:count=1,Slot:_,tag,[STACK_EXTENSION]:extension,...legacyNbt} = item ?? {};
  if (!validStack(id,damage,count)) return null;
  const creativeKey = `creative:${id}:${damage}`;
  const variant = creativeItems.get(creativeKey);
  const legacy = id < 4096 && damage < 16 ? blockKey(id,damage) : undefined;
  const cell = variant?.blockKey ?? (!variant && (creativeBlocks.has(legacy) || legacyNbt.Block === true) ? legacy : undefined);
  const key = variant || !cell ? creativeKey : cell;
  const portable = compound(extension) && typeof extension.key === 'string' && extension.key.length <= 128 &&
    (extension.key === 'copy:part' || extension.key.startsWith('cover:') || nativeKey.test(extension.key));
  if (extension !== undefined && !portable) legacyNbt[STACK_EXTENSION] = extension;
  const stack = portable ? {key:extension.key,...(typeof extension.cell === 'string' && {cell:extension.cell}),
      ...(extension.part && {part:extension.part,pattern:extension.pattern}),
      ...(compound(extension.object) && {object:extension.object}),
      ...(extension.copied === true && {copied:true}),
      ...(typeof extension.name === 'string' && {name:extension.name})} :
    {key,...(cell && {cell}),...(variant?.part && {part:variant.part,pattern:variant.part.pattern})};
  return {...stack,count,
    ...(tag !== undefined && {nbt:tag}),...(Object.keys(legacyNbt).length && {legacyNbt})};
}

const validStack = (id,damage,count) => Number.isInteger(id) && id>=1 && id<=32767 &&
  Number.isInteger(damage) && damage>=0 && damage<=32767 && Number.isInteger(count) && count>=1 && count<=127;

function rawCount(item) {
  const {id,Damage:damage=0,Count:count=1} = item ?? {};
  return validStack(id,damage,count) ? count : null;
}

export function createContainers({store, inventory, getCell, getOriginalCell, creativeBlocks, creativeItems}) {
  function storedData(cell, spec) {
    const data=cell.object?.data ?? {};
    const inventory=data[spec.field];
    const missing=!Object.hasOwn(data,spec.field);
    const preview=!spec.single && Array.isArray(inventory) && inventory.some(stack=>stack?.Count===undefined);
    if ((!missing && !preview) || spec.personal || !cell.revision || !cell.object || !getOriginalCell ||
        store.getEditOwner(...coordinates(cell))) return data;
    // Previous releases saved display-only tile records when toggling a lid.
    const original=getOriginalCell(...coordinates(cell));
    const source=original.object?.data?.[spec.field];
    if (original.key!==cell.cell || original.object?.type!==cell.object.type || source===undefined) return data;
    if (spec.single && data.Record!==undefined && data.Record!==source?.id) return data;
    if (missing) return {...data,[spec.field]:source};
    if (!Array.isArray(source)) return data;
    return {...data,[spec.field]:inventory.map(stack=>{
      if (!stack || stack.Count!==undefined) return stack;
      return source.find(native=>native.Slot===stack.Slot && native.id===stack.id &&
        (native.Damage??0)===(stack.Damage??0)) ?? stack;
    })};
  }

  function groupedCells(current, spec, read) {
    const cells = [current];
    if (spec?.pair) {
      const [id]=blockState(current);
      const other = chestNeighbors.map(([dx,dz]) => read(current.x+dx,current.y,current.z+dz))
        .find(cell => blockState(cell)[0] === id);
      if (other) cells.push(other);
      cells.sort((a,b)=>a.z-b.z || a.x-b.x);
    }
    return cells;
  }

  function materials(player, current, mode='details', read=getCell) {
    const spec = containerSpec(current);
    if (!spec) throw new RequestError(409,'not_a_container');
    const owner = spec.ownerAccess ? store.getEditOwner(...coordinates(current)) : null;
    if (spec.ownerAccess && !owner) throw new RequestError(409,'mailbox_unavailable');
    const depositOnly = spec.ownerAccess && owner !== player;
    const cells = groupedCells(current,spec,read);
    const personal = spec.personal ? store.getState('container',player,'ender')?.value : null;
    const groups = cells.map(cell => {
      const data = storedData(cell,spec);
      const original = spec.personal ? personal?.items :
        spec.single ? data[spec.field] && [data[spec.field]] : data[spec.field];
      const raw = Array.isArray(original) ? original : [];
      const slots = mode==='data' ? [] : Array(spec.size).fill(null);
      for (const item of raw) {
        const slot = rawSlot(item,spec.single);
        if (inSlot(slot,slots.length) && !slots[slot]) {
          slots[slot] = mode==='summary' ? rawCount(item) : stackFromRaw(item,creativeBlocks,creativeItems);
        }
      }
      return {cell,data,raw,slots};
    });
    return {
      spec,groups,depositOnly,personalVersion:personal?.revision ?? 0,
      ...(depositOnly && {blockedSlots:Array.from({length:spec.size},(_,slot)=>slot)
        .filter(slot=>groups[0].raw.some(item=>rawSlot(item,spec.single)===slot))}),
      slots:groups.flatMap(group=>group.slots),
      version:groups.map(({cell})=>[cell.x,cell.y,cell.z,cell.revision].join(',')).join(':') +
        (spec.personal ? ':'+String(personal?.revision ?? 0) : ''),
    };
  }

  function changeDeviceSlot(view,index,stack) {
    const {spec,groups}=view;
    const group=groups[Math.floor(index/spec.size)], slot=index%spec.size;
    const raw=group.raw.filter(item=>rawSlot(item,spec.single)!==slot);
    if (stack) raw.push(rawContainerStack(stack,slot,spec.single));
    return withData(group.cell,spec,{...group.data,[spec.field]:raw});
  }

  function furnaceChange(view,slots,lit) {
    const {spec,groups:[group]}=view;
    const changed=new Set(slots.flatMap((stack,slot)=>stack!==view.slots[slot]?[slot]:[]));
    const items=group.raw.filter(item=>!changed.has(rawSlot(item,false)));
    for (const slot of changed) if (slots[slot]) items.push(rawContainerStack(slots[slot],slot));
    const cell={...group.cell,cell:blockKey(lit?62:61,blockState(group.cell)[1])};
    return withData(cell,spec,{...group.data,[spec.field]:items});
  }

  function deviceView(cell,read) {
    return automationContainers.has(blockState(cell)[0]) ? materials(null,cell,'details',read) : undefined;
  }

  function deviceSlots(view,face,extract) {
    if (!isFurnace(view.groups[0].cell)) return view.slots.map((_,slot)=>slot);
    if (extract) return face===0 ? (view.slots[1]?.key===emptyBucket?[2,1]:[2]) : [];
    return face===1?[0]:face>=2?[1]:[];
  }

  function insertDevice(view,stack,face) {
    if (!view) return null;
    const slots=deviceSlots(view,face,false);
    const furnace=isFurnace(view.groups[0].cell);
    const candidates=slots.filter(index=>furnace ? index===0 ? furnaceRecipe(stack) : furnaceFuelTicks(stack) :
      permits(view.spec,index%view.spec.size,stack));
    const identity=stackType(stack);
    const index=candidates.find(slot=>view.slots[slot] && stackType(view.slots[slot])===identity &&
      view.slots[slot].count<itemStackLimit(stack.key)) ?? candidates.find(slot=>!view.slots[slot]);
    if (index===undefined) return null;
    const count=view.slots[index]?.count??0;
    const amount=Math.min(stack.count,itemStackLimit(stack.key)-count);
    return {cell:changeDeviceSlot(view,index,{...itemStackPortion(stack,amount),count:count+amount}),amount};
  }

  function extractDevice(view,slot) {
    const stored=view.slots[slot];
    return {
      stack:itemStackPortion(stored,1),
      cell:changeDeviceSlot(view,slot,stored.count===1?null:{...stored,count:stored.count-1}),
    };
  }

  function info(current, view, mode) {
    const {spec,groups,slots,version} = view;
    const custom = groups.map(({data})=>data.CustomName).find(name => typeof name === 'string' && name.trim());
    const title = custom ?? (groups.length === 2 ? 'Двойной сундук' : spec.title);
    const description = {x:current.x,y:current.y,z:current.z,version,title};
    if (view.depositOnly) {
      const {blockedSlots} = view;
      const empty = Array(spec.size).fill(null);
      const contentVersion = createHash('sha256').update(JSON.stringify(['deposit',spec.size,blockedSlots])).digest('hex');
      return {...description,title:`${title} · отправка`,depositOnly:true,blockedSlots,contentVersion,
        ...(mode==='summary' ? {counts:empty} : {slots:empty})};
    }
    if (!mode) return {...description,slots};
    // The shape and full contents identify cached details independently of the lid animation.
    const contentVersion = createHash('sha256').update(JSON.stringify([spec.size,groups.map(({raw})=>raw)])).digest('hex');
    return {...description,contentVersion,...(mode==='summary' ? {counts:slots} : {slots})};
  }

  function lid(current, spec, groups, open) {
    let active = groups;
    if (open && (spec.pair || spec.personal) && active.some(({cell}) =>
      paneOpaqueBlocks.has(blockState(getCell(cell.x,cell.y+1,cell.z))[0]))) throw new RequestError(409,'occupied');
    if (!spec.lid) return {cells:[],effects:[]};
    active = active.filter(({data})=>Boolean(data[spec.lid]) !== open);
    const cells = active.map(({cell,data})=>withData(cell,spec,{...data,[spec.lid]:open}));
    return {cells,effects:cells.length ? [{
      type:'sound',sound:spec.lid === 'LidOpen' ? `jds.bibliocraft.sound.case${open ? 'open' : 'close'}` :
        `chest.${open ? 'open' : 'close'}`,position:coordinates(current),volume:.5,
    }] : []};
  }

  function transfer(player, input, current, view) {
    const {from,to,count} = input;
    if (view.depositOnly && (from.side!=='inventory'||to.side!=='storage')) {
      throw new RequestError(403,'mailbox_deposit_only');
    }
    if (input.version !== view.version) throw new RequestError(409,'stale_container',{container:info(current,view,input.containerView)});
    const state = inventory.read(player);
    const slots = {inventory:state.slots,storage:view.slots};
    if (!inSlot(from.slot,slots[from.side].length) || !inSlot(to.slot,slots[to.side].length)) {
      throw new RequestError(400,'invalid_inventory_slot');
    }
    if (view.depositOnly && view.blockedSlots.includes(to.slot)) throw new RequestError(409,'mailbox_slot_occupied');
    if (from.side === to.side && from.slot === to.slot) return {cells:[],effects:[]};
    const first = slots[from.side][from.slot], second = slots[to.side][to.slot];
    if (!first) return {cells:[],effects:[]};
    const {spec,groups} = view;
    const accepts = (target,stack) => target.side === 'inventory' || permits(spec,target.slot % spec.size,stack);
    const limit = (target,stack) => Math.min(itemStackLimit(stack.key),target.side === 'storage' ? spec.limit ?? 64 : 64);
    if (!accepts(to,first)) throw new RequestError(409,'wrong_container_item');
    const changes = {inventory:new Map(),storage:new Map()};
    const set = (target,stack) => changes[target.side].set(target.slot,stack);
    const storageEvents=[];
    function auditTransfer(source,target,stack) {
      const sourceGroup=source.side==='storage' ? groups[Math.floor(source.slot/spec.size)] : null;
      const targetGroup=target.side==='storage' ? groups[Math.floor(target.slot/spec.size)] : null;
      if (sourceGroup===targetGroup) return;
      const metadata={container:spec.type,containerName:spec.title,personal:spec.personal===true,stack};
      if (sourceGroup) storageEvents.push({...metadata,position:coordinates(sourceGroup.cell),
        slot:source.slot%spec.size,kind:'withdraw'});
      if (targetGroup) storageEvents.push({...metadata,position:coordinates(targetGroup.cell),
        slot:target.slot%spec.size,kind:'deposit'});
    }
    const amount = Math.min(count ?? first.count,first.count);
    if (second && stackType(first) !== stackType(second)) {
      if (amount !== first.count || amount > limit(to,first) || second.count > limit(from,second) || !accepts(from,second)) {
        throw new RequestError(409,'occupied_inventory_slot');
      }
      set(from,second);
      set(to,first);
      auditTransfer(to,from,second);
      auditTransfer(from,to,first);
    } else {
      const moved = Math.min(amount,limit(to,first) - (second?.count ?? 0));
      if (moved <= 0) throw new RequestError(409,'inventory_full');
      const portion=itemStackPortion(first,moved);
      set(from,moved < first.count ? {...first,count:first.count-moved} : null);
      set(to,{...portion,count:(second?.count ?? 0)+moved});
      auditTransfer(from,to,portion);
    }
    for (const [slot,stack] of changes.inventory) state.slots[slot] = stack;
    if (changes.inventory.size) inventory.replace(player,state);
    const cells = [];
    for (const [half,group] of groups.entries()) {
      const changed = new Map([...changes.storage]
        .filter(([slot])=>Math.floor(slot/spec.size) === half).map(([slot,stack])=>[slot%spec.size,stack]));
      if (!changed.size) continue;
      const raw = group.raw.filter(item=>!changed.has(rawSlot(item,spec.single)));
      for (const [slot,stack] of changed) {
        group.slots[slot] = stack;
        if (stack) raw.push(rawContainerStack(stack,slot,spec.single));
      }
      if (spec.personal) {
        store.putState('container',player,'ender',1,{items:raw,revision:view.personalVersion+1});
      } else {
        const data = {...group.data,[spec.field]:spec.single ? raw[0] ?? null : raw,...containerVisualState(spec,group.slots)};
        if (spec.single) data.Record = raw[0]?.id ?? 0;
        const cell=spec.single ? {...group.cell,cell:blockKey(blockState(group.cell)[0],raw.length ? 1 : 0)} : group.cell;
        cells.push(withData(cell,spec,data));
      }
    }
    return {cells,effects:[],storageEvents};
  }

  return {
    deviceView,deviceSlots,insertDevice,extractDevice,furnaceChange,
    positions:current=>groupedCells(current,containerSpec(current),getCell).map(coordinates),
    contents(player,current) {
      const spec=containerSpec(current);
      if (!spec || spec.personal) return [];
      return materials(player,current).groups.find(group=>group.cell.x===current.x && group.cell.z===current.z).slots.filter(Boolean);
    },
    prepare(player,current,input) {
      if (input.type === 'container_read') return {cells:[],effects:[]};
      if (input.type === 'container_move') return transfer(player,input,current,materials(player,current));
      const view = materials(player,current,'data');
      return lid(current,view.spec,view.groups,input.type === 'container_open');
    },
    response(player,input) {
      if (input.type === 'container_close' && !input.containerView) return {};
      const current = getCell(input.x,input.y,input.z);
      const mode = input.containerView;
      return {container:info(current,materials(player,current,mode),mode),
        ...((!mode || input.type==='container_move') && {inventory:inventory.read(player)})};
    },
  };
}
