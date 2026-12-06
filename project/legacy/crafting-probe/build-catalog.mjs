import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {vanillaWorkbenchData, vanillaWorkbenchRepairDamage} from '../../world/vanilla-workbench-data.mjs';

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const records = readJson(new URL('../../world/creative-catalog.json', import.meta.url)).entries;
const blocks = new Set(records.filter(entry => entry.key.startsWith('legacy:')).map(entry => entry.id));
const creative = new Set(records.filter(entry => entry.key.startsWith('creative:')).map(entry => entry.key));
const flat = new Set(readFileSync(new URL('../../world/flat-item-registry.tsv', import.meta.url), 'utf8')
  .trimEnd().split(/\r?\n/).slice(1).map(line => line.split('\t', 2).join(':')));

function keyFor({id, meta, block}) {
  const wildcard = meta === -1 || meta === 32767;
  if (block === undefined) block = blocks.has(id) && !flat.has(id + ':' + meta);
  const suffix = wildcard ? '*' : String(meta);
  const key = 'creative:' + id + ':' + suffix;
  if (creative.has(key) || block && id === 750 && !wildcard && meta > 15) return key;
  return (block ? 'legacy:' : 'creative:') + id + ':' + suffix;
}

function stack({id, meta, block, count, nbt}) {
  return [keyFor({id, meta, block}), count, ...(nbt === undefined ? [] : [nbt])];
}

function sortedInput(ingredient) {
  return Array.isArray(ingredient) ? [...new Set(ingredient)].sort() : ingredient;
}

function fingerprint({size, inputs, output, returns, mirror, copyNbt}) {
  return JSON.stringify([size ?? null, size ? inputs : inputs.slice().sort(), output,
    returns ?? {}, mirror !== false, Boolean(copyNbt)]);
}

function inputRemainder(entry) {
  if (entry.wear) {
    const {empty, ...wear} = entry.wear;
    return empty ? {...wear, empty:stack(empty)} : wear;
  }
  return entry.remainder ? stack(entry.remainder) : null;
}

function normalize(entry) {
  const choices = entry.inputs.map(ingredient => Array.isArray(ingredient) ? ingredient : ingredient ? [ingredient] : null);
  const returns = {};
  const inputs = choices.map((choice, index) => {
    if (!choice) return null;
    if (!choice.length) throw Error('Empty Forge ore dictionary entry');
    if (choice.some(value => value.unknown || value.nbt)) throw Error('Invalid or NBT-specific input');
    const end = inputRemainder(choice[0]);
    if (choice.some(value => JSON.stringify(inputRemainder(value)) !== JSON.stringify(end))) {
      throw Error('Forge alternatives return different items');
    }
    if (end) returns[index] = end;
    const keys = sortedInput(choice.map(keyFor));
    return keys.length === 1 ? keys[0] : keys;
  });
  const {size, mirror, copyNbt, output} = entry;
  if (!output || output.unknown || output.count < 1) throw Error('Missing output');
  if (size && (size.some(dimension => dimension < 1 || dimension > 3) || size[0] * size[1] !== inputs.length)) {
    throw Error('Requires another crafting station');
  }
  return { ...(size && {size}), inputs, output:stack(output), ...(Object.keys(returns).length && {returns}),
    ...(mirror === false && {mirror}), ...(copyNbt && {copyNbt}) };
}

const vanilla = new Set(vanillaWorkbenchData.map(({width,height,ingredients,output,copyNbt}) =>
  fingerprint(normalize({
    ...(width && {size:[width,height]}),
    inputs:ingredients.map(input => input && {id:input[0],meta:input[1],block:input[0] < 256,
      ...([326,327,335].includes(input[0]) && {remainder:{id:325,meta:0,count:1,block:false}})}),
    output:{id:output[0],meta:output[1],count:output[2],block:output[0] < 256},
    copyNbt,
  }))));

function origin(output) {
  const type = output.class;
  if (type?.startsWith('com.eloraam.')) return 'RedPower';
  if (type?.startsWith('info.jbcs.') || type?.startsWith('net.fybertech.')) return 'Chisel Retro';
  if (type?.startsWith('twilightforest.')) return 'Twilight Forest';
  if (type?.startsWith('weaponmod.')) return 'WeaponMod';
  if (type?.includes('.furniture.')) return 'Jammy Furniture';
  if (type?.toLowerCase().includes('bibliocraft')) return 'BiblioCraft';
  if (type?.toLowerCase().includes('harvestcraft') || type?.includes('ItemPam')) return "Pam’s HarvestCraft";
  const record = records.find(entry => entry.id === output.id);
  if (record?.mod && record.mod !== 'Minecraft') return record.mod;
  return 'Forge и межмодовые';
}

function worldRecipes(capture) {
  const unrestricted = {AvailabilityDayTime:0,AvailabilityDialog:0,AvailabilityDialog2:0,
    AvailabilityDialog2Id:-1,AvailabilityDialogId:-1,AvailabilityQuest:0,AvailabilityQuest2:0,
    AvailabilityQuest2Id:-1,AvailabilityQuestId:-1};
  return (capture?.shared?.recipes?.Data ?? []).map(row => {
    const {ID, Name, Width, Height, Global, Availability, Item, Materials} = row;
    const fromItem = item => ({id:item.id,meta:item.Damage,count:item.Count,nbt:item.tag});
    if (Global !== 1 || !Item || Width > 3 || Height > 3 ||
        !Object.entries(unrestricted).every(([key,value]) => Availability?.[key] === value)) {
      return {class:'CustomNPCs', special:true, id:ID, name:Name, world:true,
        error:Item ? 'Requires a separate CustomNPCs station or availability condition' : 'World record has no output'};
    }
    const inputs = Array(Width * Height).fill(null);
    for (const material of Materials) {
      if (material.id === undefined) continue;
      if (material.Count !== 1 || !Number.isInteger(material.Slot) ||
          material.Slot < 0 || material.Slot >= inputs.length || inputs[material.Slot]) {
        throw Error('Invalid materials in CustomNPCs recipe ' + ID);
      }
      inputs[material.Slot] = fromItem(material);
    }
    return {class:'CustomNPCs', id:ID, name:Name, world:true, size:[Width,Height], inputs, output:fromItem(Item)};
  });
}

const [capturePath, worldPath, outputPath, auditPath] = process.argv.slice(2);
if (!capturePath || !worldPath || !outputPath || !auditPath) {
  throw Error('Usage: build-catalog.mjs <crafting.json> <generated/npcs/original.json> <module.mjs> <audit.json>');
}
const capture = readJson(resolve(capturePath));
const catalog = [];
const outsideStaticTable = [];
const handledDynamically = new Set(['we','wh','wk','com.eloraam.redpower.core.CoverRecipe',
  'com.eloraam.redpower.base.RecipeBag','twilightforest.TFMapCloningRecipe']);
const seen = new Set(vanilla);
const countByOrigin = new Map();
for (const recipe of [...capture.crafting, ...worldRecipes(readJson(resolve(worldPath)))]) {
  const {special, error, class:kind, output, id, name} = recipe;
  try {
    if (special || error) throw Error(error || 'Native dynamic recipe');
    const result = normalize(recipe);
    const signature = fingerprint(result);
    if (seen.has(signature)) continue;
    seen.add(signature);
    const source = recipe.world ? 'CustomNPCs' : origin(output);
    if (recipe.world) result.id = 'npc:' + id;
    catalog.push(result);
    countByOrigin.set(source, (countByOrigin.get(source) ?? 0) + 1);
  } catch (problem) {
    const status = handledDynamically.has(kind) ? 'implemented dynamically' :
      kind === 'wl' ? 'requires map scaling' :
      recipe.world && !output ? 'empty world record' : 'requires separate support';
    outsideStaticTable.push({kind,status,...(id && {id}),...(name && {name}),
      ...(output && {output:stack(output)}),reason:problem.message});
  }
}

const repairDamage = Object.fromEntries(Object.entries(capture.repairDamage ?? {}).filter(([id,limit]) =>
  limit > 0 && vanillaWorkbenchRepairDamage[id] !== limit));
writeFileSync(resolve(outputPath), '// Generated by legacy/crafting-probe/build-catalog.mjs from Forge 6.6.2.534.\n' +
  'export const modWorkbenchRepairDamage = ' + JSON.stringify(repairDamage) + ';\n' +
  'export const modWorkbenchData = [\n' + catalog.map(row => '  ' + JSON.stringify(row) + ',').join('\n') + '\n];\n');
const audit = {mods:capture.mods, registered:capture.crafting.length, unique:catalog.length,
  repairableItems:Object.keys(repairDamage).length,
  byOrigin:Object.fromEntries(countByOrigin), outsideStaticTable};
writeFileSync(resolve(auditPath), JSON.stringify(audit, null, 2) + '\n');
console.log(JSON.stringify(audit, null, 2));
