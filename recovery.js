'use strict';
const {randomInt, randomUUID}=require('node:crypto');

// Avalon separates device ids from seat ids. Never use a nickname as proof
// of ownership, and never put a recovery code or a token in a player view.
function device(g,seat) {
  return g.room ? g.players.find(p=>p.id===seat?.dev) : seat;
}
function eligible(g,p) {
  return p && p.id!==g.host && p.token && !p.online && !p.bot && !p.ghost;
}
function issueCode(g,actor,target) {
  const seat=(g.room||g).players.find(s=>s.id===target);
  const p=device(g,seat);
  if(actor.id!==g.host || !eligible(g,p)) return {error:'仅房主可为离线玩家生成恢复码'};
  p.recovery={code:String(randomInt(10000000,100000000)),until:Date.now()+120000,tries:5,seat:target};
  g.rev++;
  return {recoveryCode:p.recovery.code};
}

// A successful exchange rotates the credential in place, preserving every
// reference to the player, including pending choices and hidden cards.
function recoverSeat(g,a) {
  if(typeof a.name!=='string')return null;
  const seat=(g.room||g).players.find(s=>s.name===a.name.trim());
  const p=device(g,seat);
  if(!eligible(g,p)) {
    if(a.recoveryCode)return {error:'恢复码无效或已过期，请让房主重新生成'};
    if(p?.token && !p.bot)return {error:'该昵称仍在线。若刚换设备，请等原座位离线后再试'};
    return null;
  }
  const key=p.recovery;
  const invalid={needsCode:true,error:'恢复码无效或已过期，请让房主重新生成'};
  if(!a.recoveryCode)return {needsCode:true,error:'该座位已离线，请向房主索取恢复码'};
  if(!key || key.seat!==seat.id || key.until<=Date.now() || !key.tries)return invalid;
  if(key.code!==a.recoveryCode){
    key.tries--;
    g.rev++;
    return invalid;
  }
  delete p.recovery;
  p.token=randomUUID();
  p.online=true;
  p.seen=Date.now();
  if(g.room)g.room.members[p.id].lastSeen=p.seen;
  g.rev++;
  return {player:p};
}

// Browser-hosted referees can be suspended together with their network.
// Give previously connected guests a chance to resubscribe before ticking.
function resumeTable(g,now=Date.now()) {
  if(!g)return;
  for(const p of g.players)if(p.online && p.token){
    p.seen=now;
    if(g.room)g.room.members[p.id].lastSeen=now;
  }
}
module.exports={issueCode,recoverSeat,resumeTable};
