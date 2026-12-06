import {RequestError} from './errors.mjs';

const privateCommand=/^\/(m|msg|r|socialspy)(?=\s|$)/iu;
const forbidden=/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;
const publicId=/^[\da-f]{24}$/u;
const normalName=value=>value.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
const invalid=()=>new RequestError(400,'invalid_private_command');
const unavailable=()=>new RequestError(404,'private_player_missing');

function command(value) {
  const match=privateCommand.exec(typeof value==='string'?value.trimStart():'');
  if (!match) return null;
  const text=value.trim();
  if (forbidden.test(text)) throw invalid();
  return {name:match[1].toLowerCase(),argument:text.slice(match[0].length).trim()};
}

function matchRecipient(argument,targets) {
  if (!argument) throw invalid();
  if (argument.startsWith('"')) {
    const quoted=/^"((?:[^"\\]|\\["\\])*)"(?=\s|$)/u.exec(argument);
    if (!quoted || !quoted[1].trim()) throw invalid();
    const name=normalName(quoted[1].replace(/\\(["\\])/gu,'$1'));
    const matches=targets.filter(player=>normalName(player.nickname)===name);
    if (matches.length>1) throw new RequestError(409,'private_player_ambiguous');
    if (!matches.length) throw unavailable();
    return {target:matches[0],text:argument.slice(quoted[0].length).trim()};
  }
  const names=new Map();
  for (const target of targets) {
    const name=normalName(target.nickname);
    const matches=names.get(name)??[];
    matches.push(target);
    names.set(name,matches);
  }
  let match;
  for (const boundary of argument.matchAll(/\s+|$/gu)) {
    const candidates=names.get(normalName(argument.slice(0,boundary.index)));
    if (!candidates) continue;
    if (match || candidates.length>1) throw new RequestError(409,'private_player_ambiguous');
    match={target:candidates[0],text:argument.slice(boundary.index).trim()};
  }
  if (!match) throw unavailable();
  return match;
}

export function createPrivateChat({isAdmin,targetsFor,lastContact}) {
  const spies=new Map();
  return {
    forget(deviceId) {spies.delete(deviceId);},
    forgetProfile(player) {
      for (const [deviceId,uid] of spies) if (uid===player) spies.delete(deviceId);
    },
    spying(player,deviceId) {return spies.get(deviceId)===player && isAdmin(player);},
    spyCommand({uid,deviceId},value) {
      const match=command(value);
      if (match?.name!=='socialspy') return null;
      if (!isAdmin(uid)) throw new RequestError(403,'admin_required');
      const option=match.argument.toLowerCase();
      if (option && option!=='on' && option!=='off') throw invalid();
      const enabled=option ? option==='on' : spies.get(deviceId)!==uid;
      if (enabled) spies.set(deviceId,uid);
      else spies.delete(deviceId);
      return {command:'socialspy',result:{enabled},
        feedback:enabled ? 'Просмотр личных сообщений включён' : 'Просмотр личных сообщений выключен'};
    },
    route(player,profile,body) {
      const match=command(body?.text);
      if (!match && body?.channel!=='private') {
        if (body?.recipientId!==undefined) throw invalid();
        return null;
      }
      if (!profile) throw new RequestError(409,'not_online');
      const targets=targetsFor(player);
      let target,text;
      if (match?.name==='m' || match?.name==='msg') {
        ({target,text}=matchRecipient(match.argument,targets));
      } else {
        const id=match?.name==='r' ? lastContact(player,profile.id) : body.recipientId;
        if (match?.name==='r' && !id) throw new RequestError(409,'private_no_reply');
        if (typeof id!=='string' || !publicId.test(id)) throw invalid();
        target=targets.find(candidate=>candidate.id===id);
        if (!target) throw unavailable();
        text=match?.name==='r' ? match.argument : body.text;
      }
      if (target.player===player) throw new RequestError(400,'private_self');
      if (match && !text) return {command:'private-target',result:{id:target.id,nickname:target.nickname}};
      return {message:{channel:'private',text},target};
    },
  };
}
