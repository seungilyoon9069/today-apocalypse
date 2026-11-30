/* =========================================================
   DIMENSION CLASH — screens & interaction
   ========================================================= */
(function (global) {
  'use strict';
  const D = global.DCData;
  const DC = global.DC;

  const $ = (id) => document.getElementById(id);
  const el = (sel, root) => (root || document).querySelector(sel);
  const els = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const UI = {
    screen: 'lobby',
    battle: null,
    codexFaction: 'all',
    enhance: { mode: 'enhance', base: null, mats: [], fuse: [] },
    missionTab: 'daily',
    lastSummon: null
  };

  /* ---------------- helpers ---------------- */
  function starStr(n) { return '★'.repeat(n); }
  function fmt(n) { return (n || 0).toLocaleString(); }
  function heroOf(uid) { return DC.heroById(uid); }
  function tplOf(hero) { return D.HERO_BY_ID[hero.tid]; }
  function artPath(art) { return 'assets/' + art + '.webp'; }

  function toast(msg, kind) {
    const root = $('toast-root');
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = msg;
    root.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 1500);
    setTimeout(() => t.remove(), 1900);
  }

  function flash(color) {
    const f = $('fx-flash');
    f.style.background = color || '#fff';
    f.style.opacity = '0.55';
    setTimeout(() => { f.style.opacity = '0'; }, 120);
  }

  function heroCard(hero, opts) {
    const o = opts || {};
    const t = tplOf(hero);
    const plus = hero.plus ? ` <span class="hc-plus">+${hero.plus}</span>` : '';
    const inTeam = DC.state.team.includes(hero.uid);
    const sel = o.selected ? ' sel' : '';
    return `<button class="hero-card star${hero.star}${sel}" data-uid="${hero.uid}">
      <span class="hc-role">${D.ROLES[t.role].icon}</span>
      ${o.badge ? `<span class="hc-badge">${o.badge}</span>` : (inTeam ? '<span class="hc-fm">편성</span>' : '')}
      <span class="hc-art"><img src="${artPath(t.art)}" alt="" loading="lazy"></span>
      <span class="hc-star">${starStr(hero.star)}</span>
      <span class="hc-name">${t.name}</span>
      <span class="hc-lv">Lv.${hero.level}${plus}</span>
    </button>`;
  }

  function tplCard(t, owned) {
    return `<button class="hero-card star${owned ? 3 : 1} ${owned ? '' : 'locked'}" data-tid="${t.id}">
      <span class="hc-role">${D.ROLES[t.role].icon}</span>
      <span class="hc-art"><img src="${artPath(t.art)}" alt="" loading="lazy"></span>
      <span class="hc-star">${owned ? '보유' : '???'}</span>
      <span class="hc-name">${owned ? t.name : '미발견'}</span>
      <span class="hc-lv">${D.TIER_NAME[t.tier]}</span>
    </button>`;
  }

  /* ---------------- currency / topbar ---------------- */
  function refreshTop() {
    const S = DC.state;
    if (!S) return;
    $('res-gold').textContent = fmt(S.gold);
    $('res-ruby').textContent = fmt(S.ruby);
    $('res-keys').textContent = S.keys;
    $('key-timer').textContent = DC.keyTimerText();
    $('tb-power').textContent = fmt(DC.teamPower());
    const lvl = Math.min(99, 1 + Math.floor(S.achievements.stats.wins / 4));
    $('tb-level').textContent = lvl;
    $('lobby-power').textContent = fmt(DC.teamPower());
    $('lobby-formation').textContent = D.FORMATIONS[S.formation].name + ' Lv.' + S.formationLv[S.formation];
  }

  /* ---------------- navigation ---------------- */
  const RENDER = {};
  function nav(name, payload) {
    if (name === UI.screen && name !== 'battle') {
      RENDER[name] && RENDER[name](payload);
      return;
    }
    if (UI.battle && name !== 'battle') { UI.battle.destroy(); UI.battle = null; }
    UI.screen = name;
    els('.screen').forEach((s) => s.classList.remove('active'));
    const target = $('screen-' + name);
    if (target) target.classList.add('active');
    $('app').classList.toggle('in-battle', name === 'battle');
    $('topbar').style.display = name === 'battle' ? 'none' : 'flex';
    if (RENDER[name]) RENDER[name](payload);
    refreshTop();
    if (name === 'lobby') DCAudio.startBgm('lobby');
    else if (name === 'boss') DCAudio.startBgm('boss');
    else if (name !== 'battle') DCAudio.startBgm('lobby');
  }

  /* ---------------- lobby ---------------- */
  RENDER.lobby = function () {
    const S = DC.state;
    const party = S.team.map(heroOf).filter(Boolean);
    $('lobby-party').innerHTML = party.length ? party.map((h) => {
      const t = tplOf(h);
      return `<div class="lobby-hero">
        <img src="${artPath(t.art)}" alt="${t.name}">
        <span class="lh-star">${starStr(h.star)} ${h.plus ? '+' + h.plus : ''}</span>
        <span class="lh-plate">${t.name} · Lv.${h.level}</span>
      </div>`;
    }).join('') : '<div class="lobby-empty">영웅 화면에서 파티를 편성하세요</div>';

    // daily strip
    const m = D.DAILY_MISSIONS.find((mm) => {
      const st = DC.missionState(mm);
      return st.done && !st.claimed;
    }) || D.DAILY_MISSIONS.find((mm) => !DC.missionState(mm).done);
    if (m) {
      const st = DC.missionState(m);
      $('lobby-daily').innerHTML = `<b>오늘의 미션</b> · ${m.name} <span style="color:#8f83bb">${st.progress}/${m.goal}</span>
        <span style="float:right;color:var(--gold)">🪙${fmt(m.gold)} 💎${m.ruby}</span>`;
    } else {
      $('lobby-daily').innerHTML = '<b>일일 미션 완료!</b> 내일 다시 도전하세요';
    }

    // sparks
    const sp = $('lobby-sparks');
    if (!sp.dataset.init) {
      sp.dataset.init = '1';
      let html = '';
      for (let i = 0; i < 18; i++) {
        html += `<i class="spark" style="left:${(Math.random() * 100).toFixed(1)}%;bottom:${(Math.random() * 50).toFixed(0)}%;animation-duration:${(3 + Math.random() * 4).toFixed(1)}s;animation-delay:${(Math.random() * 5).toFixed(1)}s;width:${2 + Math.random() * 3}px;height:${2 + Math.random() * 3}px"></i>`;
      }
      sp.innerHTML = html;
    }
    // mark claimable missions
    const claimable = D.DAILY_MISSIONS.some((mm) => { const st = DC.missionState(mm); return st.done && !st.claimed; }) ||
      D.ACHIEVEMENTS.some((a) => { const st = DC.achievementState(a); return st.done && !st.claimed; });
    el('.menu-btn[data-nav="missions"]').classList.toggle('fresh', claimable);
  };

  /* ---------------- adventure ---------------- */
  RENDER.adventure = function () {
    const S = DC.state;
    $('adv-keys').textContent = S.keys;
    const maxUnlocked = Math.min(D.STAGES.length - 1, S.progress.stage);
    $('stage-list').innerHTML = D.STAGES.map((st, i) => {
      const f = D.FACTIONS_BY_ID[st.faction];
      const cleared = !!S.progress.cleared[st.id];
      const locked = i > maxUnlocked;
      return `<button class="stage-card ${locked ? 'locked' : ''} ${cleared ? 'cleared' : ''}" style="--c:${f.color}" data-stage="${st.id}">
        ${cleared ? '<span class="sc-check">✔</span>' : ''}
        <span class="sc-art"><img src="${artPath(f.art[0])}" alt=""></span>
        <span class="sc-info">
          <h3>${st.name}</h3>
          <p>${st.subtitle}</p>
          <span class="sc-meta"><span>Lv.${st.level}</span><span>★${st.star}</span><span>🗝${st.keyCost}</span><span>🪙${fmt(st.gold)}</span></span>
        </span>
        <span class="sc-go">${locked ? '잠김' : cleared ? '재도전' : '입장'}</span>
      </button>`;
    }).join('');
    els('#stage-list .stage-card').forEach((b) => {
      b.onclick = () => {
        const st = D.STAGES.find((s) => s.id === b.dataset.stage);
        if (!st) return;
        if (D.STAGES.indexOf(st) > maxUnlocked) { DCAudio.play('error'); toast('이전 차원을 먼저 정화하세요', 'warn'); return; }
        openStageModal(st);
      };
    });
  };

  function openStageModal(st) {
    const S = DC.state;
    const f = D.FACTIONS_BY_ID[st.faction];
    const cleared = !!S.progress.cleared[st.id];
    openModal(`
      <h3>${st.name}</h3>
      <p class="m-sub">${st.subtitle} · 3 웨이브</p>
      <div class="hd-tags">
        <span style="color:${f.color}">${f.name}</span><span>적 Lv.${st.level}</span><span>★${st.star}</span>
        <span>열쇠 ${st.keyCost}</span>
      </div>
      <div class="boss-rewards">
        <span>🪙 ${fmt(st.gold)}</span>
        <span>💎 ${cleared ? Math.round(st.ruby * 0.4) : st.firstRuby} ${cleared ? '' : '(첫 클리어)'}</span>
      </div>
      <p class="m-sub">보유 열쇠 ${S.keys} / 파티 전투력 ${fmt(DC.teamPower())}</p>
      <div class="m-actions">
        <button class="btn ghost" data-close>취소</button>
        <button class="btn primary" id="m-stage-go">입장 (열쇠 ${st.keyCost})</button>
      </div>`);
    $('m-stage-go').onclick = () => {
      if (S.keys < st.keyCost) { DCAudio.play('error'); toast('열쇠가 부족합니다 (3분마다 1개 회복)', 'err'); return; }
      DC.spend('keys', st.keyCost);
      DC.save();
      closeModal();
      startBattle({ mode: 'adventure', stage: st });
    };
  }

  /* ---------------- tower ---------------- */
  RENDER.tower = function () {
    const S = DC.state;
    $('tower-best').textContent = S.progress.towerBest;
    const max = Math.min(D.TOWER_MAX, Math.max(1, S.progress.tower) + 1);
    let html = '';
    for (let f = 1; f <= D.TOWER_MAX; f++) {
      const cleared = f <= S.progress.towerBest;
      const locked = f > max;
      const boss5 = f % 5 === 0;
      html += `<div class="tower-card ${cleared ? 'cleared' : ''} ${locked ? 'locked' : ''} ${boss5 ? 'boss5' : ''}">
        <div class="tn">${f}<small style="font-size:.6em">F</small></div>
        <div class="tl">${boss5 ? '수호자 층' : '일반 층'}</div>
        <div class="tl">🪙${fmt(2500 + f * 900)}</div>
        ${cleared ? '<div class="tl" style="color:var(--green)">돌파 ✔</div>' : locked ? '<div class="tl">잠김</div>' : `<button class="tbtn" data-floor="${f}">도전</button>`}
      </div>`;
    }
    $('tower-list').innerHTML = html;
    els('#tower-list .tbtn').forEach((b) => {
      b.onclick = () => {
        DCAudio.play('click');
        startBattle({ mode: 'tower', floor: Number(b.dataset.floor) });
      };
    });
  };

  /* ---------------- world boss ---------------- */
  const RIVALS = ['강철의검', '차원술사', '루나틱', '흑염룡', '백호성', '네온러너', '성좌의아이', '심연의군주', '붉은사냥꾼', '별의방랑자', '만월의그림자', '아그라한사냥꾼'];

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Math.abs(h);
  }

  function bossRanking() {
    const S = DC.state;
    const seed = hashStr(DC.today());
    const base = Math.max(320000, S.boss.best || 0);
    const rows = RIVALS.map((name, i) => {
      const rnd = (hashStr(name + seed) % 1000) / 1000;
      return { name, dmg: Math.round(base * (1.45 - i * 0.09 + rnd * 0.5)) };
    });
    rows.push({ name: '윤승일', dmg: S.boss.best || 0, me: true });
    rows.sort((a, b) => b.dmg - a.dmg);
    rows.forEach((r, i) => { r.rank = i + 1; });
    const top = rows.slice(0, 10);
    if (!top.some((r) => r.me)) {
      const me = rows.find((r) => r.me);
      return top.slice(0, 9).concat([me]);
    }
    return top;
  }

  RENDER.boss = function () {
    const S = DC.state;
    $('boss-attempts').textContent = S.boss.attempts;
    $('boss-attempts2').textContent = S.boss.attempts;
    $('boss-total').textContent = fmt(S.boss.damage);
    $('boss-best').textContent = fmt(S.boss.best);
    $('boss-rewards').innerHTML = D.WORLD_BOSS.rewardTiers.map((t) =>
      `<span>${fmt(t.dmg)} 피해 → 🪙${fmt(t.gold)} 💎${t.ruby}</span>`).join('');
    $('boss-ranking').innerHTML = bossRanking().map((r) =>
      `<li class="${r.me ? 'me' : ''}"><span>${r.rank}</span><b>${r.name}</b><em>${fmt(r.dmg)}</em></li>`).join('');
    const btn = $('btn-boss-fight');
    btn.disabled = S.boss.attempts <= 0;
    btn.textContent = S.boss.attempts > 0 ? `월드보스 도전 (${S.boss.attempts}/3)` : '오늘 도전 완료';
    btn.onclick = () => {
      if (S.boss.attempts <= 0) { toast('내일 다시 도전할 수 있습니다', 'warn'); return; }
      startBattle({ mode: 'boss' });
    };
  };

  /* ---------------- heroes / formation ---------------- */
  RENDER.heroes = function () {
    const S = DC.state;
    const fm = D.FORMATIONS[S.formation];
    const team = S.team.map(heroOf).filter(Boolean);
    $('heroes-count').textContent = `${S.heroes.length}명 보유`;
    let slots = '';
    for (let i = 0; i < 5; i++) {
      const h = team[i];
      const row = i < fm.front ? '전열' : '후열';
      if (h) {
        const t = tplOf(h);
        slots += `<button class="fm-slot filled" data-uid="${h.uid}">
          <span class="fs-star">${starStr(h.star)}</span>
          <img src="${artPath(t.art)}" alt="">
          <span class="fs-row">${row}</span>
        </button>`;
      } else {
        slots += `<div class="fm-slot"><span>${row}<br>빈 슬롯</span></div>`;
      }
    }
    $('fm-slots').innerHTML = slots;
    els('#fm-slots .fm-slot').forEach((s) => {
      s.onclick = () => { const h = heroOf(s.dataset.uid); if (h) showHeroDetail(h); };
    });

    $('fm-formations').innerHTML = Object.values(D.FORMATIONS).map((f) => {
      const lv = S.formationLv[f.id] || 1;
      const cost = DC.formationCost(f.id);
      return `<div class="fm-item ${S.formation === f.id ? 'on' : ''}" data-fm="${f.id}">
        <span class="lv">Lv.${lv}</span>
        <b>${f.name}</b>
        <small>${f.desc}</small>
        <div style="display:flex;gap:4px;margin-top:3px">
          <button class="mc-btn" data-fm-pick="${f.id}" style="font-size:.95em">${S.formation === f.id ? '적용됨' : '적용'}</button>
          <button class="mc-btn" data-fm-up="${f.id}" style="font-size:.95em">강화 🪙${fmt(cost)}</button>
        </div>
      </div>`;
    }).join('');
    els('[data-fm-pick]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        DC.state.formation = b.dataset.fmPick;
        DC.save(); DCAudio.play('click');
        RENDER.heroes(); refreshTop();
      };
    });
    els('[data-fm-up]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const r = DC.upgradeFormation(b.dataset.fmUp);
        if (!r.ok) { DCAudio.play('error'); toast(r.msg, 'err'); return; }
        DCAudio.play('levelup'); toast(`진형 강화! Lv.${r.lv}`, 'warn');
        RENDER.heroes(); refreshTop();
      };
    });

    const sorted = S.heroes.slice().sort((a, b) => DC.power(b) - DC.power(a));
    $('hero-grid').innerHTML = sorted.map((h) => heroCard(h)).join('');
    els('#hero-grid .hero-card').forEach((c) => {
      c.onclick = () => showHeroDetail(heroOf(c.dataset.uid));
    });
  };

  /* ---------------- hero detail ---------------- */
  function showHeroDetail(hero) {
    const t = tplOf(hero);
    const st = DC.stats(hero, { formationBonus: D.FORMATIONS[DC.state.formation].bonus, formation: DC.state.formation });
    const inTeam = DC.state.team.includes(hero.uid);
    const q = D.FACTIONS_BY_ID[t.faction];
    const lvCost = DC.levelCost(hero);
    openModal(`
      <div class="hero-detail">
        <div class="hd-art"><img src="${artPath(t.art)}" alt=""></div>
        <div>
          <div class="hd-name">${t.name}</div>
          <div class="hd-star">${starStr(hero.star)} <span style="color:var(--dim);font-size:.75em">Lv.${hero.level}${hero.plus ? ' +' + hero.plus : ''}</span></div>
          <div class="hd-tags"><span style="color:${q.color}">${q.name}</span><span>${D.ROLES[t.role].name}</span><span>${D.TIER_NAME[t.tier]}</span><span>전투력 ${fmt(DC.power(hero))}</span></div>
          <div class="hd-stats">
            <div><span>체력</span><b>${fmt(st.hp)}</b></div>
            <div><span>공격</span><b>${fmt(st.atk)}</b></div>
            <div><span>방어</span><b>${fmt(st.def)}</b></div>
            <div><span>속도</span><b>${st.spd}</b></div>
          </div>
          <div class="hd-skill"><b>패시브</b><small>${st.passive}</small></div>
          <div class="hd-skill"><b>${st.skills.a.name}</b><small>${st.skills.a.desc}</small></div>
          <div class="hd-skill"><b>${st.skills.b.name}</b><small>${st.skills.b.desc}</small></div>
          <div class="hd-skill u"><b>${st.skills.u.name} (궁극기)</b><small>${st.skills.u.desc}</small></div>
        </div>
      </div>
      <div class="m-actions" style="justify-content:space-between">
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn" id="hd-level" ${hero.level >= DC.LEVEL_CAP ? 'disabled' : ''}>레벨업 🪙${fmt(lvCost)}</button>
          <button class="btn" id="hd-max" ${hero.level >= DC.LEVEL_CAP ? 'disabled' : ''}>최대 레벨업</button>
          <button class="btn" id="hd-team">${inTeam ? '파티에서 빼기' : '파티 편성'}</button>
          <button class="btn" id="hd-enh">강화/합성</button>
        </div>
        <button class="btn ghost" data-close>닫기</button>
      </div>`);
    $('hd-level').onclick = () => {
      const n = DC.levelUp(hero, 1);
      if (!n) { DCAudio.play('error'); toast('골드가 부족하거나 최고 레벨입니다', 'err'); return; }
      DCAudio.play('levelup'); refreshTop(); showHeroDetail(hero);
    };
    $('hd-max').onclick = () => {
      const n = DC.levelUp(hero, 99);
      if (!n) { DCAudio.play('error'); toast('골드가 부족하거나 최고 레벨입니다', 'err'); return; }
      DCAudio.play('levelup'); toast(`Lv.${hero.level} 달성`, 'warn'); refreshTop(); showHeroDetail(hero);
    };
    $('hd-team').onclick = () => {
      const r = DC.toggleTeam(hero.uid);
      if (!r.ok) { DCAudio.play('error'); toast(r.msg, 'err'); return; }
      DCAudio.play('click');
      closeModal(); renderAll();
    };
    $('hd-enh').onclick = () => {
      closeModal();
      UI.enhance.base = hero.uid;
      UI.enhance.mats = [];
      nav('enhance');
    };
  }

  /* ---------------- summon ---------------- */
  RENDER.summon = function () {
    const S = DC.state;
    $('summon-tickets').textContent = (S.tickets.normal || 0) + (S.tickets.premium || 0);
    $('ticket-normal').textContent = S.tickets.normal || 0;
    $('ticket-premium').textContent = S.tickets.premium || 0;
    const arts = ['hero_tide', 'hero_arcane', 'hero_mecha'];
    $('sb-art').innerHTML = arts.map((a) => `<img src="${artPath(a)}" alt="">`).join('');
    els('[data-summon]').forEach((b) => {
      b.onclick = () => doSummon(b.dataset.summon, Number(b.dataset.count));
    });
  };

  function summonOne(kind) {
    const pool = D.SUMMON_POOLS[kind];
    const roll = Math.random() * 100;
    let acc = 0, star = pool.stars[0];
    for (let i = 0; i < pool.stars.length; i++) {
      acc += pool.weights[i];
      if (roll <= acc) { star = pool.stars[i]; break; }
    }
    const pool2 = D.HEROES;
    const t = pool2[Math.floor(Math.random() * pool2.length)];
    return { tid: t.id, star };
  }

  function doSummon(kind, count) {
    const S = DC.state;
    const pool = D.SUMMON_POOLS[kind];
    const before = new Set(S.heroes.map((h) => h.tid));
    let useTicket = false;
    if (count === 1) {
      const tk = S.tickets[kind === 'normal' ? 'normal' : 'premium'] || 0;
      if (tk > 0) useTicket = true;
    }
    if (!useTicket) {
      if (kind === 'normal') {
        const cost = count === 10 ? 45000 : 5000;
        if (S.gold < cost) { DCAudio.play('error'); toast('골드가 부족합니다', 'err'); return; }
        DC.spend('gold', cost);
      } else {
        const cost = count === 10 ? 2700 : 300;
        if (S.ruby < cost) { DCAudio.play('error'); toast('루비가 부족합니다', 'err'); return; }
        DC.spend('ruby', cost);
      }
    } else {
      S.tickets[kind]--;
    }

    const results = [];
    for (let i = 0; i < count; i++) {
      let r = summonOne(kind);
      // 10연차: guarantee ★4+ on the last card for premium
      if (kind === 'premium' && count === 10 && i === 9 && results.every((x) => x.star < 4)) {
        r = { tid: D.HEROES[Math.floor(Math.random() * D.HEROES.length)].id, star: 4 };
      }
      const hero = DC.makeHero(r.tid, r.star);
      hero.isNew = !before.has(r.tid);
      before.add(r.tid);
      DC.addHero(hero);
      results.push(hero);
    }
    DC.state.achievements.stats.summons += count;
    DC.bumpMission('summon');
    DC.save();
    DCAudio.play('summon');
    refreshTop();
    showGacha(results);
  }

  function showGacha(results) {
    const root = $('gacha-root');
    root.classList.remove('hidden');
    root.innerHTML = `<div class="gacha-stage">
      <div class="gacha-title">${results.length > 1 ? results.length + '회 소환 결과' : '소환 결과'}</div>
      <div class="gacha-grid ${results.length === 1 ? 'one' : ''}">
        ${results.map((h, i) => {
          const t = tplOf(h);
          return `<div class="gcard s${h.star}" style="animation-delay:${(i * 0.07).toFixed(2)}s">
            ${h.isNew ? '<span class="gnew">NEW</span>' : ''}
            <img src="${artPath(t.art)}" alt="">
            <div class="gname">${t.name}</div>
            <div class="gstar">${starStr(h.star)}</div>
          </div>`;
        }).join('')}
      </div>
      <div class="gacha-actions">
        <button class="btn primary" id="gacha-ok">확인</button>
      </div>
      <div class="gacha-new">새로 얻은 영웅은 파티/강화 화면에서 확인하세요</div>
    </div>`;
    const close = () => {
      root.classList.add('hidden');
      root.innerHTML = '';
      renderAll();
    };
    $('gacha-ok').onclick = () => { DCAudio.play('click'); close(); };
    root.onclick = (e) => { if (e.target === root) close(); };
  }

  /* ---------------- enhance / fuse ---------------- */
  RENDER.enhance = function () {
    const S = DC.state;
    const en = UI.enhance;
    els('[data-enh]').forEach((t) => t.classList.toggle('on', t.dataset.enh === en.mode));
    $('enh-mode').textContent = en.mode === 'enhance' ? '강화' : '합성';

    let base = en.base ? heroOf(en.base) : null;
    if (base && !heroOf(en.base)) { base = null; en.base = null; }

    if (en.mode === 'enhance') {
      if (!base) {
        $('enh-detail').innerHTML = '<div class="ed-empty">강화할 영웅을 선택하세요<br><small style="color:#8f83bb">재료 영웅 3명을 먹여 +1 ~ +5</small></div>';
      } else {
        const t = tplOf(base);
        const st = DC.stats(base);
        const need = Math.min(3, 5 - base.plus);
        const cost = DC.enhanceCost(base);
        const matHeroes = en.mats.map(heroOf).filter(Boolean);
        $('enh-detail').innerHTML = `
          <div class="ed-hero">
            <img src="${artPath(t.art)}" alt="">
            <div>
              <h3>${t.name} <span style="color:var(--green)">+${base.plus}</span></h3>
              <div class="ed-star">${starStr(base.star)}</div>
              <div class="ed-meta">Lv.${base.level} / ${DC.LEVEL_CAP} · ${D.ROLES[t.role].name}</div>
            </div>
          </div>
          <div class="stat-row">
            <div><span>체력</span><b>${fmt(st.hp)}</b></div>
            <div><span>공격</span><b>${fmt(st.atk)}</b></div>
            <div><span>방어</span><b>${fmt(st.def)}</b></div>
            <div><span>속도</span><b>${st.spd}</b></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:.85em;color:var(--dim)"><span>강화 단계</span><span>${base.plus} / 5</span></div>
          <div class="bar-wrap"><i style="width:${(base.plus / 5) * 100}%"></i></div>
          <div style="font-size:.85em;color:var(--dim)">재료 영웅 ${matHeroes.length}/${need} · 비용 🪙${fmt(cost)}</div>
          <div class="mats">${Array.from({ length: need }).map((_, i) => matHeroes[i]
            ? `<div class="mat filled"><img src="${artPath(tplOf(matHeroes[i]).art)}" alt=""></div>`
            : '<div class="mat">+</div>').join('')}</div>
          <div class="actions">
            <button class="btn ${en.matMode ? 'primary' : ''}" id="ed-pick">재료 선택 ${en.matMode ? '중' : ''}</button>
            <button class="btn gold" id="ed-do" ${base.plus >= 5 ? 'disabled' : ''}>강화하기</button>
            <button class="btn ghost" id="ed-level">레벨업 🪙${fmt(DC.levelCost(base))}</button>
          </div>
          ${base.plus >= 5
            ? `<div class="hint" style="color:var(--gold)">+5 완료! Lv.${DC.LEVEL_CAP} 달성 후 다른 +5 영웅과 합성하세요.</div>`
            : `<div class="hint" style="color:#8f83bb">영웅 1명당 +${base.plus} → +${base.plus + 1} (능력치 +5.5%)</div>`}
        `;
        $('ed-pick').onclick = () => { en.matMode = !en.matMode; en.mats = []; RENDER.enhance(); };
        $('ed-do').onclick = () => {
          const r = DC.enhance(base, en.mats);
          if (!r.ok) { DCAudio.play('error'); toast(r.msg, 'err'); return; }
          DCAudio.play('levelup'); flash('rgba(120,255,190,.5)');
          toast(`${t.name} +${r.plus} 강화 성공!`, 'warn');
          en.mats = [];
          refreshTop(); renderAll();
        };
        $('ed-level').onclick = () => {
          const n = DC.levelUp(base, 1);
          if (!n) { DCAudio.play('error'); toast('골드 부족 또는 최고 레벨', 'err'); return; }
          DCAudio.play('levelup'); refreshTop(); RENDER.enhance();
        };
      }
    } else {
      // fuse mode
      const picks = en.fuse.map(heroOf).filter(Boolean);
      const a = picks[0], b = picks[1];
      let status = '같은 별 · Lv.30 · +5 영웅 2명을 선택하세요';
      let ready = false;
      if (a && b) {
        const chk = DC.canFuse(a, b);
        status = chk.ok ? '합성 가능! 상위 별 등급 영웅을 획득합니다.' : chk.msg;
        ready = chk.ok;
      }
      $('enh-detail').innerHTML = `
        <div style="font-size:.95em;color:#cfc2ff;margin-bottom:6px">합성 슬롯 (${picks.length}/2)</div>
        <div style="display:flex;gap:6px;margin-bottom:8px">
          ${[0, 1].map((i) => picks[i] ? `<div class="mat filled" style="width:64px;height:78px"><img src="${artPath(tplOf(picks[i]).art)}" alt="" style="height:70px"></div>` : '<div class="mat" style="width:64px;height:78px">?</div>').join('')}
        </div>
        <div style="font-size:.85em;line-height:1.6;color:${ready ? 'var(--green)' : 'var(--dim)'}">${status}</div>
        <div style="font-size:.78em;color:#8f83bb;margin-top:4px">결과: ★${a ? Math.min(6, a.star + 1) : '?'} (55% 확률로 같은 차원 영웅)</div>
        <div class="actions">
          <button class="btn gold" id="ed-fuse" ${ready ? '' : 'disabled'}>합성하기</button>
          <button class="btn ghost" id="ed-clear">선택 초기화</button>
        </div>
        <div class="hint" style="color:#8f83bb">합성에 쓰인 영웅 2명은 사라집니다.</div>`;
      const fb = $('ed-fuse');
      if (fb) fb.onclick = () => {
        confirmModal('합성을 진행할까요?', '선택한 영웅 2명이 사라지고 상위 별 영웅 1명을 얻습니다.', () => {
          const r = DC.fuse(a, b);
          if (!r.ok) { DCAudio.play('error'); toast(r.msg, 'err'); return; }
          en.fuse = [];
          DCAudio.play('summon'); flash('rgba(255,200,90,.55)');
          const t = tplOf(r.hero);
          openModal(`
            <h3 style="color:var(--gold)">합성 성공!</h3>
            <p class="m-sub">★${r.hero.star} ${t.name} 획득</p>
            <div style="display:flex;justify-content:center;padding:8px"><img src="${artPath(t.art)}" style="height:180px;filter:drop-shadow(0 0 20px rgba(255,200,90,.6))"></div>
            <div class="m-actions"><button class="btn primary" data-close>확인</button></div>`, () => renderAll());
          refreshTop(); renderAll();
        });
      };
      const cb = $('ed-clear');
      if (cb) cb.onclick = () => { en.fuse = []; RENDER.enhance(); };
    }

    // grid
    const list = DC.state.heroes.slice().sort((x, y) => (y.star - x.star) || (DC.power(y) - DC.power(x)));
    $('enh-grid').innerHTML = list.map((h) => {
      const isBase = en.mode === 'enhance' && en.base === h.uid;
      const sel = en.mode === 'enhance'
        ? (en.matMode ? (en.mats.includes(h.uid) || isBase) : isBase)
        : en.fuse.includes(h.uid);
      return heroCard(h, { selected: sel });
    }).join('');
    els('#enh-grid .hero-card').forEach((c) => {
      c.onclick = () => {
        const h = heroOf(c.dataset.uid);
        if (!h) return;
        if (en.mode === 'enhance') {
          if (en.matMode) {
            if (h.uid === en.base) { toast('강화 대상은 재료로 쓸 수 없습니다', 'err'); return; }
            if (en.mats.includes(h.uid)) en.mats = en.mats.filter((u) => u !== h.uid);
            else {
              if (en.mats.length >= 3) { toast('재료는 3명까지 선택할 수 있습니다', 'warn'); return; }
              en.mats.push(h.uid);
            }
          } else {
            en.base = h.uid; en.mats = []; en.matMode = false;
          }
          DCAudio.play('click'); RENDER.enhance();
        } else {
          if (en.fuse.includes(h.uid)) en.fuse = en.fuse.filter((u) => u !== h.uid);
          else {
            if (en.fuse.length >= 2) en.fuse.shift();
            en.fuse.push(h.uid);
          }
          DCAudio.play('click'); RENDER.enhance();
        }
      };
    });
  };

  /* ---------------- codex ---------------- */
  RENDER.codex = function () {
    const S = DC.state;
    const owned = new Set(S.heroes.map((h) => h.tid));
    $('codex-count').textContent = `${owned.size} / ${D.HEROES.length}`;
    const fbar = $('faction-bar');
    const pills = [{ id: 'all', name: '전체' }].concat(D.FACTIONS.map((f) => ({ id: f.id, name: f.short })));
    fbar.innerHTML = pills.map((p) => `<button class="faction-pill ${UI.codexFaction === p.id ? 'on' : ''}" data-fac="${p.id}">${p.name}</button>`).join('');
    els('#faction-bar .faction-pill').forEach((b) => {
      b.onclick = () => { UI.codexFaction = b.dataset.fac; DCAudio.play('click'); RENDER.codex(); };
    });
    const list = D.HEROES.filter((t) => UI.codexFaction === 'all' || t.faction === UI.codexFaction);
    const f = D.FACTIONS_BY_ID[UI.codexFaction];
    $('codex-sub').textContent = f ? `${f.name} · ${f.tag}` : '12차원 360종';
    $('codex-grid').innerHTML = list.map((t) => tplCard(t, owned.has(t.id))).join('');
    els('#codex-grid .hero-card').forEach((c) => {
      c.onclick = () => {
        const t = D.HERO_BY_ID[c.dataset.tid];
        if (!t) return;
        const have = owned.has(t.id);
        openModal(`
          <div class="hero-detail">
            <div class="hd-art">${have ? `<img src="${artPath(t.art)}" alt="">` : '<div style="align-self:center;font-size:2em;opacity:.4">🔒</div>'}</div>
            <div>
              <div class="hd-name">${have ? t.name : '미발견 영웅'}</div>
              <div class="hd-tags"><span style="color:${D.FACTIONS_BY_ID[t.faction].color}">${D.FACTIONS_BY_ID[t.faction].name}</span><span>${D.ROLES[t.role].name}</span><span>${D.TIER_NAME[t.tier]}</span></div>
              <div class="hd-skill"><b>패시브</b><small>${t.passive}</small></div>
              <div class="hd-skill"><b>${t.skills.a.name}</b><small>${t.skills.a.desc}</small></div>
              <div class="hd-skill"><b>${t.skills.b.name}</b><small>${t.skills.b.desc}</small></div>
              <div class="hd-skill u"><b>${t.skills.u.name} (궁극기)</b><small>${t.skills.u.desc}</small></div>
            </div>
          </div>
          <div class="m-actions"><button class="btn ghost" data-close>닫기</button></div>`);
      };
    });
  };

  /* ---------------- missions ---------------- */
  RENDER.missions = function () {
    const S = DC.state;
    els('[data-mis]').forEach((t) => t.classList.toggle('on', t.dataset.mis === UI.missionTab));
    const claimable = D.DAILY_MISSIONS.filter((m) => { const s = DC.missionState(m); return s.done && !s.claimed; }).length +
      D.ACHIEVEMENTS.filter((a) => { const s = DC.achievementState(a); return s.done && !s.claimed; }).length;
    $('mission-claimable').textContent = claimable ? `${claimable}개 수령 가능` : '수령 완료';
    if (UI.missionTab === 'daily') {
      $('mission-list').innerHTML = D.DAILY_MISSIONS.map((m) => {
        const s = DC.missionState(m);
        return `<div class="mission-card ${s.done ? 'done' : ''}">
          <div class="mc-ico">${s.claimed ? '✅' : s.done ? '🎁' : '📌'}</div>
          <div class="mc-info">
            <h4>${m.name}</h4>
            <p>${m.desc}</p>
            <div class="mc-bar"><i style="width:${(s.progress / m.goal) * 100}%"></i></div>
          </div>
          <div class="mc-reward">🪙${fmt(m.gold)}<br>💎${m.ruby}<br><span style="color:#8f83bb">${s.progress}/${m.goal}</span></div>
          <button class="mc-btn" data-claim="${m.id}" ${s.claimed || !s.done ? 'disabled' : ''}>${s.claimed ? '완료' : '수령'}</button>
        </div>`;
      }).join('');
    } else {
      $('mission-list').innerHTML = D.ACHIEVEMENTS.map((a) => {
        const s = DC.achievementState(a);
        return `<div class="mission-card ${s.done ? 'done' : ''}">
          <div class="mc-ico">${s.claimed ? '🏆' : '🎯'}</div>
          <div class="mc-info">
            <h4>${a.name}</h4>
            <p>${a.desc}</p>
            <div class="mc-bar"><i style="width:${(s.value / a.goal) * 100}%"></i></div>
          </div>
          <div class="mc-reward">🪙${fmt(a.gold)}<br>💎${a.ruby}<br><span style="color:#8f83bb">${fmt(s.value)}/${fmt(a.goal)}</span></div>
          <button class="mc-btn" data-claim-ach="${a.id}" ${s.claimed || !s.done ? 'disabled' : ''}>${s.claimed ? '완료' : '수령'}</button>
        </div>`;
      }).join('');
    }
    els('[data-claim]').forEach((b) => {
      b.onclick = () => {
        const m = D.DAILY_MISSIONS.find((x) => x.id === b.dataset.claim);
        if (m && DC.claimMission(m)) { DCAudio.play('levelup'); toast('보상 수령!', 'warn'); refreshTop(); RENDER.missions(); }
      };
    });
    els('[data-claim-ach]').forEach((b) => {
      b.onclick = () => {
        const a = D.ACHIEVEMENTS.find((x) => x.id === b.dataset.claimAch);
        if (a && DC.claimAchievement(a)) { DCAudio.play('levelup'); toast('업적 보상 수령!', 'warn'); refreshTop(); RENDER.missions(); }
      };
    });
  };

  /* ---------------- battle ---------------- */
  function startBattle(opts) {
    if (opts.mode === 'boss' && DC.state.boss.attempts <= 0) {
      DCAudio.play('error');
      toast('월드보스 도전 횟수를 모두 사용했습니다 (내일 초기화)', 'err');
      nav('boss');
      return;
    }
    if (DC.state.team.length === 0) {
      DCAudio.play('error');
      toast('파티에 영웅을 먼저 편성하세요', 'err');
      nav('heroes');
      return;
    }
    nav('battle');
    const b = new global.DCBattle({
      mode: opts.mode,
      stage: opts.stage || D.STAGES[0],
      floor: opts.floor || 1,
      onEnd: (res) => {
        if (res.action === 'retry') {
          b.destroy();
          if (opts.mode === 'adventure' && DC.state.keys < 1) { toast('열쇠가 부족합니다', 'err'); nav('adventure'); return; }
          if (opts.mode === 'adventure') { DC.state.keys--; DC.save(); }
          startBattle(opts);
        } else if (res.action === 'next' && res.stage) {
          b.destroy();
          if (DC.state.keys < 1) { toast('열쇠가 부족합니다', 'err'); nav('adventure'); return; }
          DC.state.keys--; DC.save();
          startBattle({ mode: 'adventure', stage: res.stage });
        } else {
          b.destroy();
          nav('lobby');
        }
      }
    });
    UI.battle = b;
    global.__dcBattle = b;
    b.mounted();
    DCAudio.startBgm(opts.mode === 'boss' ? 'boss' : 'battle');
  }

  /* ---------------- modal ---------------- */
  function openModal(html, onClose) {
    const root = $('modal-root');
    root.innerHTML = `<div class="modal">${html}</div>`;
    root.classList.add('show');
    UI._onModalClose = onClose;
    els('[data-close]', root).forEach((b) => { b.onclick = () => { DCAudio.play('back'); closeModal(); }; });
    root.onclick = (e) => { if (e.target === root) closeModal(); };
  }
  function closeModal() {
    const root = $('modal-root');
    root.classList.remove('show');
    root.innerHTML = '';
    if (UI._onModalClose) { const f = UI._onModalClose; UI._onModalClose = null; f(); }
  }
  function confirmModal(title, sub, onYes) {
    openModal(`<h3>${title}</h3><p class="m-sub">${sub}</p>
      <div class="m-actions"><button class="btn ghost" data-close>취소</button><button class="btn primary" id="m-yes">확인</button></div>`);
    $('m-yes').onclick = () => { closeModal(); onYes(); };
  }

  /* ---------------- settings ---------------- */
  function openSettings() {
    const S = DC.state;
    openModal(`<h3>설정</h3><p class="m-sub">디멘션 클래시 프로토타입 v1.0</p>
      <div style="display:flex;flex-direction:column;gap:7px">
        <button class="btn" id="set-sfx">효과음 : ${S.settings.sfx ? '켜짐' : '꺼짐'}</button>
        <button class="btn" id="set-bgm">배경음 : ${S.settings.bgm ? '켜짐' : '꺼짐'}</button>
        <button class="btn" id="set-speed">기본 전투 속도 : ${S.settings.speed}x</button>
        <button class="btn" id="set-guide">조작 가이드 다시 보기</button>
        <button class="btn" id="set-reset" style="color:#ff8b9a">세이브 초기화</button>
      </div>
      <div class="m-actions"><button class="btn ghost" data-close>닫기</button></div>`);
    $('set-sfx').onclick = () => {
      S.settings.sfx = !S.settings.sfx; DC.save();
      DCAudio.setEnabled(S.settings.sfx, S.settings.bgm);
      openSettings();
    };
    $('set-bgm').onclick = () => {
      S.settings.bgm = !S.settings.bgm; DC.save();
      DCAudio.setEnabled(S.settings.sfx, S.settings.bgm);
      if (S.settings.bgm) DCAudio.startBgm('lobby');
      openSettings();
    };
    $('set-speed').onclick = () => {
      S.settings.speed = S.settings.speed === 1 ? 2 : 1; DC.save(); openSettings();
    };
    $('set-guide').onclick = () => { closeModal(); showTutorial(0, true); };
    $('set-reset').onclick = () => {
      confirmModal('세이브를 초기화할까요?', '모든 영웅과 재화가 사라집니다. 되돌릴 수 없습니다.', () => {
        DC.reset();
        location.reload();
      });
    };
  }

  function openProfile() {
    const S = DC.state;
    const st = S.achievements.stats;
    openModal(`<h3>윤승일 님의 차원 기록</h3>
      <p class="m-sub">차원 연합 사령관</p>
      <div class="hd-stats">
        <div><span>파티 전투력</span><b>${fmt(DC.teamPower())}</b></div>
        <div><span>보유 영웅</span><b>${S.heroes.length}</b></div>
        <div><span>총 승리</span><b>${fmt(st.wins || 0)}</b></div>
        <div><span>소환 횟수</span><b>${fmt(st.summons || 0)}</b></div>
        <div><span>합성 횟수</span><b>${fmt(st.fusions || 0)}</b></div>
        <div><span>탑 최고</span><b>${st.towerBest || 0}F</b></div>
        <div><span>보스 누적</span><b>${fmt(st.bossDamage || 0)}</b></div>
        <div><span>정화한 균열</span><b>${st.stageClear || 0}/12</b></div>
      </div>
      <div class="m-actions"><button class="btn ghost" data-close>닫기</button></div>`);
  }

  /* ---------------- tutorial ---------------- */
  const TUTORIAL = [
    { t: '12차원이 충돌했다', p: '무림·해왕·마법·미래·전대·헌터… 서로 다른 12개 차원의 영웅들이 하나의 균열 앞에 모였습니다. 당신은 이 연합의 사령관입니다.', b: '차원 연합 결성' },
    { t: '먼저 영웅을 소환하세요', p: '지급된 루비와 소환권으로 고급 소환 10회를 돌려 ★4~★5 영웅을 확보하세요. 10회 소환은 ★4 이상 1명이 확정입니다.', b: '소환 화면으로' },
    { t: '같은 영웅은 강화·합성으로', p: '재료 영웅 3명을 먹이면 +1 강화. Lv.30 +5 영웅 두 명을 합성하면 ★이 한 단계 오른 새 영웅을 얻습니다.', b: '강화·합성으로' },
    { t: '진형이 전투를 바꿉니다', p: '기본 3:2 · 밸런스 2:3 · 보호 4:1 · 공격 1:4. 진형마다 보너스가 다르고 골드로 레벨을 올릴 수 있습니다.', b: '영웅·진형으로' },
    { t: '자동과 수동, 둘 다', p: 'AUTO를 끄면 영웅을 탭해 스킬을 예약할 수 있습니다. 궁극기는 각성 게이지가 차면 발동됩니다. 2배속으로 빠르게!', b: '모험 시작' }
  ];

  function showTutorial(step, replay) {
    if (step >= TUTORIAL.length) {
      const S = DC.state;
      if (!replay && !S.tutorial.done) {
        S.tutorial.done = true;
        DC.gain('gold', 80000); DC.gain('ruby', 2000);
        S.tickets.normal += 5; S.tickets.premium += 5; S.keys += 10;
        DC.save(); refreshTop();
        toast('초보 지원금 지급! 🪙80,000 💎2,000 소환권 10장 🗝10', 'warn');
      }
      $('tutorial-root').classList.add('hidden');
      return;
    }
    const s = TUTORIAL[step];
    const root = $('tutorial-root');
    root.classList.remove('hidden');
    root.innerHTML = `<div class="tutorial-card">
      <div class="t-step">GUIDE ${step + 1} / ${TUTORIAL.length}</div>
      <h3>${s.t}</h3>
      <p>${s.p}</p>
      <div class="t-dots">${TUTORIAL.map((_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>
      <div class="t-actions">
        ${step === 0 ? '<button class="btn ghost" id="tut-skip">건너뛰기</button>' : '<button class="btn ghost" id="tut-prev">이전</button>'}
        <button class="btn primary" id="tut-next">${step === TUTORIAL.length - 1 ? '모험 시작' : s.b}</button>
      </div>
    </div>`;
    $('tut-next').onclick = () => {
      DCAudio.play('click');
      if (step === 1) { nav('summon'); $('tutorial-root').classList.add('hidden'); showTutorial(step + 1); return; }
      if (step === 2) { nav('enhance'); $('tutorial-root').classList.add('hidden'); showTutorial(step + 1); return; }
      if (step === 3) { nav('heroes'); $('tutorial-root').classList.add('hidden'); showTutorial(step + 1); return; }
      if (step === 4) {
        nav('adventure');
        $('tutorial-root').classList.add('hidden');
        showTutorial(step + 1);
        return;
      }
      showTutorial(step + 1);
    };
    const prev = $('tut-prev');
    if (prev) prev.onclick = () => { DCAudio.play('click'); showTutorial(step - 1); };
    const skip = $('tut-skip');
    if (skip) skip.onclick = () => {
      DCAudio.play('back');
      if (!DC.state.tutorial.done) {
        DC.state.tutorial.done = true;
        DC.gain('gold', 80000); DC.gain('ruby', 2000);
        DC.state.tickets.normal += 5; DC.state.tickets.premium += 5; DC.state.keys += 10;
        DC.save(); refreshTop();
        toast('초보 지원금 지급!', 'warn');
      }
      $('tutorial-root').classList.add('hidden');
    };
  }

  /* ---------------- wiring ---------------- */
  function renderAll() {
    refreshTop();
    if (RENDER[UI.screen]) RENDER[UI.screen]();
  }

  function init() {
    // nav delegation
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-nav]');
      if (b) {
        DCAudio.resume();
        DCAudio.play('click');
        nav(b.dataset.nav);
      }
    });
    els('[data-enh]').forEach((t) => {
      t.onclick = () => {
        UI.enhance.mode = t.dataset.enh;
        UI.enhance.mats = []; UI.enhance.matMode = false; UI.enhance.fuse = [];
        DCAudio.play('click'); RENDER.enhance();
      };
    });
    els('[data-mis]').forEach((t) => {
      t.onclick = () => { UI.missionTab = t.dataset.mis; DCAudio.play('click'); RENDER.missions(); };
    });
    $('btn-adventure').onclick = () => { DCAudio.play('click'); nav('adventure'); };
    $('btn-settings').onclick = () => { DCAudio.play('click'); openSettings(); };
    $('btn-mission-quick').onclick = () => { DCAudio.play('click'); nav('missions'); };
    $('btn-rank').onclick = () => { DCAudio.play('click'); openProfile(); };
    $('res-gold-btn').onclick = () => toast('골드: 모험·탑·미션 보상으로 획득');
    $('res-ruby-btn').onclick = () => toast('루비: 첫 클리어·업적·월드보스 보상으로 획득');
    $('res-key-btn').onclick = () => toast('열쇠: 3분마다 1개 자동 회복 (최대 40)');

    // first gesture audio
    const wake = () => { DCAudio.init(); DCAudio.resume(); if (DC.state.settings.bgm) DCAudio.startBgm(UI.screen === 'battle' ? 'battle' : 'lobby'); document.removeEventListener('pointerdown', wake); };
    document.addEventListener('pointerdown', wake);

    // boot
    setTimeout(() => {
      $('boot').classList.add('off');
      setTimeout(() => $('boot').remove(), 600);
    }, 500);

    setInterval(() => {
      DC.regenKeys();
      refreshTop();
      if (UI.screen === 'adventure') $('adv-keys').textContent = DC.state.keys;
    }, 5000);

    if (!DC.state.tutorial.done) setTimeout(() => showTutorial(0), 900);
    else if (DC.state.boss.attempts > 0 && DC.state.boss.runs === 0) {
      setTimeout(() => toast('월드보스 도전 3회가 남아 있습니다', 'warn'), 1200);
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if ($('modal-root').classList.contains('show')) { closeModal(); return; }
        if (UI.screen !== 'lobby' && UI.screen !== 'battle') nav('lobby');
      }
    });
  }

  global.DCUI = { init, nav, startBattle, toast, renderAll, showHeroDetail, RENDER, showTutorial, openModal };
})(window);
