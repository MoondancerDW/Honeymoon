import {clockMode, formatClock, tickFromTime} from '../world/world-time.mjs';
import {CHAT_RETENTION_MS,CHAT_TEXT_LIMIT,limitChatText} from '../world/chat-text.mjs';
import {createWarpMenu} from './warp-menu.mjs';

const teleportErrors = {
  invalid_coordinates:'Введите числовые координаты X, Y и Z',
  outside_playable_area:'Координаты за пределами карты',
  teleport_blocked:'В выбранной точке недостаточно места',
  admin_required:'Телепорт и варпы доступны администраторам.',
  solo_asset_unavailable:'Район ещё не скачан. Проверьте интернет или загрузку карты.',
  not_online:'Сначала войдите в мир',
  action_pending:'Дождитесь завершения текущего действия',
};
const globalChatPreference = 'honeymoon-chat-global';
const chatDraftKey = 'honeymoon-chat-draft';
const chatErrors={
  admin_required:'Команда доступна администратору',
  watch_active:'Сначала выключите просмотр истории командой /watch',
  empty_inventory_slot:'Возьмите в основную руку предмет для одобрения',
  invalid_admin_command:'Проверь команду и её аргументы',
  invalid_private_command:'Введите /m <ник> <сообщение> или /r <сообщение>',
  private_player_missing:'Игрок не в сети или ник указан неверно',
  private_player_ambiguous:'Уточните ник получателя',
  private_self:'Выберите другого игрока',
  private_no_reply:'Пока нет личных сообщений, на которые можно ответить',
  invalid_audit_query:'Введите /history X Y Z или команду для более ранних записей из чата',
  backup_unavailable:'Для этого мира резервное копирование недоступно',
  backup_busy:'Сервер уже сохраняет или восстанавливает мир',
  backup_page:'Такой страницы резервных копий нет',
  backup_name:'Укажи имя файла из списка /backups',
  backup_not_found:'Резервная копия не найдена',
  backup_invalid:'Не удалось проверить резервную копию',
  backup_world_mismatch:'Копия сделана для другой версии исходной карты',
  player_missing:'Игрок не найден',
  player_ambiguous:'Имя неоднозначно. Уточни ник или имя профиля.',
  not_online:'Игрок сейчас вне игры',
  admin_target_self:'Нельзя телепортироваться к самому себе',
  teleport_blocked:'Рядом с игроком нет свободного места',
  owner_required:'Этого игрока может переместить или изменить только владелец',
  spectator_action:'Наблюдатель может отправлять команды администратора',
};

export function createSocialHud({post,notice,pause,resume,teleport,teleportPlayer,loadWarps,placeWarp,worldEditCommand,
  weatherChanged,commandResult,controlLabel}) {
  const byId = id => document.getElementById(id);
  const game = byId('game');
  const chat = byId('chat');
  const log = byId('chat-log');
  const chatToggle = byId('chat-toggle');
  const touchChat = byId('touch-chat'), unreadBadge = byId('chat-unread');
  const chatHeader = byId('chat-header');
  const chatClose = byId('chat-close');
  const globalToggle = byId('chat-global-toggle');
  const draftToggle = byId('chat-draft-toggle');
  const seen = new Set();
  const unreadRows = new Set();
  const channelButton = byId('chat-channel');
  const chatForm = byId('chat-form');
  const chatInput = byId('chat-input');
  const chatSend = byId('chat-send');
  const clockButton = byId('clock-toggle');
  const clockForm = byId('clock-form');
  const pauseClock = byId('pause-clock');
  const clockInput = byId('clock-input');
  const clockModeButtons=[...clockForm.querySelectorAll('[data-clock-mode]')];
  const clockModeTime=byId('clock-mode-time');
  const clockSubmit=byId('clock-submit');
  const dynamic = byId('clock-dynamic-weather');
  const teleportButton = byId('teleport-toggle');
  const teleportForm = byId('teleport-form');
  const warpButton = byId('warp-toggle');
  const warpMenu = createWarpMenu({load:loadWarps,add:placeWarp,
    remove:id=>post('warps/remove',{id},AbortSignal.timeout(5000)),
    teleport:warpId=>teleport({warpId}),close:()=>{ if (panel === 'warps') close(false); },notice,teleportErrors});
  const coordinateInputs = ['x','y','z'].map(axis => [axis, byId(`teleport-${axis}`)]);
  const online = byId('online');
  const names = byId('online-names');
  const pausePlayers=byId('pause-player-list'), pausePlayerCount=byId('pause-players-count');
  const emptyPausePlayers=byId('pause-players-empty');
  const chatSlot = byId('pause-chat-slot'), clockSlot = byId('pause-clock-slot');
  const chatHome = document.createComment('gameplay chat');
  const clockHome = document.createComment('gameplay clock');
  chat.before(chatHome);
  clockForm.before(clockHome);
  let panel, onlineVisible = false, connected = false, players = [], clockText, writingTime = false;
  let selectedClockMode='fast';
  let pauseDock = false, openedFromPause = false, sendingChat = false;
  let peers = [], selfProfile, teleporting;
  let channel = 'global';
  let globalEnabled = true;
  let draftProfile, selfChatId, keepDraft = false, privateTarget;
  const composerBuffers=new Map();
  const outgoingChannel = () => privateTarget ? 'private' : globalEnabled ? channel : 'local';
  const validTarget=target=>typeof target?.id==='string' && target.id.length>0 &&
    typeof target.nickname==='string' && target.nickname.length>0;
  let serverClock, expiryTimer, scheduledExpiry;
  let admin=false;
  let dynamicWeather=false;
  chatInput.disabled = chatSend.disabled = true;
  chatInput.maxLength = CHAT_TEXT_LIMIT * 2;
  try { globalEnabled = localStorage.getItem(globalChatPreference) !== '0'; } catch {}

  function storedDraft() {
    try {
      const record = JSON.parse(localStorage.getItem(chatDraftKey));
      if (typeof record?.uid === 'string' && typeof record.text === 'string') return record;
    } catch {}
  }

  function removeDraft(expectedText) {
    const record = storedDraft();
    if (!record || record.uid !== draftProfile || (expectedText !== undefined && expectedText !== record.text)) return;
    try { localStorage.removeItem(chatDraftKey); }
    catch { notice('Не удалось удалить сохранённый черновик'); }
  }

  function setKeepingDraft(value) {
    keepDraft = value;
    draftToggle.disabled = !draftProfile;
    draftToggle.setAttribute('aria-pressed',String(value));
    draftToggle.title = value ? 'Не сохранять черновик' : 'Сохранить черновик';
  }

  function updateDraft() {
    const text = limitChatText(chatInput.value);
    if (chatInput.value !== text) chatInput.value = text;
    if (!keepDraft) return;
    if (!text.trim()) { removeDraft(); return; }
    try { localStorage.setItem(chatDraftKey,JSON.stringify({uid:draftProfile,text,channel:outgoingChannel(),
      ...(privateTarget && {target:privateTarget})})); }
    catch {
      setKeepingDraft(false);
      notice('Не удалось сохранить черновик на устройстве');
    }
  }

  function finishSend(sentText) {
    removeDraft(sentText);
    if (chatInput.value === sentText) {
      chatInput.value = '';
      setKeepingDraft(false);
    }
  }

  function updateUnread() {
    const unread = unreadRows.size;
    unreadBadge.hidden=!unread;
    unreadBadge.textContent=unread>99?'99+':String(unread);
    touchChat.setAttribute('aria-label',unread ? `Открыть чат. Непрочитанных: ${unread}` : 'Открыть чат');
  }

  function markChatRead() {
    unreadRows.clear();
    updateUnread();
  }

  function chatTime() {
    if (!serverClock) return Date.now();
    // Wall time includes device sleep, while monotonic time protects against clock rollbacks.
    const elapsed = Math.max(Date.now() - serverClock.wall, performance.now() - serverClock.monotonic);
    return serverClock.at + elapsed;
  }

  function pruneChat(now) {
    let unreadChanged = false;
    let row;
    while ((row = log.firstElementChild) && Number(row.dataset.expiresAt) <= now) {
      seen.delete(Number(row.dataset.messageId));
      if (unreadRows.delete(row)) unreadChanged = true;
      row.remove();
    }
    if (unreadChanged) updateUnread();
  }

  function scheduleChatExpiry(now, reschedule = false) {
    const next = log.firstElementChild;
    const expiresAt = next ? Number(next.dataset.expiresAt) : undefined;
    if (!reschedule && expiresAt === scheduledExpiry) return;
    clearTimeout(expiryTimer);
    scheduledExpiry = expiresAt;
    if (!next) return;
    expiryTimer = setTimeout(refreshChatExpiry, Math.max(0, Math.ceil(expiresAt - now)));
  }

  function refreshChatExpiry() {
    const now = chatTime();
    pruneChat(now);
    scheduleChatExpiry(now, true);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshChatExpiry();
  });
  window.addEventListener('pageshow', refreshChatExpiry);

  function readingChat() {
    return panel === 'chat' || chat.classList.contains('docked');
  }

  function followsChat() {
    return !readingChat() || log.scrollHeight - log.clientHeight - log.scrollTop < 8;
  }

  function updateChannel() {
    const destination=outgoingChannel();
    const local=destination==='local';
    const direct=destination==='private';
    chatForm.classList.toggle('chat-private',direct);
    channelButton.hidden=!direct && !globalEnabled;
    channelButton.querySelector('span').textContent=direct ? `ЛС · ${privateTarget.nickname} ×` : local ? 'Рядом' : 'Мир';
    channelButton.setAttribute('aria-pressed',String(direct || local));
    channelButton.title=direct ? `Личное сообщение игроку «${privateTarget.nickname}». Нажмите, чтобы закрыть ЛС` :
      local ? 'Локальный чат · 18 блоков. Нажмите для глобального чата' : 'Глобальный чат. Нажмите для локального чата';
    channelButton.setAttribute('aria-label',channelButton.title);
    if (direct) {
      channelButton.dataset.recipientId=privateTarget.id;
      chatInput.placeholder=`Сообщение для ${privateTarget.nickname}…`;
      chatInput.setAttribute('aria-label',`Личное сообщение для ${privateTarget.nickname}`);
    } else {
      delete channelButton.dataset.recipientId;
      chatInput.placeholder=local ? 'Сообщение рядом…' : 'Сообщение…';
      chatInput.setAttribute('aria-label',local ? 'Сообщение в локальный чат' : 'Сообщение');
    }
  }

  function selectPrivateTarget(target) {
    if (target && (!validTarget(target) || target.id===selfChatId)) return;
    if (target?.id!==privateTarget?.id) {
      const current=privateTarget?.id ?? '';
      if (chatInput.value) composerBuffers.set(current,chatInput.value);
      else composerBuffers.delete(current);
      chatInput.value=composerBuffers.get(target?.id ?? '') ?? '';
    }
    privateTarget=target;
    updateChannel();
    if (keepDraft) updateDraft();
  }

  function replyTo(target) {
    if (sendingChat || !connected) return;
    if (!readingChat()) open('chat');
    selectPrivateTarget(target);
    chatInput.focus({preventScroll:true});
  }

  function updateGlobalChat() {
    globalToggle.setAttribute('aria-pressed',String(globalEnabled));
    globalToggle.title = globalEnabled ? 'Скрыть общий чат' : 'Показать общий чат';
    updateChannel();
    for (const row of log.querySelectorAll('[data-chat-channel="global"]')) row.hidden = !globalEnabled;
    log.scrollTop = log.scrollHeight;
  }
  updateGlobalChat();
  setKeepingDraft(false);

  function placePanel(element, slot, home, docked) {
    if (docked) {
      if (element.parentNode !== slot) slot.append(element);
    } else if (home.nextSibling !== element) home.after(element);
    element.classList.toggle('docked', docked);
  }

  function renderPanels() {
    const wasDocked = chat.classList.contains('docked');
    const dockClock = pauseDock && openedFromPause && panel === 'clock';
    const dockChat = pauseDock && (!panel || dockClock);
    const showChat = dockChat || panel === 'chat';
    if (!showChat && !chatForm.hidden && !keepDraft) {
      chatInput.value='';
      composerBuffers.clear();
    }
    if (wasDocked && !dockChat && document.activeElement === chatInput) chatInput.blur();
    placePanel(chat, chatSlot, chatHome, dockChat);
    chat.classList.toggle('expanded', panel === 'chat');
    chatHeader.hidden = chatForm.hidden = !showChat;
    chatClose.hidden = dockChat;
    if (dockChat && !wasDocked) {
      markChatRead();
      log.scrollTop = log.scrollHeight;
    }
    placePanel(clockForm, clockSlot, clockHome, dockClock);
    clockForm.hidden = panel !== 'clock';
    teleportForm.hidden = panel !== 'teleport';
  }

  function chatName(nickname,id,{highlight=false}={}) {
    const clickable=typeof id==='string' && id.length>0 && id!==selfChatId;
    const name=document.createElement(clickable ? 'button' : 'strong');
    name.textContent=nickname;
    name.classList.toggle('chat-admin-name',highlight);
    if (clickable) {
      name.type='button';
      name.classList.add('chat-name-link');
      name.dataset.chatProfile=id;
      name.title=`Написать личное сообщение игроку «${nickname}»`;
      name.addEventListener('click',()=>replyTo({id,nickname}));
    }
    return name;
  }

  function entry({id, at, kind, cause, nickname, newNickname, text, admin:authorAdmin, channel:target = 'system',
    senderId,recipientId,recipientNickname,spy}, now, recent) {
    if (spy && !admin) return false;
    if (!Number.isSafeInteger(id) || !Number.isFinite(at) || seen.has(id)) return false;
    const expiresAt = at + CHAT_RETENTION_MS;
    if (expiresAt <= now) return false;
    seen.add(id);
    const row = document.createElement('li');
    row.dataset.messageId = id;
    row.dataset.expiresAt = expiresAt;
    row.dataset.chatChannel = target;
    row.hidden = !globalEnabled && target === 'global';
    if (target === 'global') {
      const marker = document.createElement('span');
      marker.className = 'chat-global';
      marker.textContent = '[G] ';
      row.append(marker);
    }
    if (target==='private') {
      row.classList.add('chat-private-message');
      row.classList.toggle('chat-spy-message',Boolean(spy));
      row.append(spy ? '[Просмотр ЛС] ' : '[ЛС] ',chatName(nickname,senderId),' → ',
        chatName(recipientNickname,recipientId),`: ${text}`);
    } else if (kind==='message') {
      row.append(chatName(nickname,senderId,{highlight:authorAdmin===true}),`  ${text}`);
    } else {
      row.className = 'chat-status';
      const sender=document.createElement('span');
      sender.textContent=nickname;
      sender.classList.toggle('chat-admin-name',authorAdmin===true);
      row.append(sender);
      const changes = kind === 'death' ? (cause==='lava' ? 'Сгорел' : 'помер') : kind === 'rename' ? `сменил ник на ${newNickname}` :
        kind === 'join' ? 'входит в игру' : 'выходит из игры';
      row.append(document.createTextNode(` ${changes}`));
    }
    if (recent) {
      row.classList.add('recent');
      if (kind==='message' && !spy && (!senderId || senderId!==selfChatId) && !readingChat() && !row.hidden) {
        unreadRows.add(row);
        updateUnread();
      }
      setTimeout(() => row.classList.add('fading'), 6500);
      setTimeout(() => row.classList.remove('recent', 'fading'), 8500);
    }
    let previous = log.lastElementChild;
    while (previous) {
      const previousExpiry = Number(previous.dataset.expiresAt);
      if (previousExpiry < expiresAt || (previousExpiry === expiresAt && Number(previous.dataset.messageId) < id)) break;
      previous = previous.previousElementSibling;
    }
    if (previous) previous.after(row);
    else log.prepend(row);
    return true;
  }

  function receiveChat(message) {
    const now = chatTime();
    pruneChat(now);
    const follow = followsChat();
    if (entry(message, now, true) && follow) log.scrollTop = log.scrollHeight;
    scheduleChatExpiry(now);
  }

  function showCommandLines(lines) {
    const now=chatTime();
    pruneChat(now);
    if (lines.some(line=>line.recent)) {
      for (const previous of log.querySelectorAll('.watch-preview.recent')) previous.classList.remove('recent','fading');
    }
    for (const line of lines) {
      const {text,title,activate,detail,recent}=typeof line==='string' ? {text:line} : line;
      const row=document.createElement('li');
      row.className='chat-status';
      row.dataset.expiresAt=now+CHAT_RETENTION_MS;
      if (activate) {
        const button=document.createElement('button');
        button.type='button';
        button.className='chat-history-more';
        button.textContent=text;
        button.addEventListener('click',activate);
        row.append(button);
      } else {
        row.textContent=text;
        if (detail) {
          const disclosure=document.createElement('details');
          const summary=document.createElement('summary');
          summary.textContent='Подробности';
          disclosure.append(summary,document.createTextNode(detail));
          row.append(disclosure);
        }
      }
      if (title) row.title=title;
      if (recent) {
        row.classList.add('recent','watch-preview');
        setTimeout(() => row.classList.add('fading'), 6500);
        setTimeout(() => row.classList.remove('recent','fading'), 8500);
      }
      log.append(row);
    }
    log.scrollTop=log.scrollHeight;
    scheduleChatExpiry(now);
  }

  function showCellHistory({position,positions,entries,nextBefore},{recent=false,more}={}) {
    const [x,y,z]=position;
    const grouped=positions?.length>1;
    const group=grouped ? ` · Двойной сундук (${positions.map(point=>point.join(' ')).join(' / ')})` : '';
    const actions={place:'поставил(а)',break:'сломал(а)',deposit:'положил(а)',withdraw:'забрал(а)'};
    const lines=[{text:`История блока ${x} ${y} ${z}${group}${entries.length?'':' · Записей нет'}`,recent}];
    for (const [index,entry] of entries.entries()) {
      const {at,player,kind,item,container,slot,part,indices}=entry;
      const timestamp=new Date(at).toLocaleString('ru-RU');
      const storage=container ? ` · ${container.name} #${container.id.slice(0,8)}` : '';
      const cell=grouped && entry.position ? ` · (${entry.position.join(' ')})` : '';
      const partLabel=part ? ` · форма ${part.shape}, позиция ${part.slot}, материал ${part.material}` : '';
      const slotLabel=Number.isInteger(slot) ? ` · ячейка ${slot+1}` : '';
      const detail=part?.bounds ? `Границы детали ${JSON.stringify(part.bounds)}` :
        indices?.length ? `Индексы вокселей ${indices.join(', ')}` : '';
      lines.push({text:`${timestamp} · ${player.name} ${actions[kind] ?? kind} ${item.name} ×${item.count}${partLabel}${storage}${slotLabel}${cell}`,
        title:`${player.uid} · ${item.key}${container ? ' · '+container.id : ''}`,detail,
        recent:recent && index>=entries.length-2});
    }
    if (nextBefore) lines.push(more ? {text:'Более ранние записи',activate:()=>more(nextBefore)} :
      `Более ранние записи · /history ${x} ${y} ${z} ${nextBefore}`);
    showCommandLines(lines);
  }

  function close(continuePlaying = true) {
    if (!panel) return;
    const previous = panel, returnToPause = openedFromPause;
    panel = null;
    openedFromPause = false;
    renderPanels();
    if (previous === 'warps') {
      warpMenu.show(false);
      warpButton.setAttribute('aria-expanded','false');
      warpButton.focus({preventScroll:true});
    } else if (continuePlaying && returnToPause) {
      const control = {chat:chatToggle, clock:pauseClock, teleport:teleportButton}[previous];
      (control?.getClientRects().length ? control : byId('pause-heading')).focus({preventScroll:true});
    } else if (continuePlaying) resume();
  }

  function open(next) {
    if (next!=='chat'&&!admin) return;
    if (!connected) return;
    if (panel === next) return close();
    if (!panel && next === 'chat' && pauseDock) {
      chatInput.focus({preventScroll:true});
      return;
    }
    openedFromPause = game.classList.contains('paused');
    pause();
    panel = next;
    renderPanels();
    warpButton.setAttribute('aria-expanded',String(panel === 'warps'));
    warpMenu.show(panel === 'warps');
    if (panel === 'warps') return;
    if (panel === 'clock') clockInput.value = clockText;
    if (panel === 'chat') {
      markChatRead();
      if (game.classList.contains('touch')) log.focus({preventScroll:true});
      else chatInput.focus();
      log.scrollTop = log.scrollHeight;
    } else {
      const input = panel === 'clock' ? clockInput : coordinateInputs[0][1];
      input.focus();
    }
  }

  function showOnline(active) {
    onlineVisible = active;
    online.hidden = !active;
  }

  function roster(others, self) {
    peers = others;
    selfProfile=self;
    const profiles=[...(self ? [self] : []), ...peers].sort((a,b)=>a.nickname.localeCompare(b.nickname,'ru'));
    players=profiles.map(({nickname})=>nickname);
    const recipient=privateTarget && peers.find(({id})=>id===privateTarget.id);
    if (recipient && recipient.nickname!==privateTarget.nickname) {
      privateTarget={id:recipient.id,nickname:recipient.nickname};
      updateChannel();
    }
    connected = Boolean(self);
    byId('online-count').textContent = String(players.length);
    names.replaceChildren(...players.map(nick => {
      const item = document.createElement('li');
      item.textContent = nick;
      return item;
    }));
    paintPausePlayers(profiles);
    chatToggle.disabled = chatInput.disabled = !connected;
    chatSend.disabled = sendingChat || !connected;
    clockButton.disabled=teleportButton.disabled=warpButton.disabled=!connected||!admin;
  }

  function paintPausePlayers(profiles) {
    pausePlayerCount.textContent=String(profiles.length);
    emptyPausePlayers.hidden=profiles.length!==0;
    pausePlayers.replaceChildren(...profiles.map(profile=>{
      const row=document.createElement('tr');
      const name=document.createElement('td');
      const label=profile.spectator ? profile.nickname+' · наблюдатель' : profile.nickname;
      if (admin && profile.uid && profile!==selfProfile) {
        const link=document.createElement('button');
        link.type='button';
        link.className='pause-player-link';
        link.textContent=label;
        link.title='Телепортироваться к игроку «'+profile.nickname+'»';
        link.setAttribute('aria-label',link.title);
        link.addEventListener('click',async ()=>{
          if (teleporting || !admin) return;
          teleporting=link.disabled=true;
          try {await teleportPlayer(profile.uid);}
          finally {teleporting=link.disabled=false;}
        });
        name.append(link);
      } else name.textContent=label;
      row.append(name);
      return row;
    }));
  }

  async function submit(path, payload, fallback) {
    try {
      const result = await post(path, payload, AbortSignal.timeout(5000));
      if (result.ok) return result.body;
      notice(result.body.error === 'chat_rate_limit' ? 'Подожди несколько секунд перед отправкой' :
        chatErrors[result.body.error] ?? fallback);
    } catch {
      notice('Связь с сервером прервана');
    }
  }

  chatForm.addEventListener('submit', async event => {
    event.preventDefault();
    const sentText = chatInput.value;
    const text = sentText.trim();
    if (!text || !connected || sendingChat) return;
    if (limitChatText(text) !== text) {
      notice(`Введите сообщение длиной до ${CHAT_TEXT_LIMIT} символов`);
      return;
    }
    sendingChat = chatSend.disabled = true;
    const destination = outgoingChannel();
    try {
      if (text.startsWith('//') && worldEditCommand) {
        if (await worldEditCommand(text)) finishSend(sentText);
        return;
      }
      const message = await submit('chat',{
        text,channel:destination,...(privateTarget && {recipientId:privateTarget.id}),
      },`Введите сообщение длиной до ${CHAT_TEXT_LIMIT} символов`);
      if (message) {
        finishSend(sentText);
        if (message.command) {
          if (message.command==='socialspy' && message.feedback) showCommandLines([message.feedback]);
          else if (message.feedback) notice(message.feedback);
          if (message.command==='private-target') {
            selectPrivateTarget(message.result);
            chatInput.focus({preventScroll:true});
          }
          if (message.command==='history' && message.result) showCellHistory(message.result);
          if (Array.isArray(message.lines)) showCommandLines(message.lines);
          try {await commandResult(message);}
          catch {notice('Не удалось применить ответ сервера');}
        } else receiveChat(message);
      }
    } finally {
      sendingChat = false;
      chatSend.disabled = !connected;
    }
  });
  chatToggle.addEventListener('click', () => open('chat'));
  const keepComposerFocus = event=>{
    if (document.activeElement===chatInput) event.preventDefault();
  };
  for (const control of [channelButton,globalToggle,draftToggle]) control.addEventListener('pointerdown',keepComposerFocus);
  channelButton.addEventListener('click', () => {
    if (sendingChat) return;
    if (privateTarget) {
      selectPrivateTarget();
      chatInput.focus({preventScroll:true});
      return;
    }
    if (!globalEnabled) return;
    channel = channel === 'global' ? 'local' : 'global';
    updateChannel();
    if (keepDraft) updateDraft();
  });
  globalToggle.addEventListener('click', () => {
    globalEnabled = !globalEnabled;
    try { localStorage.setItem(globalChatPreference,globalEnabled ? '1' : '0'); } catch {}
    updateGlobalChat();
    if (keepDraft) updateDraft();
  });
  draftToggle.addEventListener('click', () => {
    if (!draftProfile) return;
    setKeepingDraft(!keepDraft);
    if (keepDraft) updateDraft();
    else removeDraft();
  });
  chatInput.addEventListener('input',event=>{ if (!event.isComposing) updateDraft(); });
  chatInput.addEventListener('compositionend',updateDraft);
  clockButton.addEventListener('click', () => open('clock'));
  teleportButton.addEventListener('click', () => open('teleport'));
  warpButton.addEventListener('click', () => open('warps'));
  chatClose.addEventListener('click', () => close());
  byId('clock-close').addEventListener('click', () => close());
  byId('teleport-close').addEventListener('click', () => close());
  dynamic.addEventListener('change',async()=>{
    if (!admin || dynamic.disabled) return;
    dynamic.disabled=true;
    try {
      const result=await submit('weather',{dynamic:dynamic.checked},'Не удалось изменить динамическую погоду');
      if (result) weatherChanged(result);
    } finally {
      dynamic.checked=dynamicWeather;
      dynamic.disabled=false;
    }
  });
  function renderClock(tick,state) {
    selectedClockMode=clockMode(typeof state==='boolean' ? {frozen:state} : state);
    const text=formatClock(tick);
    if (clockText!==text) {
      clockText=text;
      clockButton.textContent=text;
      clockModeTime.textContent=text;
    }
    clockButton.classList.toggle('frozen',selectedClockMode==='frozen');
    const label=selectedClockMode==='real'?'Время сервера':selectedClockMode==='frozen'?'Время остановлено':'Игровое время';
    const title=`${label} · ${controlLabel('clock')}`;
    if (clockButton.title!==title) clockButton.title=title;
    for (const button of clockModeButtons) {
      const active=String(button.dataset.clockMode===selectedClockMode);
      if (button.getAttribute('aria-pressed')!==active) button.setAttribute('aria-pressed',active);
    }
  }

  async function applyTime(settings) {
    if (!admin || writingTime) return;
    writingTime=true;
    clockSubmit.disabled=true;
    for (const button of clockModeButtons) button.disabled=true;
    try {
      const result=await submit('time',settings,'Не удалось применить время');
      if (result) {
        renderClock(result.tick,result);
        clockInput.value=clockText;
      }
    } finally {
      writingTime=false;
      clockSubmit.disabled=false;
      for (const button of clockModeButtons) button.disabled=false;
    }
  }

  for (const button of clockModeButtons) {
    button.addEventListener('click',()=>{
      const mode=button.dataset.clockMode;
      if (mode!==selectedClockMode) void applyTime({mode});
    });
  }
  clockForm.addEventListener('submit',event=>{
    event.preventDefault();
    const tick=tickFromTime(clockInput.value);
    if (Number.isFinite(tick)) void applyTime({tick});
  });
  teleportForm.addEventListener('submit', async event => {
    event.preventDefault();
    const send = byId('teleport-send');
    if (send.disabled) return;
    const target = Object.fromEntries(coordinateInputs.map(([axis, input]) => [axis, input.valueAsNumber]));
    if (!Object.values(target).every(Number.isFinite)) return;
    send.disabled = true;
    try {
      const {ok, body} = await teleport(target);
      notice(ok ? 'Телепорт выполнен' : teleportErrors[body.error] ?? 'Не удалось телепортироваться');
    } catch {
      notice('Связь с сервером прервана');
    } finally {
      send.disabled = false;
    }
  });

  return {
    setChatProfile(uid,profileId) {
      selfChatId=profileId;
      if (draftProfile===uid) return;
      const changingProfile=Boolean(draftProfile);
      draftProfile=uid;
      if (changingProfile) {
        log.replaceChildren();
        seen.clear();
        markChatRead();
        scheduleChatExpiry(chatTime(),true);
      }
      composerBuffers.clear();
      const record=storedDraft();
      const matching=uid && record?.uid===uid;
      const direct=matching && record.channel==='private';
      privateTarget=direct && validTarget(record.target) && record.target.id!==selfChatId ? record.target : undefined;
      const text=matching && (!direct || privateTarget) ? limitChatText(record.text) : '';
      chatInput.value=text;
      channel=text && record.channel==='local' ? 'local' : 'global';
      updateChannel();
      setKeepingDraft(Boolean(text.trim()));
    },
    setAdmin(allowed) {
      const changed=admin!==Boolean(allowed);
      admin=Boolean(allowed);
      if (changed && !admin) {
        for (const row of log.querySelectorAll('.chat-spy-message')) {
          seen.delete(Number(row.dataset.messageId));
          unreadRows.delete(row);
          row.remove();
        }
        updateUnread();
        scheduleChatExpiry(chatTime(),true);
      }
      if (!admin&&panel&&panel!=='chat') close(false);
      clockButton.disabled=teleportButton.disabled=warpButton.disabled=!connected||!admin;
      teleportButton.hidden=warpButton.hidden=byId('touch-teleport').hidden=!admin;
      for (const hint of document.querySelectorAll('[data-admin-control-hint]')) hint.hidden=!admin;
      if (changed) roster(peers,selfProfile);
    },
    isOpen: () => !!panel,
    isChatOpen: () => panel === 'chat',
    close,
    setPauseDock(active) {
      if (pauseDock === active) return;
      pauseDock = active;
      if ((active && panel === 'chat' && openedFromPause) || (!active && clockForm.classList.contains('docked'))) close(false);
      else renderPanels();
    },
    keydown(event, playing, control) {
      if (chat.classList.contains('docked') && chat.contains(event.target)) {
        if (event.code === 'Escape') { event.preventDefault(); event.target.blur?.(); }
        return true;
      }
      if (panel) {
        if (event.code === 'Escape') { event.preventDefault(); close(); }
        return true;
      }
      if (!playing || !connected) return false;
      if (control === 'players') {
        event.preventDefault();
        showOnline(true);
        return true;
      }
      const next = ['chat','clock','teleport'].includes(control) ? control : null;
      if (!event.repeat && next && (next==='chat'||admin)) {
        event.preventDefault();
        open(next);
        return true;
      }
      return false;
    },
    keyup(event,control) {
      if (control === 'players' && onlineVisible) { event.preventDefault(); showOnline(false); }
    },
    blur() { showOnline(false); },
    roster,
    warpsChanged:warpMenu.update,
    refreshWarps() { if (panel === 'warps') void warpMenu.refresh(); },
    profileUpdated(profile) { if (connected) roster(peers, profile); },
    history({entries, serverAt}) {
      // Batched snapshots can share the timestamp of the first packet.
      const updateClock = Number.isFinite(serverAt) && serverAt !== serverClock?.at;
      if (updateClock) serverClock = {at:serverAt, wall:Date.now(), monotonic:performance.now()};
      const now = chatTime();
      pruneChat(now);
      const follow = followsChat();
      for (const message of entries) entry(message, now, false);
      if (follow) log.scrollTop = log.scrollHeight;
      scheduleChatExpiry(chatTime(), updateClock);
    },
    message:receiveChat,
    showCellHistory,
    updateClock:renderClock,
    clockState(state) { renderClock(state.tick,state); },
    weatherState(state) {
      dynamicWeather=state.dynamic;
      dynamic.checked=dynamicWeather;
    },
    names: () => players.slice(),
  };
}
