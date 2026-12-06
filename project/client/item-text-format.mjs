import {formatColors,minecraftTextRuns} from '../world/item-text.mjs';

const styles={k:'obfuscated',l:'bold',m:'strike',n:'underline',o:'italic'};
const darkColors=new Set(['#000000','#0000aa','#aa0000','#aa00aa','#555555']);
const glyphs='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const scrambled=new Set();
let nextFrame;

function scramble(text) {
  return Array.from(text,char=>/\s/u.test(char) ? char : glyphs[Math.floor(Math.random()*glyphs.length)]).join('');
}

function animateScrambledText() {
  nextFrame=undefined;
  for (const span of scrambled) {
    if (!span.isConnected) scrambled.delete(span);
    else span.textContent=scramble(span.getAttribute('aria-label'));
  }
  if (scrambled.size) nextFrame=setTimeout(animateScrambledText,120);
}

export function formattedItemText(text) {
  const fragment=document.createDocumentFragment();
  for (const run of minecraftTextRuns(text)) {
    const span=document.createElement('span');
    span.textContent=run.text;
    if (run.color) {
      span.style.color=run.color;
      if (darkColors.has(run.color)) span.classList.add('item-text-dark-color');
    }
    if (run.bold) span.style.fontWeight='700';
    if (run.italic) span.style.fontStyle='italic';
    if (run.underline || run.strike) {
      span.style.textDecorationLine=[run.underline&&'underline',run.strike&&'line-through'].filter(Boolean).join(' ');
    }
    if (run.obfuscated) {
      span.classList.add('item-text-obfuscated');
      span.setAttribute('aria-label',run.text);
      span.textContent=scramble(run.text);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        scrambled.add(span);
        nextFrame??=setTimeout(animateScrambledText,120);
      }
    }
    fragment.append(span);
  }
  return fragment;
}

export function formattedItemLines(lines) {
  const fragment=document.createDocumentFragment();
  for (const [index,line] of lines.entries()) {
    if (index) fragment.append('\n');
    fragment.append(formattedItemText(line));
  }
  return fragment;
}

export function unapprovedItemStar() {
  const star=document.createElement('span');
  star.className='item-text-unapproved';
  star.setAttribute('role','img');
  star.setAttribute('aria-label','Текст не одобрен администратором');
  star.title='Текст не одобрен администратором';
  star.textContent='★';
  return star;
}

export function formatItemSelection(field,code) {
  const {selectionStart:start,selectionEnd:end,value,maxLength}=field;
  const flags=Object.entries(styles);
  const stateAtEnd=text=>{
    const {text:_text,...state}=minecraftTextRuns(text+'\u0000').at(-1);
    return state;
  };
  const formattedStyle=state=>{
    if (code==='r') return {};
    if (styles[code]) return {...state,[styles[code]]:true};
    return {...state,color:formatColors[Number.parseInt(code,16)]};
  };
  function transition(before,after) {
    const reset=before.color!==after.color || flags.some(([,style])=>before[style] && !after[style]);
    const color=formatColors.indexOf(after.color);
    let controls=reset ? '§'+(color<0 ? 'r' : color.toString(16)) : '';
    for (const [marker,style] of flags) {
      if (after[style] && (reset || !before[style])) controls+='§'+marker;
    }
    return controls;
  }

  function apply(line,left,right) {
    const splitsControl=index=>index>0 && /^§[0-9a-fk-or]$/i.test(line.slice(index-1,index+1));
    if (left===right) {
      if (start!==end) return {line,left,right};
      if (splitsControl(left)) left++;
      const prefix=line.slice(0,left);
      const before=stateAtEnd(prefix);
      const controls=transition(before,formattedStyle(before));
      return {line:prefix+controls+line.slice(left),left:left+controls.length,right:left+controls.length};
    }
    if (splitsControl(left)) left--;
    if (splitsControl(right)) right++;
    const prefix=line.slice(0,left);
    const before=stateAtEnd(prefix);
    const runs=minecraftTextRuns(transition({},before)+line.slice(left,right));
    let active=before, replacement='', leading=0;
    for (const {text,...style} of runs) {
      const next=formattedStyle(style);
      const controls=transition(active,next);
      if (!replacement) leading=controls.length;
      replacement+=controls+text;
      active=next;
    }
    const restore=right<line.length ? transition(active,stateAtEnd(line.slice(0,right))) : '';
    return {line:prefix+replacement+restore+line.slice(right),left:left+leading,right:left+replacement.length};
  }

  const firstLine=start===0 ? 0 : value.lastIndexOf('\n',start-1)+1;
  const newline=value.indexOf('\n',end);
  const lastLine=newline<0 ? value.length : newline;
  let originalOffset=firstLine, updatedOffset=firstLine, nextStart, nextEnd;
  const update=value.slice(firstLine,lastLine).split('\n').map(line=>{
    const {line:updated,left,right}=apply(line,Math.max(0,start-originalOffset),Math.min(line.length,end-originalOffset));
    nextStart??=updatedOffset+left;
    nextEnd=updatedOffset+right;
    originalOffset+=line.length+1;
    updatedOffset+=updated.length+1;
    return updated;
  }).join('\n');
  if (maxLength>=0 && value.length-(lastLine-firstLine)+update.length>maxLength) return;
  field.setRangeText(update,firstLine,lastLine,'end');
  field.setSelectionRange(nextStart,nextEnd);
}
