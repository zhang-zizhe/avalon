// 房间（大厅 + 对局）状态机：只在房主设备上运行。纯逻辑，可在 Node 中测试。
import * as G from './game.js';

export const ONLINE_MS = 45000;

export function cleanName(name) {
  return String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || '玩家';
}

export function createRoom({ code, roomId, hostDev, hostName, hostPlays = true }) {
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

export function playerByDev(r, dev) {
  return r.players.find((p) => p.dev === dev) || null;
}

export function isOnline(r, dev, now = Date.now()) {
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
export function deviceMessage(r, dev, msg, pub, now = Date.now()) {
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
export function playerAction(r, dev, a) {
  if (!a || typeof a.type !== 'string') return '无效操作';
  const p = playerByDev(r, dev);
  if (a.type === 'leave') {
    if (r.game && p) return '游戏进行中不能退出，请让房主结束本局';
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
export function hostCommand(r, c) {
  switch (c.type) {
    case 'setting': {
      if (r.game) return '游戏进行中不能修改设置';
      if (!(c.key in G.defaultSettings())) return '未知设置';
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
      if (i < 0 || j < 0 || j >= r.players.length) return null;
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
export function viewFor(r, dev, now = Date.now()) {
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
