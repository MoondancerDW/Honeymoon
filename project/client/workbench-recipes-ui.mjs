import {craftStack,craftingIngredientKey,craftingInputMatches} from '../world/crafting-catalog.mjs';
import nativeTabs from '../world/creative-tab-order.mjs';
import {craftingRecipeLayout,planCraftingRecipe,workbenchGuideRecipes} from '../world/workbench-guide.mjs';
import {pendingItemIcon} from './creative-icons.mjs';

const categories=[['all','Все'],['buildingBlocks','Блоки'],['decorations','Декор'],['redstone','Механизмы'],
  ['transportation','Транспорт'],['food','Еда'],['tools','Инструменты'],['combat','Оружие и броня'],
  ['brewing','Зельеварение'],['materials','Материалы'],['microblocks','Микроблоки'],['redpower','RedPower'],
  ['furniture','Мебель'],['chisel','Chisel'],['mods','Моды'],['misc','Разное'],['quick','Быстрые']];
const vanillaCategories=new Map();
for (const tab of nativeTabs) {
  if (!categories.some(([category])=>category===tab.id)) continue;
  for (const id of tab.entries) if (!vanillaCategories.has(id)) vanillaCategories.set(id,tab.id);
}
const modCategories=new Map([['RedPower','redpower'],['Chisel','chisel'],['Chisel Retro','chisel'],
  ['Jammy Furniture','furniture'],['BiblioCraft','furniture']]);
const collator=new Intl.Collator('ru',{numeric:true});
const pageSize=24;
const digits=key=>key.split(':').slice(1).join(':');

function categoryFor(entry,key) {
  if (entry?.kind==='microblock'||entry?.category==='microblocks') return 'microblocks';
  if (modCategories.has(entry?.mod)) return modCategories.get(entry.mod);
  if (entry?.category==='jammy') return 'furniture';
  if (entry?.category==='redpower'||entry?.category==='chisel') return entry.category;
  if (entry?.mod&&entry.mod!=='Minecraft') return 'mods';
  return vanillaCategories.get(digits(key))??({build:'buildingBlocks',blocks:'buildingBlocks',decor:'decorations',nature:'decorations',redstone:'redstone'})[entry?.category]??'misc';
}

function makeNode(document,tag,className,text) {
  const node=document.createElement(tag);
  if (className) node.className=className;
  if (text) node.textContent=text;
  if (tag==='button') node.type='button';
  return node;
}

export function createWorkbenchRecipesUi(root,{inventory,entryFor,draw,fill,craft,quickCraft}) {
  const document=root.ownerDocument;
  const node=(...args)=>makeNode(document,...args);
  const filter=node('input','craft-recipe-search');
  filter.type='search';
  filter.autocomplete='off';
  filter.placeholder='Поиск по названию или ID';
  filter.setAttribute('aria-label','Поиск рецептов');
  const tabs=node('div','craft-categories');
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','Категории рецептов');
  const comparison=node('div','craft-recipes-content');
  const listSection=node('section','craft-recipes-list-section');
  const list=node('div','craft-recipe-list');
  list.id='craft-list';
  const pagination=node('div','craft-recipe-pagination');
  const previous=node('button',null,'‹'), next=node('button',null,'›'), pageLabel=node('span');
  previous.setAttribute('aria-label','Предыдущая страница рецептов');
  next.setAttribute('aria-label','Следующая страница рецептов');
  pagination.append(previous,pageLabel,next);
  listSection.append(list,pagination);
  const detail=node('section','craft-recipe-detail');
  detail.hidden=true;
  const title=node('h3','craft-selected-recipe');
  const variants=node('select','craft-recipe-variants');
  variants.setAttribute('aria-label','Вариант рецепта');
  const layoutNode=node('div','craft-recipe-pattern');
  layoutNode.setAttribute('aria-label','Раскладка ингредиентов');
  const ingredients=node('div','craft-recipe-ingredients');
  const note=node('p','craft-recipe-note');
  const availability=node('p','craft-recipe-availability');
  availability.setAttribute('role','status');
  const actions=node('div','craft-recipe-actions');
  const prepare=node('button',null,'Разложить'), create=node('button',null,'Изготовить');
  prepare.id='craft-recipe-prepare';
  create.id='craft-recipe-make';
  actions.append(prepare,create);
  detail.append(title,variants,layoutNode,ingredients,note,availability,actions);
  comparison.append(listSection,detail);
  root.append(filter,tabs,comparison);

  let groups, side=3, shortcuts=[], category='all', page=0, selected, choice=0, plan, busy=false;
  const icon=entry=>entry&&pendingItemIcon(entry,draw);
  function collect() {
    const outputs=new Map();
    function add(output,variant) {
      const {key}=output;
      let group=outputs.get(key);
      if (!group) {
        const entry=entryFor(output);
        const name=entry?.name||key;
        group={key,name,entry,category:categoryFor(entry,key),variants:[],
          search:[name,entry?.english,digits(key),key,entry?.mod].filter(Boolean).join(' ').toLowerCase()};
        outputs.set(key,group);
      }
      group.variants.push(variant);
    }
    for (const recipe of workbenchGuideRecipes) {
      const layout=craftingRecipeLayout(recipe,side);
      if (layout) add(craftStack(recipe.output),{recipe,layout});
    }
    for (const recipe of shortcuts) add(craftStack([recipe.output,recipe.count]),{quick:recipe});
    groups=[...outputs.values()].sort((left,right)=>collator.compare(left.name,right.name)||collator.compare(left.key,right.key));
    const shown=new Set(groups.map(group=>group.category));
    if (shortcuts.length) shown.add('quick');
    tabs.replaceChildren(...categories.filter(([id])=>id==='all'||shown.has(id)).map(([id,label])=>{
      const button=node('button',null,label);
      button.dataset.craftCategory=id;
      button.addEventListener('click',()=>{category=id;page=0;selected=undefined;renderList();});
      return button;
    }));
  }

  function viableVariants(group) {
    return category==='quick'?group.variants.filter(variant=>variant.quick):group.variants;
  }

  function renderList() {
    if (root.hidden) return;
    if (!groups) collect();
    const term=filter.value.trim().toLowerCase();
    for (const button of tabs.children) button.setAttribute('aria-pressed',String(button.dataset.craftCategory===category));
    const found=groups.filter(group=>(category==='all'||group.category===category||category==='quick'&&group.variants.some(variant=>variant.quick))&&
      (!term||group.search.includes(term)));
    const pages=Math.max(1,Math.ceil(found.length/pageSize));
    page=Math.min(page,pages-1);
    const displayed=found.slice(page*pageSize,(page+1)*pageSize);
    if (!displayed.includes(selected)) {
      selected=displayed[0];
      choice=0;
    }
    list.replaceChildren(...displayed.map(group=>{
      const button=node('button','craft-recipe-option');
      button.dataset.craftRecipeOutput=group.key;
      button.setAttribute('aria-pressed',String(selected===group));
      const picture=icon(group.entry);
      if (picture) button.append(picture);
      button.append(node('span',null,group.name));
      button.addEventListener('click',()=>{
        selected=group;
        const slots=inventory().slots;
        choice=Math.max(0,viableVariants(group).findIndex(({recipe,layout})=>recipe&&planCraftingRecipe(recipe,layout,slots)));
        for (const item of list.children) item.setAttribute('aria-pressed',String(item===button));
        renderDetail();
      });
      return button;
    }));
    if (!displayed.length) list.append(node('p','craft-recipes-empty','Рецепты не найдены.'));
    list.scrollTop=0;
    pagination.hidden=pages<=1;
    previous.disabled=page===0;
    next.disabled=page>=pages-1;
    pageLabel.textContent=`${page+1} из ${pages}`;
    renderDetail();
  }

  function representative(input) {
    const held=inventory().slots.find(stack=>craftingInputMatches(input,craftingIngredientKey(stack)));
    const example=held??craftStack([(Array.isArray(input)?input[0]:input).replace(/\*$/,'0'),1]);
    return entryFor(example);
  }

  function renderDetail() {
    detail.hidden=!selected;
    if (!selected) return;
    const candidates=viableVariants(selected);
    const {recipe,layout,quick}=candidates[choice];
    const quantity=quick?.count??recipe.output[1]??1;
    title.textContent=quantity>1?`${selected.name} ×${quantity}`:selected.name;
    variants.hidden=candidates.length<2;
    variants.replaceChildren(...candidates.map(({recipe,layout,quick},index)=>{
      const summary=quick ? `Быстро · ${quick.title}` : layout.filter(Boolean).map(representative).map(entry=>entry?.name).filter(Boolean);
      const option=node('option',null,quick ? summary : `${index+1}. ${[...new Set(summary)].join(', ')}`);
      option.value=String(index);
      option.selected=index===choice;
      return option;
    }));
    layoutNode.hidden=!layout;
    const required=new Map();
    if (layout) {
      layoutNode.style.setProperty('--craft-pattern-size',String(side));
      layoutNode.replaceChildren(...layout.map(input=>{
        const square=node('span','craft-recipe-sample');
        if (input) {
          const entry=representative(input);
          const name=entry?.name??String(input);
          const picture=icon(entry);
          if (picture) square.append(picture);
          square.title=Array.isArray(input)?`${name} · ${input.length} вариантов`:name;
          square.setAttribute('aria-label',square.title);
          required.set(name,(required.get(name)??0)+1);
        }
        return square;
      }));
    } else for (const ingredient of quick.ingredients) required.set(ingredient.name,ingredient.count);
    ingredients.textContent=[...required].map(([name,count])=>`${name} ×${count}`).join(' · ');
    note.textContent=quick?'Материалы берутся из инвентаря.':recipe.note??(recipe.size?'':'Ингредиенты можно разложить в любом порядке.');
    prepare.hidden=!layout;
    refresh();
  }

  function refresh() {
    if (root.hidden||!selected) return;
    const {recipe,layout}=viableVariants(selected)[choice];
    plan=layout&&planCraftingRecipe(recipe,layout,inventory().slots);
    availability.textContent=layout&&!plan?'Для этой раскладки нужны подходящие материалы.':'';
    prepare.disabled=busy||!plan;
    create.disabled=busy||Boolean(layout&&!plan);
    create.title=layout?'Shift+клик — изготовить несколько':'';
  }

  filter.addEventListener('input',()=>{page=0;selected=undefined;renderList();});
  previous.addEventListener('click',()=>{page--;renderList();});
  next.addEventListener('click',()=>{page++;renderList();});
  variants.addEventListener('change',()=>{choice=Number(variants.value);renderDetail();});
  prepare.addEventListener('click',()=>{if (!busy&&plan) fill(plan);});
  create.addEventListener('click',event=>{
    if (busy||!selected) return;
    const {quick}=viableVariants(selected)[choice];
    if (quick) void quickCraft(quick.id);
    else if (plan) void craft(plan,event.shiftKey);
  });
  return {
    reset(size,recipes) {side=size;shortcuts=recipes;groups=selected=undefined;page=0;choice=0;busy=false;category='all';filter.value='';},
    show(visible) {root.hidden=!visible;if (visible) renderList();},
    refresh,
    setBusy(value){busy=value;refresh();},
  };
}
