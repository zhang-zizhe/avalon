'use strict';
// Keep the tab's existing session, plus a short-lived, same-browser fallback.
// A new tab must explicitly take over a referee. A suspended tab must never
// overwrite a newer hand or run a second copy of a recovered table.
function seatMemory(tabKey,namespace) {
  const prefix=namespace+'.resume.';
  const ttl=2*60*60*1000;
  const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join('');
  const lease=id();
  let current,key,stored;
  function read(k,tab=false) {
    try {
      const store=tab?sessionStorage:localStorage;
      const d=JSON.parse(store.getItem(k));
      if(!d?.token||!/^\d{4}$/.test(d.code))return null;
      if(d.savedAt && Date.now()-d.savedAt>ttl){store.removeItem(k);return null}
      return d;
    }catch{return null}
  }
  function recent(match=()=>true) {
    let latest=null;
    try {
      for(let i=localStorage.length-1;i>=0;i--){
        const k=localStorage.key(i);
        if(!k?.startsWith(prefix))continue;
        const d=read(k);
        if(d&&match(d)&&(!latest||d.savedAt>latest.savedAt))latest=d;
      }
    }catch{}
    return latest;
  }
  function tab() {
    const d=read(tabKey,true);
    if(d?.shared && read(prefix+d.device)?.lease!==d.lease)return null;
    return d;
  }
  function release(forget=false) {
    try {
      sessionStorage.removeItem(tabKey);
      if(forget&&stored&&read(key)?.lease===lease)localStorage.removeItem(key);
    }catch{}
    current=null;
    stored=null;
  }
  function check() {
    if(!stored)return true;
    // Compare the serialized checkpoint without parsing the entire host journal
    // on every heartbeat.
    try{if(localStorage.getItem(key)===stored)return true}catch{return true}
    release();
    window.dispatchEvent(new Event('seatmoved'));
    return false;
  }
  window.addEventListener?.('storage',e=>{if(e.key===key||e.key===null)check()});
  function save(d) {
    if(!check())return false;
    d.device??=id();
    current=d;
    key=prefix+d.device;
    d.savedAt=Date.now();
    d.lease=lease;
    stored=null;
    if(!d.solo){
      try{
        d.shared=true;
        const serialized=JSON.stringify(d);
        localStorage.setItem(key,serialized);
        stored=serialized;
      }catch{
        d.shared=false;
        // A stale referee snapshot is unsafe to resume after quota failure.
        try{localStorage.removeItem(key)}catch{}
      }
    }
    try{sessionStorage.setItem(tabKey,JSON.stringify(d))}catch{return !!stored}
    return true;
  }
  function touch() {
    if(current&&Date.now()-current.savedAt>=60000)save(current);
  }
  return {tab,recent,save,check,touch,release};
}

// Shared mobile lifecycle for HTTPS, LAN and practice. Never leave a room on
// pagehide. An OS suspension, bfcache or network handoff is temporary.
let screenLock,hiddenSince=0,pollController;
async function lanRequest(payload) {
  const controller=new AbortController();
  if(payload.type==='poll')pollController=controller;
  const timeout=setTimeout(()=>controller.abort(),6000);
  try{
    const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),signal:controller.signal});
    if(!r.ok)throw Error();
    return await r.json();
  }finally{
    clearTimeout(timeout);
    if(pollController===controller)pollController=null;
  }
}
async function keepScreenAwake() {
  if(!session||document.hidden||phone==='host'||!navigator.wakeLock||screenLock&&!screenLock.released)return;
  try{
    screenLock=await navigator.wakeLock.request('screen');
    if(!session)releaseScreen();
  }catch{}
}
function releaseScreen(){
  screenLock?.release().catch(()=>{});
  screenLock=null;
}
function wakeRoom(force=false) {
  if(document.hidden||!session)return;
  if(lanSeats&&!lanSeats.check())return;
  pollController?.abort();
  const suspended=hiddenSince&&Date.now()-hiddenSince>3000;
  hiddenSince=0;
  keepScreenAwake();
  web?.reconnect(force||suspended);
  request('poll');
}
function listenForReconnect() {
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)hiddenSince=Date.now();
    else wakeRoom();
  });
  window.addEventListener('pagehide',()=>{hiddenSince=Date.now()});
  window.addEventListener('pageshow',e=>{if(e.persisted)wakeRoom(true)});
  window.addEventListener('online',()=>wakeRoom(true));
  window.addEventListener('seatmoved',()=>{
    web?.detach();
    clearRoom(false);
    toast(bi('座位已在另一个标签页恢复','Your seat is open in another tab.'));
  });
  keepScreenAwake();
}
function lastSeat(){
  return web?web.recent?.():lanSeats.recent(d=>!code||d.code===code);
}
function resumeSeat(d) {
  if(!d||busy||session)return;
  modal.close();
  if(web)session=web.select(d);
  else {session=d;lanSeats.save(d)}
  render();
  keepScreenAwake();
  request('poll');
}
function joinSeat() {
  name=$('#joinName').value;
  code=$('#code').value.trim();
  if(!/^\d{4}$/.test(code))return toast(tr('请输入 4 位房间号'));
  const recoveryCode=$('#recoveryCode')?.value.trim();
  if(!recoveryCode){
    const d=web?web.matchingSeat(code,name):lanSeats.recent(x=>x.code===code&&x.name===name.trim());
    if(d)return resumeSeat(d);
  }
  return request('join',{name,code,recoveryCode});
}
function requestCode() {
  const players=st.players.filter(p=>!p.online&&!p.bot&&!p.ghost&&p.id!==st.me);
  openModal(bi('恢复座位','Recover a seat'),
    '<p>'+bi('确认是原玩家后，点昵称生成一次性恢复码。对方将能查看该座位的暗牌。','Verify the player first. Tap their name for a one-time code that grants access to their hidden cards.')+'</p>'+
    players.map(p=>btn('recover:'+p.id,esc(p.name),'outline block')).join(''));
}
function displayCode(target,value) {
  const player=st.players.find(p=>p.id===target);
  openModal(bi('一次性恢复码','One-time code'),
    '<h3>'+esc(player?.name||'')+'</h3><code class="launch recoveryPin">'+esc(value)+'</code><p>'+
    bi('2 分钟内有效。只告诉原玩家。请对方输入原房号和昵称，点「进入房间」后填入恢复码。','Valid for 2 minutes. Share only with this player. They should join with the original room code and nickname, then enter this code.')+'</p>');
}
function recoveryBar(offline) {
  let html='';
  if(st&&offline)html=btn('retry',bi('立即重连','Reconnect'),'outline')+
    (!web?.owner?btn('pause',bi('返回首页','Home'),'plain'):'');
  else if(st&&host()&&st.players.some(p=>!p.online&&!p.bot&&!p.ghost&&p.id!==st.me)){
    html=btn('requestCode',bi('恢复离线座位','Recover offline seat'),'outline');
  }
  const panel=$('#connection');
  if(panel.innerHTML!==html)panel.innerHTML=html;
  panel.hidden=!html;
}
