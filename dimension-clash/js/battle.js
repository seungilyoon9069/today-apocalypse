/* =========================================================
   DIMENSION CLASH — battle engine (speed-gauge turns, 5v5)
   ========================================================= */
(function (global) {
  'use strict';
  const D = global.DCData;
  const DC = global.DC;

  const GAUGE_RATE = 3.3;     // gauge units per speed point per second
  const GAUGE_MAX = 1000;

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  class Battle {
    constructor(opts) {
      this.mode = opts.mode || 'adventure';   // adventure | tower | boss
      this.stage = opts.stage || null;
      this.floor = opts.floor || 1;
      this.onEnd = opts.onEnd || function () {};
      this.auto = DC.state.settings.auto !== false;
      this.speed = DC.state.settings.speed === 2 ? 2 : 1;
      this.paused = false;
      this.over = false;
      this.units = [];
      this.allies = [];
      this.enemies = [];
      this.waveIndex = 0;
      this.waveTotal = 1;
      this.timeLeft = this.mode === 'boss' ? D.WORLD_BOSS.duration : 180;
      this.elapsed = 0;
      this.totalDamage = 0;
      this.selected = null;
      this.log = [];
      this.arena = null;
      this.rafId = null;
      this.lastTs = 0;
    }

    static speedFactor() { return global.__dcBattle ? global.__dcBattle.speed : 1; }

    /* ---------------- setup ---------------- */
    buildAllyUnits() {
      const S = DC.state;
      const team = S.team.map((uid) => DC.heroById(uid)).filter(Boolean);
      const fm = D.FORMATIONS[S.formation] || D.FORMATIONS.basic;
      const front = Math.min(fm.front, team.length);
      const rows = { front: [], back: [] };
      team.forEach((h, i) => {
        const row = i < front ? 'front' : 'back';
        const st = DC.stats(h, { formationBonus: fm.bonus, formation: S.formation });
        rows[row].push({ hero: h, st, row });
      });
      const units = [];
      let n = 0;
      ['front', 'back'].forEach((row) => {
        rows[row].forEach((entry, idx) => {
          const count = rows[row].length;
          const pos = this.arena.slotPos('ally', row, idx, count);
          const dims = D.ART_DIMS[entry.st.art] || [700, 700];
          units.push({
            id: 'ally_' + n++, side: 'ally', name: entry.st.name, role: entry.st.role,
            art: entry.st.art, artPath: 'assets/' + entry.st.art + '.webp',
            artW: dims[0], artH: dims[1],
            star: entry.hero.star, level: entry.hero.level, plus: entry.hero.plus,
            row, pos, hp: entry.st.hp, maxHp: entry.st.hp,
            atk: entry.st.atk, def: entry.st.def, spd: entry.st.spd, crit: entry.st.crit,
            skills: entry.st.skills, hero: entry.hero, color: entry.st.color,
            gauge: Math.random() * 180, awaken: 0, cdA: 0, cdB: 0,
            shield: 0, buffs: [], dots: [], stun: 0, queued: null, alive: true, busy: false
          });
        });
      });
      // slight stagger so allies act in a readable order
      units.forEach((u, i) => { u.gauge = 120 + i * 42; });
      this.allies = units;
      return units;
    }

    enemyUnit(template, star, level, row, pos, isBoss) {
      const fake = { tid: template.id, star, level, plus: 0 };
      const st = DC.stats(fake);
      const dims = D.ART_DIMS[template.art] || [700, 700];
      const bossMul = isBoss ? 6.5 : 1;
      return {
        id: 'enemy_' + (this.enemySeq++), side: 'enemy', name: template.name, role: st.role,
        art: template.art, artPath: 'assets/' + template.art + '.webp',
        artW: dims[0], artH: dims[1],
        star, level, row, pos,
        hp: Math.round(st.hp * bossMul), maxHp: Math.round(st.hp * bossMul),
        atk: Math.round(st.atk * (isBoss ? 1.7 : 1)), def: st.def, spd: st.spd, crit: st.crit,
        skills: st.skills, color: st.color, isBoss: !!isBoss,
        gauge: Math.random() * 240, awaken: 0, cdA: 0, cdB: 0,
        shield: 0, buffs: [], dots: [], stun: 0, queued: null, alive: true, busy: false
      };
    }

    buildWave() {
      const S = DC.state;
      const faction = D.FACTIONS_BY_ID[this.stage.faction] || D.FACTIONS[0];
      const pool = D.heroesOfFaction(faction.id);
      const isLast = this.waveIndex === this.waveTotal - 1;
      let level, star, count;
      if (this.mode === 'boss') {
        const bossT = D.HERO_BY_ID['sea_9'] || D.HEROES[0];
        const pos = new THREE.Vector3(2.4, 3.5, 0);
        const u = this.enemyUnit(bossT, 6, 40, 'front', pos, true);
        u.isWorldBoss = true;
        u.name = D.WORLD_BOSS.name;
        u.art = 'boss_ruin'; u.artPath = 'assets/boss_ruin.webp';
        u.artW = 821; u.artH = 900;
        u.maxHp = D.WORLD_BOSS.hp; u.hp = D.WORLD_BOSS.hp;
        u.atk = 380; u.def = 250; u.spd = 46; u.role = 'tank';
        u.skills = {
          a: { name: '차원분쇄', target: 'single', mult: 1.15, visual: 'shock', cd: 8 },
          b: { name: '포식의손길', target: 'random3', mult: 0.85, visual: 'orb', cd: 12 },
          u: { name: '세계멸망포', target: 'all', mult: 1.3, visual: 'laser' }
        };
        this.enemies = [u];
        return;
      }
      if (this.mode === 'tower') {
        level = 3 + Math.round(this.floor * 1.4);
        star = Math.min(6, 2 + Math.floor(this.floor / 5));
        count = this.floor % 5 === 0 ? 5 : 4;
      } else {
        level = Math.max(1, this.stage.level);
        star = Math.min(6, this.stage.star + (this.waveIndex === 2 ? 1 : 0));
        count = this.waveIndex === 0 ? 4 : 5;
      }
      const fm = this.waveIndex === 2 ? { front: 3, back: 2 } : { front: 2, back: 3 };
      const rows = { front: [], back: [] };
      for (let i = 0; i < count; i++) rows[i < fm.front ? 'front' : 'back'].push(i);
      this.enemies = [];
      ['front', 'back'].forEach((row) => {
        rows[row].forEach((_, idx) => {
          const t = pool[Math.floor(Math.random() * pool.length)];
          const pos = this.arena.slotPos('enemy', row, idx, rows[row].length);
          const u = this.enemyUnit(t, star, level, row, pos, false);
          if (this.mode === 'adventure') {
            const wmul = 1 + this.waveIndex * 0.05;
            const diff = 0.62 + this.stage.index * 0.055;
            u.maxHp = Math.round(u.maxHp * wmul * diff); u.hp = u.maxHp;
            u.atk = Math.round(u.atk * wmul * diff);
          } else {
            const tmul = 0.85 + this.floor * 0.05;
            u.maxHp = Math.round(u.maxHp * tmul); u.hp = u.maxHp;
            u.atk = Math.round(u.atk * tmul);
          }
          this.enemies.push(u);
        });
      });
      if (isLast && this.mode === 'adventure') {
        const b = this.enemies[0];
        b.maxHp = Math.round(b.maxHp * 1.8); b.hp = b.maxHp;
        b.atk = Math.round(b.atk * 1.1); b.name = '균열 수호자 ' + b.name;
        b.isBoss = true;
      }
    }

    mounted() {
      this.enemySeq = 1;
      // reset every overlay so a previous battle cannot leak into this one
      const res = document.getElementById('battle-result');
      res.classList.add('hidden'); res.innerHTML = '';
      const cut = document.getElementById('cutin');
      cut.className = 'cutin'; cut.innerHTML = '';
      document.getElementById('battle-banner').classList.remove('show');
      document.getElementById('battle-fx-layer').innerHTML = '';
      document.getElementById('battle-toast').classList.remove('show');
      const pauseBtn = document.getElementById('btn-pause');
      if (pauseBtn) { pauseBtn.classList.remove('on'); pauseBtn.textContent = '❚❚'; }
      this.waveTotal = this.mode === 'adventure' ? this.stage.waveCount : 1;
      this.arena = new global.DCArena(document.getElementById('arena'));
      this.arena.resize();
      this.allies = this.buildAllyUnits();
      if (!this.allies.length) {
        this.over = true;
        this.onEnd({ action: 'lobby', result: 'empty' });
        return;
      }
      this.buildWave();
      this.units = this.allies.concat(this.enemies);
      this.arena.addUnits(this.allies.concat(this.enemies));
      this.bindUi();
      this.renderSkillDock();
      this.updateHud(true);
      this.startLoop();
      if (this.mode === 'adventure') this.showBanner(`WAVE 1 / ${this.waveTotal}`, this.stage.name);
      else if (this.mode === 'tower') this.showBanner(`${this.floor}층`, '무한의 탑');
      else this.showBanner('WORLD BOSS', D.WORLD_BOSS.name);
    }

    /* ---------------- UI ---------------- */
    bindUi() {
      const el = (id) => document.getElementById(id);
      el('btn-battle-exit').onclick = () => { if (!this.over) this.finish('flee'); };
      this.autoBtn = el('btn-auto');
      this.speedBtn = el('btn-speed');
      this.autoBtn.classList.toggle('on', this.auto);
      this.autoBtn.onclick = () => {
        this.auto = !this.auto;
        this.autoBtn.classList.toggle('on', this.auto);
        DCAudio.play('click');
      };
      this.speedBtn.textContent = this.speed + 'x';
      this.speedBtn.classList.toggle('on', this.speed === 2);
      this.speedBtn.onclick = () => {
        this.speed = this.speed === 1 ? 2 : 1;
        DC.state.settings.speed = this.speed;
        DC.save();
        this.speedBtn.textContent = this.speed + 'x';
        this.speedBtn.classList.toggle('on', this.speed === 2);
        DCAudio.play('click');
      };
      el('btn-pause').onclick = () => {
        this.paused = !this.paused;
        el('btn-pause').classList.toggle('on', this.paused);
        el('btn-pause').textContent = this.paused ? '▶' : '❚❚';
      };
      this.renderPartyStrip();
    }

    renderPartyStrip() {
      const strip = document.getElementById('battle-party');
      strip.innerHTML = this.allies.map((u, i) => `
        <button class="party-chip" data-uid="${u.id}">
          <img src="${u.artPath}" alt="">
          <span class="pc-name">${u.name.split(' ')[0]}</span>
          <span class="pc-bar"><i style="width:100%"></i></span>
          <span class="pc-aw" style="height:0%"></span>
        </button>`).join('');
      strip.querySelectorAll('.party-chip').forEach((b) => {
        b.onclick = () => { this.select(b.dataset.uid); };
      });
      this.select(this.allies[0] ? this.allies[0].id : null);
    }

    select(id) {
      this.selected = id;
      document.querySelectorAll('.party-chip').forEach((c) => c.classList.toggle('sel', c.dataset.uid === id));
      this.renderSkillDock();
    }

    renderSkillDock() {
      const dock = document.getElementById('battle-skills');
      const u = this.allies.find((a) => a.id === this.selected && a.alive) || this.allies.find((a) => a.alive);
      if (!u) { dock.innerHTML = ''; return; }
      if (this.selected !== u.id) this.selected = u.id;
      const sk = u.skills;
      dock.innerHTML = `
        <button class="skill-btn a" data-k="a"><b>${sk.a.name}</b><i class="cd"></i></button>
        <button class="skill-btn b" data-k="b"><b>${sk.b.name}</b><i class="cd"></i></button>
        <button class="skill-btn u" data-k="u"><b>${sk.u.name}</b><i class="cd"></i><span class="aw"></span></button>`;
      dock.querySelectorAll('.skill-btn').forEach((b) => {
        b.onclick = () => this.queueSkill(u, b.dataset.k);
      });
    }

    queueSkill(u, k) {
      if (this.over || !u || !u.alive) return;
      if (this.auto) { this.toast('AUTO를 끄면 스킬을 예약할 수 있습니다'); return; }
      const ready = k === 'u' ? u.awaken >= 100 : (k === 'a' ? u.cdA <= 0 : u.cdB <= 0);
      if (!ready) { DCAudio.play('error'); this.toast(k === 'u' ? '각성 게이지가 부족합니다' : '아직 쿨타임입니다'); return; }
      u.queued = u.queued === k ? null : k;
      DCAudio.play('click');
      this.renderSkillDock();
    }

    toast(msg) {
      const t = document.getElementById('battle-toast');
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(this._toastT);
      this._toastT = setTimeout(() => t.classList.remove('show'), 1100);
    }

    showBanner(title, sub) {
      const b = document.getElementById('battle-banner');
      b.innerHTML = `<div class="bb-title">${title}</div><div class="bb-sub">${sub || ''}</div>`;
      b.classList.add('show');
      clearTimeout(this._banT);
      this._banT = setTimeout(() => b.classList.remove('show'), 1500 / this.speed);
    }

    updateHud(force) {
      const now = performance.now();
      if (!force && now - (this._hudAt || 0) < 60) return;
      this._hudAt = now;
      document.getElementById('battle-timer').textContent = Math.max(0, Math.ceil(this.timeLeft)) + 's';
      document.getElementById('battle-wave').textContent = this.mode === 'adventure'
        ? `WAVE ${Math.min(this.waveIndex + 1, this.waveTotal)}/${this.waveTotal}`
        : this.mode === 'tower' ? `${this.floor}F` : 'BOSS';

      // party chips
      this.allies.forEach((u) => {
        const chip = document.querySelector(`.party-chip[data-uid="${u.id}"]`);
        if (!chip) return;
        chip.classList.toggle('dead', !u.alive);
        chip.classList.toggle('queued', !!u.queued);
        const bar = chip.querySelector('.pc-bar i');
        bar.style.width = Math.max(0, (u.hp / u.maxHp) * 100) + '%';
        bar.style.background = u.hp / u.maxHp < 0.3 ? '#ff5c6c' : 'linear-gradient(90deg,#65f0b4,#39c9ff)';
        const aw = chip.querySelector('.pc-aw');
        aw.style.height = Math.min(100, u.awaken) + '%';
      });

      // enemy bars
      const eb = document.getElementById('battle-enemy-bars');
      if (this.enemies.some((e) => e.isWorldBoss)) {
        const b = this.enemies[0];
        eb.innerHTML = `<div class="boss-bar"><span>${b.name}</span><i><em style="width:${(b.hp / b.maxHp) * 100}%"></em></i>
          <b>${Math.round(b.hp).toLocaleString()} / ${b.maxHp.toLocaleString()}</b></div>`;
      } else {
        eb.innerHTML = this.enemies.map((e) => `
          <div class="enemy-bar ${e.alive ? '' : 'dead'}">
            <span>${e.name}</span><i><em style="width:${Math.max(0, (e.hp / e.maxHp) * 100)}%"></em></i>
          </div>`).join('');
      }

      // skill cooldowns
      const u = this.allies.find((a) => a.id === this.selected);
      if (u && !this.auto) {
        document.querySelectorAll('#battle-skills .skill-btn').forEach((b) => {
          const k = b.dataset.k;
          let ratio = 0, ready = true;
          if (k === 'u') { ratio = 1 - Math.min(1, u.awaken / 100); ready = u.awaken >= 100; }
          else {
            const cd = k === 'a' ? u.cdA : u.cdB;
            const max = k === 'a' ? u.skills.a.cd : u.skills.b.cd;
            ratio = cd / max; ready = cd <= 0;
          }
          b.classList.toggle('ready', ready);
          b.classList.toggle('queued', u.queued === k);
          const cdEl = b.querySelector('.cd');
          if (cdEl) cdEl.style.height = (ratio * 100) + '%';
        });
      }
      if (this.mode === 'boss') {
        const dmgEl = document.getElementById('battle-damage');
        dmgEl.textContent = this.totalDamage.toLocaleString();
      }
    }

    /* ---------------- loop ---------------- */
    startLoop() {
      this.lastTs = performance.now();
      const step = (ts) => {
        if (this.over) return;
        const dt = Math.min(0.05, (ts - this.lastTs) / 1000) * (this.paused ? 0 : 1);
        this.lastTs = ts;
        this.update(dt);
        this.rafId = requestAnimationFrame(step);
      };
      this.rafId = requestAnimationFrame(step);
    }

    update(dt) {
      if (this.over) return;
      const sdt = dt * this.speed;
      this.elapsed += sdt;
      this.timeLeft -= sdt;
      if (this.timeLeft <= 0) { this.finish(this.mode === 'boss' ? 'timeup' : 'lose'); return; }

      this.units.forEach((u) => {
        if (!u.alive) return;
        if (u.cdA > 0) u.cdA = Math.max(0, u.cdA - sdt);
        if (u.cdB > 0) u.cdB = Math.max(0, u.cdB - sdt);
        if (u.stun > 0) { u.stun = Math.max(0, u.stun - sdt); }
        if (u.dots.length) {
          u.dots.forEach((d) => {
            d.t -= sdt;
            d.acc = (d.acc || 0) + sdt;
            if (d.acc >= 1 && u.alive) {
              d.acc = 0;
              u.hp = Math.max(0, u.hp - d.dmg);
              this.popup(u, d.dmg.toLocaleString(), 'dmg');
              if (u.hp <= 0 && u.alive) { u.alive = false; this.onUnitDeath(u); this.checkDeath(); }
            }
          });
          u.dots = u.dots.filter((d) => d.t > 0);
        }
        u.buffs = u.buffs.filter((b) => { b.t -= sdt; return b.t > 0; });
        if (!u.busy && u.stun <= 0) {
          u.gauge = Math.min(GAUGE_MAX, u.gauge + u.spd * GAUGE_RATE * sdt);
          if (u.gauge >= GAUGE_MAX) this.act(u);
        }
      });
      this.updateHud(false);
    }

    aliveOf(side) { return (side === 'ally' ? this.allies : this.enemies).filter((u) => u.alive); }

    pickTarget(u) {
      const foes = this.aliveOf(u.side === 'ally' ? 'enemy' : 'ally');
      if (!foes.length) return null;
      const taunt = foes.find((f) => f.taunt > 0);
      if (taunt) return taunt;
      const front = foes.filter((f) => f.row === 'front');
      const pool = front.length ? front : foes;
      return pool[Math.floor(Math.random() * pool.length)];
    }

    act(u) {
      if (this.over || !u.alive) return;
      u.gauge = 0;
      const enemy = u.side === 'enemy';
      const foes = this.aliveOf(enemy ? 'ally' : 'enemy');
      if (!foes.length) return;

      let key = null;
      if (u.queued) {
        const ready = u.queued === 'u' ? u.awaken >= 100 : (u.queued === 'a' ? u.cdA <= 0 : u.cdB <= 0);
        if (ready) key = u.queued;
        u.queued = null;
      }
      if (!key && this.auto) {
        if (u.awaken >= 100) key = 'u';
        else if (u.cdB <= 0) key = 'b';
        else if (u.cdA <= 0) key = 'a';
      }
      if (key) this.cast(u, key);
      else this.basic(u);
    }

    basic(u) {
      const target = this.pickTarget(u);
      if (!target) return;
      u.busy = true;
      this.arena.lunge(u.id, target.pos.clone().setY(target.pos.y));
      const delay = 200 / this.speed;
      setTimeout(() => {
        if (this.over || !u.alive) { u.busy = false; return; }
        if (!target.alive) { u.busy = false; return; }
        const crit = Math.random() < u.crit;
        const dmg = this.damage(u, target, 1.0, crit);
        this.applyDamage(target, dmg, u, crit, 'hit');
        u.awaken = Math.min(100, u.awaken + 9);
        DCAudio.play(crit ? 'crit' : 'hit');
        u.busy = false;
        this.checkDeath();
      }, delay);
    }

    cast(u, key) {
      const sk = u.skills[key];
      if (!sk) { this.basic(u); return; }
      u.busy = true;
      if (key === 'a') u.cdA = u.skills.a.cd;
      if (key === 'b') u.cdB = u.skills.b.cd;
      if (key === 'u') u.awaken = 0;

      const isBig = key === 'u' || key === 'b';
      if (isBig) { this.cutin(u, sk, key); DCAudio.play(key === 'u' ? 'ultimate' : 'skill'); }
      else DCAudio.play('skill');

      const delay = (isBig ? 620 : 260) / this.speed;
      setTimeout(() => {
        if (this.over || !u.alive) { u.busy = false; return; }
        this.resolveSkill(u, sk, key);
        u.busy = false;
      }, delay);
    }

    /* resolve targets, damage, heals, buffs */
    resolveSkill(u, sk, key) {
      const foeSide = u.side === 'ally' ? 'enemy' : 'ally';
      const foes = this.aliveOf(foeSide);
      const allies = this.aliveOf(u.side);
      let targets = [];
      let healTargets = [];

      switch (sk.target) {
        case 'single': { const t = this.pickTarget(u); if (t) targets = [t]; break; }
        case 'all': targets = foes.slice(); break;
        case 'row': {
          const front = foes.filter((f) => f.row === 'front');
          targets = front.length ? front : foes.slice(0, 2);
          break;
        }
        case 'random3': {
          const pool = foes.slice();
          for (let i = 0; i < 3 && pool.length; i++) {
            const idx = Math.floor(Math.random() * pool.length);
            targets.push(pool.splice(idx, 1)[0]);
          }
          break;
        }
        case 'allyAll': healTargets = allies.slice(); break;
        default: targets = foes.slice(0, 1);
      }

      const visual = sk.visual || 'orb';
      const from = u.pos.clone();

      if (healTargets.length) {
        const heal = Math.round(u.atk * (sk.heal || 1.2));
        this.arena.effect(visual, from, healTargets.map((t) => t.pos.clone()), u.color);
        DCAudio.play('heal');
        healTargets.forEach((t) => {
          t.hp = Math.min(t.maxHp, t.hp + heal);
          this.popup(t, '+' + heal.toLocaleString(), 'heal');
        });
        if (sk.buff === 'atkUp') {
          allies.forEach((a) => a.buffs.push({ stat: 'atk', mul: 0.25, t: 10 }));
          this.popup(u, '공격력 UP', 'buff');
        }
        if (sk.teamShield) {
          allies.forEach((a) => { a.shield = Math.max(a.shield, Math.round(a.maxHp * sk.teamShield)); });
          this.popup(u, '보호막', 'buff');
        }
        if (sk.target === 'allyAll' && sk.target !== 'allyAll') { /* noop */ }
      }

      if (targets.length) {
        this.arena.effect(visual, from, targets.map((t) => t.pos.clone()), u.color);
        targets.forEach((t, i) => {
          setTimeout(() => {
            if (!t.alive || this.over) return;
            const crit = Math.random() < u.crit;
            const dmg = this.damage(u, t, sk.mult || 1, crit);
            this.applyDamage(t, dmg, u, crit, key);
            if (sk.dot) t.dots.push({ dmg: Math.round(dmg * sk.dot), t: 6 });
            if (sk.debuff === 'atkDown') t.buffs.push({ stat: 'atk', mul: -0.12, t: 8 });
          }, (isNaN(i) ? 0 : i) * 55 / this.speed);
        });
        if (key === 'u') { this.arena.flash(u.color, 0.35); this.arena.shake(0.7, 0.4); }
        else this.arena.shake(0.18, 0.12);
      }

      if (key === 'a' && u.role === 'tank') u.buffs.push({ stat: 'def', mul: 0.2, t: 6 });
      if (sk.teamShield && sk.target !== 'allyAll') {
        allies.forEach((a) => { a.shield = Math.max(a.shield, Math.round(a.maxHp * sk.teamShield)); });
      }
      this.checkDeath();
    }

    unitAtk(u) {
      let mul = 1;
      u.buffs.forEach((b) => { if (b.stat === 'atk') mul += b.mul; });
      return u.atk * Math.max(0.4, mul);
    }
    unitDef(u) {
      let mul = 1;
      u.buffs.forEach((b) => { if (b.stat === 'def') mul += b.mul; });
      return u.def * Math.max(0.4, mul);
    }

    damage(u, target, mult, crit) {
      const atk = this.unitAtk(u);
      const def = this.unitDef(target);
      const mitig = 600 / (600 + def * (u.isWorldBoss ? 1 : 1));
      let dmg = atk * mult * mitig * (0.94 + Math.random() * 0.14);
      if (crit) dmg *= 1.65;
      if (u.role === 'mage') dmg *= 1.14;
      return Math.max(1, Math.round(dmg));
    }

    applyDamage(target, dmg, source, crit, kind) {
      let remain = dmg;
      if (target.shield > 0) {
        const absorbed = Math.min(target.shield, remain);
        target.shield -= absorbed;
        remain -= absorbed;
        this.popup(target, '보호 ' + absorbed.toLocaleString(), 'shield');
      }
      target.hp = Math.max(0, target.hp - remain);
      const shown = remain > 0 ? remain : dmg;
      this.popup(target, (crit ? '★' : '') + shown.toLocaleString(), crit ? 'crit' : (kind === 'u' ? 'ult' : 'dmg'));
      this.arena.hitReact(target.id);
      if (source.side === 'ally') {
        this.totalDamage += shown;
        source.awaken = Math.min(100, source.awaken + 5);
      }
      if (target.hp <= 0 && target.alive) {
        target.alive = false;
        this.onUnitDeath(target);
        this.checkDeath();
      }
    }

    onUnitDeath(u) {
      u.alive = false;
      u.busy = false;
      this.arena.removeUnit(u.id);
      DCAudio.play(u.side === 'ally' ? 'lose' : 'crit');
      if (u.side === 'ally' && this.selected === u.id) {
        const next = this.allies.find((a) => a.alive);
        if (next) this.select(next.id);
      }
    }

    checkDeath() {
      if (this.over || this.waveClearPending) return;
      const allies = this.aliveOf('ally');
      const enemies = this.aliveOf('enemy');
      if (!allies.length) { this.finish('lose'); return; }
      if (!enemies.length) {
        if (this.waveIndex < this.waveTotal - 1) {
          this.nextWave();
        } else {
          this.finish('win');
        }
      }
    }

    async nextWave() {
      this.waveClearPending = true;
      this.waveIndex++;
      this.showBanner(`WAVE ${this.waveIndex + 1} / ${this.waveTotal}`, '적 증원!');
      await sleep(900 / this.speed);
      if (this.over) return;
      // remove old enemy sprites
      this.enemies.forEach((e) => this.arena.removeUnit(e.id));
      this.enemies = [];
      this.buildWave();
      this.units = this.allies.concat(this.enemies);
      this.arena.addUnits(this.enemies);
      // allies recover a little between waves
      this.allies.forEach((a) => { if (a.alive) { a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.4); a.gauge = Math.random() * 150; } });
      this.waveClearPending = false;
      this.updateHud(true);
    }

    cutin(u, sk, key) {
      const el = document.getElementById('cutin');
      el.className = 'cutin ' + (key === 'u' ? 'ult' : 'skill');
      el.style.setProperty('--c', u.color || '#7fd8ff');
      el.innerHTML = `
        <div class="cutin-bg"></div>
        <div class="cutin-art"><img src="${u.artPath}" alt=""></div>
        <div class="cutin-text">
          <span class="cutin-kind">${key === 'u' ? 'ULTIMATE' : 'SKILL'}</span>
          <span class="cutin-name">${u.name}</span>
          <span class="cutin-skill" style="color:${u.color}">${sk.name}</span>
        </div>`;
      el.classList.add('show');
      clearTimeout(this._cutT);
      this._cutT = setTimeout(() => el.classList.remove('show'), 780 / this.speed);
    }

    popup(unit, text, kind) {
      if (!this.arena) return;
      const p = unit.pos.clone();
      p.y += unit.isBoss || unit.isWorldBoss ? 3.2 : 1.3;
      const s = this.arena.project(p);
      if (!s.visible && !s) return;
      const layer = document.getElementById('battle-fx-layer');
      const d = document.createElement('div');
      d.className = 'dmg-num ' + (kind || 'dmg');
      d.textContent = text;
      d.style.left = s.x + 'px';
      d.style.top = s.y + 'px';
      d.style.setProperty('--dx', (Math.random() * 60 - 30).toFixed(0) + 'px');
      layer.appendChild(d);
      setTimeout(() => d.remove(), 1000);
    }

    /* ---------------- finish ---------------- */
    async finish(reason) {
      if (this.over) return;
      this.over = true;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      const S = DC.state;
      const win = reason === 'win';
      let reward = { gold: 0, ruby: 0 };
      let advance = null;

      if (win) {
        DCAudio.play('win');
        this.arena.flash(0xffd27a, 0.4);
        if (this.mode === 'adventure') {
          const st = this.stage;
          reward.gold = st.gold;
          const first = !S.progress.cleared[st.id];
          if (first) reward.ruby = st.firstRuby;
          else reward.ruby = Math.round(st.ruby * 0.4);
          S.progress.cleared[st.id] = true;
          S.progress.stage = Math.max(S.progress.stage, st.index + 1);
          S.achievements.stats.stageClear = Object.keys(S.progress.cleared).length;
          advance = st.index < D.STAGES.length - 1 ? D.STAGES[st.index + 1] : null;
        } else if (this.mode === 'tower') {
          reward.gold = Math.round(DC.state.gold * 0 + (2500 + this.floor * 900));
          reward.ruby = 30 + this.floor * 5;
          if (this.floor % 5 === 0) { reward.ruby += 120; reward.gold += 10000; }
          S.progress.tower = Math.max(S.progress.tower, this.floor + 1);
          S.progress.towerBest = Math.max(S.progress.towerBest, this.floor);
          S.achievements.stats.towerBest = Math.max(S.achievements.stats.towerBest || 0, this.floor);
        }
        DC.recordWin(this.mode);
        if (reward.gold) DC.gain('gold', reward.gold);
        if (reward.ruby) DC.gain('ruby', reward.ruby);
      } else {
        DCAudio.play('lose');
      }

      if (this.mode === 'boss') {
        const dmg = this.totalDamage;
        S.boss.attempts = Math.max(0, S.boss.attempts - 1);
        S.boss.damage += dmg;
        S.boss.best = Math.max(S.boss.best, dmg);
        S.boss.runs++;
        S.achievements.stats.bossDamage = Math.max(S.achievements.stats.bossDamage || 0, S.boss.damage);
        DC.bumpMission('boss');
        let tier = null;
        D.WORLD_BOSS.rewardTiers.forEach((t) => { if (S.boss.damage >= t.dmg) tier = t; });
        if (tier) { DC.gain('gold', tier.gold); DC.gain('ruby', tier.ruby); reward = { gold: tier.gold, ruby: tier.ruby }; }
        DC.save();
      }

      await sleep(700 / this.speed);
      this.showResult(reason, reward, advance);
    }

    showResult(reason, reward, advance) {
      const el = document.getElementById('battle-result');
      const win = reason === 'win';
      const boss = this.mode === 'boss';
      const title = boss ? '전투 종료' : win ? 'VICTORY' : reason === 'flee' ? 'RETREAT' : 'DEFEAT';
      const sub = boss ? `누적 피해 ${DC.state.boss.damage.toLocaleString()} · 최고 기록 ${DC.state.boss.best.toLocaleString()}` :
        win ? '차원 균열을 정화했습니다!' : reason === 'flee' ? '전장에서 후퇴했습니다.' : '파티가 전멸했습니다.';
      el.innerHTML = `
        <div class="result-card ${win || boss ? 'win' : 'lose'}">
          <div class="result-title">${title}</div>
          <div class="result-sub">${sub}</div>
          <div class="result-reward">
            ${reward && reward.gold ? `<span>🪙 ${reward.gold.toLocaleString()}</span>` : ''}
            ${reward && reward.ruby ? `<span>💎 ${reward.ruby.toLocaleString()}</span>` : ''}
            ${boss ? `<span>누적 ${DC.state.boss.damage.toLocaleString()}</span>` : ''}
          </div>
          <div class="result-buttons">
            ${advance && win ? `<button class="btn primary" id="btn-next-stage">다음 균열</button>` : ''}
            <button class="btn" id="btn-retry">${boss ? '다시 도전' : '다시 도전'}</button>
            <button class="btn ghost" id="btn-to-lobby">로비로</button>
          </div>
        </div>`;
      el.classList.remove('hidden');
      el.querySelector('#btn-to-lobby').onclick = () => { DCAudio.play('click'); this.onEnd({ action: 'lobby', result: reason }); };
      el.querySelector('#btn-retry').onclick = () => { DCAudio.play('click'); this.onEnd({ action: 'retry', result: reason }); };
      const next = el.querySelector('#btn-next-stage');
      if (next) next.onclick = () => { DCAudio.play('click'); this.onEnd({ action: 'next', stage: advance, result: reason }); };
    }

    destroy() {
      this.over = true;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (this.arena) this.arena.dispose();
      this.arena = null;
    }
  }

  global.DCBattle = Battle;
})(window);
