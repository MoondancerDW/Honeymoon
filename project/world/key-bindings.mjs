const movement = 'Движение';
const world = 'Мир и предметы';
const view = 'Камера и игра';
const social = 'Чат и игроки';
const admin = 'Управление миром';

export const keyBindingDefinitions = [
  ['forward', movement, 'Вперёд', 'KeyW', 'ArrowUp'],
  ['backward', movement, 'Назад', 'KeyS', 'ArrowDown'],
  ['left', movement, 'Влево', 'KeyA', 'ArrowLeft'],
  ['right', movement, 'Вправо', 'KeyD', 'ArrowRight'],
  ['jump', movement, 'Прыжок / подъём', 'Space'],
  ['descend', movement, 'Спуск в полёте', 'ControlLeft', 'ControlRight'],
  ['sprint', movement, 'Ускориться', 'ShiftLeft', 'ShiftRight'],
  ['autoMove', movement, 'Автодвижение', 'KeyH'],
  ['flight', movement, 'Включить полёт', 'KeyF'],
  ['teleportAbility', movement, 'Магический телепорт', 'KeyM'],
  ['crouch', movement, 'Присесть / подобрать предмет', 'KeyC'],
  ['crawl', movement, 'Ползти', 'KeyV'],
  ['sit', movement, 'Сесть / встать', 'KeyX'],
  ['attack', world, 'Ударить / сломать блок', 'Mouse0'],
  ['place', world, 'Поставить / применить предмет', 'Mouse2'],
  ['copy', world, 'Копировать блок', 'Mouse1', 'KeyO'],
  ['rotate', world, 'Повернуть деталь', 'KeyR'],
  ['chisel', world, 'Взять резец', 'KeyK'],
  ['interact', world, 'Взаимодействовать', 'KeyE'],
  ['drop', world, 'Выбросить предмет', 'KeyQ'],
  ['swapHands', world, 'Поменять предметы в руках', 'KeyN'],
  ['catalog', world, 'Каталог предметов', 'KeyI'],
  ['inventory', world, 'Личный инвентарь', 'KeyJ'],
  ...Array.from({length:9},(_,i)=>[`hotbar${i+1}`,'Панель быстрого доступа',`Ячейка ${i+1}`,`Digit${i+1}`]),
  ['perspective', view, 'Сменить вид камеры', 'F5', 'KeyY'],
  ['orbit', view, 'Свободный обзор', 'KeyU'],
  ['wave', social, 'Помахать копытом', 'KeyB'],
  ['dance', social, 'Танцевать', 'KeyZ'],
  ['chat', social, 'Открыть чат', 'KeyT', 'Enter', 'NumpadEnter'],
  ['players', social, 'Список игроков', 'Tab'],
  ['clock', admin, 'Настроить игровое время', 'KeyL'],
  ['teleport', admin, 'Телепорт по координатам', 'KeyG'],
  ['spectator', admin, 'Режим наблюдателя', 'KeyP'],
].map(([id,group,label,...defaults])=>Object.freeze({id,group,label,defaults:Object.freeze(defaults),
  administrator:group===admin}));

const byAction=new Map(keyBindingDefinitions.map(action=>[action.id,action]));
const namedKeys={
  Backquote:'`', Minus:'−', Equal:'=', BracketLeft:'[', BracketRight:']', Backslash:'\\',
  IntlBackslash:'\\ (ISO)', IntlRo:'Ro', IntlYen:'¥', Quote:"'", Semicolon:';', Comma:',', Period:'.', Slash:'/',
  ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→',
  Space:'Пробел', ShiftLeft:'Shift лев.', ShiftRight:'Shift прав.',
  ControlLeft:'Ctrl лев.', ControlRight:'Ctrl прав.', AltLeft:'Alt лев.', AltRight:'Alt прав.',
  Backspace:'Backspace', Tab:'Tab', Enter:'Enter', Escape:'Esc', CapsLock:'Caps Lock',
  Insert:'Insert', Delete:'Delete', Home:'Home', End:'End', PageUp:'Page Up', PageDown:'Page Down',
  NumpadEnter:'Enter (цифр.)', NumpadAdd:'+ (цифр.)', NumpadSubtract:'− (цифр.)',
  NumpadMultiply:'× (цифр.)', NumpadDivide:'÷ (цифр.)', NumpadDecimal:'. (цифр.)',
  Mouse0:'ЛКМ', Mouse1:'СКМ', Mouse2:'ПКМ',
};
const regularCode=/^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9]|F(?:[1-9]|1[0-2]))$/;

export function validKeyBindingCode(code) {
  return typeof code==='string' && code!=='Escape' && (Object.hasOwn(namedKeys,code) || regularCode.test(code));
}

export function keyBindingLabel(code) {
  if (Object.hasOwn(namedKeys,code)) return namedKeys[code];
  if (/^Numpad[0-9]$/.test(code)) return code.slice(6)+' (цифр.)';
  return /^(?:Key[A-Z]|Digit[0-9])$/.test(code) ? code.at(-1) : code;
}

export function keyBindingCodes(overrides,id) {
  if (overrides && Object.hasOwn(overrides,id)) return [overrides[id]];
  return byAction.get(id)?.defaults ?? [];
}

export function keyBindingDisplay(overrides,id) {
  return keyBindingCodes(overrides,id).map(keyBindingLabel).join(' / ');
}

export function validKeyBindings(overrides) {
  if (!overrides || typeof overrides!=='object' || Array.isArray(overrides)) return false;
  const prototype=Object.getPrototypeOf(overrides);
  if (prototype!==Object.prototype && prototype!==null) return false;
  const entries=Object.entries(overrides);
  if (entries.length>byAction.size || entries.some(([id,code])=>!byAction.has(id) || !validKeyBindingCode(code))) return false;
  const assigned=new Set();
  for (const {id} of keyBindingDefinitions) {
    for (const code of keyBindingCodes(overrides,id)) {
      if (assigned.has(code)) return false;
      assigned.add(code);
    }
  }
  return true;
}
