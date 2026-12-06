import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export async function createOwnerInvite(profileName,{data='/data',port=4174}={}) {
  const key=(await readFile(join(data,'npc-admin.key'),'utf8')).trim();
  const base='http://127.0.0.1:'+port;
  let cookie;
  async function post(path,body) {
    const headers={'Content-Type':'application/json',...(cookie&&{Cookie:cookie})};
    const response=await fetch(base+path,{
      method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(10_000),
    });
    const result=await response.json();
    if (!response.ok) throw new Error(`${path}: ${result.error??response.status}`);
    const value=response.headers.getSetCookie()[0];
    if (value) cookie=value.split(';',1)[0];
    return result;
  }

  const owner=await post('/api/access/owner',{key,profileName,deviceName:'Консоль Docker'});
  try {
    const invite=await post('/api/admin/invites',{
      kind:'device',profileUid:owner.access.uid,ttlHours:1,label:'Вход владельца из Docker',
    });
    return invite.url;
  } finally {
    await post('/api/access/logout',{});
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const url=await createOwnerInvite(process.argv[2]??'Владелец');
  console.log(url);
}
