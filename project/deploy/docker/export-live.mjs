import {cp,mkdir,readFile,readdir,stat,writeFile} from 'node:fs/promises';
import {isAbsolute,join,relative,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {backupState} from '../../server/backup.mjs';

const [installArg,outputArg]=process.argv.slice(2);
if (!installArg || !outputArg) {
  throw new Error('Usage: node export-live.mjs <existing installation> <new private migration directory>');
}
const install=resolve(installArg), output=resolve(outputArg);
const withinInstall=relative(install,output);
if (!isAbsolute(withinInstall) && withinInstall!=='..' && !withinInstall.startsWith('..'+sep)) {
  throw new Error('Export outside the active installation');
}
const original=join(install,'state');
const data=join(output,'data');
const database='honeymoon.sqlite';
const optional=async path=>stat(path,{throwIfNoEntry:false}).catch(error=>{
  if (error.code!=='ENOENT') throw error;
});

async function snapshot(source,target) {
  await backupState(source,target);
  const check=new DatabaseSync(target,{readOnly:true});
  try {
    if (check.prepare('PRAGMA quick_check').get().quick_check!=='ok') throw new Error('SQLite integrity check failed');
  } finally { check.close(); }
}

// Copy an online, internally consistent SQLite snapshot without stopping the previous installation.
await mkdir(output,{mode:0o700});
await mkdir(data,{mode:0o700});
await snapshot(join(original,database),join(data,database));
const key=await readFile(join(original,'npc-admin.key'));
await writeFile(join(data,'npc-admin.key'),key,{flag:'wx',mode:0o600});
const audit=join(original,'world-audit',database);
if ((await optional(audit))?.isFile()) await snapshot(audit,join(data,'world-audit',database));
for (const directory of ['chat-logs','load-logs']) {
  const current=join(original,directory);
  if ((await optional(current))?.isDirectory()) {
    await cp(current,join(data,directory),{recursive:true,errorOnExist:true,force:false});
  }
}
const backups=join(original,'backups');
if ((await optional(backups))?.isDirectory()) {
  for (const entry of await readdir(backups,{withFileTypes:true})) {
    if (entry.isFile() && entry.name.endsWith('.sqlite')) await snapshot(join(backups,entry.name),join(data,'backups',entry.name));
  }
}
const privateMusic=join(install,'private-media','new-worlds.mp3');
if ((await optional(privateMusic))?.isFile()) {
  const media=join(output,'private-media');
  await mkdir(media,{mode:0o700});
  await cp(privateMusic,join(media,'new-worlds.mp3'),{force:false,errorOnExist:true});
}
const generated=join(install,'generated');
const base=(JSON.parse(await readFile(join(generated,'world','world.json'),'utf8'))).contentHash;
const full=(JSON.parse(await readFile(join(generated,'full-world','manifest.json'),'utf8'))).hash;
await writeFile(join(output,'migration.json'),JSON.stringify({createdAt:new Date().toISOString(),base,full},null,2)+'\n',
  {flag:'wx',mode:0o600});
console.log(`SQLite snapshots checked. Private transfer directory: ${output}`);
