// Runs only in the in-app browser on 127.0.0.1. Never serve this file to guests.
(async function () {
  'use strict';
  const key = document.querySelector('meta[name="table-key"]').content;
  const port = Number(location.port);
  const modules = Object.create(null);
  const pool = new Uint32Array(1);
  // Same API as Node's randomInt for the small positive ranges used by the game.
  function randomInt(min, max) {
    if (max === undefined) { max = min; min = 0; }
    const width = max - min;
    const bound = Math.floor(4294967296 / width) * width;
    do { crypto.getRandomValues(pool); } while (pool[0] >= bound);
    return min + pool[0] % width;
  }
  function randomUUID() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
  }
  const cache = {'node:crypto': {randomInt, randomUUID}};
  function load(name) {
    if (cache[name]) return cache[name];
    const module = {exports:{}};
    modules[name](load, module);
    return cache[name] = module.exports;
  }
  // BUNDLED_MODULES
  const {rooms, dispatch, tick} = load('./rooms');
  const headers = {'Content-Type': 'application/json', 'X-Table-Key': key};
  let replies = [];
  let wakeLock;
  async function stayAwake() {
    if (document.hidden || !navigator.wakeLock || (wakeLock && !wakeLock.released)) return;
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch {}
  }
  document.addEventListener('visibilitychange', stayAwake);
  document.addEventListener('click', stayAwake, {once:true});
  stayAwake();
  const {resumeTable}=load('./recovery');
  let lastTick=Date.now();
  setInterval(()=>{
    const now=Date.now();
    if(now-lastTick>5000)for(const g of rooms.values())resumeTable(g,now);
    lastTick=now;
    tick(now);
  },300);
  // The returned batch acknowledges the preceding replies. If the connection
  // fails, resend the replies without applying the same move twice.
  while (true) {
    try {
      const response = await fetch('/table/step',{method:'POST', headers, body:JSON.stringify(replies), signal:globalThis.AbortSignal?.timeout?.(8000)});
      if (response.status === 403) return;
      if (!response.ok) throw new Error('连接中断');
      const batch = await response.json();
      replies = batch.map(([id, command]) => {
        try { return [id, dispatch(command,port,()=>[])]; }
        catch (e) { return [id, {error:e.message}]; }
      });
    } catch {
      await new Promise(resolve => setTimeout(resolve,500));
    }
  }
})();
