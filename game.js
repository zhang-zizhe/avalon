'use strict';
const data=require('./public/data');
const {ROLES,validateSetup,effectiveSettings,buildRoleList,SETUP,failsNeeded}=data;
// The browser referee journals these draws, including the first leader.
const {randomInt:randInt}=require('node:crypto');
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function teamOf(role) {
  return ROLES[role].team;
}

// ids：按座位顺时针排列的玩家 id
function newGame(ids, settings, opts = {}) {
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

function forceStart(g) {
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
function act(g, id, a) {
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

// 某个玩家在夜晚应当看到的信息（按座位顺序，不泄露具体角色）
function knowledge(g, id) {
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
function viewFor(g, id) {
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

module.exports={...data, teamOf, newGame, forceStart, act, knowledge, viewFor};
