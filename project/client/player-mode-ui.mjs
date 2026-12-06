import {basicRecipes} from '../world/survival-tools.mjs';
import {craftingTableRecipe,workbenchRecipes} from '../world/workbench-recipes.mjs';
import {createWorkbenchGrid} from './workbench-grid.mjs';
import {createWorkbenchRecipesUi} from './workbench-recipes-ui.mjs';

const labels={game:'Игровой',creative:'Креатив',spectator:'Наблюдатель'};
const handRecipes=[...basicRecipes,craftingTableRecipe];
function selectMode(value,inherit=false) {
  const select=document.createElement('select');
  for (const [mode,title] of [...(inherit?[['','Как на сервере']]:[]),...Object.entries(labels)]) {
    if (mode==='spectator' && !inherit) continue;
    const option=document.createElement('option');
    option.value=mode;
    option.textContent=title;
    select.append(option);
  }
  select.value=value??'';
  return select;
}

export function createPlayerModeUi({element,fetchModes,changeMode,craft,inventory,entryFor,drawItem,moveInventory,
  revive,changed,pause,resume,notice,receiveSpectator}) {
  const health=element('health'), death=element('death-screen'), deathTitle=element('death-title'), reviveButton=element('revive');
  const admin=element('mode-menu'), administrator=element('mode-toggle'), list=element('mode-players');
  const selfMode=element('self-mode-toggle');
  const defaultRow=element('mode-default'), craftMenu=element('craft-menu'), craftToggle=element('craft-toggle');
  const right=element('mode-error'), craftError=element('craft-error');
  let cells=[];
  let state, deathTime, retry, selfUid, pending=false;
  let craftContext;
  const craftGrid=element('craft-grid');
  const craftTabs=[element('craft-tab-grid'),element('craft-tab-recipes')];
  const workbenchGrid=createWorkbenchGrid(craftGrid,{inventory,entryFor,draw:drawItem,moveInventory,
    craft:(grid,repeat)=>submitCraft(undefined,craftContext,grid,repeat)});
  const recipeBook=createWorkbenchRecipesUi(element('craft-recipes'),{inventory,entryFor,draw:drawItem,
    fill(grid) {
      workbenchGrid.setGrid(grid);
      showCraftTab(0);
      element('craft-grid-result').focus();
    },
    craft(grid,repeat) {
      workbenchGrid.setGrid(grid);
      return submitCraft(undefined,craftContext,grid,repeat);
    },
    quickCraft:recipe=>submitCraft(recipe,craftContext),
  });
  const craftErrors={missing_ingredients:'В инвентаре не хватает материалов',inventory_full:'В инвентаре нет места',
    workbench_required:'Подойдите к верстаку и откройте его снова',workbench_too_far:'Верстак слишком далеко',
    stale_cell:'Верстак изменился. Откройте его снова',stale_inventory_item:'Инвентарь изменился. Разложите предметы снова',
    invalid_craft_grid:'Из этих предметов в таком порядке ничего не получается'};
  function update(next) {
    if (!next) return;
    state=next;
    health.hidden=next.mode!=='game'||Boolean(next.death)||next.spectator;
    const maxHealth=next.maxHealth??10;
    if (cells.length!==maxHealth) {
      cells=Array.from({length:maxHealth},()=>document.createElement('span'));
      health.setAttribute('aria-valuemax',String(maxHealth));
      health.replaceChildren(...cells);
    }
    health.setAttribute('aria-valuenow',String(next.health));
    cells.forEach((cell,index)=>cell.classList.toggle('filled',index<next.health));
    administrator.hidden=!next.admin;
    selfMode.hidden=!next.admin||!selfUid;
    selfMode.disabled=pending;
    selfMode.textContent=`Режим: ${labels[next.spectator?'spectator':next.mode]}`;
    craftToggle.hidden=next.mode!=='game'||next.spectator;
    death.hidden=!next.death;
    deathTitle.textContent=next.death?.cause==='lava'?'Сгорел':'Помер';
    if (deathTime!==next.death?.at) {
      deathTime=next.death?.at;
      clearTimeout(retry);
      reviveButton.hidden=true;
      if (next.death) retry=setTimeout(()=>{reviveButton.hidden=false;},850);
    }
    changed(next);
  }
  function render(config) {
    const openRows=new Set([...list.querySelectorAll('[data-mode-player-uid][open]')].map(row=>row.dataset.modePlayerUid));
    const focused=document.activeElement;
    const focusedPlayer=focused?.closest('[data-mode-player-uid]')?.dataset.modePlayerUid;
    const focusDefault=defaultRow.contains(focused);
    const global=selectMode(config.mode);
    global.setAttribute('aria-label','Режим по умолчанию');
    global.addEventListener('change',()=>void change({mode:global.value}));
    defaultRow.replaceChildren(global);
    list.replaceChildren(...config.players.map(profile=>{
      const row=document.createElement('details'), summary=document.createElement('summary');
      const label=document.createElement('label');
      const mode=selectMode(profile.spectator?'spectator':profile.override,true);
      row.className='mode-player-management';
      row.dataset.modePlayerUid=profile.id;
      row.open=openRows.has(profile.id);
      summary.textContent=`${profile.nickname} · ${labels[profile.spectator?'spectator':profile.mode??config.mode]}`;
      label.append('Изменить режим',mode);
      row.append(summary,label);
      mode.addEventListener('change',()=>void change({target:profile.id,mode:mode.value||null}));
      return row;
    }));
    if (config.players.length===0) list.textContent='Пока нет игроков в мире';
    if (focusedPlayer) list.querySelector(`[data-mode-player-uid="${CSS.escape(focusedPlayer)}"] > summary`)?.focus({preventScroll:true});
    else if (focusDefault) global.focus({preventScroll:true});
  }
  async function change(fields) {
    if (pending) return;
    pending=true;
    selfMode.disabled=true;
    right.textContent='';
    try {
      const result=await changeMode(fields);
      if (!result.ok) throw new Error(result.body.error);
      if (result.body.selfMode) update(result.body.selfMode);
      if (result.body.observing?.uid===selfUid) await receiveSpectator(result.body.observing);
      if (admin.open) render(result.body);
    } catch {
      right.textContent='Не удалось обновить режим';
      if (!admin.open && fields.target===selfUid) notice(right.textContent);
      try {if (admin.open) render(await fetchModes());} catch {}
    } finally {
      pending=false;
      selfMode.disabled=false;
    }
  }
  selfMode.addEventListener('click',()=>{
    if (state?.admin&&selfUid) void change({target:selfUid,mode:state.spectator?'game':state.mode==='game'?'creative':'spectator'});
  });
  administrator.addEventListener('click',async()=>{
    if (!state?.admin||admin.open) return;
    pause();
    admin.showModal();
    right.textContent='';
    list.replaceChildren();
    defaultRow.replaceChildren();
    try {render(await fetchModes());}
    catch {right.textContent='Список игроков недоступен';}
  });
  element('mode-close').addEventListener('click',()=>admin.close());
  element('craft-close').addEventListener('click',()=>craftMenu.close());
  for (const [index,tab] of craftTabs.entries()) {
    tab.addEventListener('click',()=>showCraftTab(index));
    tab.addEventListener('keydown',event=>{
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const active=event.key==='Home'?0:event.key==='End'?1:1-index;
      showCraftTab(active);
      craftTabs[active].focus();
    });
  }
  craftMenu.addEventListener('close',()=>{
    const workbench=craftContext?.station;
    craftContext=undefined;
    workbenchGrid.show(false);
    recipeBook.show(false);
    if (workbench) resume?.();
  });
  craftToggle.addEventListener('click',()=>openCraft());
  function openCraft(station) {
    if ((!station && state?.mode!=='game') || state?.death || state?.spectator || craftMenu.open) return false;
    const context={station,pending:false};
    craftContext=context;
    const recipes=station ? [...handRecipes,...workbenchRecipes] : handRecipes;
    element('craft-title').textContent=station ? 'Верстак' : 'Изготовить';
    workbenchGrid.show(true,station?3:2);
    recipeBook.reset(station?3:2,recipes);
    showCraftTab(0);
    pause();
    craftError.textContent='';
    craftMenu.showModal();
    return true;
  }
  function showCraftTab(index) {
    craftError.textContent='';
    for (const [position,tab] of craftTabs.entries()) {
      tab.setAttribute('aria-selected',String(index===position));
      tab.tabIndex=index===position?0:-1;
    }
    craftGrid.hidden=index!==0;
    recipeBook.show(index===1);
    workbenchGrid.refresh();
  }
  async function submitCraft(recipe,context,grid,repeat=false) {
    if (!context || context.pending) return;
    context.pending=true;
    workbenchGrid.setBusy(true);
    recipeBook.setBusy(true);
    craftError.textContent='';
    try {
      const result=await craft(recipe,context.station,grid,grid?{retain:true,repeat}:undefined);
      if (craftContext!==context || !craftMenu.open) return;
      if (result.ok && grid) workbenchGrid.setGrid(result.body.grid);
      craftError.textContent=result.ok ? 'Готово' : craftErrors[result.body?.error]??'Не удалось изготовить';
    } catch {
      if (craftContext===context && craftMenu.open) craftError.textContent='Связь с сервером прервана';
    } finally {
      context.pending=false;
      if (craftContext===context) {
        workbenchGrid.setBusy(false);
        recipeBook.setBusy(false);
      }
    }
  }
  reviveButton.addEventListener('click',async()=>{
    if (!state?.death||reviveButton.disabled) return;
    reviveButton.disabled=true;
    try {await revive();}
    catch {notice('Не удалось ожить');}
    finally {reviveButton.disabled=false;}
  });
  return {update,setSelf(uid){selfUid=uid;},
    refreshCraftInventory() {workbenchGrid.refresh();recipeBook.refresh();},
    openWorkbench({x,y,z,hit,revision,expectedRevision}) {
      return openCraft({x,y,z,hit,expectedRevision:expectedRevision??revision??0});
    },
    setAdmin(allowed) {if(state && state.admin!==allowed) update({...state,admin:allowed});},
    setSpectator(enabled) {if(state && state.spectator!==enabled) update({...state,spectator:enabled});},
    changeSelf(mode) {if(state?.admin && selfUid) return change({target:selfUid,mode});},
    get active(){return Boolean(state);},get creative(){return state?.mode!=='game';},
    get admin(){return Boolean(state?.admin);},get death(){return state?.mode==='game'?state.death:null;},
    isOpen:()=>admin.open||craftMenu.open};
}
