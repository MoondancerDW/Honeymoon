import {keyBindingCodes,keyBindingDefinitions,keyBindingDisplay,keyBindingLabel,validKeyBindingCode,validKeyBindings}
  from '../world/key-bindings.mjs';

export function createKeyBindingsUi(root,{save}) {
  const find=id=>root.querySelector('#'+id);
  const list=find('key-binding-list');
  const status=find('key-binding-status');
  const capture=find('key-binding-capture');
  const capturePanel=capture.parentElement;
  const cancel=find('cancel-key-binding');
  const swap=find('swap-key-binding');
  const resetAll=find('reset-key-bindings');
  const rows=new Map();
  const guidance=[...document.querySelectorAll('[data-binding-guide]')];
  const shortcuts=[
    ['inventory-toggle','inventory'],['creative-toggle','catalog'],
    ['chat-toggle','chat','Чат'],['clock-toggle','clock','Игровое время'],
    ['teleport-toggle','teleport','Телепорт по координатам'],
  ];
  let bindings={}, action, alternate, ready=false, pending=false, generation=0, contextMenuUntil=0;

  function button(text) {
    const element=document.createElement('button');
    element.type='button';
    element.textContent=text;
    return element;
  }

  let group, label;
  for (const definition of keyBindingDefinitions) {
    if (label!==definition.group) {
      label=definition.group;
      group=document.createElement('section');
      group.className='key-binding-group';
      if (definition.administrator) {
        group.dataset.adminControlHint='';
        group.hidden=true;
      }
      const heading=document.createElement('h3');
      heading.textContent=label;
      group.append(heading);
      list.append(group);
    }
    const row=document.createElement('div');
    row.className='key-binding-row';
    const name=document.createElement('span');
    name.textContent=definition.label;
    const binding=button('');
    binding.dataset.bindingAction=definition.id;
    const reset=button('Сброс');
    reset.dataset.bindingReset=definition.id;
    reset.setAttribute('aria-label','Сбросить клавишу действия «'+definition.label+'»');
    row.append(name,binding,reset);
    group.append(row);
    rows.set(definition.id,{...definition,binding,reset});
    binding.addEventListener('click',()=>{
      action=definition.id;
      alternate=undefined;
      status.textContent='Выберите кнопку для действия «'+definition.label+'».';
      render();
      capture.focus({preventScroll:true});
    });
    reset.addEventListener('click',()=>{
      const next={...bindings};
      delete next[definition.id];
      finishCapture();
      if (validKeyBindings(next)) void commit(next);
      else status.textContent='Исходная клавиша занята. Измените второе назначение или сбросьте всю раскладку.';
    });
  }

  function updateGuidance() {
    for (const element of guidance) {
      const {bindingGuide,bindingModifier,bindingSuffix}=element.dataset;
      const actions=bindingGuide.split(' ');
      const labels=actions.map(id=>keyBindingDisplay(bindings,id));
      if (bindingModifier) labels.push(bindingModifier+'+'+keyBindingLabel(keyBindingCodes(bindings,actions[0])[0]));
      if (bindingSuffix) labels.push(bindingSuffix);
      element.textContent=labels.join(' · ');
    }
    for (const [id,action,caption] of shortcuts) {
      const element=document.getElementById(id);
      if (!element) continue;
      const keys=keyBindingCodes(bindings,action).filter(code=>!code.startsWith('Mouse')).map(code=>
        code.replace(/^Key([A-Z])$/,'$1').replace(/^Digit([0-9])$/,'$1')
          .replace(/^(Control|Shift|Alt)(?:Left|Right)$/,'$1'));
      if (keys.length) element.setAttribute('aria-keyshortcuts',[...new Set(keys)].join(' '));
      else element.removeAttribute('aria-keyshortcuts');
      if (caption) element.title=caption+' · '+keyBindingDisplay(bindings,action);
    }
  }

  function render() {
    capturePanel.hidden=!action;
    swap.hidden=!alternate;
    resetAll.disabled=!ready || pending || !Object.keys(bindings).length;
    for (const [id,row] of rows) {
      const value=keyBindingDisplay(bindings,id);
      row.binding.textContent=value;
      row.binding.setAttribute('aria-label',row.label+' · '+value);
      row.binding.setAttribute('aria-pressed',String(action===id));
      row.binding.disabled=!ready||pending;
      row.reset.disabled=!ready || pending || !Object.hasOwn(bindings,id);
    }
  }

  function finishCapture(returnFocus=false) {
    const previous=action;
    action=alternate=undefined;
    render();
    if (returnFocus && previous) rows.get(previous).binding.focus({preventScroll:true});
  }

  async function commit(next, returnFocus) {
    if (!ready || pending) return;
    const revision=generation;
    pending=true;
    status.textContent='Сохраняем раскладку…';
    render();
    let saved=false;
    try { saved=await save(next); }
    catch { /* The confirmed layout remains active. */ }
    if (generation!==revision) return;
    pending=false;
    if (saved) {
      bindings={...next};
      updateGuidance();
      status.textContent='Раскладка сохранена в профиле.';
    } else status.textContent='Не удалось сохранить раскладку. Повторите попытку.';
    render();
    if (!root.closest('[hidden]')) returnFocus?.focus({preventScroll:true});
  }

  function choose(code) {
    if (!validKeyBindingCode(code)) {
      status.textContent='Эту клавишу нельзя назначить. Выберите другую.';
      return;
    }
    const selected=action;
    const next={...bindings,[selected]:code};
    const owner=keyBindingDefinitions.find(({id})=>id!==selected && keyBindingCodes(bindings,id).includes(code));
    if (owner) {
      const exchanged={...next,[owner.id]:keyBindingCodes(bindings,selected)[0]};
      alternate=validKeyBindings(exchanged) ? exchanged : undefined;
      status.textContent=keyBindingLabel(code)+' уже используется для действия «'+owner.label+'».';
      render();
      return;
    }
    finishCapture();
    void commit(next,rows.get(selected).binding);
  }

  function cancelCapture(returnFocus=true) {
    finishCapture(returnFocus);
    status.textContent='Выберите действие, чтобы изменить клавишу.';
  }

  cancel.addEventListener('click',()=>cancelCapture());
  swap.addEventListener('click',()=>{
    const next=alternate;
    const target=rows.get(action).binding;
    finishCapture();
    if (next) void commit(next,target);
  });
  resetAll.addEventListener('click',()=>{
    finishCapture();
    void commit({});
  });
  window.addEventListener('keydown',event=>{
    if (!action) return;
    if (root.closest('[hidden]')) { cancelCapture(false); return; }
    if (['Enter','Space'].includes(event.code) && [cancel,swap].includes(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat || event.isComposing) return;
    if (event.code==='Escape') cancelCapture();
    else choose(event.code);
  },true);
  window.addEventListener('pointerdown',event=>{
    if (action && !root.contains(event.target)) cancelCapture(false);
  },true);
  capture.addEventListener('pointerdown',event=>{
    if (action && event.pointerType==='mouse' && event.button>=0 && event.button<=2) {
      event.preventDefault();
      if (event.button===2) contextMenuUntil=performance.now()+800;
      choose('Mouse'+event.button);
    }
  });
  root.addEventListener('contextmenu',event=>{
    if (capture.contains(event.target) || performance.now()<contextMenuUntil) event.preventDefault();
  });

  render();
  return {
    setBindings(next) {
      generation++;
      pending=false;
      ready=validKeyBindings(next);
      bindings=ready ? {...next} : {};
      status.textContent=ready ? 'Выберите действие, чтобы изменить клавишу.' : 'Загружаем раскладку профиля…';
      finishCapture();
      updateGuidance();
    },
  };
}
