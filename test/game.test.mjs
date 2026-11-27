// 运行：node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/game.js';
import * as R from '../js/room.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

test('人数配置与任务人数符合标准规则', () => {
  assert.deepEqual(G.SETUP[5].quests, [2, 3, 2, 3, 3]);
  assert.deepEqual(G.SETUP[6].quests, [2, 3, 4, 3, 4]);
  assert.deepEqual(G.SETUP[7].quests, [2, 3, 3, 4, 4]);
  for (const n of [8, 9, 10]) assert.deepEqual(G.SETUP[n].quests, [3, 4, 4, 5, 5]);
  assert.equal(G.failsNeeded(6, 3), 1);
  assert.equal(G.failsNeeded(7, 3), 2);
  assert.equal(G.failsNeeded(10, 3), 2);
  assert.equal(G.failsNeeded(10, 4), 1);
  for (let n = 5; n <= 10; n++) {
    const list = G.buildRoleList(n, G.defaultSettings());
    assert.equal(list.length, n);
    assert.equal(list.filter((r) => G.teamOf(r) === 'evil').length, G.SETUP[n].evil);
  }
});

test('标准配置按人数自动决定角色', () => {
  const sorted = (n) => G.buildRoleList(n, G.defaultSettings()).slice().sort().join(',');
  const exp = {
    5: ['merlin', 'percival', 'servant', 'morgana', 'assassin'],
    6: ['merlin', 'percival', 'servant', 'servant', 'morgana', 'assassin'],
    7: ['merlin', 'percival', 'servant', 'servant', 'morgana', 'oberon', 'assassin'],
    8: ['merlin', 'percival', 'servant', 'servant', 'servant', 'morgana', 'assassin', 'minion'],
    9: ['merlin', 'percival', 'servant', 'servant', 'servant', 'servant', 'mordred', 'morgana', 'assassin'],
    10: ['merlin', 'percival', 'servant', 'servant', 'servant', 'servant', 'mordred', 'morgana', 'oberon', 'assassin'],
  };
  for (let n = 5; n <= 10; n++) {
    assert.equal(sorted(n), exp[n].slice().sort().join(','), `${n}人`);
    assert.equal(G.validateSetup(n, G.defaultSettings()), null);
    const g = G.newGame(ids(n), G.defaultSettings());
    assert.equal(Object.values(g.roles).sort().join(','), exp[n].slice().sort().join(','));
  }
  // 标准配置下，手动开关被忽略
  assert.equal(sorted(5), G.buildRoleList(5, { ...G.defaultSettings(), mordred: true, oberon: true }).slice().sort().join(','));
  // 关闭标准配置后按手动开关
  const custom = { preset: false, percival: false, morgana: false, mordred: true, oberon: false, lady: false };
  assert.deepEqual(G.buildRoleList(5, custom).slice().sort(), ['assassin', 'merlin', 'mordred', 'servant', 'servant']);
  // 房间：关闭标准配置时，从当前人数的标准配置开始
  const r = R.createRoom({ code: '1', roomId: 'x', hostDev: 'H', hostName: 'h' });
  for (let i = 1; i < 10; i++) R.deviceMessage(r, `D${i}`, { kind: 'join', name: `p${i}` }, 'k');
  assert.equal(R.hostCommand(r, { type: 'setting', key: 'preset', value: false }), null);
  assert.equal(r.settings.mordred, true);
  assert.equal(r.settings.oberon, true);
});

test('角色数量校验', () => {
  const s = { percival: true, morgana: true, mordred: true, oberon: false, lady: false };
  assert.ok(G.validateSetup(5, s)); // 5人只有2个坏人，刺客+莫甘娜+莫德雷德=3
  assert.equal(G.validateSetup(7, s), null);
  assert.ok(G.validateSetup(4, G.defaultSettings()));
  assert.ok(G.validateSetup(11, G.defaultSettings()));
});

test('夜晚信息正确', () => {
  const s = { percival: true, morgana: true, mordred: true, oberon: true, lady: false };
  const roles = ['merlin', 'percival', 'servant', 'servant', 'servant', 'servant', 'assassin', 'morgana', 'mordred', 'oberon'];
  const g = G.newGame(ids(10), s, { roles, leader: 0 });
  // 梅林看到：刺客、莫甘娜、奥伯伦（看不到莫德雷德）
  assert.deepEqual(G.knowledge(g, 'p1'), ['p7', 'p8', 'p10']);
  // 派西维尔看到梅林和莫甘娜
  assert.deepEqual(G.knowledge(g, 'p2'), ['p1', 'p8']);
  // 忠臣什么都看不到
  assert.deepEqual(G.knowledge(g, 'p3'), []);
  // 坏人互相看到（不含奥伯伦）
  assert.deepEqual(G.knowledge(g, 'p7'), ['p8', 'p9']);
  assert.deepEqual(G.knowledge(g, 'p9'), ['p7', 'p8']);
  // 奥伯伦什么都看不到
  assert.deepEqual(G.knowledge(g, 'p10'), []);
  // 视图不泄露别人的角色
  const v = G.viewFor(g, 'p3');
  assert.equal(v.roles, null);
  assert.equal(v.me.role, 'servant');
  assert.equal(JSON.stringify(v).includes('merlin'), true); // composition 公开
  assert.equal(v.me.hasOberon, false);
  assert.equal(G.viewFor(g, 'p7').me.hasOberon, true);
});

test('连续5次否决，坏人获胜', () => {
  const g = G.newGame(ids(5), G.defaultSettings(), { leader: 0 });
  G.forceStart(g);
  for (let k = 0; k < 5; k++) {
    const leader = g.seats[g.leader];
    assert.equal(G.act(g, leader, { type: 'propose', team: g.seats.slice(0, 2) }), null);
    for (const p of g.seats) G.act(g, p, { type: 'vote', approve: false });
  }
  assert.equal(g.phase, 'end');
  assert.equal(g.winner, 'evil');
  assert.equal(g.reason, 'reject5');
});

test('好人不能投失败；第4轮7人需2张失败', () => {
  const roles = ['merlin', 'percival', 'servant', 'servant', 'assassin', 'morgana', 'minion'];
  const g = G.newGame(ids(7), G.defaultSettings(), { roles, leader: 0 });
  G.forceStart(g);
  const runQuest = (team, fails) => {
    const leader = g.seats[g.leader];
    assert.equal(G.act(g, leader, { type: 'propose', team }), null);
    for (const p of g.seats) G.act(g, p, { type: 'vote', approve: true });
    assert.equal(g.phase, 'quest');
    team.forEach((p) => {
      const evil = G.teamOf(g.roles[p]) === 'evil';
      if (!evil) assert.ok(G.act(g, p, { type: 'quest', success: false }));
      assert.equal(G.act(g, p, { type: 'quest', success: !(evil && fails.includes(p)) }), null);
    });
  };
  runQuest(['p1', 'p5'], ['p5']); // 任务1失败
  assert.equal(g.quests[0].result, 'fail');
  runQuest(['p1', 'p2', 'p3'], []); // 成功
  runQuest(['p1', 'p2', 'p3'], []); // 成功
  runQuest(['p1', 'p2', 'p3', 'p5'], ['p5']); // 第4轮只有1张失败 → 成功
  assert.equal(g.quests[3].result, 'success');
  assert.equal(g.quests[3].fails, 1);
  assert.equal(g.phase, 'assassin');
  assert.ok(G.act(g, 'p6', { type: 'assassinate', target: 'p1' })); // 莫甘娜不能刺杀
  assert.equal(G.act(g, 'p5', { type: 'assassinate', target: 'p2' }), null);
  assert.equal(g.winner, 'good');
  assert.equal(g.reason, 'merlinMiss');
  assert.deepEqual(G.viewFor(g, 'p3').roles, g.roles);
});

test('湖中仙女', () => {
  const roles = ['merlin', 'percival', 'servant', 'servant', 'assassin', 'morgana', 'minion'];
  const s = { ...G.defaultSettings(), lady: true };
  const g = G.newGame(ids(7), s, { roles, leader: 0 });
  assert.equal(g.lady.holder, 'p7'); // 首任队长 p1 右手边
  G.forceStart(g);
  const pass = () => {
    G.act(g, g.seats[g.leader], { type: 'propose', team: g.seats.slice(0, g.quests[g.quest].size) });
    for (const p of g.seats) G.act(g, p, { type: 'vote', approve: true });
    for (const p of g.team) G.act(g, p, { type: 'quest', success: true });
  };
  pass();
  assert.equal(g.phase, 'team'); // 第1个任务后不用湖中仙女
  pass();
  assert.equal(g.phase, 'lady');
  assert.ok(G.act(g, 'p1', { type: 'lady', target: 'p2' })); // 不是持有者
  assert.ok(G.act(g, 'p7', { type: 'lady', target: 'p7' }));
  assert.equal(G.act(g, 'p7', { type: 'lady', target: 'p1' }), null);
  assert.equal(g.lady.holder, 'p1');
  assert.equal(G.viewFor(g, 'p7').me.ladyChecks[0].result, 'good');
  assert.equal(G.viewFor(g, 'p2').lady.checks[0].result, undefined); // 别人看不到结果
  assert.equal(g.phase, 'team');
  assert.equal(g.quest, 2);
  pass();
  assert.equal(g.phase, 'assassin'); // 3个成功直接刺杀，不再用湖中仙女
});

test('随机模拟大量对局不会卡住', () => {
  for (let round = 0; round < 3000; round++) {
    const n = 5 + (round % 6);
    const s = { percival: Math.random() < 0.5, morgana: Math.random() < 0.5, mordred: n >= 7 && Math.random() < 0.5, oberon: n >= 10 && Math.random() < 0.5, lady: Math.random() < 0.5 };
    const g = G.newGame(ids(n), s);
    for (const p of g.seats) G.act(g, p, { type: 'ready' });
    let steps = 0;
    while (g.phase !== 'end') {
      assert.ok(steps++ < 500, 'stuck in ' + g.phase);
      const pick = (k, pool = g.seats) => [...pool].sort(() => Math.random() - 0.5).slice(0, k);
      if (g.phase === 'team') {
        assert.equal(G.act(g, g.seats[g.leader], { type: 'propose', team: pick(g.quests[g.quest].size) }), null);
      } else if (g.phase === 'vote') {
        for (const p of g.seats) G.act(g, p, { type: 'vote', approve: Math.random() < 0.6 });
      } else if (g.phase === 'quest') {
        for (const p of g.team) {
          const evil = G.teamOf(g.roles[p]) === 'evil';
          assert.equal(G.act(g, p, { type: 'quest', success: evil ? Math.random() < 0.5 : true }), null);
        }
      } else if (g.phase === 'lady') {
        const opts = g.seats.filter((p) => !g.lady.used.includes(p));
        assert.ok(opts.length > 0);
        assert.equal(G.act(g, g.lady.holder, { type: 'lady', target: pick(1, opts)[0] }), null);
      } else if (g.phase === 'assassin') {
        const a = g.seats.find((p) => g.roles[p] === 'assassin');
        assert.equal(G.act(g, a, { type: 'assassinate', target: pick(1, g.seats.filter((p) => p !== a))[0] }), null);
      }
    }
    assert.ok(['good', 'evil'].includes(g.winner));
    const ok = g.quests.filter((q) => q.result === 'success').length;
    const bad = g.quests.filter((q) => q.result === 'fail').length;
    if (g.reason === 'quests') assert.equal(bad, 3);
    if (g.reason === 'merlinHit' || g.reason === 'merlinMiss') assert.equal(ok, 3);
  }
});

test('房间：加入、排座、开局、旁观、重复消息', () => {
  const r = R.createRoom({ code: '1234', roomId: 'abc', hostDev: 'H', hostName: '房主' });
  for (let i = 1; i <= 5; i++) R.deviceMessage(r, `D${i}`, { kind: 'join', name: i === 2 ? '房主' : `玩家${i}` }, 'pub');
  assert.equal(r.players.length, 6);
  assert.equal(r.players[2].name, '房主2'); // 重名自动加编号
  R.hostCommand(r, { type: 'move', id: r.players[5].id, dir: -1 });
  assert.equal(r.players[4].dev, 'D5');
  assert.equal(R.hostCommand(r, { type: 'start' }), null);
  assert.equal(r.game.phase, 'reveal');
  // 开局后加入的是旁观者
  R.deviceMessage(r, 'D9', { kind: 'join', name: '迟到' }, 'pub');
  assert.equal(r.players.length, 6);
  const sv = R.viewFor(r, 'D9');
  assert.equal(sv.game.me, null);
  assert.equal(sv.you.pid, null);
  // 房主能看到新设备，并可以把它绑定到某个玩家
  assert.deepEqual(R.viewFor(r, 'H').devices.map((d) => d.dev), ['D9']);
  // 重复的 seq 不会执行两次
  R.deviceMessage(r, 'D1', { kind: 'act', seq: 10, a: { type: 'ready' } }, 'pub');
  R.deviceMessage(r, 'D1', { kind: 'act', seq: 10, a: { type: 'ready' } }, 'pub');
  assert.equal(R.viewFor(r, 'D1').ack, 10);
  const v1 = R.viewFor(r, 'D1');
  assert.ok(v1.game.me.role);
  // 别人的视图里没有别人的角色
  for (const d of ['H', 'D1', 'D2', 'D3']) {
    const v = R.viewFor(r, d);
    assert.equal(v.game.roles, null);
  }
  const target = r.players[0].id;
  assert.equal(R.hostCommand(r, { type: 'rebind', id: target, dev: 'D9' }), null);
  assert.equal(R.viewFor(r, 'D9').you.pid, target);
});
