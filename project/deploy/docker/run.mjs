import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {accessSync,chmodSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHoneymoonServer} from '../../server/index.mjs';
import {createRestartableWorld} from '../../server/world-backups.mjs';
import * as geometry from '../../world/geometry.mjs';

const project=fileURLToPath(new URL('../../',import.meta.url));
const ownerPort=4174;

function publicOrigin(input) {
  const url=URL.canParse(input) ? new URL(input) : null;
  if (!url || !['http:','https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname!=='/' || url.search || url.hash) {
    throw new Error('Set HONEYMOON_PUBLIC_URL to an http(s) origin, such as https://game.example.org');
  }
  return url.origin;
}

function readOwnerKey(data) {
  const path=join(data,'npc-admin.key');
  try {
    writeFileSync(path,randomBytes(32).toString('base64url')+'\n',{flag:'wx',mode:0o600});
  } catch (error) {
    if (error.code!=='EEXIST') throw error;
  }
  const key=readFileSync(path,'utf8').trim();
  if (key.length<16) throw new Error('data/npc-admin.key must contain at least 16 characters');
  chmodSync(path,0o600);
  return key;
}

async function listen(server,host,port) {
  server.listen(port,host);
  await once(server,'listening');
}

export async function start({
  url=process.env.HONEYMOON_PUBLIC_URL,
  data='/data',
  generated='/generated',
  vendorDir='/opt/honeymoon/node_modules/three/build',
  altitudeMusic='/private-media/new-worlds.mp3',
  host='0.0.0.0',
  port=4173,
  privatePort=ownerPort,
}={}) {
  if (process.getuid?.()===0) throw new Error('Run the game container as a non-root UID that owns the data directory');
  const origin=publicOrigin(url);
  try {
    accessSync(join(generated,'world','world.json'));
    for (const module of ['three.module.js','three.core.js']) accessSync(join(vendorDir,module));
  } catch (error) {
    throw new Error('Map or browser dependencies are unavailable. Check generated/ and rebuild the game image.',{cause:error});
  }
  mkdirSync(data,{recursive:true,mode:0o700});
  const npcAdminKey=readOwnerKey(data);
  const world=createRestartableWorld(restoreBackup=>createHoneymoonServer({
    project,geometry,restoreBackup,generated,vendorDir,npcAdminKey,altitudeMusic,
    state:join(data,'honeymoon.sqlite'),
    secure:origin.startsWith('https:'),
    allowedOrigin:origin,publicOrigin:origin,
    inviteRequired:true,ownerOnPrimary:false,initialMode:'game',
  }));
  try {
    await listen(world.app.ownerServer,'127.0.0.1',privatePort);
    await listen(world.app.server,host,port);
    return world;
  } catch (error) {
    await world.close();
    throw error;
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  process.umask(0o077);
  const world=await start();
  let stopped;
  const shutdown=()=>stopped??=world.close().catch(error=>{
    process.exitCode=1;
    console.error('Lilium Moonlight shutdown failed:',error);
  });
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>void shutdown());
  console.log(`Lilium Moonlight: ${publicOrigin(process.env.HONEYMOON_PUBLIC_URL)} (invitations required)`);
}
