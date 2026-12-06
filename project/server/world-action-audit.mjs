import {blockState} from '../world/block-interactions.mjs';
import {containerSpec} from '../world/containers.mjs';
import {flowerPot,glassJar} from '../world/decorative-blocks.mjs';
import {itemName} from '../world/item-text.mjs';
import {liquidCell,liquidKind} from '../world/logged-fluid.mjs';
import {isMicroblockCell} from '../world/microblocks.mjs';
import {decodeVoxels,voxelKey,VOXEL_COUNT} from '../world/voxel-chisel.mjs';

const editTypes=new Set(['place','remove','place_part','remove_part','remove_microblocks','place_voxel','remove_voxel',
  'place_liquid','remove_liquid','scoop_liquid','bag_plant','plant_seed','world_edit']);
const coords=({x,y,z})=>[x,y,z];
const decorativeStorage={
  [flowerPot]:{type:'FlowerPot',title:'Цветочный горшок'},
  [glassJar]:{type:'FireflyJar',title:'Баночка для светлячков'},
};

export function auditContainer(cell) {
  return containerSpec(cell) ?? decorativeStorage[blockState(cell)[0]];
}

function scalarBlock(cell) {
  if (!cell.cell || cell.cell===voxelKey || isMicroblockCell({key:cell.cell,parts:cell.parts})) return null;
  return cell.cell;
}

function blockKind(key) {
  return liquidKind(key) || blockState(key)[0] || key;
}

function partIdentity({slot,shape,material,sourceSlot,bounds}) {
  return JSON.stringify([slot,shape,material,sourceSlot,bounds]);
}

function compareVoxels(before,after,source) {
  if (before===after || !before && !after) return [];
  const left=decodeVoxels(before), right=decodeVoxels(after);
  const deltas=new Map();
  function add(kind,key,index) {
    if (!key) return;
    const id=kind+key;
    if (!deltas.has(id)) deltas.set(id,{kind,key,indices:[]});
    deltas.get(id).indices.push(index);
  }
  for (let index=0;index<VOXEL_COUNT;index++) {
    const a=before ? before.materials[left?.[index]-1] : source;
    const b=after?.materials[right?.[index]-1];
    if (a===b) continue;
    add('break',a,index);
    add('place',b,index);
  }
  return [...deltas.values()];
}

export function createWorldActionAudit({audit,read,ownerAt,actorName,nameFor,baseHash}) {
  const label=key=>nameFor(key) || key;
  const describe=stack=>{
    const customName=itemName(stack);
    return {...stack,name:customName||label(stack.key),...(customName && {customName})};
  };

  function begin(actor,action,at) {
    const touched=new Map();
    const enabled=editTypes.has(action);

    function beforeWrite(change) {
      if (!enabled) return;
      const position=coords(change);
      const key=position.join(',');
      if (!touched.has(key)) touched.set(key,{position,cell:read(...position),owner:ownerAt(...position)});
    }

    function finish(storageEvents=[]) {
      if (!touched.size && !storageEvents.length) return;
      const player={uid:actor,name:actorName(actor)};
      const record=(position,event)=>audit.record(position,at,{player,baseHash,action,...event});
      for (const {position,cell:before,owner:priorOwner} of touched.values()) {
        const after=read(...position);
        const owner=ownerAt(...position);
        const beforeKey=scalarBlock(before), afterKey=scalarBlock(after);
        const beforeSpec=auditContainer(before), afterSpec=auditContainer(after);
        const chisel=['place_voxel','remove_voxel'].includes(action);
        const different=action==='world_edit' ? beforeKey!==afterKey :
          blockKind(beforeKey)!==blockKind(afterKey);
        const differentContainer=beforeSpec?.type!==afterSpec?.type;

        function block(kind,key,cell,spec,ownerUid) {
          const instance=spec && audit.instance(position,spec.type,kind==='break'?{end:true}:{replace:true});
          const customName=typeof cell.object?.data?.CustomName==='string' && cell.object.data.CustomName;
          record(position,{kind,revision:after.revision,ownerUid,
            item:describe({key,count:1}),
            ...(cell.object && {objectType:cell.object.type}),
            ...(spec && {container:{id:instance,type:spec.type,name:customName||spec.title,ownerUid}})});
        }
        if (!chisel && (different || differentContainer)) {
          if (beforeKey) block('break',beforeKey,before,beforeSpec,priorOwner);
          if (afterKey) block('place',afterKey,after,afterSpec,owner);
        }
        if (before.fluid!==after.fluid) {
          for (const [kind,fluid,ownerUid] of [['break',before.fluid,priorOwner],['place',after.fluid,owner]]) {
            if (fluid) record(position,{kind,revision:after.revision,ownerUid,element:'logged_liquid',
              item:describe({key:liquidCell(fluid),count:1})});
          }
        }
        const left=new Map((before.parts??[]).map(part=>[partIdentity(part),part]));
        const right=new Map((after.parts??[]).map(part=>[partIdentity(part),part]));
        for (const [kind,from,to,ownerUid] of [['break',left,right,priorOwner],['place',right,left,owner]]) {
          for (const [key,part] of from) if (!to.has(key)) record(position,{kind,revision:after.revision,ownerUid,
            element:'microblock',part,item:{key:'redpower-material:'+part.material,count:1,name:'Микроблок'}});
        }
        for (const {kind,key,indices} of compareVoxels(before.voxels,after.voxels,chisel?beforeKey:null)) {
          record(position,{kind,revision:after.revision,ownerUid:kind==='break'?priorOwner:owner,element:'voxel',
            indices,item:describe({key,count:indices.length})});
        }
      }

      for (const {position,container:type,containerName,kind,stack,slot,personal} of storageEvents) {
        const cell=read(...position);
        const ownerUid=ownerAt(...position);
        const id=audit.instance(position,type);
        record(position,{kind,revision:cell.revision,ownerUid,item:describe(stack),slot,
          container:{id,type,name:cell.object?.data?.CustomName || containerName,ownerUid,
            ...(personal && {inventoryOwnerUid:actor})}});
      }
    }
    return {beforeWrite,finish};
  }
  return {begin};
}
