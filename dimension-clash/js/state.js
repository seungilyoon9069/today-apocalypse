/* =========================================================
   DIMENSION CLASH — persistent state, economy, progression
   ========================================================= */
(function (global) {
  'use strict';
  const D = global.DCData;
  const SAVE_KEY = 'dimension-clash-save-v1';
  const LEVEL_CAP = 30;
  const KEY_CAP = 40;
  const KEY_REGEN_MS = 3 * 60 * 1000;

  const STAR_MUL = (star) => Math.pow(1.34, star - 1);
  const plusMul = (p) => 1 + 0.055 * p;

  let S = null;
  let uidCounter = 1;

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function nextUid() {
    const id = 'u' + Date.now().toString(36) + (uidCounter++).toString(36) + Math.floor(Math.random() * 1296).toString(36);
    return id;
  }

  function makeHero(tid, star) {
    const t = D.HERO_BY_ID[tid];
    if (!t) throw new Error('unknown hero ' + tid);
    return { uid: nextUid(), tid, star: Math.max(1, Math.min(6, star)), level: 1, plus: 0, exp: 0, born: Date.now() };
  }

  function defaultSave() {
    return {
      version: 1,
      createdAt: Date.now(),
      gold: 120000,
      ruby: 1500,
      keys: 20,
      keyStamp: Date.now(),
      tickets: { normal: 5, premium: 3 },
      heroes: [],
      team: [],
      formation: 'basic',
      formationLv: { basic: 1, balance: 1, guard: 1, assault: 1 },
      progress: { stage: 0, cleared: {}, tower: 1, towerBest: 0 },
      boss: { date: today(), attempts: D.WORLD_BOSS.attempts, damage: 0, best: 0, runs: 0 },
      missions: { date: today(), progress: {}, claimed: {} },
      achievements: { claimed: {}, stats: { summons: 0, fusions: 0, wins: 0, towerBest: 0, bossDamage: 0, stageClear: 0 } },
      tutorial: { done: false, step: 0 },
      settings: { sfx: true, bgm: true, speed: 1, auto: true },
      stats: { battles: 0, wins: 0 }
    };
  }

  function starterTeam() {
    const picks = [
      ['normal_5', 4],   // 네온 히어로 (일반세계)
      ['murim_2', 4],    // 흑룡 권사
      ['magical_1', 4],  // 성좌 아크메이지
      ['fantasy_1', 4],  // 백은 수호자
      ['isekai_0', 4]    // 수정 여신
    ];
    return picks.map(([tid, star]) => {
      const h = makeHero(tid, star);
      h.level = 5;          // a comfortable starting party for the first stage
      return h;
    });
  }

  function migrate(s) {
    const base = defaultSave();
    const merged = Object.assign(base, s);
    merged.settings = Object.assign(base.settings, s.settings || {});
    merged.tickets = Object.assign({ normal: 0, premium: 0 }, s.tickets || {});
    merged.progress = Object.assign(base.progress, s.progress || {});
    merged.progress.cleared = (s.progress && s.progress.cleared) || {};
    merged.achievements = Object.assign(base.achievements, s.achievements || {});
    merged.achievements.stats = Object.assign(base.achievements.stats, (s.achievements && s.achievements.stats) || {});
    merged.achievements.claimed = (s.achievements && s.achievements.claimed) || {};
    merged.formationLv = Object.assign(base.formationLv, s.formationLv || {});
    return merged;
  }

  function load() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        S = migrate(JSON.parse(raw));
      } catch (e) {
        console.warn('save parse failed, starting fresh', e);
        S = defaultSave();
      }
    } else {
      S = defaultSave();
      S.heroes = starterTeam();
      S.team = S.heroes.map((h) => h.uid);
    }
    if (!S.heroes || !S.heroes.length) {
      S.heroes = starterTeam();
      S.team = S.heroes.map((h) => h.uid);
    }
    if (!S.team || S.team.length === 0) S.team = S.heroes.slice(0, 5).map((h) => h.uid);
    // drop stale team ids
    S.team = S.team.filter((uid) => S.heroes.some((h) => h.uid === uid));
    while (S.team.length < 5) {
      const cand = S.heroes.find((h) => !S.team.includes(h.uid));
      if (!cand) break;
      S.team.push(cand.uid);
    }
    rollover();
    return S;
  }

  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { console.warn('save failed', e); }
  }

  function rollover() {
    const t = today();
    if (S.boss.date !== t) {
      S.boss = { date: t, attempts: D.WORLD_BOSS.attempts, damage: 0, best: 0, runs: 0 };
    }
    if (S.missions.date !== t) {
      S.missions = { date: t, progress: {}, claimed: {} };
    }
    regenKeys();
  }

  function regenKeys() {
    const now = Date.now();
    if (S.keys >= KEY_CAP) { S.keyStamp = now; return; }
    const gained = Math.floor((now - S.keyStamp) / KEY_REGEN_MS);
    if (gained > 0) {
      S.keys = Math.min(KEY_CAP, S.keys + gained);
      S.keyStamp = S.keyStamp + gained * KEY_REGEN_MS;
      if (S.keys >= KEY_CAP) S.keyStamp = now;
      save();
    }
  }

  function keyTimerText() {
    if (S.keys >= KEY_CAP) return 'MAX';
    const left = Math.max(0, KEY_REGEN_MS - ((Date.now() - S.keyStamp) % KEY_REGEN_MS));
    const m = Math.floor(left / 60000), sec = Math.floor((left % 60000) / 1000);
    return `${m}:${String(sec).padStart(2, '0')}`;
  }

  function gain(cur, n) {
    if (n <= 0) return;
    S[cur] += n;
    save();
    global.dispatchEvent(new CustomEvent('dc-currency', { detail: { cur, n } }));
  }
  function spend(cur, n) {
    if (S[cur] < n) return false;
    S[cur] -= n;
    save();
    return true;
  }

  function heroById(uid) { return S.heroes.find((h) => h.uid === uid); }
  function template(hero) { return D.HERO_BY_ID[hero.tid]; }

  function stats(hero, opts) {
    const t = template(hero);
    const o = opts || {};
    const sm = STAR_MUL(hero.star) * (1 + 0.075 * (hero.level - 1)) * plusMul(hero.plus);
    let hp = t.base.hp * sm, atk = t.base.atk * sm, def = t.base.def * sm, spd = t.base.spd, crit = t.base.crit;
    // role passive
    if (t.role === 'tank') hp *= 1.12;
    if (t.role === 'melee') atk *= 1.10;
    if (t.role === 'support') atk *= 1.05;
    if (t.role === 'ranged') spd *= 1.06;
    if (t.role === 'mage') atk *= 1.14;
    if (o.formationBonus) {
      const b = o.formationBonus;
      if (b.hp) hp *= 1 + b.hp;
      if (b.atk) atk *= 1 + b.atk;
      if (b.def) def *= 1 + b.def;
      if (b.spd) spd *= 1 + b.spd;
    }
    if (o.formation) {
      const lvl = S.formationLv[o.formation] || 1;
      const boost = 0.02 * (lvl - 1);
      hp *= 1 + boost; atk *= 1 + boost; def *= 1 + boost;
    }
    return {
      hp: Math.round(hp), atk: Math.round(atk), def: Math.round(def),
      spd: Math.round(spd), crit: crit, name: t.name, role: t.role,
      passive: t.passive, skills: t.skills, art: t.art, faction: t.faction,
      color: D.FACTIONS_BY_ID[t.faction].color
    };
  }

  function power(hero) {
    const s = stats(hero);
    return Math.round(s.hp / 8 + s.atk * 8 + s.def * 4 + s.spd * 2);
  }

  function teamPower() {
    return S.team.reduce((sum, uid) => {
      const h = heroById(uid);
      return sum + (h ? power(h) : 0);
    }, 0);
  }

  function levelCost(hero) {
    return Math.round(180 + hero.level * 90 + hero.star * 120);
  }
  function levelUp(hero, times) {
    let n = 0;
    const cap = Math.min(times || 1, LEVEL_CAP - hero.level);
    for (let i = 0; i < cap; i++) {
      const cost = levelCost(hero);
      if (S.gold < cost) break;
      S.gold -= cost;
      hero.level++;
      n++;
    }
    if (n) { bumpMission('levelup'); save(); }
    return n;
  }

  function enhanceCost(hero) {
    return Math.round(1200 * Math.pow(1.5, hero.plus) + hero.star * 400);
  }
  function canEnhance(hero) { return hero.plus < 5; }
  function enhance(hero, materialUids) {
    if (hero.plus >= 5) return { ok: false, msg: '이미 +5 강화입니다.' };
    const need = Math.min(3, 5 - hero.plus); // 3 materials per step for the prototype
    if (materialUids.length < need) return { ok: false, msg: `재료 영웅 ${need}명이 필요합니다.` };
    const cost = enhanceCost(hero);
    if (S.gold < cost) return { ok: false, msg: '골드가 부족합니다.' };
    S.gold -= cost;
    S.heroes = S.heroes.filter((h) => !materialUids.includes(h.uid));
    S.team = S.team.filter((uid) => S.heroes.some((h) => h.uid === uid));
    hero.plus++;
    bumpMission('enhance');
    save();
    return { ok: true, plus: hero.plus };
  }

  function canFuse(a, b) {
    if (!a || !b || a.uid === b.uid) return { ok: false, msg: '서로 다른 영웅 2명을 선택하세요.' };
    if (a.star !== b.star) return { ok: false, msg: '같은 별 등급의 영웅끼리만 합성할 수 있습니다.' };
    if (a.star >= 6) return { ok: false, msg: '★6은 최고 등급입니다.' };
    if (a.level < LEVEL_CAP || b.level < LEVEL_CAP) return { ok: false, msg: `두 영웅 모두 Lv.${LEVEL_CAP}이어야 합니다.` };
    if (a.plus < 5 || b.plus < 5) return { ok: false, msg: '두 영웅 모두 +5 강화여야 합니다.' };
    return { ok: true };
  }

  function fuse(a, b) {
    const check = canFuse(a, b);
    if (!check.ok) return check;
    const star = a.star + 1;
    // 55%: same dimension as the first pick, else the whole roster
    let pool = D.HEROES.filter((h) => h.faction === template(a).faction);
    if (Math.random() > 0.55) pool = D.HEROES;
    // higher star results favour the stronger half of the roster
    const t = pool[Math.floor(Math.random() * pool.length)];
    S.heroes = S.heroes.filter((h) => h.uid !== a.uid && h.uid !== b.uid);
    S.team = S.team.filter((uid) => S.heroes.some((h) => h.uid === uid));
    const born = makeHero(t.id, star);
    S.heroes.push(born);
    if (S.team.length < 5) S.team.push(born.uid);
    S.achievements.stats.fusions++;
    bumpMission('fuse');
    save();
    return { ok: true, hero: born };
  }

  function summon(cost) {
    S.achievements.stats.summons++;
    save();
    return makeHero(cost.hero.id, cost.star);
  }

  function addHero(hero) {
    S.heroes.push(hero);
    if (S.team.length < 5) S.team.push(hero.uid);
    save();
    return hero;
  }

  function bumpMission(key) {
    const mp = S.missions.progress;
    mp[key] = (mp[key] || 0) + 1;
    save();
  }

  function missionState(m) {
    const p = S.missions.progress[m.id] || (m.id === 'login' ? 1 : 0);
    return { progress: Math.min(p, m.goal), done: p >= m.goal, claimed: !!S.missions.claimed[m.id] };
  }

  function claimMission(m) {
    const st = missionState(m);
    if (!st.done || st.claimed) return false;
    S.missions.claimed[m.id] = true;
    gain('gold', m.gold); gain('ruby', m.ruby);
    save();
    return true;
  }

  function achievementState(a) {
    const v = S.achievements.stats[a.stat] || 0;
    return { value: Math.min(v, a.goal), done: v >= a.goal, claimed: !!S.achievements.claimed[a.id] };
  }
  function claimAchievement(a) {
    const st = achievementState(a);
    if (!st.done || st.claimed) return false;
    S.achievements.claimed[a.id] = true;
    gain('gold', a.gold); gain('ruby', a.ruby);
    save();
    return true;
  }

  function recordWin(kind) {
    S.stats.battles++;
    S.stats.wins++;
    S.achievements.stats.wins = (S.achievements.stats.wins || 0) + 1;
    if (kind === 'adventure' || kind === 'tower') bumpMission('battle');
    save();
  }

  function toggleTeam(uid) {
    const i = S.team.indexOf(uid);
    if (i >= 0) {
      if (S.team.length <= 1) return { ok: false, msg: '최소 1명은 편성해야 합니다.' };
      S.team.splice(i, 1);
      save();
      return { ok: true };
    }
    if (S.team.length >= 5) return { ok: false, msg: '파티는 5명까지입니다. 먼저 한 명을 빼세요.' };
    S.team.push(uid);
    save();
    return { ok: true };
  }

  function formationCost(id) {
    const lv = S.formationLv[id] || 1;
    return Math.round(4000 * Math.pow(1.55, lv - 1));
  }
  function upgradeFormation(id) {
    const lv = S.formationLv[id] || 1;
    if (lv >= 10) return { ok: false, msg: '최고 레벨입니다.' };
    const cost = formationCost(id);
    if (S.gold < cost) return { ok: false, msg: '골드가 부족합니다.' };
    S.gold -= cost;
    S.formationLv[id] = lv + 1;
    save();
    return { ok: true, lv: lv + 1 };
  }

  function reset() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    S = null;
  }

  global.DC = {
    LEVEL_CAP, KEY_CAP, KEY_REGEN_MS, STAR_MUL,
    get state() { return S; },
    load, save, reset, today, makeHero, rollover, regenKeys, keyTimerText,
    gain, spend, heroById, template, stats, power, teamPower,
    levelUp, levelCost, enhance, enhanceCost, canEnhance, canFuse, fuse,
    addHero, summon, bumpMission, missionState, claimMission,
    achievementState, claimAchievement, recordWin, toggleTeam,
    formationCost, upgradeFormation,
    get achievementsStats() { return S.achievements.stats; }
  };
})(window);
