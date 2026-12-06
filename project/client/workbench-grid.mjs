import {itemName,plainMinecraftText,stackRevision} from '../world/item-text.mjs';
import {craftingIngredients} from '../world/crafting-catalog.mjs';
import {matchWorkbench} from '../world/workbench-recipes.mjs';
import {pendingItemIcon} from './creative-icons.mjs';

const emptyGrid=side=>Array(side**2).fill(null);
function node(tag,className,text) {
  const element=document.createElement(tag);
  if (className) element.className=className;
  if (text) element.textContent=text;
  if (tag==='button') element.type='button';
  return element;
}

export function createWorkbenchGrid(root,{inventory,entryFor,draw,craft,moveInventory}) {
  const work=node('div','craft-grid-recipe');
  const gridNode=node('div','craft-grid-inputs');
  const stock=node('div','craft-grid-stock');
  const inventoryNode=node('div','craft-grid-inventory');
  const hotbar=node('div','craft-grid-inventory craft-grid-hotbar');
  const result=node('div','craft-grid-output');
  const output=node('button','inventory-slot');
  const setup=node('div','craft-grid-setup');
  const instructions=node('p','craft-grid-help','Нажмите предмет, затем ячейку, или перетащите его. Нажмите заполненную ячейку, чтобы вернуть предмет.');
  const clear=node('button',null,'Очистить сетку');
  const outputLabel=node('span','craft-grid-output-label');
  const arrow=node('span','craft-grid-arrow','→');
  arrow.setAttribute('aria-hidden','true');
  output.id='craft-grid-result';
  clear.id='craft-grid-clear';
  gridNode.setAttribute('role','group');
  inventoryNode.setAttribute('role','group');
  inventoryNode.setAttribute('aria-label','Инвентарь игрока');
  hotbar.setAttribute('role','group');
  hotbar.setAttribute('aria-label','Панель быстрого доступа');
  result.append(output,outputLabel);
  work.append(gridNode,arrow,result);
  setup.append(work,instructions,clear);
  stock.append(node('h3',null,'Инвентарь'),inventoryNode,node('h4',null,'Быстрый доступ'),hotbar);
  root.append(setup,stock);

  const lastIcons=new WeakMap();
  let side=3, grid=emptyGrid(side), selected, dragged, transfer, busy=false;
  const stackAt=slot=>inventory().slots[slot];
  const available=slot=>(stackAt(slot)?.count??0)-grid.filter(cell=>cell?.slot===slot).length;
  const locked=()=>busy||Boolean(transfer);
  const reserved=slot=>grid.some(cell=>cell?.slot===slot);
  function paint(button,stack,emptyLabel,count) {
    const identity=stackRevision(stack)+':'+count;
    if (lastIcons.get(button)===identity) return;
    lastIcons.set(button,identity);
    button.replaceChildren();
    const entry=stack&&entryFor(stack);
    const label=plainMinecraftText(itemName(stack))||entry?.name||stack?.key||emptyLabel;
    button.setAttribute('aria-label',count>1?`${label} ×${count}`:label);
    button.dataset.occupied=String(Boolean(stack));
    button.title=label;
    if (entry) button.append(pendingItemIcon(entry,draw));
    if (count>1) button.append(node('span','stack-count',String(count)));
  }

  function put(slot,index) {
    if (locked() || grid[index] || available(slot)<1 || !stackAt(slot)) return;
    grid[index]={slot,revision:stackRevision(stackAt(slot))};
    refresh();
  }

  async function move(from,to) {
    if (locked()||from===to||!stackAt(from)||reserved(from)||reserved(to)) return;
    const operation={};
    transfer=operation;
    refresh();
    try {if (await moveInventory(from,to)&&transfer===operation) selected=undefined;}
    finally {
      if (transfer===operation) {transfer=undefined;refresh();}
    }
  }

  function dragFrom(button,source) {
    button.addEventListener('dragstart',event=>{
      dragged=source;
      event.dataTransfer.setData('text/plain','workbench');
      event.dataTransfer.effectAllowed='move';
    });
    button.addEventListener('dragend',()=>{dragged=undefined;});
  }

  const gridButtons=grid.map((_,index)=>{
    const button=node('button','inventory-slot');
    button.dataset.craftGridSlot=index;
    button.addEventListener('click',()=>{
      if (locked()) return;
      if (grid[index]) {grid[index]=null;refresh();}
      else if (selected!==undefined) put(selected,index);
    });
    dragFrom(button,{index});
    button.addEventListener('dragover',event=>{
      if (!locked() && dragged) event.preventDefault();
    });
    button.addEventListener('drop',event=>{
      if (locked() || !dragged) return;
      event.preventDefault();
      if (dragged.slot!==undefined) put(dragged.slot,index);
      else if (dragged.index!==index) {
        [grid[index],grid[dragged.index]]=[grid[dragged.index],grid[index]];
        refresh();
      }
    });
    return button;
  });
  gridNode.append(...gridButtons);

  const inventoryButtons=Array.from({length:36},(_,slot)=>{
    const button=node('button','inventory-slot');
    button.dataset.craftInventorySlot=slot;
    button.addEventListener('click',()=>{
      if (locked()) return;
      if (available(slot)>0) selected=slot;
      else if (!stackAt(slot)&&selected!==undefined) void move(selected,slot);
      refresh();
    });
    dragFrom(button,{slot});
    button.addEventListener('dragover',event=>{if (!locked()&&dragged) event.preventDefault();});
    button.addEventListener('drop',event=>{
      if (locked()||!dragged) return;
      event.preventDefault();
      if (dragged.slot!==undefined) void move(dragged.slot,slot);
      else if (grid[dragged.index]) {grid[dragged.index]=null;refresh();}
    });
    return button;
  });
  inventoryNode.append(...inventoryButtons.slice(9));
  hotbar.append(...inventoryButtons.slice(0,9));

  function refresh() {
    if (root.hidden) return;
    grid=grid.map(cell=>cell&&stackRevision(stackAt(cell.slot))===cell.revision?cell:null);
    if (selected!==undefined && available(selected)<1) selected=undefined;
    for (const [slot,button] of inventoryButtons.entries()) {
      const count=available(slot);
      button.disabled=locked();
      button.draggable=!locked()&&count>0;
      button.setAttribute('aria-pressed',String(selected===slot));
      paint(button,count>0?stackAt(slot):null,`Ячейка инвентаря ${slot+1}`,count);
    }
    for (const [index,button] of gridButtons.slice(0,grid.length).entries()) {
      const cell=grid[index];
      button.disabled=locked();
      button.draggable=!locked()&&Boolean(cell);
      paint(button,cell&&stackAt(cell.slot),`Ячейка верстака ${index+1}`,1);
    }
    const recipe=matchWorkbench(craftingIngredients(grid,inventory().slots));
    const result=recipe?.output;
    output.disabled=locked()||!recipe;
    paint(output,result,'Результат',result?.count);
    outputLabel.textContent=result?output.getAttribute('aria-label'):'Результат';
    if (result) output.title=`${outputLabel.textContent} · Shift+клик — изготовить несколько`;
    clear.disabled=locked()||grid.every(cell=>!cell);
  }
  clear.addEventListener('click',()=>{grid=emptyGrid(side);selected=undefined;refresh();});
  output.addEventListener('click',event=>{if (!locked()) void craft(grid,event.shiftKey);});
  return {
    refresh,
    show(visible,size=3) {
      side=size;
      grid=emptyGrid(side);selected=undefined;dragged=undefined;transfer=undefined;busy=false;
      root.hidden=!visible;
      gridNode.dataset.size=side;
      gridNode.setAttribute('aria-label',side===3?'Сетка верстака 3 × 3':'Сетка изготовления 2 × 2');
      gridNode.replaceChildren(...gridButtons.slice(0,grid.length));
      refresh();
    },
    setBusy(value) {busy=value;refresh();},
    setGrid(value) {grid=value;selected=undefined;refresh();},
  };
}
