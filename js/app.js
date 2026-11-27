import { ROLES, TEAM_NAME, SETUP, STANDARD, REASON_TEXT, validateSetup, buildRoleList, effectiveSettings, MIN_PLAYERS, MAX_PLAYERS } from './game.js';
import { BROKERS, HostSession, DeviceSession, randomId } from './net.js';
import { generateIdentity } from './crypto.js';

// ---------------- 工具 ----------------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const store = {
  get(k, d = null) {
    try {
      const v = localStorage.getItem('avalon.' + k);
      return v ? JSON.parse(v) : d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('avalon.' + k, JSON.stringify(v));
    } catch {}
  },
  del(k) {
    try {
      localStorage.removeItem('avalon.' + k);
    } catch {}
  },
};

const params = new URLSearchParams(location.search);
const FRESH_MS = 12 * 3600 * 1000;

function lineIndex() {
  const s = params.get('s');
  if (s !== null && BROKERS[Number(s)]) return Number(s);
  const v = store.get('line', 0);
  return BROKERS[v] ? v : 0;
}
function brokerUrl() {
  return params.get('broker') || BROKERS[lineIndex()].url;
}

function inviteLink(code) {
  const u = new URL(location.href.split('?')[0].split('#')[0]);
  u.searchParams.set('room', code);
  if (params.get('broker')) u.searchParams.set('broker', params.get('broker'));
  else if (lineIndex() !== 0) u.searchParams.set('s', String(lineIndex()));
  return u.toString();
}

function qrSvg(text) {
  if (!globalThis.qrcode) return '';
  const q = globalThis.qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制');
  } catch {
    window.prompt('复制下面的链接：', text);
  }
}

// ---------------- 身份 ----------------
async function getIdentity() {
  const id = store.get('ident');
  if (id && id.dev && id.priv && id.pub) return id;
  const k = await generateIdentity();
  const fresh = { dev: randomId(12), ...k };
  store.set('ident', fresh);
  return fresh;
}

// ---------------- 状态 ----------------
const S = {
  ident: null,
  mode: null, // 'host' | 'device'
  session: null,
  code: null,
  view: null,
  conn: 'connecting',
  roomState: 'searching',
  hostState: 'on',
  sel: [],
  target: null,
  selKey: '',
  roleShown: false,
  modal: null,
  overlayQ: [],
  overlayOpen: false,
  seen: {},
};

// ---------------- 首页 ----------------
function getName() {
  return $('#name-input').value.trim();
}

function renderResume() {
  const box = $('#resume-box');
  const host = store.get('host');
  const last = store.get('lastRoom');
  let html = '';
  if (host && Date.now() - host.savedAt < FRESH_MS) {
    html += `<div class="card resume"><div>你创建的房间 <b>${esc(host.room.code)}</b> 还在进行中</div>
      <div class="row"><button class="btn gold" data-act="resume-host">回到房间</button><button class="btn ghost small" data-act="forget-host">删除</button></div></div>`;
  }
  if (last && Date.now() - last.at < FRESH_MS && (!host || host.room.code !== last.code)) {
    html += `<div class="card resume"><div>上次加入的房间 <b>${esc(last.code)}</b></div>
      <div class="row"><button class="btn primary" data-act="resume-join">回到房间</button><button class="btn ghost small" data-act="forget-join">删除</button></div></div>`;
  }
  box.innerHTML = html;
}

function sessionCallbacks() {
  return {
    onToast: toast,
    onConn: (st) => {
      S.conn = st;
      renderTop();
    },
  };
}

async function createRoom() {
  const name = getName();
  if (!name) {
    $('#name-input').focus();
    return toast('请先输入你的名字');
  }
  store.set('name', name);
  const btn = $('#create-btn');
  btn.disabled = true;
  btn.textContent = '正在创建…';
  try {
    const s = await HostSession.create({
      url: brokerUrl(),
      ident: S.ident,
      name,
      hostPlays: $('#host-plays').checked,
      ...sessionCallbacks(),
      onUpdate: onView,
      save: saveHost,
    });
    S.conn = 'online';
    saveHost(s.room);
    enterRoom('host', s, s.room.code);
    onView(s.view());
  } catch (e) {
    toast(e.message || '创建失败');
  } finally {
    btn.disabled = false;
    btn.textContent = '创建新房间';
  }
}

function saveHost(room) {
  store.set('host', { room, url: brokerUrl(), savedAt: Date.now() });
}

async function resumeHost() {
  const rec = store.get('host');
  if (!rec) return;
  const s = await HostSession.resume({
    url: rec.url || brokerUrl(),
    ident: S.ident,
    room: rec.room,
    ...sessionCallbacks(),
    onUpdate: onView,
    save: saveHost,
  });
  saveHost(rec.room);
  enterRoom('host', s, rec.room.code);
  onView(s.view());
}

async function joinRoom(code, name) {
  code = String(code || '').trim();
  if (!/^\d{4}$/.test(code)) return toast('请输入 4 位数字房间码');
  if (!name) {
    $('#name-input').focus();
    return toast('请先输入你的名字');
  }
  store.set('name', name);
  const host = store.get('host');
  if (host && host.room.code === code && Date.now() - host.savedAt < FRESH_MS) return resumeHost();
  store.set('lastRoom', { code, at: Date.now() });
  const s = new DeviceSession({
    url: brokerUrl(),
    ident: S.ident,
    code,
    name,
    onView,
    onToast: toast,
    onState: (st) => {
      S.conn = st.conn;
      S.roomState = st.room;
      S.hostState = st.host;
      render();
    },
  });
  enterRoom('device', s, code);
  await s.start();
}

function enterRoom(mode, session, code) {
  S.mode = mode;
  S.session = session;
  S.code = code;
  S.view = null;
  S.roomState = mode === 'host' ? 'ok' : 'searching';
  S.overlayQ = [];
  $('#home').classList.add('hidden');
  $('#room').classList.remove('hidden');
  const u = new URL(inviteLink(code));
  history.replaceState(null, '', u.pathname + u.search);
  keepAwake();
  render();
}

async function leaveRoom({ close = false } = {}) {
  const s = S.session;
  if (!s) return;
  if (S.mode === 'host') {
    if (close) {
      await s.close();
      store.del('host');
    } else s.stop();
  } else {
    const v = S.view;
    if (v && v.you.pid && !v.game) {
      s.act({ type: 'leave' });
      await new Promise((r) => setTimeout(r, 400));
    }
    s.stop();
    store.del('lastRoom');
  }
  S.session = null;
  S.mode = null;
  S.view = null;
  closeModal();
  hideOverlay(true);
  history.replaceState(null, '', location.pathname);
  $('#room').classList.add('hidden');
  $('#home').classList.remove('hidden');
  renderResume();
}

// ---------------- 房间渲染 ----------------
function onView(v) {
  S.view = v;
  render();
}

function act(a) {
  if (!S.session) return;
  S.session.act(a);
  render();
}

function hostCmd(c) {
  if (S.mode !== 'host') return;
  S.session.command(c);
}

function pending() {
  return S.mode === 'device' && S.session && S.session.queue.length > 0;
}

function playerMap(v) {
  const m = {};
  v.players.forEach((p, i) => (m[p.id] = { ...p, seat: i + 1 }));
  return m;
}

function nameOf(v, id) {
  const p = v.players.find((x) => x.id === id);
  return p ? p.name : '?';
}

function names(v, ids) {
  return ids.map((id) => `<b>${esc(nameOf(v, id))}</b>`).join('、');
}

function render() {
  if (!S.session) return;
  const v = S.view;
  if (v && v.gameNo !== S.gameNo) {
    // 新的一局：身份卡重新盖上
    S.gameNo = v.gameNo;
    S.roleShown = false;
  }
  if (v && v.game) {
    const g = v.game;
    const key = `${v.gameNo}-${g.quest}-${g.attempt}-${g.phase}`;
    if (key !== S.selKey) {
      S.selKey = key;
      S.sel = [];
      S.target = null;
    }
  }
  renderTop();
  renderBanner();
  renderMain();
  renderActions();
  processEvents();
  if (S.modal && ['role', 'history', 'menu', 'manage', 'share'].includes(S.modal)) openModal(S.modal, true);
}

function renderTop() {
  $('#room-code').textContent = S.code || '----';
  const c = $('#conn');
  const map = { online: ['在线', 'ok'], connecting: ['连接中', 'warn'], offline: ['已断开', 'bad'] };
  const [t, cls] = map[S.conn] || map.connecting;
  c.className = 'conn ' + cls;
  c.textContent = t;
  const g = S.view && S.view.game;
  $('#role-btn').classList.toggle('hidden', !(g && g.me));
}

function renderBanner() {
  const b = $('#banner');
  let msg = '';
  let cls = 'warn';
  if (S.mode === 'device') {
    if (S.roomState === 'closed') {
      msg = '房主已关闭这个房间';
      cls = 'bad';
    } else if (S.hostState === 'off' && S.view) msg = '⚠️ 房主的手机暂时离线，等待重新连接…（请房主回到网页）';
  }
  if (S.mode === 'host' && S.conn !== 'online') msg = '⚠️ 你的网络断开了，正在重连…（你是房主，大家在等你）';
  b.innerHTML = msg ? `<div class="banner ${cls}">${esc(msg)}</div>` : '';
}

function renderMain() {
  const m = $('#room-main');
  const v = S.view;
  if (!v) {
    let inner;
    if (S.roomState === 'notfound') {
      inner = `<div class="big">🔍</div><p>没有找到房间 <b>${esc(S.code)}</b></p><p class="hint">请确认房间码是否正确、房主的网页是否打开，以及大家的「服务器线路」是否一致。</p><button class="btn ghost" data-act="leave">返回首页</button>`;
    } else if (S.roomState === 'closed') {
      inner = `<div class="big">🚪</div><p>房间已关闭</p><button class="btn ghost" data-act="leave">返回首页</button>`;
    } else {
      const t = S.conn === 'online' ? (S.roomState === 'joining' ? '正在加入房间…' : '正在查找房间…') : '正在连接服务器…';
      inner = `<div class="spinner"></div><p>${t}</p>`;
    }
    m.innerHTML = `<div class="center-box">${inner}</div>`;
    return;
  }
  const g = v.game;
  if (!g) m.innerHTML = renderLobby(v);
  else if (g.phase === 'reveal') m.innerHTML = renderReveal(v);
  else m.innerHTML = renderGame(v);
  const qr = $('#qr-lobby');
  if (qr) qr.innerHTML = qrSvg(inviteLink(v.code));
}

// ---------- 大厅 ----------
const OPTIONAL = [
  ['percival', '🛡️ 派西维尔', '好人：知道梅林（和莫甘娜）是谁'],
  ['morgana', '🌙 莫甘娜', '坏人：在派西维尔眼中伪装成梅林'],
  ['mordred', '😈 莫德雷德', '坏人：梅林看不到他'],
  ['oberon', '👁️ 奥伯伦', '坏人：与其他坏人互不相认'],
  ['lady', '🌊 湖中仙女', '第 2~4 个任务后查验一人阵营（推荐 7 人以上）'],
];

function compositionText(list) {
  const count = {};
  list.forEach((r) => (count[r] = (count[r] || 0) + 1));
  const part = (team) =>
    Object.keys(count)
      .filter((r) => ROLES[r].team === team)
      .map((r) => `${ROLES[r].icon}${ROLES[r].name}${count[r] > 1 ? '×' + count[r] : ''}`)
      .join('、');
  const ng = list.filter((r) => ROLES[r].team === 'good').length;
  return `<div class="comp"><div class="good">好人 ${ng}：${part('good')}</div><div class="evil">坏人 ${list.length - ng}：${part('evil')}</div></div>`;
}

const SHORT = { servant: '忠臣', minion: '爪牙' };
function standardTable(highlight) {
  const part = (list, team) => {
    const count = {};
    list.filter((r) => ROLES[r].team === team).forEach((r) => (count[r] = (count[r] || 0) + 1));
    return Object.keys(count)
      .map((r) => `${SHORT[r] || ROLES[r].name}${count[r] > 1 ? '×' + count[r] : ''}`)
      .join(' ');
  };
  const rows = Object.keys(STANDARD)
    .map(Number)
    .map((n) => {
      const list = buildRoleList(n, { preset: true });
      return `<tr class="${n === highlight ? 'hl' : ''}"><th>${n}人</th><td class="good">${part(list, 'good')}</td><td class="evil">${part(list, 'evil')}</td></tr>`;
    })
    .join('');
  return `<div class="table-wrap"><table class="std-table"><tr><th></th><th>好人</th><th>坏人</th></tr>${rows}</table></div>`;
}

function renderLobby(v) {
  const n = v.players.length;
  const me = v.you.pid;
  const host = v.isHost;
  const hostPlaying = v.players.some((p) => p.host);
  const rows = v.players
    .map(
      (p, i) => `<li class="${p.online ? '' : 'off'}">
      <span class="seat">${i + 1}</span>
      <span class="pname" ${p.id === me ? 'data-act="rename"' : ''}>${esc(p.name)}${p.id === me ? ' <small>✎</small>' : ''}</span>
      ${p.host ? '<span class="tag">房主</span>' : ''}${p.id === me ? '<span class="tag me">你</span>' : ''}${p.online ? '' : '<span class="tag off">离线</span>'}
      ${
        host
          ? `<span class="ctl">
        <button data-cmd="move" data-id="${p.id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="上移">↑</button>
        <button data-cmd="move" data-id="${p.id}" data-dir="1" ${i === n - 1 ? 'disabled' : ''} aria-label="下移">↓</button>
        ${p.host ? '' : `<button data-cmd="kick" data-id="${p.id}" aria-label="移除">✕</button>`}
      </span>`
          : ''
      }
    </li>`
    )
    .join('');

  const s = v.settings;
  const preset = !!s.preset;
  const eff = effectiveSettings(n, s);
  const toggle = (k, label, desc, on, editable) =>
    editable
      ? `<label class="toggle"><input type="checkbox" data-setting="${k}" ${on ? 'checked' : ''}><span class="tg-text"><b>${label}</b><small>${desc}</small></span></label>`
      : `<div class="toggle ro ${on ? 'on' : ''}"><span class="tg-dot">${on ? '✓' : ''}</span><span class="tg-text"><b>${label}</b><small>${desc}</small></span></div>`;
  const presetRow = toggle('preset', '📋 标准配置（推荐）', '按人数自动决定角色，关闭后可自定义', preset, host);
  const roleRows = OPTIONAL.filter(([k]) => k !== 'lady')
    .filter(() => !preset || STANDARD[n])
    .map(([k, label, desc]) => toggle(k, label, desc, preset ? eff[k] : s[k], host && !preset))
    .join('');
  const ladyRow = OPTIONAL.filter(([k]) => k === 'lady')
    .map(([k, label, desc]) => toggle(k, label, desc, s[k], host))
    .join('');
  const opts = `${presetRow}${preset && roleRows ? `<p class="hint">${n} 人标准配置的特殊角色：</p>` : ''}${roleRows}${ladyRow}
    <details class="std"><summary>各人数的标准配置</summary>${standardTable(n)}</details>`;

  let comp = '';
  if (n >= MIN_PLAYERS && n <= MAX_PLAYERS) {
    const err = validateSetup(n, s);
    comp = err ? `<p class="error">${esc(err)}</p>` : compositionText(buildRoleList(n, s));
    comp += `<p class="hint">任务人数：${SETUP[n].quests.map((q, i) => (n >= 7 && i === 3 ? q + '★' : q)).join(' / ')}${n >= 7 ? '（★ 需 2 张失败）' : ''}</p>`;
  } else if (n < MIN_PLAYERS) {
    comp = `<p class="hint">还差 <b>${MIN_PLAYERS - n}</b> 人才能开始（5–10 人）</p>`;
  }

  const spectator = !me;
  return `
    <div class="card invite">
      <div class="invite-l">
        <div class="lbl">房间码</div>
        <div class="bigcode">${esc(v.code)}</div>
        <p class="hint">让朋友打开本网页输入房间码，或扫右侧二维码。</p>
        <button class="btn ghost small" data-act="copy-link">复制邀请链接</button>
      </div>
      <div class="qr" id="qr-lobby"></div>
    </div>
    ${spectator ? `<div class="banner warn">${n >= MAX_PLAYERS ? '人数已满，你正在旁观' : '你还没有加入本局'}</div>` : ''}
    <div class="card">
      <h2>玩家 <small>${n}/${MAX_PLAYERS}</small></h2>
      <p class="hint">${host ? '请把玩家按大家<b>实际围坐的顺时针顺序</b>排好，队长会按这个顺序轮换。' : '座位顺序 = 大家围坐的顺时针顺序（由房主调整）。'}</p>
      <ol class="plist lobby">${rows || '<li class="empty">还没有玩家</li>'}</ol>
      ${host ? `<label class="check"><input type="checkbox" data-hostplay ${hostPlaying ? 'checked' : ''}> 我（房主）也参与游戏</label>` : ''}
    </div>
    <div class="card">
      <h2>角色配置</h2>
      <p class="fixed">必有：🔮 梅林、🗡️ 刺客${host ? '' : '　<small>（由房主设置）</small>'}</p>
      <div class="toggles">${opts}</div>
      ${comp}
    </div>`;
}

// ---------- 身份卡 ----------
function knowledgeHTML(v) {
  const g = v.game;
  const me = g.me;
  const r = me.role;
  const comp = g.composition;
  const lines = [];
  if (r === 'merlin') {
    lines.push(`你看到的坏人：${names(v, me.sees) || '（无）'}`);
    if (comp.includes('mordred')) lines.push('莫德雷德也是坏人，但你看不到他。');
  } else if (r === 'percival') {
    if (comp.includes('morgana')) lines.push(`梅林和莫甘娜是：${names(v, me.sees)}<br><small>其中一人是真梅林，另一人是伪装的莫甘娜。</small>`);
    else lines.push(`梅林是：${names(v, me.sees)}`);
  } else if (r === 'oberon') {
    lines.push('你不认识其他坏人，他们也不认识你。但梅林知道你是坏人。');
  } else if (ROLES[r].team === 'evil') {
    lines.push(`你的坏人同伴：${names(v, me.sees) || '（无）'}`);
    if (me.hasOberon) lines.push('本局还有一位<b>奥伯伦</b>，你们互不认识。');
  } else {
    lines.push('你没有额外的信息，靠推理找出坏人吧。');
  }
  me.ladyChecks.forEach((c) => {
    lines.push(`🌊 湖中仙女查验：<b>${esc(nameOf(v, c.target))}</b> 是 <b class="${c.result}">${c.result === 'good' ? '好人' : '坏人'}</b>`);
  });
  return `<div class="rc-know">${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
}

function roleCardHTML(v) {
  const g = v.game;
  if (!g.me) return `<div class="card center">你在旁观本局，没有身份。</div>`;
  if (!S.roleShown) {
    return `<button class="rolecard back" data-act="toggle-role">
      <div class="rc-icon">🏰</div>
      <div class="rc-title">点击查看身份</div>
      <div class="rc-sub">请遮挡屏幕，别让旁边的人看到</div>
    </button>`;
  }
  const R = ROLES[g.me.role];
  return `<div class="rolecard front ${R.team}" data-act="toggle-role">
    <div class="rc-icon">${R.icon}</div>
    <div class="rc-title">${R.name}</div>
    <div class="rc-team">${TEAM_NAME[R.team]}</div>
    <p class="rc-brief">${R.brief}</p>
    ${knowledgeHTML(v)}
    <div class="rc-sub">点击卡片隐藏</div>
  </div>`;
}

// ---------- 夜晚 ----------
function renderReveal(v) {
  const g = v.game;
  const chips = g.seats
    .map((id) => `<span class="chip ${g.ready.includes(id) ? 'yes' : ''}">${g.ready.includes(id) ? '✓ ' : ''}${esc(nameOf(v, id))}</span>`)
    .join('');
  return `
    <div class="phase-title"><h2>🌙 夜晚：确认身份</h2><p>${g.me ? '点击卡片查看你的身份和你应该知道的信息。' : '大家正在各自的手机上查看身份。'}</p></div>
    ${roleCardHTML(v)}
    <div class="card">
      <h2>已确认 <small>${g.ready.length}/${g.n}</small></h2>
      <div class="chips">${chips}</div>
      <div class="hint">本局角色：${compositionText(g.composition)}</div>
    </div>`;
}

// ---------- 游戏中 ----------
function questTrack(g) {
  const items = g.quests
    .map((q, i) => {
      const cur = i === g.quest && !q.result && g.phase !== 'end';
      const inner = q.result === 'success' ? '✓' : q.result === 'fail' ? '✗' : q.size;
      return `<div class="quest ${q.result || ''} ${cur ? 'current' : ''}">
        <div class="qc">${inner}</div>
        <div class="ql">${q.result ? (q.result === 'fail' ? `${q.fails}败` : `${q.size}人`) : `任务${i + 1}`}</div>
        ${q.need === 2 ? '<div class="q2">需2败</div>' : ''}
      </div>`;
    })
    .join('');
  const dots = [0, 1, 2, 3, 4].map((i) => `<span class="dot ${i < g.attempt ? 'on' : ''} ${i === 4 ? 'last' : ''}"></span>`).join('');
  const showAttempt = ['team', 'vote'].includes(g.phase);
  if (g.phase === 'end') return `<div class="card board"><div class="quests">${items}</div></div>`;
  return `<div class="card board">
    <div class="quests">${items}</div>
    <div class="track">
      <span>否决次数</span><span class="dots">${dots}</span>
      ${showAttempt ? `<span class="attempt">第 ${g.attempt + 1}/5 次组队</span>` : ''}
    </div>
  </div>`;
}

function phaseTitle(v) {
  const g = v.game;
  const me = g.me ? g.me.id : null;
  const size = g.quests[g.quest] ? g.quests[g.quest].size : 0;
  const leaderName = esc(nameOf(v, g.leader));
  switch (g.phase) {
    case 'team':
      return g.leader === me
        ? `<h2>👑 你是队长</h2><p>请为<b>第 ${g.quest + 1} 个任务</b>选择 <b>${size}</b> 名队员（可以选自己）。先和大家讨论吧。</p>`
        : `<h2>👑 队长：${leaderName}</h2><p>正在为<b>第 ${g.quest + 1} 个任务</b>挑选 <b>${size}</b> 名队员，大家可以自由讨论。</p>`;
    case 'vote':
      return `<h2>🗳️ 投票</h2><p>队长 <b>${leaderName}</b> 提议由 ${names(v, g.team)} 执行第 ${g.quest + 1} 个任务。是否同意？</p>
        <p class="hint">已投票 ${g.voted.length}/${g.n}。全员投完后同时公布。${g.attempt === 4 ? '<b class="evil">这是本轮第 5 次组队，再被否决坏人直接获胜！</b>' : ''}</p>`;
    case 'quest':
      return `<h2>⚔️ 执行任务</h2><p>${names(v, g.team)} 正在执行第 ${g.quest + 1} 个任务。</p>
        <p class="hint">已提交 ${g.questDone.length}/${g.team.length}${g.quests[g.quest].need === 2 ? '，本任务需要 2 张失败才会失败' : ''}</p>`;
    case 'lady':
      return `<h2>🌊 湖中仙女</h2><p><b>${esc(nameOf(v, g.lady.holder))}</b> 将秘密查看一名玩家的阵营。</p>`;
    case 'assassin': {
      const evilMe = g.me && ROLES[g.me.role].team === 'evil';
      return `<h2>🗡️ 刺杀梅林</h2><p>正义方完成了 3 个任务！但坏人还有最后的机会：刺客要找出梅林。</p>
        <p class="hint">${evilMe ? '坏人现在可以公开讨论谁是梅林。' : '坏人正在讨论，好人请保持冷静。'}</p>`;
    }
    case 'end': {
      const good = g.winner === 'good';
      let extra = '';
      if (g.assassination) {
        extra = `<p>刺客 <b>${esc(nameOf(v, g.assassination.assassin))}</b> 刺杀了 <b>${esc(nameOf(v, g.assassination.target))}</b>——${g.assassination.hit ? '正是梅林！' : '不是梅林。'}</p>`;
      }
      return `<div class="winner ${g.winner}"><div class="w-icon">${good ? '🏆' : '💀'}</div><h2>${good ? '正义方胜利' : '邪恶方胜利'}</h2><p>${esc(REASON_TEXT[g.reason] || '')}</p>${extra}</div>`;
    }
    default:
      return '';
  }
}

function pickMode(v) {
  const g = v.game;
  const me = g.me ? g.me.id : null;
  if (!me) return null;
  if (g.phase === 'team' && g.leader === me) return 'team';
  if (g.phase === 'lady' && g.lady.holder === me) return 'lady';
  if (g.phase === 'assassin' && g.me.role === 'assassin') return 'assassin';
  return null;
}

function canTarget(v, mode, id) {
  const g = v.game;
  const me = g.me.id;
  if (mode === 'team') return true;
  if (mode === 'lady') return id !== me && !g.lady.used.includes(id);
  if (mode === 'assassin') return id !== me;
  return false;
}

function playerList(v) {
  const g = v.game;
  const mode = pickMode(v);
  const pm = playerMap(v);
  const me = g.me ? g.me.id : null;
  const rows = g.seats
    .map((id, i) => {
      const p = pm[id] || { name: '?', online: true };
      const tags = [];
      if (g.leader === id && g.phase !== 'end') tags.push('<span class="badge crown" title="队长">👑</span>');
      if (g.lady && g.lady.holder === id && g.phase !== 'end') tags.push('<span class="badge" title="湖中仙女">🌊</span>');
      if (['vote', 'quest'].includes(g.phase) && g.team.includes(id)) tags.push('<span class="badge" title="队员">⚔️</span>');
      let status = '';
      if (g.phase === 'vote') status = g.voted.includes(id) ? '<span class="st yes">已投票</span>' : '<span class="st">思考中</span>';
      if (g.phase === 'quest' && g.team.includes(id)) status = g.questDone.includes(id) ? '<span class="st yes">已提交</span>' : '<span class="st">执行中</span>';
      if (g.phase === 'end' && g.roles) {
        const R = ROLES[g.roles[id]];
        status = `<span class="st role ${R.team}">${R.icon} ${R.name}</span>`;
      }
      if (g.phase === 'lady' && g.lady.used.includes(id) && g.lady.holder !== id) status = '<span class="st">已持有过</span>';
      let cls = '';
      let attr = '';
      if (mode) {
        const ok = canTarget(v, mode, id);
        const selected = mode === 'team' ? S.sel.includes(id) : S.target === id;
        cls = ok ? 'pickable' : 'disabled';
        if (selected) cls += ' selected';
        if (ok) attr = `data-pick="${id}"`;
      }
      if (g.phase === 'end' && g.roles) cls += ' ' + ROLES[g.roles[id]].team;
      return `<li class="${cls} ${p.online ? '' : 'off'}" ${attr}>
        <span class="seat">${i + 1}</span>
        <span class="pname">${esc(p.name)}</span>
        ${id === me ? '<span class="tag me">你</span>' : ''}
        ${p.online ? '' : '<span class="tag off">离线</span>'}
        ${tags.join('')}
        <span class="grow"></span>
        ${status}
        ${mode ? '<span class="check-dot"></span>' : ''}
      </li>`;
    })
    .join('');
  let hint = '';
  if (mode === 'team') hint = `<p class="hint">点击玩家选择/取消，已选 ${S.sel.length}/${g.quests[g.quest].size}</p>`;
  if (mode === 'lady') hint = '<p class="hint">选择一名你要查验的玩家（曾持有湖中仙女的人不能被查验）</p>';
  if (mode === 'assassin') hint = '<p class="hint">选择你认为是梅林的玩家</p>';
  return `<div class="card"><h2>玩家 <small>顺时针座位</small></h2>${hint}<ol class="plist game">${rows}</ol></div>`;
}

function lastVoteCard(v) {
  const g = v.game;
  if (!g.proposals.length || !['team', 'vote'].includes(g.phase)) return '';
  const p = g.proposals[g.proposals.length - 1];
  const chips = g.seats.map((id) => `<span class="chip ${p.votes[id] ? 'yes' : 'no'}">${p.votes[id] ? '✓' : '✗'} ${esc(nameOf(v, id))}</span>`).join('');
  return `<details class="card small"><summary>上一次投票：任务${p.quest + 1} 队长 ${esc(nameOf(v, p.leader))} → ${p.team.map((id) => esc(nameOf(v, id))).join('、')}（${p.approved ? '通过' : '否决'}）</summary><div class="chips">${chips}</div></details>`;
}

function renderGame(v) {
  const g = v.game;
  return `
    ${g.phase === 'end' ? '' : questTrack(g)}
    <div class="phase-title">${phaseTitle(v)}</div>
    ${g.phase === 'end' ? questTrack(g) : ''}
    ${playerList(v)}
    ${lastVoteCard(v)}`;
}

// ---------- 底部操作栏 ----------
function renderActions() {
  const bar = $('#action-bar');
  const v = S.view;
  if (!v) {
    bar.innerHTML = '';
    return;
  }
  const g = v.game;
  const busy = pending();
  const dis = busy ? 'disabled' : '';
  const sending = busy ? '<div class="ab-info">发送中…</div>' : '';
  let html = '';
  if (!g) {
    const n = v.players.length;
    if (v.isHost) {
      const err = validateSetup(n, v.settings);
      html = `${err ? `<div class="ab-info error">${esc(err)}</div>` : ''}<button class="btn gold block" data-cmd="start" ${err ? 'disabled' : ''}>开始游戏（${n} 人）</button>`;
    } else if (!v.you.pid) {
      html = n < MAX_PLAYERS ? `${sending}<button class="btn primary block" data-act="join-game" ${dis}>加入游戏</button>` : '<div class="ab-wait">人数已满，你正在旁观</div>';
    } else {
      html = `<div class="ab-wait">等待房主开始游戏…</div>`;
    }
  } else {
    const me = g.me;
    const myId = me ? me.id : null;
    switch (g.phase) {
      case 'reveal': {
        const ready = myId && g.ready.includes(myId);
        if (myId && !ready) html = `${sending}<button class="btn gold block" data-act="ready" ${dis}>我记住了</button>`;
        else html = `<div class="ab-wait">等待其他人确认身份（${g.ready.length}/${g.n}）</div>`;
        if (v.isHost) html += `<button class="btn ghost small block" data-cmd="skipReveal">不等了，直接开始</button>`;
        break;
      }
      case 'team': {
        if (g.leader === myId) {
          const size = g.quests[g.quest].size;
          html = `${sending}<button class="btn gold block" data-act="propose" ${S.sel.length !== size || busy ? 'disabled' : ''}>提交队伍（${S.sel.length}/${size}）</button>`;
        } else html = `<div class="ab-wait">等待队长 <b>${esc(nameOf(v, g.leader))}</b> 选择队员…</div>`;
        break;
      }
      case 'vote': {
        if (!me) {
          html = `<div class="ab-wait">投票中（${g.voted.length}/${g.n}）</div>`;
          break;
        }
        const mv = me.vote;
        html = `<div class="ab-info">${mv === null ? '请投票' : `你投了<b>${mv ? '赞成' : '反对'}</b>，全员投完前可以修改`} · 已投 ${g.voted.length}/${g.n}</div>
          <div class="row2">
            <button class="btn vote yes ${mv === true ? 'chosen' : ''}" data-act="vote" data-v="1" ${dis}>✓ 赞成</button>
            <button class="btn vote no ${mv === false ? 'chosen' : ''}" data-act="vote" data-v="0" ${dis}>✗ 反对</button>
          </div>`;
        break;
      }
      case 'quest': {
        if (myId && g.team.includes(myId) && me.questVote === null) {
          html = `<div class="ab-info">秘密选择任务结果（好人只能选成功）</div>
            <div class="row2">
              <button class="btn mission ok" data-act="quest" data-v="1" ${dis}>成功</button>
              <button class="btn mission fail" data-act="quest" data-v="0" ${dis}>失败</button>
            </div>`;
        } else if (myId && g.team.includes(myId)) {
          html = `<div class="ab-wait">你已提交，等待其他队员（${g.questDone.length}/${g.team.length}）</div>`;
        } else {
          html = `<div class="ab-wait">等待队员执行任务（${g.questDone.length}/${g.team.length}）</div>`;
        }
        break;
      }
      case 'lady': {
        if (g.lady.holder === myId) {
          html = `${sending}<button class="btn gold block" data-act="lady" ${!S.target || busy ? 'disabled' : ''}>${S.target ? `查验 ${esc(nameOf(v, S.target))}` : '请选择要查验的玩家'}</button>`;
        } else html = `<div class="ab-wait">等待 <b>${esc(nameOf(v, g.lady.holder))}</b> 使用湖中仙女…</div>`;
        break;
      }
      case 'assassin': {
        if (me && me.role === 'assassin') {
          html = `${sending}<button class="btn danger block" data-act="assassinate" ${!S.target || busy ? 'disabled' : ''}>${S.target ? `刺杀 ${esc(nameOf(v, S.target))}` : '请选择你认为是梅林的人'}</button>`;
        } else html = `<div class="ab-wait">刺客正在寻找梅林…</div>`;
        break;
      }
      case 'end': {
        if (v.isHost) {
          html = `<div class="row2"><button class="btn gold" data-cmd="start">再来一局</button><button class="btn ghost" data-cmd="toLobby">返回大厅</button></div>`;
        } else html = `<div class="ab-wait">等待房主开始下一局（房间码不变）</div>`;
        break;
      }
    }
  }
  bar.innerHTML = html;
}

// ---------------- 结果动画 ----------------
function processEvents() {
  const v = S.view;
  if (!v || !v.game) return;
  const key = `seen.${v.roomId}.${v.gameNo}`;
  const log = v.game.log;
  const maxId = log.length ? log[log.length - 1].id : 0;
  if (S.seen[key] === undefined) {
    const stored = store.get(key);
    // 第一次看到这一局：如果是刚开局就从头播放，否则（刷新页面）不重播
    S.seen[key] = stored !== null ? stored : v.game.phase === 'reveal' ? 0 : maxId;
  }
  const fresh = log.filter((e) => e.id > S.seen[key]);
  if (!fresh.length) return;
  S.seen[key] = maxId;
  store.set(key, maxId);
  fresh.forEach((e) => {
    const html = overlayHTML(v, e);
    if (html) S.overlayQ.push(html);
  });
  showNextOverlay();
}

function overlayHTML(v, e) {
  const g = v.game;
  if (e.type === 'vote') {
    const p = g.proposals[e.p];
    const yes = g.seats.filter((id) => p.votes[id]).length;
    const chips = g.seats.map((id) => `<span class="chip ${p.votes[id] ? 'yes' : 'no'}">${p.votes[id] ? '✓' : '✗'} ${esc(nameOf(v, id))}</span>`).join('');
    let foot = '';
    if (!p.approved && p.attempt === 3) foot = '<p class="evil"><b>注意：下一次组队是本轮最后机会（第 5 次），再否决坏人直接获胜！</b></p>';
    return `<div class="ov-kicker">任务 ${p.quest + 1} · 第 ${p.attempt + 1} 次组队</div>
      <h2 class="${p.approved ? 'ok' : 'bad'}">${p.approved ? '✓ 组队通过' : '✗ 组队被否决'}</h2>
      <p class="ov-score">${yes} 赞成 : ${g.n - yes} 反对</p>
      <p>队长 <b>${esc(nameOf(v, p.leader))}</b> → ${names(v, p.team)}</p>
      <div class="chips center">${chips}</div>${foot}`;
  }
  if (e.type === 'quest') {
    const q = g.quests[e.q];
    const n = q.team.length;
    const cards = [];
    for (let i = 0; i < n; i++) cards.push(i < q.fails ? 'fail' : 'ok');
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    const cardHTML = cards
      .map((c, i) => `<div class="mcard ${c}" style="animation-delay:${0.35 + i * 0.45}s"><div class="mc-in"><div class="mc-back">?</div><div class="mc-front">${c === 'ok' ? '成功' : '失败'}</div></div></div>`)
      .join('');
    const delay = 0.35 + n * 0.45 + 0.3;
    return `<div class="ov-kicker">第 ${e.q + 1} 个任务 · ${names(v, q.team)}</div>
      <div class="mcards">${cardHTML}</div>
      <div class="ov-result" style="animation-delay:${delay}s">
        <h2 class="${q.result === 'success' ? 'ok' : 'bad'}">${q.result === 'success' ? '任务成功' : '任务失败'}</h2>
        <p>${q.fails} 张失败${q.need === 2 ? '（本任务需 2 张失败才失败）' : ''}</p>
      </div>`;
  }
  if (e.type === 'lady') {
    const c = g.lady.checks[e.i];
    const mine = g.me && g.me.ladyChecks.find((x) => x.quest === c.quest && x.target === c.target && x.holder === c.holder);
    if (mine) {
      return `<div class="ov-kicker">🌊 湖中仙女 · 只有你能看到</div>
        <h2 class="${mine.result === 'good' ? 'good' : 'evil'}">${esc(nameOf(v, c.target))} 是${mine.result === 'good' ? '好人' : '坏人'}</h2>
        <p class="hint">你可以如实公布，也可以说谎。湖中仙女已交给 ${esc(nameOf(v, c.target))}。</p>`;
    }
    return `<div class="ov-kicker">🌊 湖中仙女</div>
      <h2>${esc(nameOf(v, c.holder))} 查验了 ${esc(nameOf(v, c.target))}</h2>
      <p class="hint">湖中仙女交给 ${esc(nameOf(v, c.target))}。</p>`;
  }
  if (e.type === 'end') {
    const good = g.winner === 'good';
    let extra = '';
    if (g.assassination) {
      extra = `<p>刺客 <b>${esc(nameOf(v, g.assassination.assassin))}</b> 刺杀了 <b>${esc(nameOf(v, g.assassination.target))}</b>：${g.assassination.hit ? '正是梅林！' : '不是梅林。'}</p>`;
    }
    let mine = '';
    if (g.me) {
      const win = ROLES[g.me.role].team === g.winner;
      mine = `<p class="ov-score">${win ? '🎉 你赢了！' : '😢 你输了'}</p>`;
    }
    return `<div class="ov-kicker">游戏结束</div>
      <div class="w-icon">${good ? '🏆' : '💀'}</div>
      <h2 class="${good ? 'good' : 'evil'}">${good ? '正义方胜利' : '邪恶方胜利'}</h2>
      <p>${esc(REASON_TEXT[g.reason] || '')}</p>${extra}${mine}`;
  }
  return '';
}

function showNextOverlay() {
  if (S.overlayOpen || !S.overlayQ.length) return;
  const html = S.overlayQ.shift();
  S.overlayOpen = true;
  const el = $('#overlay');
  el.innerHTML = `<div class="ov-card">${html}<button class="btn block primary" data-ov-close>知道了</button></div>`;
  el.classList.remove('hidden');
}

function hideOverlay(all = false) {
  S.overlayOpen = false;
  if (all) S.overlayQ = [];
  $('#overlay').classList.add('hidden');
  $('#overlay').innerHTML = '';
  if (!all) showNextOverlay();
}

// ---------------- 弹窗 ----------------
function historyHTML(v) {
  const g = v.game;
  if (!g) return '<p class="hint">游戏开始后，这里会记录每一轮的组队、投票和任务结果。</p>';
  let html = '';
  for (let i = 0; i < 5; i++) {
    const q = g.quests[i];
    const props = g.proposals.filter((p) => p.quest === i);
    if (!props.length && !q.result) continue;
    const res = q.result ? `<span class="res ${q.result}">${q.result === 'success' ? '✓ 成功' : '✗ 失败'}（${q.fails} 张失败）</span>` : '<span class="res">进行中</span>';
    html += `<div class="hist-q"><h4>任务 ${i + 1} <small>${q.size} 人${q.need === 2 ? '，需 2 败' : ''}</small> ${res}</h4>`;
    props.forEach((p) => {
      const yes = g.seats.filter((id) => p.votes[id]).length;
      const chips = g.seats
        .map((id) => `<span class="chip ${p.votes[id] ? 'yes' : 'no'} ${p.team.includes(id) ? 'onteam' : ''}">${p.team.includes(id) ? '⚔️' : ''}${esc(nameOf(v, id))}</span>`)
        .join('');
      html += `<div class="hist-p ${p.approved ? 'ok' : 'bad'}">
        <div class="hp-head">#${p.attempt + 1} 队长 <b>${esc(nameOf(v, p.leader))}</b> · ${p.approved ? '通过' : '否决'} ${yes}:${g.n - yes}</div>
        <div class="chips">${chips}</div></div>`;
    });
    if (g.lady) {
      g.lady.checks
        .filter((c) => c.quest === i)
        .forEach((c) => {
          const mine = g.me && g.me.ladyChecks.find((x) => x.quest === c.quest && x.target === c.target);
          html += `<div class="hist-lady">🌊 ${esc(nameOf(v, c.holder))} 查验了 ${esc(nameOf(v, c.target))}${mine ? `（你看到：<b class="${mine.result}">${mine.result === 'good' ? '好人' : '坏人'}</b>）` : ''}</div>`;
        });
    }
    html += '</div>';
  }
  if (!html) html = '<p class="hint">还没有组队记录。</p>';
  return `<p class="hint">绿色 = 赞成，红色 = 反对，⚔️ = 队员</p>${html}`;
}

function menuHTML(v) {
  const host = S.mode === 'host';
  const g = v && v.game;
  const role = host ? '房主' : v && v.you.pid ? '玩家' : '旁观者';
  let html = `<div class="menu-info">
    <div>房间码：<b>${esc(S.code)}</b></div>
    <div>你的名字：<b>${esc(v ? v.you.name : '')}</b>（${role}）</div>
    <div>服务器：${esc(params.get('broker') || BROKERS[lineIndex()].name)}</div>
  </div>
  <div class="menu">
    <button class="btn ghost block" data-open="share">📲 邀请朋友（二维码）</button>
    <button class="btn ghost block" data-open="howto">❓ 使用说明</button>`;
  if (host) {
    html += `<button class="btn ghost block" data-open="manage">👥 管理玩家 / 换设备</button>`;
    if (g && g.phase !== 'end') html += `<button class="btn ghost block" data-act="abort">⏹ 结束本局，返回大厅</button>`;
    html += `<button class="btn ghost block" data-act="leave">🏠 暂时离开（房间保留，可回来继续）</button>
      <button class="btn danger block" data-act="close-room">🚪 关闭房间</button>`;
  } else {
    html += `<button class="btn danger block" data-act="leave">🚪 退出房间</button>`;
  }
  return html + '</div>';
}

function manageHTML(v) {
  if (!v) return '';
  const rows = v.players
    .map((p, i) => `<li class="${p.online ? '' : 'off'}"><span class="seat">${i + 1}</span><span class="pname">${esc(p.name)}</span>${p.online ? '<span class="st yes">在线</span>' : '<span class="tag off">离线</span>'}</li>`)
    .join('');
  const devs = (v.devices || [])
    .map(
      (d) => `<div class="dev-row"><div>📱 <b>${esc(d.name)}</b> <small>（未入座的新设备）</small></div>
      ${
        v.game
          ? `<div class="row"><select data-rebind-dev="${esc(d.dev)}">${v.players
              .map((p) => `<option value="${p.id}" ${p.name === d.name ? 'selected' : ''}>${esc(p.name)}${p.online ? '' : '（离线）'}</option>`)
              .join('')}</select>
          <button class="btn small primary" data-act="rebind" data-dev="${esc(d.dev)}">把座位交给它</button></div>`
          : '<div class="hint">游戏开始前，对方可以自己点「加入游戏」。</div>'
      }</div>`
    )
    .join('');
  return `<p class="hint">有人手机没电或换了手机：让他用新设备打开链接加入房间，新设备会出现在下面，然后把他原来的座位交给新设备即可（身份不变）。</p>
    <ol class="plist">${rows}</ol>
    <h4>新设备</h4>${devs || '<p class="hint">暂无</p>'}`;
}

function shareHTML() {
  const link = inviteLink(S.code);
  return `<div class="share">
    <div class="bigcode">${esc(S.code)}</div>
    <div class="qr big">${qrSvg(link)}</div>
    <p class="hint">扫码或打开链接加入：</p>
    <div class="linkbox">${esc(link)}</div>
    <button class="btn primary block" data-act="copy-link">复制链接</button>
  </div>`;
}

function openModal(name, refresh = false) {
  const v = S.view;
  let title = '';
  let body = '';
  switch (name) {
    case 'rules':
      title = '游戏规则';
      body = $('#rules-tpl').innerHTML;
      break;
    case 'howto':
      title = '使用说明';
      body = $('#howto-tpl').innerHTML;
      break;
    case 'role':
      title = '我的身份';
      body = v && v.game ? roleCardHTML(v) : '<p class="hint">游戏还没开始</p>';
      break;
    case 'history':
      title = '游戏记录';
      body = v ? historyHTML(v) : '';
      break;
    case 'menu':
      title = '更多';
      body = menuHTML(v);
      break;
    case 'manage':
      title = '管理玩家';
      body = manageHTML(v);
      break;
    case 'share':
      title = '邀请朋友';
      body = shareHTML();
      break;
    default:
      return;
  }
  if (refresh && (name === 'share' || name === 'rules' || name === 'howto')) return; // 静态内容不用刷新
  const bodyEl = $('#modal-body');
  // 刷新时保留下拉框选择
  const keep = {};
  if (refresh) bodyEl.querySelectorAll('select[data-rebind-dev]').forEach((s) => (keep[s.dataset.rebindDev] = s.value));
  const scroll = bodyEl.scrollTop;
  if (!refresh && name === 'role') S.roleShown = false;
  if (name === 'role') body = v && v.game ? roleCardHTML(v) : body;
  $('#modal-title').textContent = title;
  bodyEl.innerHTML = body;
  bodyEl.querySelectorAll('select[data-rebind-dev]').forEach((s) => {
    if (keep[s.dataset.rebindDev]) s.value = keep[s.dataset.rebindDev];
  });
  if (refresh) bodyEl.scrollTop = scroll;
  else bodyEl.scrollTop = 0;
  S.modal = name;
  $('#modal').classList.remove('hidden');
}

function closeModal() {
  if (S.modal === 'role') S.roleShown = false;
  S.modal = null;
  $('#modal').classList.add('hidden');
  if (S.session) render();
}

// ---------------- 事件 ----------------
document.addEventListener('click', async (e) => {
  const ovClose = e.target.closest('[data-ov-close]');
  if (ovClose) return hideOverlay();

  const t = e.target.closest('[data-open],[data-close],[data-act],[data-cmd],[data-pick]');
  if (!t) {
    if (e.target.id === 'modal') closeModal();
    return;
  }
  if (t.dataset.close !== undefined) return closeModal();
  if (t.dataset.open) return openModal(t.dataset.open);
  if (t.dataset.cmd) {
    const c = { type: t.dataset.cmd };
    if (t.dataset.id) c.id = t.dataset.id;
    if (t.dataset.dir) c.dir = Number(t.dataset.dir);
    if (c.type === 'kick' && !confirm('确定移除这名玩家？')) return;
    if (c.type === 'start') S.roleShown = false;
    return hostCmd(c);
  }
  if (t.dataset.pick) {
    const v = S.view;
    const mode = pickMode(v);
    const id = t.dataset.pick;
    if (mode === 'team') {
      const size = v.game.quests[v.game.quest].size;
      if (S.sel.includes(id)) S.sel = S.sel.filter((x) => x !== id);
      else if (S.sel.length < size) S.sel = [...S.sel, id];
      else return toast(`本轮任务只需要 ${size} 人，请先取消一人`);
    } else if (mode) {
      S.target = S.target === id ? null : id;
    }
    return render();
  }
  const a = t.dataset.act;
  switch (a) {
    case 'resume-host':
      return resumeHost();
    case 'forget-host':
      store.del('host');
      return renderResume();
    case 'resume-join': {
      const last = store.get('lastRoom');
      const name = getName() || store.get('name', '');
      if (last) joinRoom(last.code, name);
      return;
    }
    case 'forget-join':
      store.del('lastRoom');
      return renderResume();
    case 'toggle-role':
      S.roleShown = !S.roleShown;
      if (S.modal === 'role') openModal('role', true);
      else renderMain();
      return;
    case 'copy-link':
      return copy(inviteLink(S.code));
    case 'ready':
      return act({ type: 'ready' });
    case 'propose':
      return act({ type: 'propose', team: S.sel });
    case 'vote':
      return act({ type: 'vote', approve: t.dataset.v === '1' });
    case 'quest':
      if (t.dataset.v === '0' && S.view.game.me && ROLES[S.view.game.me.role].team === 'good') return toast('正义方只能选择「成功」');
      return act({ type: 'quest', success: t.dataset.v === '1' });
    case 'lady':
      if (S.target) act({ type: 'lady', target: S.target });
      return;
    case 'assassinate':
      if (S.target && confirm(`确定刺杀 ${nameOf(S.view, S.target)}？`)) act({ type: 'assassinate', target: S.target });
      return;
    case 'join-game':
      return act({ type: 'join', name: store.get('name', '') });
    case 'rename': {
      const nn = prompt('修改名字', S.view.you.name);
      if (nn && nn.trim()) {
        store.set('name', nn.trim());
        if (S.mode === 'device') S.session.name = nn.trim();
        act({ type: 'join', name: nn.trim() });
      }
      return;
    }
    case 'abort':
      if (confirm('确定结束本局并返回大厅？当前对局不会保留。')) {
        closeModal();
        hostCmd({ type: 'toLobby' });
      }
      return;
    case 'leave':
      return leaveRoom();
    case 'close-room':
      if (confirm('确定关闭房间？所有人都会退出。')) leaveRoom({ close: true });
      return;
    case 'rebind': {
      const dev = t.dataset.dev;
      const sel = document.querySelector(`select[data-rebind-dev="${CSS.escape(dev)}"]`);
      if (sel && confirm(`把 ${nameOf(S.view, sel.value)} 的座位交给这台新设备？原设备将失去该座位。`)) {
        hostCmd({ type: 'rebind', id: sel.value, dev });
        toast('已交接');
      }
      return;
    }
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.setting) hostCmd({ type: 'setting', key: t.dataset.setting, value: t.checked });
  else if (t.dataset.hostplay !== undefined) hostCmd({ type: 'hostPlay', value: t.checked });
  else if (t.id === 'broker-select') {
    store.set('line', Number(t.value));
    params.delete('s');
    toast('已切换到 ' + BROKERS[Number(t.value)].name);
  }
});

$('#create-btn').addEventListener('click', createRoom);
$('#join-btn').addEventListener('click', () => joinRoom($('#code-input').value, getName()));
$('#code-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinRoom($('#code-input').value, getName());
});
$('#code-input').addEventListener('input', (e) => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.modal) closeModal();
});

// 屏幕常亮
let wakeLock = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && S.session) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.session) {
    keepAwake();
    S.session.poke();
  }
});

// ---------------- 启动 ----------------
async function init() {
  const sel = $('#broker-select');
  sel.innerHTML = BROKERS.map((b, i) => `<option value="${i}">${b.name}</option>`).join('');
  sel.value = String(lineIndex());
  $('#name-input').value = store.get('name', '');
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    toast('当前浏览器不支持加密功能，请用 https 打开或换用新版浏览器');
    return;
  }
  try {
    S.ident = await getIdentity();
  } catch (e) {
    toast('初始化失败：' + e.message);
    return;
  }
  renderResume();
  const room = params.get('room');
  if (room && /^\d{4}$/.test(room)) {
    const host = store.get('host');
    const last = store.get('lastRoom');
    const name = store.get('name', '');
    if (host && host.room.code === room && Date.now() - host.savedAt < FRESH_MS) return resumeHost();
    $('#code-input').value = room;
    if (name && last && last.code === room) return joinRoom(room, name);
    if (name) toast(`确认名字后点「加入」进入房间 ${room}`);
    else {
      toast(`输入名字后点「加入」进入房间 ${room}`);
      $('#name-input').focus();
    }
  }
}

init();
