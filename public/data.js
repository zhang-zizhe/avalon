'use strict';
// 阿瓦隆标准规则 —— 纯逻辑，不依赖 DOM / 网络，方便测试。

const ROLES = {
  merlin:   { name: '梅林',         team: 'good', icon: '🔮', brief: '知道所有坏人（莫德雷德除外）。小心别被刺客认出来！' },
  percival: { name: '派西维尔',     team: 'good', icon: '🛡️', brief: '知道谁是梅林；但莫甘娜也会伪装成梅林出现在你眼中。' },
  servant:  { name: '亚瑟的忠臣',   team: 'good', icon: '⚔️', brief: '没有特殊信息，靠观察和推理找出坏人。' },
  assassin: { name: '刺客',         team: 'evil', icon: '🗡️', brief: '好人完成3个任务后，你可以刺杀梅林，刺中则坏人反败为胜。' },
  morgana:  { name: '莫甘娜',       team: 'evil', icon: '🌙', brief: '你在派西维尔眼中会伪装成梅林。' },
  mordred:  { name: '莫德雷德',     team: 'evil', icon: '😈', brief: '梅林看不到你。' },
  oberon:   { name: '奥伯伦',       team: 'evil', icon: '👁️', brief: '你不认识其他坏人，他们也不认识你；但梅林能看到你。' },
  minion:   { name: '莫德雷德的爪牙', team: 'evil', icon: '🦹', brief: '普通坏人，和同伴一起让任务失败。' },
};

const TEAM_NAME = { good: '正义方（好人）', evil: '邪恶方（坏人）' };

// 人数 → 好人/坏人数量、5个任务的人数
const SETUP = {
  5:  { good: 3, evil: 2, quests: [2, 3, 2, 3, 3] },
  6:  { good: 4, evil: 2, quests: [2, 3, 4, 3, 4] },
  7:  { good: 4, evil: 3, quests: [2, 3, 3, 4, 4] },
  8:  { good: 5, evil: 3, quests: [3, 4, 4, 5, 5] },
  9:  { good: 6, evil: 3, quests: [3, 4, 4, 5, 5] },
  10: { good: 6, evil: 4, quests: [3, 4, 4, 5, 5] },
};

const MIN_PLAYERS = 5;
const MAX_PLAYERS = 10;

// 第4个任务（下标3）在7人及以上时需要2张失败票才算失败
function failsNeeded(n, questIndex) {
  return n >= 7 && questIndex === 3 ? 2 : 1;
}

// 通用标准配置：按人数固定特殊角色（梅林、刺客必有，其余用忠臣 / 爪牙补齐）
//  5人：梅林 派西维尔 忠臣×1 | 莫甘娜 刺客
//  6人：梅林 派西维尔 忠臣×2 | 莫甘娜 刺客
//  7人：梅林 派西维尔 忠臣×2 | 莫甘娜 奥伯伦 刺客
//  8人：梅林 派西维尔 忠臣×3 | 莫甘娜 刺客 爪牙×1
//  9人：梅林 派西维尔 忠臣×4 | 莫德雷德 莫甘娜 刺客
// 10人：梅林 派西维尔 忠臣×4 | 莫德雷德 莫甘娜 奥伯伦 刺客
const STANDARD = {
  5: { percival: true, morgana: true, mordred: false, oberon: false },
  6: { percival: true, morgana: true, mordred: false, oberon: false },
  7: { percival: true, morgana: true, mordred: false, oberon: true },
  8: { percival: true, morgana: true, mordred: false, oberon: false },
  9: { percival: true, morgana: true, mordred: true, oberon: false },
  10: { percival: true, morgana: true, mordred: true, oberon: true },
};

function defaultSettings() {
  return { preset: true, percival: true, morgana: true, mordred: false, oberon: false, lady: false };
}

// preset=true 时角色由人数决定；湖中仙女始终由房主单独选择
function effectiveSettings(n, s) {
  if (s.preset && STANDARD[n]) return { ...s, ...STANDARD[n] };
  return s;
}

function buildRoleList(n, s) {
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
function validateSetup(n, s) {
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

const REASON_TEXT = {
  reject5: '同一轮连续 5 次组队被否决，邪恶方获胜',
  quests: '3 个任务失败，邪恶方获胜',
  merlinHit: '刺客刺中了梅林，邪恶方反败为胜',
  merlinMiss: '3 个任务成功，且刺客没有刺中梅林，正义方获胜',
};


if(typeof module!=='undefined')module.exports={ROLES, TEAM_NAME, SETUP, MIN_PLAYERS, MAX_PLAYERS, failsNeeded, STANDARD, defaultSettings, effectiveSettings, buildRoleList, validateSetup, REASON_TEXT};
