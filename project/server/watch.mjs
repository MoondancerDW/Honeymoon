import {limitChatText} from '../world/chat-text.mjs';
import {RequestError} from './errors.mjs';

const command=/^\/watch(?=\s|$)/iu;
const unsafeText=/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;

const guardedRoutes=new Set([
  '/api/action','/api/combat','/api/held-use','/api/craft','/api/worldedit','/api/npcs/editor','/api/npcs/action',
  '/api/admin/inventory/clear','/api/admin/dropped-items/clear','/api/modes','/api/time','/api/weather',
  '/api/warps','/api/warps/remove',
]);
const watchReadActions=new Set(['inventory_select','container_read','bag_open']);
export const isWatchGuardedRoute=path=>guardedRoutes.has(path);
export const isWatchAllowedAction=(path,type)=>path==='/api/action' && watchReadActions.has(type) ||
  path==='/api/held-use' && type==='cancel';
export const watchMutationCommand=text=>typeof text==='string' && (
  /^\/(?:creative|time|weather|approve)(?=\s|$)/iu.test(text.trim()) || /^\/restore\s+\S/iu.test(text.trim())
);

export function createWatchSessions(isAdmin) {
  const devices=new Map();
  const state=credential=>devices.get(credential?.deviceId);
  const requireAdmin=credential=>{
    if (!credential || !isAdmin(credential.uid)) throw new RequestError(403,'admin_required');
  };
  function status(credential) {
    requireAdmin(credential);
    return {enabled:state(credential)?.enabled??false};
  }
  function blocks(credential,captured) {
    const current=state(credential);
    return Boolean(captured?.enabled || current?.enabled || captured!==current);
  }
  return {
    status,
    capture:state,
    blocks,
    requireMutable(credential,captured) {
      if (blocks(credential,captured)) throw new RequestError(409,'watch_active');
    },
    forget:device=>devices.delete(device),
    forgetProfile(uid) {
      for (const [device,current] of devices) if (current.uid===uid) devices.delete(device);
    },
    inspect(credential,exporting) {
      const {enabled}=status(credential);
      if (!exporting && !enabled) throw new RequestError(409,'watch_inactive');
    },
    command(credential,message) {
      const text=typeof message==='string' ? message.trim() : '';
      if (!command.test(text)) return null;
      const prior=status(credential);
      if (limitChatText(text)!==text || unsafeText.test(text)) throw new RequestError(400,'invalid_admin_command');
      const argument=text.slice(6).trim().toLowerCase();
      if (argument==='export') return {command:'watch-export',result:prior};
      if (argument) throw new RequestError(400,'invalid_admin_command');
      const result={enabled:!prior.enabled};
      devices.set(credential.deviceId,{...result,uid:credential.uid});
      return {command:'watch',result};
    },
  };
}

export function watchOptions(body) {
  const exporting=body?.export===true;
  const {before,limit=20}=body??{};
  if (body?.export!==undefined && typeof body.export!=='boolean' ||
      before!==undefined && (!Number.isSafeInteger(before) || before<1) ||
      !Number.isInteger(limit) || limit<1 || limit>50) {
    throw new RequestError(400,'invalid_audit_query');
  }
  return {exporting,before,limit};
}

const names={place:'поставил(а)',break:'сломал(а)',deposit:'положил(а)',withdraw:'забрал(а)'};
export function* watchExport(position,positions,entries) {
  yield `Журнал блока ${position.join(' ')}\r\nЯчейки: ${positions.map(point=>point.join(' ')).join(' / ')}\r\n\r\n`;
  for (const entry of entries) {
    const {at,position:point,player,kind,item}=entry;
    yield `${new Date(at).toISOString()} | ${point.join(' ')} | ${player.name} | ${names[kind]??kind} | ${item.name} ×${item.count} | ${JSON.stringify(entry)}\r\n`;
  }
}
