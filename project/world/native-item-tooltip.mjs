import {chiselDescriptions} from './chisel-descriptions.mjs';
import {potionProfile} from './held-consumables.mjs';

// Twilight Forest 1.15.4 getSubItems defaults. Creative and crafted stacks
// can differ (a freshly crafted Fiery Sword has Fire Aspect II).
const twilightCreativeEnchantments = new Map([
  [27975, [[6, 1]]], [27976, [[0, 1]]], [27977, [[0, 1]]], [27978, [[2, 1]]],
  [27979, [[19, 1]]], [27980, [[34, 1]]], [27981, [[32, 1]]], [27982, [[35, 1]]],
  [27992, [[136, 2]]], [27993, [[136, 2]]], [27994, [[136, 2]]], [27995, [[136, 2]]],
  [27996, [[20, 1]]],
  [27999, [[4, 2]]], [28000, [[3, 2]]], [28001, [[1, 2]]], [28002, [[2, 2]]],
  [28003, [[21, 2]]], [28004, [[32, 2]]], [28005, [[35, 2]]], [28006, [[32, 2]]],
  [28009, [[32, 4], [34, 3], [35, 2]]],
]);

const enchantmentNames = new Map([
  [0, 'Защита'], [1, 'Огнеупорность'], [2, 'Невесомость'], [3, 'Взрывоустойчивость'],
  [4, 'Защита от снарядов'], [5, 'Подводное дыхание'], [6, 'Подводник'], [7, 'Шипы'],
  [16, 'Острота'], [17, 'Небесная кара'], [18, 'Гибель насекомых'],
  [19, 'Отдача'], [20, 'Заговор огня'], [21, 'Добыча'],
  [32, 'Эффективность'], [33, 'Шёлковое касание'], [34, 'Прочность'], [35, 'Удача'],
  [48, 'Сила'], [49, 'Откидывание'], [50, 'Горящая стрела'], [51, 'Бесконечность'],
  [136, 'Аура огня'],
]);
const levels = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const wandCharges = new Map([[27960, 99], [27961, 99], [27962, 9]]);
const potionName = new Map([
  ['regeneration', 'Восстановление'], ['speed', 'Скорость'], ['fireResistance', 'Огнестойкость'],
  ['poison', 'Отравление'], ['healing', 'Мгновенное лечение'], ['nightVision', 'Ночное зрение'],
  ['weakness', 'Слабость'], ['strength', 'Сила'], ['slowness', 'Медлительность'],
  ['harming', 'Моментальный урон'], ['invisibility', 'Невидимость'],
]);
const customPotionNames = new Map([
  [1, 'Скорость'], [2, 'Медлительность'], [3, 'Спешка'], [4, 'Утомление'], [5, 'Сила'],
  [6, 'Мгновенное лечение'], [7, 'Моментальный урон'], [8, 'Прыгучесть'], [9, 'Тошнота'],
  [10, 'Восстановление'], [11, 'Сопротивление'], [12, 'Огнестойкость'], [13, 'Подводное дыхание'],
  [14, 'Невидимость'], [15, 'Слепота'], [16, 'Ночное зрение'], [17, 'Голод'],
  [18, 'Слабость'], [19, 'Отравление'], [20, 'Иссушение'],
]);

const amount = value => Number.isInteger(value) && value >= 0 ? value : 0;
const time = milliseconds => {
  const seconds = Math.floor(milliseconds / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};

export function creativeDefaultNbt(entry) {
  if (entry?.nbt && typeof entry.nbt === 'object' && !Array.isArray(entry.nbt)) return entry.nbt;
  const item = /^creative:(\d+):0$/.exec(entry?.key ?? '');
  const enchantments = item && twilightCreativeEnchantments.get(Number(item[1]));
  return enchantments ? {ench:enchantments.map(([id, lvl])=>({id, lvl}))} : undefined;
}

function potionLines(key, meta, nbt) {
  // ItemPotion skips its effect tooltip for damage zero (Water Bottle).
  if (!meta) return [];
  if (Array.isArray(nbt?.CustomPotionEffects)) {
    const lines = nbt.CustomPotionEffects.flatMap(effect => {
      const id = Number(effect?.Id);
      const name = customPotionNames.get(id);
      if (!name) return [];
      const ticks = amount(effect.Duration);
      const amplifier = amount(effect.Amplifier);
      const level = amplifier ? ' ' + (levels[amplifier+1] ?? amplifier+1) : '';
      return [name + level + (ticks > 20 ? ' (' + time(ticks * 50) + ')' : '')];
    });
    return lines.length ? lines : ['Без эффектов'];
  }
  const potion = potionProfile(key);
  if (!potion?.effect) return ['Без эффектов'];
  const name = potionName.get(potion.effect);
  return [name + (potion.amplifier ? ' II' : '') + (potion.duration ? ' (' + time(potion.duration) + ')' : '')];
}

function enchantmentLines(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.flatMap(enchantment => {
    const name = enchantmentNames.get(Number(enchantment?.id));
    const level = amount(Number(enchantment?.lvl));
    return name && level ? [name + ' ' + (levels[level] ?? level)] : [];
  });
}

export function nativeItemText(stack, entry, label = '') {
  const key = stack?.key ?? entry?.key;
  const match = /^(legacy|creative):(\d+):(\d+)$/.exec(key ?? '');
  if (!match) return {description:[],enchantments:[]};
  const [, family, idText, metaText] = match;
  const id = Number(idText), meta = Number(metaText);
  const nbt = stack ? stack.nbt : creativeDefaultNbt(entry);
  const description = [];
  if (family === 'legacy') {
    const chisel = chiselDescriptions[id]?.[meta];
    if (chisel) description.push(chisel);
    // ItemBlockTFMeta adds warnings for its translated development labels.
    if ([2165, 2175, 2179, 2181].includes(id) && label.includes('[WIP]')) {
      description.push('This block is a work in progress', 'and may have bugs or unintended',
        'effects that may damage your world.', 'Use with caution.');
    }
    if ([2165, 2175, 2179, 2181].includes(id) && label.includes('[NYI]')) {
      description.push('This block has effects', 'that are not yet implemented.');
    }
  } else {
    if (id === 373) description.push(...potionLines(key, meta, nbt));
    if (id === 27997) description.push('Auto-smelting');
    if (id === 28008) description.push('Extra charge damage');
    if (wandCharges.has(id)) description.push(Math.max(0, wandCharges.get(id) - amount(stack?.damage ?? meta)) + ' charges left');
  }
  if (Number.isInteger(nbt?.display?.color)) description.push('Dyed');
  const enchantments = [
    ...(family === 'creative' && id === 403 ? enchantmentLines(nbt?.StoredEnchantments) : []),
    ...enchantmentLines(nbt?.ench),
  ];
  return {description,enchantments};
}

export function nativeItemTooltip(stack, entry, label = '') {
  const {description,enchantments}=nativeItemText(stack,entry,label);
  return [...description,...enchantments];
}
