import {randomUUID} from 'node:crypto';
import {lstatSync,readdirSync,renameSync,rmSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {backupState} from './backup.mjs';
import {RequestError} from './errors.mjs';

const commands=/^\/(backup|backups|restore)(?:\s+(.+))?$/iu;
const backupName=/^[a-z0-9][a-z0-9._-]{0,110}\.sqlite$/i;
const pageSize=6;

function fileInfo(file) {
  try {
    const stat=lstatSync(file);
    return stat.isFile()?stat:null;
  } catch (error) {
    if (error.code==='ENOENT') return null;
    throw error;
  }
}

function inspect(file,hash,schema) {
  const db=new DatabaseSync(file,{readOnly:true});
  try {
    if (db.prepare('PRAGMA quick_check').get()?.quick_check!=='ok') throw new RequestError(409,'backup_invalid');
    if (db.prepare("SELECT value FROM metadata WHERE key='base_hash'").get()?.value!==hash) {
      throw new RequestError(409,'backup_world_mismatch');
    }
    const version=db.prepare('PRAGMA user_version').get().user_version;
    if (version<1||version>schema) throw new RequestError(409,'backup_invalid');
  } finally {db.close();}
}

function detachJournal(path) {
  const db=new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    if (db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy ||
        db.prepare('PRAGMA journal_mode=DELETE').get().journal_mode!=='delete') {
      throw new Error('Current world database is still in use');
    }
  } finally {db.close();}
}

function cleanCopy(file) {
  for (const suffix of ['', '-wal', '-shm']) rmSync(file+suffix,{force:true});
}

export function createWorldBackups({state,hash,schema,isAdmin,isOwner,checkpoint,restore,onError=console.error}) {
  const path=state===':memory:'?null:resolve(state);
  const directory=path&&join(dirname(path),'backups');
  let busy=false;

  async function save(prefix='honeymoon') {
    const date=new Date().toISOString().replaceAll(':','-');
    const id=prefix+'-'+date+'-'+randomUUID().slice(0,8)+'.sqlite';
    const target=join(directory,id);
    const temporary=target+'.partial';
    try {
      if (prefix==='honeymoon') checkpoint?.();
      await backupState(path,temporary);
      detachJournal(temporary);
      inspect(temporary,hash,schema);
      renameSync(temporary,target);
      return {id,createdAt:date,bytes:fileInfo(target).size};
    } finally {cleanCopy(temporary);}
  }

  function list(page) {
    let names;
    try {names=readdirSync(directory);}
    catch (error) {
      if (error.code!=='ENOENT') throw error;
      names=[];
    }
    const files=names.filter(name=>backupName.test(name)).flatMap(id=>{
      const stat=fileInfo(join(directory,id));
      return stat?[{id,bytes:stat.size,createdAt:new Date(stat.mtimeMs).toISOString()}]:[];
    }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
    const total=files.length,pages=Math.max(1,Math.ceil(total/pageSize));
    if (page>pages) throw new RequestError(400,'backup_page');
    return {files:files.slice((page-1)*pageSize,page*pageSize),total,page,pages};
  }

  async function prepare(id) {
    if (!backupName.test(id)) throw new RequestError(400,'backup_name');
    const source=join(directory,id);
    if (!fileInfo(source)) throw new RequestError(404,'backup_not_found');
    const staged=path+'.restore-'+randomUUID();
    try {
      await backupState(source,staged);
      detachJournal(staged);
      inspect(staged,hash,schema);
    } catch (error) {
      cleanCopy(staged);
      if (error instanceof RequestError) throw error;
      throw new RequestError(409,'backup_invalid');
    }
    return {
      async install() {
        // This runs after the old listeners and game store have closed.
        const rollback=join(directory,(await save('honeymoon-before-restore')).id);
        detachJournal(path);
        renameSync(staged,path);
        return rollback;
      },
      async undo(rollback) {
        const temporary=staged+'.rollback';
        try {
          await backupState(rollback,temporary);
          detachJournal(temporary);
          detachJournal(path);
          renameSync(temporary,path);
        } finally {cleanCopy(temporary);}
      },
      discard:()=>cleanCopy(staged),
    };
  }

  return {
    async execute(actor,text,afterResponse) {
      const match=typeof text==='string'&&commands.exec(text.trim());
      if (!match) return null;
      const command=match[1].toLowerCase(),argument=(match[2]??'').trim();
      if (!isAdmin(actor)) throw new RequestError(403,'admin_required');
      if (!path) throw new RequestError(409,'backup_unavailable');
      if (command==='backups'||(command==='restore'&&!argument)) {
        if (argument&&!/^[1-9]\d{0,6}$/.test(argument)) throw new RequestError(400,'backup_page');
        const result=list(argument?Number(argument):1);
        const lines=result.total?['Копии '+result.page+'/'+result.pages,...result.files.map(({id})=>id)]:['Резервных копий пока нет'];
        return {command:'backups',result,lines};
      }
      if (busy) throw new RequestError(409,'backup_busy');
      busy=true;
      if (command==='backup') {
        try {
          if (argument) throw new RequestError(400,'invalid_admin_command');
          const result=await save();
          return {command,result,lines:['Копия сохранена',result.id]};
        } finally {busy=false;}
      }
      try {
        if (!isOwner(actor)) throw new RequestError(403,'owner_required');
        if (!restore) throw new RequestError(409,'backup_unavailable');
        const plan=await prepare(argument);
        afterResponse({
          run:async()=>{
            try {await restore(plan);}
            catch (error) {onError(error);}
            finally {plan.discard();busy=false;}
          },
          cancel:()=>{plan.discard();busy=false;},
        });
        return {command,result:{id:argument},feedback:'Мир перезапускается из '+argument};
      } catch (error) {
        busy=false;
        throw error;
      }
    },
  };
}

function rebind(listener,{address,port}) {
  return new Promise((resolveListen,reject)=>{
    function failed(error) {
      listener.off('listening',ready);
      reject(error);
    }
    function ready() {
      listener.off('error',failed);
      resolveListen();
    }
    listener.once('error',failed);
    listener.once('listening',ready);
    listener.listen(port,address);
  });
}

export function createRestartableWorld(create) {
  let app=create(restore),running,stop=false;

  function restore(plan) {
    if (running||stop) throw new Error('World restart is already in progress');
    const restart=async()=>{
      const primary=app.server.address(),owner=app.ownerServer.address();
      await app.close();
      let rollback;
      async function start() {
        app=create(restore);
        try {
          if (primary) await rebind(app.server,primary);
          if (owner) await rebind(app.ownerServer,owner);
        } catch (error) {
          await app.close();
          throw error;
        }
      }
      try {
        rollback=await plan.install();
        await start();
      } catch (error) {
        if (rollback) await plan.undo(rollback);
        await start();
        throw error;
      }
    };
    running=restart().finally(()=>{running=undefined;});
    return running;
  }

  return {
    get app() {return app;},
    async close() {
      stop=true;
      await running?.catch(()=>{});
      await app.close();
    },
  };
}
