import {creativeDefaultNbt,nativeItemText} from './native-item-tooltip.mjs';

export const writableBook='creative:386:0';
export const writtenBook='creative:387:0';
export const bookPageLimit=2048;
export const bookPagesLimit=100;
export const bookTitleLimit=64;
export const itemNameLimit=96;
export const loreLineLimit=32;
export const loreLimit=1500;
export const bookType=stack=>stack?.key===writableBook ? 'draft' : stack?.key===writtenBook ? 'signed' : null;
export const itemName=stack=>typeof stack?.nbt?.display?.Name==='string' ? stack.nbt.display.Name : '';
export const itemLore=stack=>Array.isArray(stack?.nbt?.display?.Lore) ? stack.nbt.display.Lore.filter(value=>typeof value==='string') : [];
export const itemTextUnapproved=stack=>stack?.nbt?.display?.HoneymoonUnapproved===true;
export const itemTextOverridden=stack=>stack?.nbt?.display?.HoneymoonTextOverride===true;
export const bookPages=stack=>Array.isArray(stack?.nbt?.pages) && stack.nbt.pages.length ? stack.nbt.pages : [''];

export function publicItemText(nbt,signedBook=false) {
  const stack={nbt};
  const Name=itemName(stack), Lore=itemLore(stack);
  const override=itemTextOverridden(stack), unapproved=itemTextUnapproved(stack);
  const title=signedBook && typeof nbt?.title==='string' ? nbt.title : '';
  const author=signedBook && typeof nbt?.author==='string' ? nbt.author : '';
  const display={
    ...((Name || override && typeof nbt.display.Name==='string') && {Name}),
    ...((Lore.length || override && Array.isArray(nbt.display.Lore)) && {Lore}),
    ...(override && {HoneymoonTextOverride:true}),
    ...(unapproved && {HoneymoonUnapproved:true}),
  };
  if (!Object.keys(display).length && !title && !author) return undefined;
  return {
    ...(Object.keys(display).length && {display}),
    ...(title && {title}),...(author && {author}),
  };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value!=='object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
}

export function stackType({count:_count,copied:_copied,object,nbt,legacyNbt,...stack}) {
  const portable=object && {...object};
  if (portable) { delete portable.position; delete portable.key; }
  return JSON.stringify(canonical({...stack,...(portable&&{object:portable}),
    ...(nbt&&Object.keys(nbt).length&&{nbt}),...(legacyNbt&&Object.keys(legacyNbt).length&&{legacyNbt})}));
}

export function stackRevision(stack) {
  if (!stack) return '';
  const content=stackType(stack)+'|'+stack.count;
  let left=0x811c9dc5,right=0x7ed55d16;
  for (let i=0; i<content.length; i++) {
    const number=content.charCodeAt(i);
    left=Math.imul(left^number,0x01000193);
    right=Math.imul(right^number,0x9e3779b1);
  }
  return [left,right].map(value=>(value>>>0).toString(16).padStart(8,'0')).join('');
}

export const plainMinecraftText=text=>String(text??'').replace(/§[0-9a-fk-or]/gi,'');

export function writtenBookInfo(stack) {
  if (bookType(stack)!=='signed') return null;
  const text=value=>typeof value==='string' ? plainMinecraftText(value).trim() : '';
  return {title:text(stack.nbt?.title)||'Написанная книга',author:text(stack.nbt?.author)};
}

function effectiveItemText(stack,defaultName,description) {
  const display=stack?.nbt?.display;
  const override=itemTextOverridden(stack);
  const name=override && typeof display?.Name==='string' ? display.Name : itemName(stack) || defaultName;
  const lore=itemLore(stack);
  return {name,lore:override && Array.isArray(display?.Lore) ? lore : [...description,...lore]};
}

export function editableItemText(stack,defaultName='',entry) {
  const {description}=nativeItemText(stack,entry,defaultName);
  return effectiveItemText(stack,defaultName,description);
}

export function itemTooltipParts(stack,defaultName='',{withLore=false,entry}={}) {
  const metadata=stack ?? (entry && {key:entry.key,nbt:creativeDefaultNbt(entry)});
  const {description,enchantments}=withLore ? nativeItemText(metadata,entry,defaultName) :
    {description:[],enchantments:[]};
  const {name,lore}=effectiveItemText(metadata,defaultName,description);
  const author=writtenBookInfo(metadata)?.author;
  const details=author ? [`Автор: ${author}`] : [];
  return {name,lore:withLore ? lore : [],details,enchantments,unapproved:itemTextUnapproved(metadata)};
}

export function itemTooltip(stack,label,options) {
  const {lore,details,enchantments}=itemTooltipParts(stack,label,options);
  return [label,...lore.map(plainMinecraftText),...details,...enchantments].join('\n');
}

export const formatColors=['#000000','#0000aa','#00aa00','#00aaaa','#aa0000','#aa00aa','#ffaa00','#aaaaaa',
  '#555555','#5555ff','#55ff55','#55ffff','#ff5555','#ff55ff','#ffff55','#ffffff'];

const formatStyles={k:'obfuscated',l:'bold',m:'strike',n:'underline',o:'italic'};

export function minecraftTextRuns(text) {
  const parts=String(text??'').split(/(§[0-9a-fk-or])/gi);
  const runs=[];
  let style={};
  for (const [index,part] of parts.entries()) {
    if (index%2===0) {
      if (part) runs.push({text:part,...style});
      continue;
    }
    const code=part[1].toLowerCase();
    if (formatStyles[code]) style={...style,[formatStyles[code]]:true};
    else style=code==='r' ? {} : {color:formatColors[parseInt(code,16)]};
  }
  return runs;
}
