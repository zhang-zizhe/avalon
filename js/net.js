// 网络层：通过公共 MQTT 服务器（WebSocket）在手机之间同步。
// 架构：房主的手机是“裁判”，保存完整的游戏状态；其他手机只把操作发给房主，
// 房主再给每台手机单独发送（加密的）它应该看到的画面。
import * as R from './room.js';
import { importPrivate, deriveKey, seal, open } from './crypto.js';

export const BROKERS = [
  { name: '线路 1（EMQX）', url: 'wss://broker.emqx.io:8084/mqtt' },
  { name: '线路 2（HiveMQ）', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { name: '线路 3（Mosquitto）', url: 'wss://test.mosquitto.org:8081/mqtt' },
];

const PREFIX = 'avalon-zz/v1';
export const T = {
  hello: (code) => `${PREFIX}/c/${code}`, // 保留消息：房间码 → roomId + 房主公钥
  inbox: (rid) => `${PREFIX}/r/${rid}/h`, // 玩家 → 房主
  dev: (rid, dev) => `${PREFIX}/r/${rid}/d/${dev}`, // 房主 → 某台设备（保留、加密）
  status: (rid) => `${PREFIX}/r/${rid}/s`, // 房主在线状态（遗嘱消息）
};

const dec = new TextDecoder();

export function randomId(len = 12) {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => chars[x % chars.length]).join('');
}

class Transport {
  constructor(url, will) {
    this.url = url;
    this.will = will;
    this.handlers = new Map();
    this.connected = false;
    this.onStatus = () => {};
    this.onConnect = () => {};
  }

  connect() {
    if (!globalThis.mqtt) throw new Error('MQTT 库加载失败');
    const opts = {
      clientId: 'avl_' + randomId(10),
      clean: true,
      keepalive: 30,
      reconnectPeriod: 2000,
      connectTimeout: 10000,
      protocolVersion: 4,
    };
    if (this.will) opts.will = this.will;
    this.client = globalThis.mqtt.connect(this.url, opts);
    this.client.on('connect', () => {
      this.connected = true;
      this.onStatus('online');
      this.onConnect();
    });
    this.client.on('reconnect', () => this.onStatus('connecting'));
    this.client.on('close', () => {
      this.connected = false;
      this.onStatus('offline');
    });
    this.client.on('offline', () => {
      this.connected = false;
      this.onStatus('offline');
    });
    this.client.on('error', (e) => console.warn('[mqtt]', e && e.message));
    this.client.on('message', (topic, payload) => {
      const h = this.handlers.get(topic);
      if (h) h(dec.decode(payload));
    });
  }

  subscribe(topic, handler) {
    this.handlers.set(topic, handler);
    return new Promise((resolve) => this.client.subscribe(topic, { qos: 1 }, () => resolve()));
  }

  unsubscribe(topic) {
    this.handlers.delete(topic);
    this.client.unsubscribe(topic);
  }

  publish(topic, str, { retain = false, qos = 1 } = {}) {
    this.client.publish(topic, str, { retain, qos });
  }

  // 手机从后台切回来时立刻重连
  poke() {
    if (this.client && !this.client.connected && !this.client.disconnecting) this.client.reconnect();
  }

  end() {
    if (this.client) this.client.end(true);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- 房主 ----------------
export class HostSession {
  constructor({ url, ident, room, onUpdate, onToast, onConn, save }) {
    this.url = url;
    this.ident = ident;
    this.room = room;
    this.onUpdate = onUpdate || (() => {});
    this.onToast = onToast || (() => {});
    this.onConn = onConn || (() => {});
    this.save = save || (() => {});
    this.keys = new Map();
    this.lastSent = new Map();
    this.syncing = false;
    this.dirty = false;
    this.lastHostView = '';
  }

  // 新建房间：随机生成 4 位房间码，并确认没有被占用
  static async create({ url, ident, name, hostPlays, ...cb }) {
    const roomId = randomId(12);
    const s = new HostSession({ url, ident, room: null, ...cb });
    s.priv = await importPrivate(ident.priv);
    s.t = new Transport(url, { topic: T.status(roomId), payload: 'off', retain: true, qos: 1 });
    s.t.onStatus = (st) => s.onConn(st);
    const connected = new Promise((resolve, reject) => {
      s.t.onConnect = resolve;
      setTimeout(() => reject(new Error('连接服务器超时，请检查网络或换一条线路')), 15000);
    });
    s.t.connect();
    try {
      await connected;
    } catch (e) {
      s.t.end();
      throw e;
    }
    let code = null;
    for (let i = 0; i < 8 && !code; i++) {
      const c = String(1000 + Math.floor(Math.random() * 9000));
      if (await s.isFree(c)) code = c;
    }
    if (!code) {
      s.t.end();
      throw new Error('无法分配房间码，请重试');
    }
    s.room = R.createRoom({ code, roomId, hostDev: ident.dev, hostName: name, hostPlays });
    s.attach();
    s.t.onConnect();
    return s;
  }

  // 恢复之前的房间（房主刷新了页面）
  static async resume({ url, ident, room, ...cb }) {
    const s = new HostSession({ url, ident, room, ...cb });
    s.priv = await importPrivate(ident.priv);
    s.t = new Transport(url, { topic: T.status(room.roomId), payload: 'off', retain: true, qos: 1 });
    s.t.onStatus = (st) => s.onConn(st);
    s.t.connect();
    s.attach();
    return s;
  }

  async isFree(code) {
    let found = null;
    const topic = T.hello(code);
    await this.t.subscribe(topic, (str) => {
      try {
        found = str ? JSON.parse(str) : null;
      } catch {
        found = null;
      }
    });
    await sleep(700);
    this.t.unsubscribe(topic);
    // 30 分钟内活跃过的房间视为占用
    return !(found && found.ts && Date.now() - found.ts < 30 * 60 * 1000);
  }

  attach() {
    const rid = this.room.roomId;
    this.t.onConnect = () => {
      this.publishHello();
      this.t.publish(T.status(rid), 'on', { retain: true });
      this.lastSent.clear();
      this.sync();
    };
    this.t.subscribe(T.inbox(rid), (str) => this.onInbox(str));
    this.timer = setInterval(() => {
      this.sync();
      this.notify();
    }, 8000);
    this.helloTimer = setInterval(() => this.publishHello(), 5 * 60 * 1000);
  }

  get connected() {
    return this.t && this.t.connected;
  }

  publishHello() {
    const h = { v: 1, roomId: this.room.roomId, hostPub: this.ident.pub, ts: Date.now() };
    this.t.publish(T.hello(this.room.code), JSON.stringify(h), { retain: true });
  }

  keyFor(dev, pub) {
    let k = this.keys.get(dev);
    if (!k || k.pub !== pub) {
      k = { pub, key: deriveKey(this.priv, pub) };
      this.keys.set(dev, k);
    }
    return k.key;
  }

  async onInbox(str) {
    let m;
    try {
      m = JSON.parse(str);
    } catch {
      return;
    }
    if (!m || typeof m.d !== 'string' || typeof m.k !== 'string' || m.d === this.room.hostDev) return;
    const mem = this.room.members[m.d];
    if (mem && mem.pub && mem.pub !== m.k) return; // 公钥不符：有人冒充
    let msg;
    try {
      msg = await open(await this.keyFor(m.d, m.k), m);
    } catch {
      return;
    }
    if (!msg || msg.rid !== this.room.roomId) return;
    const changed = R.deviceMessage(this.room, m.d, msg, m.k);
    if (changed) this.changed();
  }

  changed() {
    this.save(this.room);
    this.sync();
    this.notify();
  }

  notify() {
    const v = this.view();
    const s = JSON.stringify(v);
    if (s === this.lastHostView) return;
    this.lastHostView = s;
    this.onUpdate(v);
  }

  view() {
    return R.viewFor(this.room, this.room.hostDev);
  }

  command(c) {
    const err = R.hostCommand(this.room, c);
    if (err) this.onToast(err);
    this.changed();
    return err;
  }

  act(a) {
    const err = R.playerAction(this.room, this.room.hostDev, a);
    if (err) this.onToast(err);
    this.changed();
    return err;
  }

  async sync() {
    if (this.syncing) {
      this.dirty = true;
      return;
    }
    this.syncing = true;
    try {
      do {
        this.dirty = false;
        if (!this.connected) break;
        const now = Date.now();
        const rid = this.room.roomId;
        for (const [dev, mem] of Object.entries(this.room.members)) {
          if (dev === this.room.hostDev || !mem.pub) continue;
          const v = R.viewFor(this.room, dev, now);
          const s = JSON.stringify(v);
          if (this.lastSent.get(dev) === s) continue;
          const env = await seal(await this.keyFor(dev, mem.pub), v);
          this.t.publish(T.dev(rid, dev), JSON.stringify(env), { retain: true });
          this.lastSent.set(dev, s);
        }
      } while (this.dirty);
    } catch (e) {
      console.error(e);
    } finally {
      this.syncing = false;
    }
  }

  poke() {
    if (this.t) this.t.poke();
  }

  // 关闭房间：清除保留消息
  async close() {
    clearInterval(this.timer);
    clearInterval(this.helloTimer);
    if (this.connected) {
      this.t.publish(T.status(this.room.roomId), 'closed', { retain: true });
      this.t.publish(T.hello(this.room.code), '', { retain: true });
      for (const dev of Object.keys(this.room.members)) {
        if (dev !== this.room.hostDev) this.t.publish(T.dev(this.room.roomId, dev), '', { retain: true });
      }
      await sleep(500);
    }
    this.t.end();
  }

  stop() {
    clearInterval(this.timer);
    clearInterval(this.helloTimer);
    this.t.end();
  }
}

// ---------------- 玩家 ----------------
export class DeviceSession {
  constructor({ url, ident, code, name, onView, onState, onToast }) {
    this.url = url;
    this.ident = ident;
    this.code = code;
    this.name = name;
    this.onView = onView || (() => {});
    this.onState = onState || (() => {});
    this.onToast = onToast || (() => {});
    this.roomId = null;
    this.hostPub = null;
    this.key = null;
    this.view = null;
    this.queue = [];
    this.lastSeq = 0;
    this.sessionStart = Date.now();
    this.state = { conn: 'connecting', room: 'searching', host: 'on' };
  }

  setState(patch) {
    Object.assign(this.state, patch);
    this.onState({ ...this.state });
  }

  async start() {
    this.priv = await importPrivate(this.ident.priv);
    this.t = new Transport(this.url);
    this.t.onStatus = (st) => this.setState({ conn: st });
    this.t.onConnect = () => {
      this.connectedAt = Date.now();
      if (this.roomId) this.sendJoin();
    };
    this.t.connect();
    this.t.subscribe(T.hello(this.code), (s) => this.onHello(s));
    this.timer = setInterval(() => this.tick(), 2500);
    this.pingTimer = setInterval(() => this.send({ kind: 'ping' }), 15000);
  }

  async onHello(str) {
    if (!str) {
      if (this.roomId) this.setState({ room: 'closed' });
      return;
    }
    let h;
    try {
      h = JSON.parse(str);
    } catch {
      return;
    }
    if (!h || !h.roomId || !h.hostPub) return;
    if (h.roomId === this.roomId && h.hostPub === this.hostPub) return;
    if (this.roomId) {
      this.t.unsubscribe(T.dev(this.roomId, this.ident.dev));
      this.t.unsubscribe(T.status(this.roomId));
      this.view = null;
      this.queue = [];
    }
    this.roomId = h.roomId;
    this.hostPub = h.hostPub;
    this.key = await deriveKey(this.priv, h.hostPub);
    this.setState({ room: 'joining' });
    this.t.subscribe(T.dev(this.roomId, this.ident.dev), (s) => this.onViewMsg(s));
    this.t.subscribe(T.status(this.roomId), (s) => {
      this.setState({ host: s || 'on' });
      if (s === 'closed') this.setState({ room: 'closed' });
    });
    this.sendJoin();
  }

  async onViewMsg(str) {
    if (!str || !this.key) return;
    let v;
    try {
      v = await open(this.key, JSON.parse(str));
    } catch {
      return;
    }
    if (!v || v.roomId !== this.roomId) return;
    this.view = v;
    this.queue = this.queue.filter((q) => q.seq > v.ack);
    if (v.err && v.err.seq >= this.sessionStart && v.err.seq !== this.lastErr) {
      this.lastErr = v.err.seq;
      this.onToast(v.err.msg);
    }
    if (this.state.room !== 'ok') this.setState({ room: 'ok' });
    this.onView(v);
    this.flush();
  }

  async send(msg) {
    if (!this.key || !this.t || !this.t.connected) return;
    const env = await seal(this.key, { ...msg, rid: this.roomId });
    this.t.publish(T.inbox(this.roomId), JSON.stringify({ d: this.ident.dev, k: this.ident.pub, ...env }));
  }

  sendJoin() {
    this.send({ kind: 'join', name: this.name });
  }

  act(a) {
    const seq = Math.max(this.lastSeq + 1, Date.now());
    this.lastSeq = seq;
    this.queue.push({ seq, a, sentAt: 0 });
    this.flush();
  }

  flush() {
    const q = this.queue[0];
    if (!q || !this.key) return;
    if (Date.now() - q.sentAt < 2000) return;
    q.sentAt = Date.now();
    this.send({ kind: 'act', seq: q.seq, a: q.a });
  }

  tick() {
    if (!this.t.connected) return;
    if (!this.roomId) {
      if (this.connectedAt && Date.now() - this.connectedAt > 5000 && this.state.room === 'searching') {
        this.setState({ room: 'notfound' });
      }
      return;
    }
    if (!this.view) this.sendJoin();
    else this.flush();
  }

  poke() {
    if (this.t) this.t.poke();
  }

  stop() {
    clearInterval(this.timer);
    clearInterval(this.pingTimer);
    if (this.t) this.t.end();
  }
}
