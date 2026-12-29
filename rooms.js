'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const {issueCode,recoverSeat}=require('./recovery');
const QRCode=require('./vendor/QRCode');
// 房间（大厅 + 对局）状态机：只在房主设备上运行。纯逻辑，可在 Node 中测试。
const G=require('./game');

const ONLINE_MS = 45000;

function cleanName(name) {
  return String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || '玩家';
}

function createRoom({ code, roomId, hostDev, hostName, hostPlays = true }) {
  const r = {
    v: 1,
    code,
    roomId,
    hostDev,
    createdAt: Date.now(),
    players: [], // [{id, dev, name}] —— 按座位顺时针排列
    members: {}, // dev -> {name, pub, lastSeen, ack, err}
    settings: G.defaultSettings(),
    game: null,
    gameNo: 0,
    nextId: 1,
  };
  r.members[hostDev] = { name: cleanName(hostName), pub: null, lastSeen: 0, ack: 0, err: null };
  if (hostPlays) addPlayer(r, hostDev, hostName);
  return r;
}

function uniqueName(r, name, exceptId) {
  const base = cleanName(name);
  let n = base;
  let k = 2;
  while (r.players.some((p) => p.id !== exceptId && p.name === n)) n = `${base}${k++}`;
  return n;
}

function addPlayer(r, dev, name) {
  const p = { id: `p${r.nextId++}`, dev, name: uniqueName(r, name) };
  r.players.push(p);
  return p;
}

function playerByDev(r, dev) {
  return r.players.find((p) => p.dev === dev) || null;
}

function isOnline(r, dev, now = Date.now()) {
  if (dev === r.hostDev) return true;
  const m = r.members[dev];
  return !!m && now - m.lastSeen < ONLINE_MS;
}

function join(r, dev, name) {
  const m = r.members[dev];
  if (m) m.name = cleanName(name);
  const p = playerByDev(r, dev);
  if (p) {
    if (!r.game) p.name = uniqueName(r, name, p.id);
    return;
  }
  if (!r.game && r.players.length < G.MAX_PLAYERS) addPlayer(r, dev, name);
  // 否则作为旁观者
}

// 来自玩家设备的消息（已解密、已验证身份）。返回是否有变化。
function deviceMessage(r, dev, msg, pub, now = Date.now()) {
  let m = r.members[dev];
  if (!m) {
    m = r.members[dev] = { name: cleanName(msg.name), pub, lastSeen: now, ack: 0, err: null };
  }
  const wasOnline = now - m.lastSeen < ONLINE_MS;
  m.lastSeen = now;
  if (msg.kind === 'join') {
    join(r, dev, msg.name);
    return true;
  }
  if (msg.kind === 'act') {
    if (typeof msg.seq !== 'number' || msg.seq <= m.ack) return true; // 重复消息，只需回执
    m.ack = msg.seq;
    const err = playerAction(r, dev, msg.a);
    m.err = err ? { seq: msg.seq, msg: err } : null;
    return true;
  }
  // ping
  return !wasOnline;
}

// 玩家操作（房主自己的操作也走这里）
function playerAction(r, dev, a) {
  if (!a || typeof a.type !== 'string') return '无效操作';
  const p = playerByDev(r, dev);
  if (a.type === 'leave') {
    if (r.game && r.game.phase!=='end' && p) return '游戏进行中不能退出，请让房主结束本局';
    if (p) r.players = r.players.filter((x) => x !== p);
    return null;
  }
  if (a.type === 'join') {
    join(r, dev, a.name || (r.members[dev] && r.members[dev].name));
    return r.game && !p ? '游戏进行中，你目前是旁观者' : null;
  }
  if (!r.game) return '游戏还没开始';
  if (!p) return '你是旁观者';
  return G.act(r.game, p.id, a);
}

// 房主专用操作
function hostCommand(r, c) {
  switch (c.type) {
    case 'setting': {
      if (r.game) return '游戏进行中不能修改设置';
      if (!(Object.hasOwn(G.defaultSettings(), c.key))) return '未知设置';
      if (c.key === 'preset' && !c.value) {
        // 切换到自定义时，从当前人数的标准配置开始改
        Object.assign(r.settings, G.effectiveSettings(r.players.length, { ...r.settings, preset: true }));
      }
      r.settings[c.key] = !!c.value;
      return null;
    }
    case 'move': {
      const i = r.players.findIndex((p) => p.id === c.id);
      const j = i + c.dir;
      if (![1,-1].includes(c.dir) || i < 0 || j < 0 || j >= r.players.length) return null;
      if (r.game) return '游戏进行中不能调整座位';
      [r.players[i], r.players[j]] = [r.players[j], r.players[i]];
      return null;
    }
    case 'kick': {
      if (r.game) return '游戏进行中不能移除玩家';
      r.players = r.players.filter((p) => p.id !== c.id);
      return null;
    }
    case 'hostPlay': {
      if (r.game) return '游戏进行中不能修改';
      const p = playerByDev(r, r.hostDev);
      if (c.value && !p) {
        if (r.players.length >= G.MAX_PLAYERS) return '人数已满';
        addPlayer(r, r.hostDev, r.members[r.hostDev].name);
      }
      if (!c.value && p) r.players = r.players.filter((x) => x !== p);
      return null;
    }
    case 'start': {
      if (r.game && r.game.phase !== 'end') return '游戏已在进行中';
      const err = G.validateSetup(r.players.length, r.settings);
      if (err) return err;
      r.game = G.newGame(r.players.map((p) => p.id), r.settings);
      r.gameNo += 1;
      return null;
    }
    case 'skipReveal': {
      if (r.game) G.forceStart(r.game);
      return null;
    }
    case 'toLobby': {
      r.game = null;
      return null;
    }
    case 'rebind': {
      // 把某个玩家的座位交给另一台设备（换手机 / 手机没电时用）
      const p = r.players.find((x) => x.id === c.id);
      if (!p || !r.members[c.dev]) return '无效';
      const old = playerByDev(r, c.dev);
      if (old) return '该设备已经是玩家';
      p.dev = c.dev;
      return null;
    }
    default:
      return '未知操作';
  }
}

// 给某台设备的完整视图
function viewFor(r, dev, now = Date.now()) {
  const p = playerByDev(r, dev);
  const m = r.members[dev];
  const isHost = dev === r.hostDev;
  const v = {
    roomId: r.roomId,
    code: r.code,
    gameNo: r.gameNo,
    isHost,
    you: { pid: p ? p.id : null, name: p ? p.name : m ? m.name : '' },
    players: r.players.map((x) => ({
      id: x.id,
      name: x.name,
      online: isOnline(r, x.dev, now),
      host: x.dev === r.hostDev,
    })),
    hostName: r.members[r.hostDev] ? r.members[r.hostDev].name : '',
    settings: r.settings,
    game: r.game ? G.viewFor(r.game, p ? p.id : null) : null,
    ack: m ? m.ack : 0,
    err: m ? m.err : null,
  };
  if (isHost) {
    v.devices = Object.entries(r.members)
      .filter(([d]) => d !== r.hostDev && !playerByDev(r, d))
      .filter(([d]) => isOnline(r, d, now))
      .map(([d, x]) => ({ dev: d, name: x.name }));
  }
  return v;
}

function qr(url) {
  const q=new QRCode(-1,0);
  q.addData(url);q.make();
  const size=q.getModuleCount()+8;
  let d='';
  q.modules.forEach((row,y)=>row.forEach((on,x)=>{if(on)d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z'}));
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="#0a1221" d="'+d+'"/></svg>';
}

// Browser referee, desktop and iPhone share the same per-device view.
// Tokens authorize commands. Device ids are distinct and safe for seat transfers.
const rooms=new Map();
const check=(ok,msg='无效操作')=>{if(!ok)throw Error(msg)};
const botNames='松林 青石 长弓 溪流 影子 流星 雪羽 银铃 远山 云雀 白帆 飞鱼'.split(' ');
function link(g,name,bot=false){
  check(typeof name==='string'&&name.trim()&&name.length<=12,'请输入昵称');
  check(g.players.length<40,'房间已满');
  const p={id:randomUUID(),token:bot?null:randomUUID(),bot,online:true,seen:Date.now()};
  g.players.push(p);
  if(!g.host){
    g.host=p.id;
    g.room=createRoom({code:g.code,roomId:randomUUID(),hostDev:g.host,hostName:name});
  }else deviceMessage(g.room,p.id,{kind:'join',name},null);
  return p;
}
function state(g,p){
  const r=g.room, s=viewFor(r,p.id);
  // A bot never needs an online badge or a device-replacement prompt.
  s.players.forEach((q,i)=>{
    q.bot=!!g.players.find(d=>d.id===r.players[i].dev)?.bot;
    if(q.bot)q.online=true;
  });
  return {...s,phase:r.game?.phase||'lobby',rev:g.rev,serial:g.serial,me:s.you.pid};
}
function actionKey(r){
  const b=r.game;
  return b?[r.gameNo,b.phase,b.quest,b.attempt].join('/'):'lobby';
}
function step(g){
  g.rev++;
  const key=actionKey(g.room);
  if(key!==g.key){g.key=key;g.serial++}
  g.nextBot=Date.now()+600;
}
function unlink(g,p){
  delete g.room.members[p.id];
  g.players=g.players.filter(q=>q!==p);
}
function dispatch(a,port,ips){
  check(a&&typeof a==='object');
  if(a.type==='network')return {ips:ips(),port};
  if(a.type==='qr'){
    check(typeof a.url==='string'&&/^http:\/\/[\d.]+:\d{1,5}\/\?room=\d{4}$/.test(a.url)&&a.url.length<=60,'地址无效');
    return {svg:qr(a.url)};
  }
  let g=rooms.get(a.code),p;
  if(a.type==='create'){
    check(rooms.size<300,'房间过多，请稍后再试');
    let code;
    do {code=String(randomInt(1000,10000))}while(rooms.has(code));
    g={code,rev:0,serial:0,players:[]};
    p=link(g,a.name);
    rooms.set(code,g);
  }else{
    if(!g)return {expired:true,error:'找不到房间，请核对房间号'};
    const r=g.room;
    if(a.type==='join') {
      const recovered=recoverSeat(g,a);
      if(recovered?.player) {
        p=recovered.player;
        return {state:state(g,p),token:p.token};
      }
      if(recovered)return recovered;
      p=link(g,a.name);
    }
    else{
      p=g.players.find(q=>q.token&&q.token===a.token);
      if(!p)return {expired:true,error:'座位已失效，请重新加入'};
      p.seen=r.members[p.id].lastSeen=Date.now();
      if(!p.online){p.online=true;g.rev++}
      delete p.recovery;
      if(a.type==='recover')return issueCode(g,p,a.target);
      if(a.type==='poll')return g.rev===a.rev?{}:{state:state(g,p)};
      if(a.type==='leave'){
        if(p.id===g.host)rooms.delete(g.code);
        else{
          const msg=playerAction(r,p.id,{type:'leave'});
          check(!msg,msg);
          unlink(g,p);
          step(g);
        }
        return {left:true};
      }
      if(a.type==='answer'){
        check(a.serial===g.serial,'牌桌已更新，请重新操作');
        check(['join','ready','propose','vote','quest','lady','assassinate'].includes(a.move?.type));
        const msg=playerAction(r,p.id,a.move);
        check(!msg,msg);
      }else{
        check(p.id===g.host,'仅房主可操作');
        if(a.type==='bot'){
          check(!r.game&&r.players.length<G.MAX_PLAYERS,'房间已满');
          const names=botNames.filter(n=>!r.players.some(q=>q.name===n));
          link(g,names[randomInt(names.length)],true);
        }else{
          const command=a.type==='reset'?{type:'toLobby'}:a.command;
          check((a.type==='reset'||a.type==='manage')&&command&&['setting','move','kick','hostPlay','start','skipReveal','toLobby','rebind'].includes(command.type));
          const old=r.players.find(q=>q.id===command.id)?.dev;
          if(command.type==='rebind')check(g.players.some(q=>!q.bot&&q.id===command.dev&&q.online));
          const msg=hostCommand(r,command);
          check(!msg,msg);
          if(['kick','rebind'].includes(command.type)&&old){
            const device=g.players.find(q=>q.id===old);
            if(device?.bot)unlink(g,device);
          }
        }
      }
    }
  }
  step(g);
  return {state:state(g,p),token:p.token};
}
// Practice bots use only the information visible to their seat.
function botAction(v){
  const b=v.game, p=b.me;
  if(!p)return;
  const pick=list=>list[randomInt(list.length)];
  const others=b.seats.filter(id=>id!==p.id);
  if(b.phase==='reveal'&&!b.ready.includes(p.id))return {type:'ready'};
  if(b.phase==='team'&&b.leader===p.id){
    const pool=others.slice(),team=[p.id];
    while(team.length<b.quests[b.quest].size)team.push(pool.splice(randomInt(pool.length),1)[0]);
    return {type:'propose',team};
  }
  if(b.phase==='vote'&&!b.voted.includes(p.id))return {type:'vote',approve:b.team.includes(p.id)||b.attempt>=3||randomInt(3)>0};
  if(b.phase==='quest'&&b.team.includes(p.id)&&!b.questDone.includes(p.id))return {type:'quest',success:G.teamOf(p.role)==='good'||randomInt(5)===0};
  if(b.phase==='lady'&&b.lady.holder===p.id)return {type:'lady',target:pick(others.filter(id=>!b.lady.used.includes(id)))};
  if(b.phase==='assassin'&&p.role==='assassin')return {type:'assassinate',target:pick(others.filter(id=>!p.sees.includes(id)))};
}
function tick(now=Date.now()){
  for(const g of rooms.values()){
    if(g.players.every(p=>p.bot||now-p.seen>7200000)){rooms.delete(g.code);continue}
    const r=g.room;
    for(const p of g.players){
      if(!p.bot&&p.online&&now-p.seen>=ONLINE_MS){p.online=false;g.rev++}
      if(p.bot)r.members[p.id].lastSeen=now;
    }
    if(!r.game||r.game.phase==='end'||now<g.nextBot)continue;
    for(const p of g.players.filter(q=>q.bot)){
      const a=botAction(viewFor(r,p.id,now));
      if(!a)continue;
      playerAction(r,p.id,a);
      step(g);
      break;
    }
  }
}

module.exports={ONLINE_MS, cleanName, createRoom, playerByDev, isOnline, deviceMessage, playerAction, hostCommand, viewFor,rooms,dispatch,tick,qr};
