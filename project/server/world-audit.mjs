import {randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {RequestError} from './errors.mjs';

const batchSize=256;
const exportBatchSize=64;
const retentionCheckMs=60*60*1000;
const queryLimit=50;

export function auditExpiry(at) {
  const date=new Date(at);
  const day=date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+3);
  const lastDay=new Date(date);
  lastDay.setUTCMonth(lastDay.getUTCMonth()+1,0);
  date.setUTCDate(Math.min(day,lastDay.getUTCDate()));
  return date.getTime();
}

export const auditOutboxSchema=`
  CREATE TABLE IF NOT EXISTS audit_outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, at INTEGER NOT NULL,
    x INTEGER NOT NULL, y INTEGER NOT NULL, z INTEGER NOT NULL, event TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS audit_container_instances (
    x INTEGER NOT NULL, y INTEGER NOT NULL, z INTEGER NOT NULL,
    type TEXT NOT NULL, id TEXT NOT NULL,
    PRIMARY KEY (x,y,z)
  ) STRICT;
`;

const auditArchiveSchema=`
  CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
    at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
    x INTEGER NOT NULL, y INTEGER NOT NULL, z INTEGER NOT NULL, event TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS events_by_cell_time ON events(x,y,z,at,seq);
  CREATE INDEX IF NOT EXISTS events_by_expiry ON events(expires_at);
  CREATE TRIGGER IF NOT EXISTS events_no_replace BEFORE INSERT ON events
      WHEN EXISTS (SELECT 1 FROM events WHERE id=NEW.id OR seq=NEW.seq) BEGIN
    SELECT RAISE(IGNORE);
  END;
  CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN
    SELECT RAISE(ABORT, 'Audit entries cannot be updated');
  END;
  CREATE TRIGGER IF NOT EXISTS events_limit_delete BEFORE DELETE ON events
      WHEN OLD.expires_at >= CAST(unixepoch('subsec')*1000 AS INTEGER) BEGIN
    SELECT RAISE(ABORT, 'Audit entries must be kept for at least three calendar months');
  END;
`;

export function auditArchivePath(state) {
  return state===':memory:' ? state : join(dirname(state),'world-audit',basename(state));
}

function openArchive(filename) {
  if (filename!==':memory:') mkdirSync(dirname(filename),{recursive:true,mode:0o700});
  const db=new DatabaseSync(filename);
  try {
    db.exec('PRAGMA busy_timeout=1000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA recursive_triggers=ON;');
    db.exec(auditArchiveSchema);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function createWorldAudit(storeDb,state) {
  const db=openArchive(auditArchivePath(state));
  const add=storeDb.prepare('INSERT INTO audit_outbox(id,at,x,y,z,event) VALUES (?,?,?,?,?,?)');
  const pending=storeDb.prepare('SELECT * FROM audit_outbox ORDER BY seq LIMIT ?');
  const acknowledge=storeDb.prepare('DELETE FROM audit_outbox WHERE seq<=?');
  const currentInstance=storeDb.prepare('SELECT id,type FROM audit_container_instances WHERE x=? AND y=? AND z=?');
  const setInstance=storeDb.prepare(`INSERT INTO audit_container_instances VALUES (?,?,?,?,?)
    ON CONFLICT(x,y,z) DO UPDATE SET type=excluded.type,id=excluded.id`);
  const endInstance=storeDb.prepare('DELETE FROM audit_container_instances WHERE x=? AND y=? AND z=?');
  const append=db.prepare(`INSERT INTO events(id,at,expires_at,x,y,z,event) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(id) DO NOTHING`);
  const prune=db.prepare('DELETE FROM events WHERE expires_at<?');
  const latest=db.prepare('SELECT seq,id,at,event FROM events WHERE x=? AND y=? AND z=? ORDER BY at DESC,seq DESC LIMIT ?');
  const earlier=db.prepare(`SELECT seq,id,at,event FROM events
    WHERE x=$x AND y=$y AND z=$z
    AND (at,seq)<(SELECT at,seq FROM events WHERE seq=$before AND x=$x AND y=$y AND z=$z)
    ORDER BY at DESC,seq DESC LIMIT $limit`);
  const entryAt=db.prepare('SELECT at,x,y,z FROM events WHERE seq=?');
  const groupLatest=db.prepare('SELECT seq,id,at,x,y,z,event FROM events WHERE x=? AND y=? AND z=? ORDER BY at DESC,seq DESC LIMIT ?');
  const groupBefore=db.prepare(`SELECT seq,id,at,x,y,z,event FROM events
    WHERE x=? AND y=? AND z=? AND (at,seq)<(?,?) ORDER BY at DESC,seq DESC LIMIT ?`);
  const groupExport=db.prepare(`SELECT seq,id,at,x,y,z,event FROM events
    WHERE x=? AND y=? AND z=? AND (at,seq)>(?,?) AND seq<=? ORDER BY at,seq LIMIT ?`);
  const lastSequence=db.prepare('SELECT COALESCE(MAX(seq),0) AS seq FROM events');
  const differingTime=(a,b)=>a.at-b.at || a.seq-b.seq;
  const withPosition=({seq,id,at,x,y,z,event})=>({...JSON.parse(event),seq,id,at,position:[x,y,z]});
  const distinctPositions=positions=>[...new Map(positions.map(point=>[point.join(','),point])).values()];
  let nextPrune=0;
  let nextWarning=0;

  function flush() {
    const now=Date.now();
    const rows=pending.all(batchSize);
    const cleanup=now>=nextPrune;
    if (!rows.length && !cleanup) return false;
    db.exec('BEGIN IMMEDIATE');
    try {
      if (cleanup) prune.run(now);
      for (const {id,at,x,y,z,event} of rows) {
        const expiry=auditExpiry(at);
        // An older restored snapshot can still contain an already expired outbox entry.
        if (expiry>=now) append.run(id,at,expiry,x,y,z,event);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    if (cleanup) nextPrune=now+retentionCheckMs;
    if (rows.length) acknowledge.run(rows.at(-1).seq);
    return rows.length===batchSize;
  }

  function maintain() {
    try {
      flush();
    } catch (error) {
      const now=Date.now();
      if (now>=nextWarning) {
        nextWarning=now+retentionCheckMs;
        console.error('World audit archive is unavailable. Committed entries are queued in the game database.',error);
      }
    }
  }

  return {
    // Both entry and container identity are written inside the caller's game transaction.
    record(position,at,event) {
      add.run(randomUUID(),Math.floor(at),...position,JSON.stringify(event));
    },
    instance(position,type,{replace=false,end=false}={}) {
      const current=currentInstance.get(...position);
      if (end) endInstance.run(...position);
      if (!replace && current?.type===type) return current.id;
      const id=randomUUID();
      if (!end) setInstance.run(...position,type,id);
      return id;
    },
    maintain,
    read(position,{before,limit=queryLimit}={}) {
      // The audit query must include events from any successful action still queued.
      while (flush()) {}
      const [x,y,z]=position;
      const rows=before===undefined ? latest.all(...position,limit+1) : earlier.all({
        x,y,z,before,limit:limit+1,
      });
      const nextBefore=rows.length>limit ? rows[limit-1].seq : null;
      const entries=rows.slice(0,limit).reverse().map(({seq,id,at,event})=>({seq,id,at,...JSON.parse(event)}));
      return {position,entries,nextBefore};
    },
    readGroup(position,cells,{before,limit=queryLimit}={}) {
      while (flush()) {}
      const positions=distinctPositions(cells);
      const cursor=before===undefined ? null : entryAt.get(before);
      if (before!==undefined && (!cursor || !positions.some(([x,y,z])=>x===cursor.x && y===cursor.y && z===cursor.z))) {
        return {position,positions,entries:[],nextBefore:null};
      }
      const rows=positions.flatMap(point=>cursor ?
        groupBefore.all(...point,cursor.at,before,limit+1) : groupLatest.all(...point,limit+1))
        .sort((a,b)=>differingTime(b,a));
      const nextBefore=rows.length>limit ? rows[limit-1].seq : null;
      return {position,positions,entries:rows.slice(0,limit).reverse().map(withPosition),nextBefore};
    },
    exportGroup(cells) {
      while (flush()) {}
      const positions=distinctPositions(cells);
      const {seq:maxSeq}=lastSequence.get();
      return (function* () {
        let at=Number.MIN_SAFE_INTEGER,seq=0;
        while (true) {
          const rows=positions.flatMap(point=>groupExport.all(...point,at,seq,maxSeq,exportBatchSize)).sort(differingTime);
          if (!rows.length) return;
          for (const row of rows.slice(0,exportBatchSize)) {
            yield withPosition(row);
            ({at,seq}=row);
          }
        }
      })();
    },
    close() {
      maintain();
      db.close();
    },
  };
}

export function auditQuery(parameters) {
  function integer(name,fallback,min,max) {
    const raw=parameters.get(name);
    if (raw===null && fallback!==undefined) return fallback;
    const value=raw!==null && /^-?(?:0|[1-9]\d*)$/u.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(value) || value<min || value>max) throw new RequestError(400,'invalid_audit_query');
    return value;
  }
  const coords=['x','y','z'].map(axis=>integer(axis,undefined,-30_000_000,30_000_000));
  const before=integer('before',null,1,Number.MAX_SAFE_INTEGER);
  return {coords,before:before??undefined,limit:integer('limit',queryLimit,1,queryLimit)};
}
