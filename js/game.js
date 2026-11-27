// 阿瓦隆标准规则 —— 纯逻辑，不依赖 DOM / 网络，方便测试。

export const ROLES = {
  merlin:   { name: '梅林',         team: 'good', icon: '🔮', brief: '知道所有坏人（莫德雷德除外）。小心别被刺客认出来！' },
  percival: { name: '派西维尔',     team: 'good', icon: '🛡️', brief: '知道谁是梅林；但莫甘娜也会伪装成梅林出现在你眼中。' },
  servant:  { name: '亚瑟的忠臣',   team: 'good', icon: '⚔️', brief: '没有特殊信息，靠观察和推理找出坏人。' },
  assassin: { name: '刺客',         team: 'evil', icon: '🗡️', brief: '好人完成3个任务后，你可以刺杀梅林，刺中则坏人反败为胜。' },
  morgana:  { name: '莫甘娜',       team: 'evil', icon: '🌙', brief: '你在派西维尔眼中会伪装成梅林。' },
  mordred:  { name: '莫德雷德',     team: 'evil', icon: '😈', brief: '梅林看不到你。' },
  oberon:   { name: '奥伯伦',       team: 'evil', icon: '👁️', brief: '你不认识其他坏人，他们也不认识你；但梅林能看到你。' },
  minion:   { name: '莫德雷德的爪牙', team: 'evil', icon: '🦹', brief: '普通坏人，和同伴一起让任务失败。' },
};

export const TEAM_NAME = { good: '正义方（好人）', evil: '邪恶方（坏人）' };

// 人数 → 好人/坏人数量、5个任务的人数
export const SETUP = {
  5:  { good: 3, evil: 2, quests: [2, 3, 2, 3, 3] },
  6:  { good: 4, evil: 2, quests: [2, 3, 4, 3, 4] },
  7:  { good: 4, evil: 3, quests: [2, 3, 3, 4, 4] },
  8:  { good: 5, evil: 3, quests: [3, 4, 4, 5, 5] },
  9:  { good: 6, evil: 3, quests: [3, 4, 4, 5, 5] },
  10: { good: 6, evil: 4, quests: [3, 4, 4, 5, 5] },
};

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;

// 第4个任务（下标3）在7人及以上时需要2张失败票才算失败
export function failsNeeded(n, questIndex) {
  return n >= 7 && questIndex === 3 ? 2 : 1;
}

// 通用标准配置：按人数固定特殊角色（梅林、刺客必有，其余用忠臣 / 爪牙补齐）
//  5人：梅林 派西维尔 忠臣×1 | 莫甘娜 刺客
//  6人：梅林 派西维尔 忠臣×2 | 莫甘娜 刺客
//  7人：梅林 派西维尔 忠臣×2 | 莫甘娜 奥伯伦 刺客
//  8人：梅林 派西维尔 忠臣×3 | 莫甘娜 刺客 爪牙×1
//  9人：梅林 派西维尔 忠臣×4 | 莫德雷德 莫甘娜 刺客
// 10人：梅林 派西维尔 忠臣×4 | 莫德雷德 莫甘娜 奥伯伦 刺客
export const STANDARD = {
  5: { percival: true, morgana: true, mordred: false, oberon: false },
  6: { percival: true, morgana: true, mordred: false, oberon: false },
  7: { percival: true, morgana: true, mordred: false, oberon: true },
  8: { percival: true, morgana: true, mordred: false, oberon: false },
  9: { percival: true, morgana: true, mordred: true, oberon: false },
  10: { percival: true, morgana: true, mordred: true, oberon: true },
};

export function defaultSettings() {
  return { preset: true, percival: true, morgana: true, mordred: false, oberon: false, lady: false };
}

// preset=true 时角色由人数决定；湖中仙女始终由房主单独选择
export function effectiveSettings(n, s) {
  if (s.preset && STANDARD[n]) return { ...s, ...STANDARD[n] };
  return s;
}

export function buildRoleList(n, s) {
  const cfg = SETUP[n];
  if (!cfg) return null;
  s = effectiveSettings(n, s);
  const good = ['merlin'];
  if (s.percival) good.push('percival');
  while (good.length < cfg.good) good.push('servant');
  const evil = ['assassin'];
  if (s.morgana) evil.push('morgana');
  if (s.mordred) evil.push('mordred');
  if (s.oberon) evil.push('oberon');
  while (evil.length < cfg.evil) evil.push('minion');
  return good.concat(evil);
}

// 返回错误信息；合法时返回 null
export function validateSetup(n, s) {
  if (n < MIN_PLAYERS) return `至少需要 ${MIN_PLAYERS} 名玩家（当前 ${n} 人）`;
  if (n > MAX_PLAYERS) return `最多 ${MAX_PLAYERS} 名玩家（当前 ${n} 人）`;
  const cfg = SETUP[n];
  s = effectiveSettings(n, s);
  const evilSpecial = 1 + (s.morgana ? 1 : 0) + (s.mordred ? 1 : 0) + (s.oberon ? 1 : 0);
  if (evilSpecial > cfg.evil) {
    return `${n} 人局只有 ${cfg.evil} 个坏人，但选了 ${evilSpecial} 个坏人角色（刺客${s.morgana ? '、莫甘娜' : ''}${s.mordred ? '、莫德雷德' : ''}${s.oberon ? '、奥伯伦' : ''}），请减少`;
  }
  return null;
}

function randInt(n) {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] % n;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function teamOf(role) {
  return ROLES[role].team;
}

// ids：按座位顺时针排列的玩家 id
export function newGame(ids, settings, opts = {}) {
  const n = ids.length;
  const err = validateSetup(n, settings);
  if (err) throw new Error(err);
  settings = effectiveSettings(n, settings);
  const roleList = opts.roles || shuffle(buildRoleList(n, settings));
  const roles = {};
  ids.forEach((id, i) => { roles[id] = roleList[i]; });
  const leader = opts.leader ?? randInt(n);
  const g = {
    n,
    seats: ids.slice(),
    roles,
    settings: { ...settings },
    composition: buildRoleList(n, settings),
    phase: 'reveal',
    quest: 0,
    leader,
    attempt: 0, // 本轮已被否决的组队次数
    team: [],
    votes: {},
    questVotes: {},
    ready: {},
    quests: SETUP[n].quests.map((size, i) => ({ size, need: failsNeeded(n, i), result: null, fails: 0, team: null })),
    proposals: [],
    lady: null,
    assassination: null,
    winner: null,
    reason: null,
    log: [],
    eventSeq: 0,
  };
  if (settings.lady) {
    const holder = ids[(leader - 1 + n) % n]; // 首任队长右手边（逆时针方向）的玩家
    g.lady = { holder, used: [holder], checks: [] };
  }
  return g;
}

function ev(g, e) {
  g.eventSeq += 1;
  g.log.push({ id: g.eventSeq, ...e });
}

function finish(g, winner, reason) {
  g.phase = 'end';
  g.winner = winner;
  g.reason = reason;
  ev(g, { type: 'end' });
}

function beginQuests(g) {
  g.phase = 'team';
  g.team = [];
  g.votes = {};
}

function nextQuest(g) {
  g.quest += 1;
  g.attempt = 0;
  g.leader = (g.leader + 1) % g.n;
  g.team = [];
  g.votes = {};
  g.questVotes = {};
  g.phase = 'team';
}

export function forceStart(g) {
  if (g.phase === 'reveal') beginQuests(g);
}

function resolveVote(g) {
  const yes = g.seats.filter((p) => g.votes[p]).length;
  const approved = yes * 2 > g.n;
  g.proposals.push({
    quest: g.quest,
    attempt: g.attempt,
    leader: g.seats[g.leader],
    team: g.team.slice(),
    votes: { ...g.votes },
    approved,
  });
  ev(g, { type: 'vote', p: g.proposals.length - 1 });
  if (approved) {
    g.phase = 'quest';
    g.questVotes = {};
    return;
  }
  g.attempt += 1;
  if (g.attempt >= 5) {
    finish(g, 'evil', 'reject5');
    return;
  }
  g.leader = (g.leader + 1) % g.n;
  g.team = [];
  g.votes = {};
  g.phase = 'team';
}

function resolveQuest(g) {
  const fails = g.team.filter((p) => g.questVotes[p] === false).length;
  const q = g.quests[g.quest];
  q.fails = fails;
  q.team = g.team.slice();
  q.result = fails >= q.need ? 'fail' : 'success';
  ev(g, { type: 'quest', q: g.quest });
  const ok = g.quests.filter((x) => x.result === 'success').length;
  const bad = g.quests.filter((x) => x.result === 'fail').length;
  g.questVotes = {};
  if (bad >= 3) return finish(g, 'evil', 'quests');
  if (ok >= 3) {
    g.phase = 'assassin';
    return;
  }
  if (g.lady && g.quest >= 1 && g.quest <= 3) {
    g.phase = 'lady';
    return;
  }
  nextQuest(g);
}

// 玩家操作；返回错误信息或 null
export function act(g, id, a) {
  if (!g.seats.includes(id)) return '你不是本局玩家';
  if (!a || typeof a.type !== 'string') return '无效操作';
  const role = g.roles[id];
  switch (a.type) {
    case 'ready': {
      if (g.phase !== 'reveal') return null;
      g.ready[id] = true;
      if (g.seats.every((p) => g.ready[p])) beginQuests(g);
      return null;
    }
    case 'propose': {
      if (g.phase !== 'team') return '现在不是组队阶段';
      if (g.seats[g.leader] !== id) return '只有队长可以选择队员';
      const team = Array.isArray(a.team) ? [...new Set(a.team)] : [];
      const size = g.quests[g.quest].size;
      if (team.length !== size) return `本轮任务需要 ${size} 名队员`;
      if (!team.every((p) => g.seats.includes(p))) return '队员无效';
      g.team = g.seats.filter((p) => team.includes(p)); // 按座位排序
      g.votes = {};
      g.phase = 'vote';
      return null;
    }
    case 'vote': {
      if (g.phase !== 'vote') return '现在不是投票阶段';
      g.votes[id] = !!a.approve;
      if (g.seats.every((p) => p in g.votes)) resolveVote(g);
      return null;
    }
    case 'quest': {
      if (g.phase !== 'quest') return '现在不是执行任务阶段';
      if (!g.team.includes(id)) return '你不在本次任务队伍中';
      if (id in g.questVotes) return '你已经提交过了';
      const success = !!a.success;
      if (!success && teamOf(role) === 'good') return '正义方只能选择「成功」';
      g.questVotes[id] = success;
      if (g.team.every((p) => p in g.questVotes)) resolveQuest(g);
      return null;
    }
    case 'lady': {
      if (g.phase !== 'lady' || !g.lady) return '现在不能使用湖中仙女';
      if (g.lady.holder !== id) return '你没有湖中仙女';
      const t = a.target;
      if (!g.seats.includes(t) || t === id) return '请选择一名其他玩家';
      if (g.lady.used.includes(t)) return '不能查验曾经持有过湖中仙女的玩家';
      g.lady.checks.push({ quest: g.quest, holder: id, target: t, result: teamOf(g.roles[t]) });
      g.lady.used.push(t);
      g.lady.holder = t;
      ev(g, { type: 'lady', i: g.lady.checks.length - 1 });
      nextQuest(g);
      return null;
    }
    case 'assassinate': {
      if (g.phase !== 'assassin') return '现在不是刺杀阶段';
      if (role !== 'assassin') return '只有刺客可以刺杀';
      const t = a.target;
      if (!g.seats.includes(t) || t === id) return '请选择一名其他玩家';
      const hit = g.roles[t] === 'merlin';
      g.assassination = { assassin: id, target: t, hit };
      finish(g, hit ? 'evil' : 'good', hit ? 'merlinHit' : 'merlinMiss');
      return null;
    }
    default:
      return '未知操作';
  }
}

export const REASON_TEXT = {
  reject5: '同一轮连续 5 次组队被否决，邪恶方获胜',
  quests: '3 个任务失败，邪恶方获胜',
  merlinHit: '刺客刺中了梅林，邪恶方反败为胜',
  merlinMiss: '3 个任务成功，且刺客没有刺中梅林，正义方获胜',
};

// 某个玩家在夜晚应当看到的信息（按座位顺序，不泄露具体角色）
export function knowledge(g, id) {
  const r = g.roles[id];
  const evil = (p) => teamOf(g.roles[p]) === 'evil';
  if (r === 'merlin') {
    return g.seats.filter((p) => p !== id && evil(p) && g.roles[p] !== 'mordred');
  }
  if (r === 'percival') {
    return g.seats.filter((p) => g.roles[p] === 'merlin' || g.roles[p] === 'morgana');
  }
  if (evil(id) && r !== 'oberon') {
    return g.seats.filter((p) => p !== id && evil(p) && g.roles[p] !== 'oberon');
  }
  return [];
}

// 给某个玩家（或旁观者 id=null）看的视图：只包含他应知道的信息
export function viewFor(g, id) {
  const me = g.seats.includes(id) ? id : null;
  const v = {
    n: g.n,
    seats: g.seats,
    phase: g.phase,
    quest: g.quest,
    leader: g.seats[g.leader],
    attempt: g.attempt,
    team: g.team,
    voted: g.phase === 'vote' ? g.seats.filter((p) => p in g.votes) : [],
    questDone: g.phase === 'quest' ? g.team.filter((p) => p in g.questVotes) : [],
    ready: g.phase === 'reveal' ? g.seats.filter((p) => g.ready[p]) : [],
    quests: g.quests,
    proposals: g.proposals,
    composition: g.composition,
    lady: g.lady
      ? { holder: g.lady.holder, used: g.lady.used, checks: g.lady.checks.map(({ quest, holder, target }) => ({ quest, holder, target })) }
      : null,
    assassination: g.assassination,
    winner: g.winner,
    reason: g.reason,
    roles: g.phase === 'end' ? g.roles : null,
    log: g.log,
    me: null,
  };
  if (me) {
    const role = g.roles[me];
    v.me = {
      id: me,
      role,
      sees: knowledge(g, me),
      vote: g.phase === 'vote' && me in g.votes ? g.votes[me] : null,
      questVote: g.phase === 'quest' && me in g.questVotes ? g.questVotes[me] : null,
      ladyChecks: g.lady ? g.lady.checks.filter((c) => c.holder === me) : [],
      hasOberon: teamOf(role) === 'evil' && role !== 'oberon' && g.composition.includes('oberon'),
    };
  }
  return v;
}
