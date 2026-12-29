// One in-memory referee per host. The shared rules use generators for pending
// decisions. Replaying accepted inputs, timestamps and random draws reconstructs
// their continuations after the host refreshes, without sending the journal.
window.createAvalonTable = function(saved) {
  'use strict';
  const modules = Object.create(null);
  const pool = new Uint32Array(1);
  let event, index;
  const Date = {now:()=>event?.at ?? globalThis.Date.now()};
  function record(make) {
    if(index === event.r.length) event.r.push(make());
    return event.r[index++];
  }
  const rng = {
    randomInt(min,max) {
      if (max===undefined) {max=min;min=0}
      const width=max-min, bound=Math.floor(4294967296/width)*width;
      return record(()=>{
        do { crypto.getRandomValues(pool) } while(pool[0]>=bound);
        return min+pool[0]%width;
      });
    },
    randomUUID() {
      return record(()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''));
    }
  };
  const cache = {'node:crypto':rng};
  function load(name) {
    if (cache[name]) return cache[name];
    const module={exports:{}};
    modules[name](load,module);
    return cache[name]=module.exports;
  }
  // BUNDLED_MODULES
  const {rooms,dispatch,tick,qr}=load('./rooms');
  const {resumeTable}=load('./recovery');
  const table=()=>rooms.values().next().value;
  const journal=[];
  function apply(entry,replay=false) {
    const g=table(),rev=g?.rev;
    event=entry;
    index=0;
    let result;
    try {
      if(entry.command) {
        result=dispatch(entry.command);
        if(entry.command.type==='create') table().fixedHost=true;
      } else if(g) {
        if(replay) g.players.forEach((p,i)=>{if(entry.seen[i]!=null)p.seen=entry.seen[i]});
        else entry.seen=g.players.map(p=>p.seen);
        tick(entry.at);
      }
    } catch(e) {
      if(replay&&!entry.failed) throw e;
      entry.failed=true;
      result={error:e.message};
    } finally {
      event=null;
    }
    if(rev!==table()?.rev) journal.push(entry);
    return result;
  }
  for(const entry of saved||[]) apply(entry,true);
  if(saved?.length&&table()) {
    resumeTable(table());
  }
  return {journal, qr, table, resumeGuests:()=>resumeTable(table()), run(command) {
    return apply({at:Date.now(),r:[],command});
  }};
};
