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

export function createWorkbenchGrid(root,{inventory,entryFor,draw,craft}) {
  const work=node('div','craft-grid-recipe');
  const gridNode=node('div','craft-grid-inputs');
  const inventoryNode=node('div','craft-grid-inventory');
  const output=node('button','inventory-slot');
  const instructions=node('p','craft-grid-help','Выберите предмет, затем ячейку. Нажмите заполненную ячейку, чтобы освободить её.');
  const inventoryTitle=node('h3',null,'Инвентарь');
  const clear=node('button',null,'Очистить сетку');
  const outputLabel=node('span','craft-grid-output-label');
  output.id='craft-grid-result';
  clear.id='craft-grid-clear';
  inventoryNode.setAttribute('aria-label','Инвентарь игрока');
  work.append(gridNode,node('span','craft-grid-arrow','→'),output,outputLabel);
  root.append(work,clear,instructions,inventoryTitle,inventoryNode);

  const lastIcons=new WeakMap();
  let side=3, grid=emptyGrid(side), selected, dragged, busy=false;
  const stackAt=slot=>inventory().slots[slot];
  const available=slot=>(stackAt(slot)?.count??0)-grid.filter(cell=>cell?.slot===slot).length;
  function paint(button,stack,emptyLabel,count) {
    const identity=stackRevision(stack)+':'+count;
    if (lastIcons.get(button)===identity) return;
    lastIcons.set(button,identity);
    button.replaceChildren();
    const entry=stack&&entryFor(stack);
    const label=plainMinecraftText(itemName(stack))||entry?.name||stack?.key||emptyLabel;
    button.setAttribute('aria-label',count>1?`${label} ×${count}`:label);
    button.title=label;
    if (entry) button.append(pendingItemIcon(entry,draw));
    if (count>1) button.append(node('span','stack-count',String(count)));
  }

  function put(slot,index) {
    if (busy || grid[index] || available(slot)<1 || !stackAt(slot)) return;
    grid[index]={slot,revision:stackRevision(stackAt(slot))};
    refresh();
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
      if (busy) return;
      if (grid[index]) {grid[index]=null;refresh();}
      else if (selected!==undefined) put(selected,index);
    });
    dragFrom(button,{index});
    button.addEventListener('dragover',event=>{
      if (!busy && dragged) event.preventDefault();
    });
    button.addEventListener('drop',event=>{
      if (busy || !dragged) return;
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
      if (busy || available(slot)<1) return;
      selected=slot;
      refresh();
    });
    dragFrom(button,{slot});
    return button;
  });
  inventoryNode.append(...inventoryButtons.slice(9),...inventoryButtons.slice(0,9));

  function refresh() {
    if (root.hidden) return;
    grid=grid.map(cell=>cell&&stackRevision(stackAt(cell.slot))===cell.revision?cell:null);
    if (selected!==undefined && available(selected)<1) selected=undefined;
    for (const [slot,button] of inventoryButtons.entries()) {
      const count=available(slot);
      button.disabled=busy||count<1;
      button.draggable=!button.disabled;
      button.setAttribute('aria-pressed',String(selected===slot));
      paint(button,count>0?stackAt(slot):null,`Ячейка инвентаря ${slot+1}`,count);
    }
    for (const [index,button] of gridButtons.slice(0,grid.length).entries()) {
      const cell=grid[index];
      button.disabled=busy;
      button.draggable=!busy&&Boolean(cell);
      paint(button,cell&&stackAt(cell.slot),`Ячейка верстака ${index+1}`,1);
    }
    const recipe=matchWorkbench(craftingIngredients(grid,inventory().slots));
    const result=recipe?.output;
    output.disabled=busy||!recipe;
    paint(output,result,'Результат',result?.count);
    outputLabel.textContent=result?output.getAttribute('aria-label'):'Результат';
    clear.disabled=busy||grid.every(cell=>!cell);
  }
  clear.addEventListener('click',()=>{grid=emptyGrid(side);selected=undefined;refresh();});
  output.addEventListener('click',()=>{if (!busy) void craft(grid);});
  return {
    refresh,
    show(visible,size=3) {
      side=size;
      grid=emptyGrid(side);selected=undefined;dragged=undefined;busy=false;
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
