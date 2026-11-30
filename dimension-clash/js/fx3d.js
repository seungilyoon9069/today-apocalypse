/* =========================================================
   DIMENSION CLASH — Three.js arena & skill effects
   ========================================================= */
(function (global) {
  'use strict';

  const TEX = {};
  function loadTex(path) {
    if (TEX[path]) return TEX[path];
    const t = new THREE.TextureLoader().load(path, (tx) => { tx.needsUpdate = true; });
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    TEX[path] = t;
    return t;
  }

  function radialTexture(inner, outer) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grd.addColorStop(0, inner);
    grd.addColorStop(0.55, outer);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function ringTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(140,220,255,0.95)';
    g.lineWidth = 10;
    g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(120,80,255,0.55)';
    g.lineWidth = 26;
    g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  const Arena = class {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0x0a0620, 0.028);
      this.camera = new THREE.PerspectiveCamera(46, 2, 0.1, 120);
      this.camera.position.set(0, 7.4, 15.6);
      this.camera.lookAt(0, 1.8, 0);
      this.clock = new THREE.Clock();
      this.units = new Map();
      this.fx = [];
      this.shakeT = 0;
      this.shakeAmt = 0;
      this.t = 0;
      this.baseCam = new THREE.Vector3(0, 7.4, 15.6);
      this.build();
      this.running = true;
      this.resize();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    build() {
      const scene = this.scene;
      scene.add(new THREE.AmbientLight(0x9a8cd8, 1.05));
      const key = new THREE.DirectionalLight(0xffe6c0, 1.5);
      key.position.set(-4, 9, 6); scene.add(key);
      const rim = new THREE.DirectionalLight(0x66ccff, 1.1);
      rim.position.set(6, 5, -7); scene.add(rim);

      // platform
      const geo = new THREE.CylinderGeometry(11.5, 10.2, 1.1, 64);
      const mat = new THREE.MeshStandardMaterial({ color: 0x241a44, roughness: 0.72, metalness: 0.35 });
      const base = new THREE.Mesh(geo, mat);
      base.position.y = -0.6;
      scene.add(base);

      // glowing rune rings on the floor
      this.ringTex = ringTexture();
      const ringMat = new THREE.MeshBasicMaterial({ map: this.ringTex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(19, 19), ringMat);
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
      scene.add(ring);
      this.ring = ring;

      const innerRing = new THREE.Mesh(new THREE.RingGeometry(3.6, 3.9, 64), new THREE.MeshBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      innerRing.rotation.x = -Math.PI / 2; innerRing.position.y = 0.03;
      scene.add(innerRing); this.innerRing = innerRing;

      // grid lines
      const grid = new THREE.GridHelper(22, 22, 0x5b4bd6, 0x2a2060);
      grid.position.y = -0.01; grid.material.opacity = 0.28; grid.material.transparent = true;
      scene.add(grid);

      // floating particles
      const N = 260;
      const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const r = 4 + Math.random() * 14;
        const a = Math.random() * Math.PI * 2;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = Math.random() * 12 - 1;
        pos[i * 3 + 2] = Math.sin(a) * r;
      }
      const pgeo = new THREE.BufferGeometry();
      pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pmat = new THREE.PointsMaterial({ size: 0.16, color: 0x9fd8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
      this.particles = new THREE.Points(pgeo, pmat);
      scene.add(this.particles);

      // vertical gate pillars
      this.pillars = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(0.6, 4 + (i % 3), 0.6),
          new THREE.MeshStandardMaterial({ color: 0x1b1440, emissive: 0x3a2a90, emissiveIntensity: 0.6, roughness: 0.4, metalness: 0.6 })
        );
        m.position.set(Math.cos(a) * 12.5, 1.4, Math.sin(a) * 12.5);
        scene.add(m); this.pillars.push(m);
      }
      this.glowTex = radialTexture('rgba(255,255,255,0.95)', 'rgba(120,180,255,0.35)');
    }

    resize() {
      const w = this.canvas.clientWidth || 800;
      const h = this.canvas.clientHeight || 400;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.fov = w / h < 1.4 ? 54 : 44;
      this.camera.updateProjectionMatrix();
      this.vw = w; this.vh = h;
    }

    /* positions: allies on the left, enemies on the right */
    slotPos(side, row, rowIndex, rowCount) {
      const spread = rowCount <= 1 ? 0 : (rowCount - 1) * 3.0;
      const depth = row === 'back' ? -1.6 : 0.8;
      const z = -spread / 2 + rowIndex * 3.0 + depth;
      const x = side === 'ally' ? (row === 'front' ? -2.1 : -5.6) : (row === 'front' ? 2.1 : 5.6);
      return new THREE.Vector3(x, 1.3, z);
    }

    makeUnit(unit) {
      const tex = loadTex(unit.artPath);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      const spr = new THREE.Sprite(mat);
      const h = unit.isBoss ? 6.6 : (unit.row === 'back' ? 1.95 : 2.2);
      const w = h * (unit.artW / unit.artH);
      spr.scale.set(unit.side === 'enemy' ? -w : w, h, 1);
      spr.position.copy(unit.pos);
      spr.userData.baseY = unit.pos.y;
      // simple shadow blob under the sprite
      const sh = new THREE.Mesh(new THREE.CircleGeometry(unit.isBoss ? 2.2 : 0.72, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2;
      sh.position.set(unit.pos.x, 0.05, unit.pos.z);
      const ringCol = unit.side === 'ally' ? 0x5fe6ff : 0xff5c86;
      const ring = new THREE.Mesh(new THREE.RingGeometry(unit.isBoss ? 1.8 : 0.62, unit.isBoss ? 2.05 : 0.78, 28),
        new THREE.MeshBasicMaterial({ color: ringCol, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(unit.pos.x, 0.04, unit.pos.z);
      this.scene.add(ring);
      this.scene.add(sh);
      this.scene.add(spr);
      spr.userData.shadow = sh;
      spr.userData.ring = ring;
      return spr;
    }

    addUnits(units) {
      units.forEach((u) => {
        const spr = this.makeUnit(u);
        this.units.set(u.id, { spr, unit: u, t: Math.random() * 6 });
      });
    }

    removeUnit(id) {
      const rec = this.units.get(id);
      if (!rec) return;
      this.fadeOut(rec.spr, 0.45, () => {
        this.scene.remove(rec.spr);
        if (rec.spr.userData.shadow) this.scene.remove(rec.spr.userData.shadow);
        if (rec.spr.userData.ring) this.scene.remove(rec.spr.userData.ring);
      });
      this.units.delete(id);
    }

    fadeOut(obj, dur, cb) {
      const start = performance.now();
      const mat = obj.material;
      mat.transparent = true;
      const from = mat.opacity != null ? mat.opacity : 1;
      const tick = () => {
        const k = Math.min(1, (performance.now() - start) / (dur * 1000));
        mat.opacity = from * (1 - k);
        obj.position.y -= 0.02;
        if (k < 1) requestAnimationFrame(tick); else if (cb) cb();
      };
      tick();
    }

    /* ---------- effects ---------- */
    addFx(obj, ttl, onUpdate, onEnd) {
      this.fx.push({ obj, ttl, life: ttl, onUpdate, onEnd });
      this.scene.add(obj);
    }

    burst(pos, color, count, speed, size) {
      const n = count || 18;
      const geo = new THREE.BufferGeometry();
      const p = new Float32Array(n * 3);
      const v = [];
      for (let i = 0; i < n; i++) {
        p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z;
        const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI;
        const s = (speed || 4) * (0.4 + Math.random());
        v.push(new THREE.Vector3(Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s * 0.8 + 1.2, Math.sin(b) * Math.sin(a) * s));
      }
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      const mat = new THREE.PointsMaterial({ size: size || 0.22, color: color || 0xffd27a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, map: this.glowTex });
      const pts = new THREE.Points(geo, mat);
      this.addFx(pts, 0.65, (o, k, dt) => {
        const arr = o.geometry.attributes.position.array;
        for (let i = 0; i < n; i++) {
          arr[i * 3] += v[i].x * dt;
          arr[i * 3 + 1] += v[i].y * dt;
          arr[i * 3 + 2] += v[i].z * dt;
          v[i].y -= 6 * dt;
        }
        o.geometry.attributes.position.needsUpdate = true;
        o.material.opacity = 1 - k;
      });
    }

    flash(color, strength) {
      const mat = new THREE.MeshBasicMaterial({ color: color || 0xffffff, transparent: true, opacity: strength || 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), mat);
      plane.position.set(0, 4, 6);
      this.addFx(plane, 0.28, (o, k) => { o.material.opacity = (strength || 0.5) * (1 - k); });
    }

    shake(amount, dur) {
      this.shakeAmt = amount;
      this.shakeT = dur || 0.3;
    }

    ringPulse(pos, color, size, dur) {
      const mat = new THREE.MeshBasicMaterial({ map: this.ringTex, color: color || 0x7fd8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(pos.x, 0.08, pos.z);
      this.addFx(m, dur || 0.6, (o, k) => {
        const s = size * (0.3 + k);
        o.scale.set(s, s, 1);
        o.material.opacity = 0.9 * (1 - k);
      });
    }

    slashAt(pos, color) {
      const g = new THREE.PlaneGeometry(3.4, 3.4);
      const mat = new THREE.MeshBasicMaterial({ map: this.glowTex, color: color || 0xffe0a0, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
      const m = new THREE.Mesh(g, mat);
      m.position.copy(pos);
      m.position.z += 0.4;
      this.addFx(m, 0.36, (o, k) => {
        o.scale.setScalar(0.5 + k * 1.6);
        o.rotation.z = k * 1.4;
        o.material.opacity = 1 - k;
      });
      this.burst(pos, color || 0xffd27a, 12, 5, 0.2);
    }

    swingArc(from, to, color) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.2, 0)
      ]);
      const dir = new THREE.Vector3().subVectors(to, from);
      const mat = new THREE.MeshBasicMaterial({ color: color || 0xaad8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, dir.length(), 6, 1, true), mat);
      m.position.copy(from).add(dir.clone().multiplyScalar(0.5));
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      this.addFx(m, 0.3, (o, k) => { o.material.opacity = 0.9 * (1 - k); o.scale.x = o.scale.z = 1 - k * 0.6; });
    }

    effect(type, from, targets, color) {
      const t0 = targets && targets[0] ? targets[0] : from;
      switch (type) {
        case 'slash': {
          targets.forEach((p, i) => setTimeout(() => this.slashAt(p, color), i * 70));
          this.shake(0.25, 0.18);
          break;
        }
        case 'shock': {
          targets.forEach((p, i) => setTimeout(() => {
            this.ringPulse(p, color || 0xffb45c, 5, 0.55);
            this.burst(p, color || 0xffb45c, 14, 6, 0.24);
          }, i * 60));
          this.shake(0.5, 0.25);
          break;
        }
        case 'meteor': {
          targets.forEach((p, i) => setTimeout(() => this.meteor(p, color || 0xff7a3c), i * 110));
          this.shake(0.6, 0.35);
          break;
        }
        case 'laser': {
          targets.forEach((p, i) => setTimeout(() => this.beam(from, p, color || 0x7fe8ff), i * 60));
          break;
        }
        case 'wave': {
          this.wave(from, targets, color || 0x59c8ff);
          this.shake(0.45, 0.3);
          break;
        }
        case 'heal': {
          targets.forEach((p, i) => setTimeout(() => {
            this.ringPulse(p, 0x7dffb0, 3.2, 0.7);
            this.burst(new THREE.Vector3(p.x, p.y - 0.4, p.z), 0x9dffc4, 12, 3, 0.18);
          }, i * 60));
          break;
        }
        case 'orb':
        default: {
          targets.forEach((p, i) => setTimeout(() => this.orb(from, p, color || 0xc08cff), i * 80));
        }
      }
    }

    meteor(target, color) {
      const start = new THREE.Vector3(target.x - 3, 14, target.z + 3);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, map: this.glowTex });
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 12), mat);
      m.position.copy(start);
      const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.05, 5, 8, 1, true), mat.clone());
      trail.material.opacity = 0.5;
      trail.position.copy(start);
      this.addFx(m, 0.42, (o, k) => {
        o.position.lerpVectors(start, target, Math.min(1, k * 1.25));
        o.material.opacity = 1 - Math.max(0, (k - 0.8) * 5);
      }, () => {
        this.ringPulse(target, color, 8, 0.6);
        this.burst(target, color, 30, 9, 0.32);
        this.flash(color, 0.3);
      });
      this.addFx(trail, 0.42, (o, k) => { o.material.opacity = 0.45 * (1 - k); });
    }

    beam(from, target, color) {
      const dir = new THREE.Vector3().subVectors(target, from);
      const len = dir.length();
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, len, 8, 1, true), mat);
      core.position.copy(from).add(dir.clone().multiplyScalar(0.5));
      core.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, len, 8, 1, true), mat.clone());
      glow.material.opacity = 0.3;
      glow.position.copy(core.position); glow.quaternion.copy(core.quaternion);
      this.addFx(core, 0.3, (o, k) => { o.material.opacity = 0.95 * (1 - k); o.scale.x = o.scale.z = 1 - k * 0.7; });
      this.addFx(glow, 0.3, (o, k) => { o.material.opacity = 0.35 * (1 - k); });
      this.burst(target, color, 12, 5, 0.2);
      this.shake(0.2, 0.15);
    }

    wave(from, targets, color) {
      const target = targets[0] || from;
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.2, 8, 32), mat);
      m.position.copy(from);
      m.position.y = 1.2;
      m.rotation.y = Math.PI / 2;
      const start = from.clone();
      const end = target.clone();
      this.addFx(m, 0.5, (o, k) => {
        o.position.lerpVectors(start, end, k);
        o.scale.setScalar(1 + k * 2.2);
        o.material.opacity = 0.85 * (1 - k * 0.6);
      }, () => {
        this.ringPulse(end, color, 7, 0.6);
        this.burst(end, color, 26, 8, 0.28);
      });
    }

    orb(from, target, color) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, map: this.glowTex });
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), mat);
      m.position.copy(from);
      const start = from.clone();
      this.addFx(m, 0.35, (o, k) => {
        o.position.lerpVectors(start, target, k);
        o.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.8);
      }, () => {
        this.burst(target, color, 18, 6, 0.24);
        this.ringPulse(target, color, 3.4, 0.4);
      });
    }

    lunge(unitId, targetPos, back) {
      const rec = this.units.get(unitId);
      if (!rec) return;
      const spr = rec.spr;
      const home = spr.userData.home || spr.position.clone();
      spr.userData.home = home;
      const mid = new THREE.Vector3().lerpVectors(home, targetPos, 0.42);
      const start = performance.now();
      const dur = 220 / (global.DCBattle ? global.DCBattle.speedFactor() : 1);
      const tick = () => {
        const k = Math.min(1, (performance.now() - start) / dur);
        if (k < 0.5) spr.position.lerpVectors(home, mid, k * 2);
        else spr.position.lerpVectors(mid, home, (k - 0.5) * 2);
        if (k < 1) requestAnimationFrame(tick);
        else if (back) back();
      };
      tick();
    }

    hitReact(unitId) {
      const rec = this.units.get(unitId);
      if (!rec) return;
      const spr = rec.spr;
      const x0 = spr.position.x;
      const start = performance.now();
      const tick = () => {
        const k = Math.min(1, (performance.now() - start) / 160);
        spr.position.x = x0 + Math.sin(k * Math.PI * 3) * 0.22 * (1 - k);
        spr.material.color.setRGB(1, 0.6 + 0.4 * k, 0.6 + 0.4 * k);
        if (k < 1) requestAnimationFrame(tick);
        else { spr.position.x = x0; spr.material.color.setRGB(1, 1, 1); }
      };
      tick();
    }

    project(pos) {
      const v = pos.clone().project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * this.vw, y: (-v.y * 0.5 + 0.5) * this.vh, visible: v.z < 1 };
    }

    loop() {
      if (!this.running) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      this.t += dt;

      if (this.particles) {
        this.particles.rotation.y += dt * 0.05;
        this.particles.position.y = Math.sin(this.t * 0.5) * 0.3;
      }
      if (this.ring) this.ring.rotation.z += dt * 0.08;
      if (this.innerRing) this.innerRing.rotation.z -= dt * 0.25;

      this.units.forEach((rec) => {
        rec.t += dt;
        const base = rec.spr.userData.baseY;
        rec.spr.position.y = base + Math.sin(rec.t * 2.2) * 0.055 + (rec.unit.isBoss ? Math.sin(rec.t * 0.9) * 0.15 : 0);
        if (rec.spr.userData.shadow) rec.spr.userData.shadow.position.x = rec.spr.position.x;
        if (rec.spr.userData.ring) {
          rec.spr.userData.ring.position.x = rec.spr.position.x;
          rec.spr.userData.ring.material.opacity = 0.4 + Math.sin(rec.t * 2) * 0.12;
        }
      });

      // effects
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const f = this.fx[i];
        f.life -= dt;
        const k = 1 - Math.max(0, f.life) / f.ttl;
        if (f.onUpdate) f.onUpdate(f.obj, k, dt);
        if (f.life <= 0) {
          if (f.onEnd) f.onEnd();
          this.scene.remove(f.obj);
          if (f.obj.geometry && f.obj.geometry.dispose) f.obj.geometry.dispose();
          this.fx.splice(i, 1);
        }
      }

      // camera shake
      if (this.shakeT > 0) {
        this.shakeT -= dt;
        const a = this.shakeAmt * Math.max(0, this.shakeT);
        this.camera.position.x = this.baseCam.x + (Math.random() - 0.5) * a;
        this.camera.position.y = this.baseCam.y + (Math.random() - 0.5) * a;
      } else {
        this.camera.position.x += (this.baseCam.x - this.camera.position.x) * 0.2;
        this.camera.position.y += (this.baseCam.y - this.camera.position.y) * 0.2;
      }
      this.camera.lookAt(0, 1.6, 0);
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(this.loop);
    }

    dispose() {
      this.running = false;
      this.units.forEach((rec) => {
        this.scene.remove(rec.spr);
        if (rec.spr.userData.shadow) this.scene.remove(rec.spr.userData.shadow);
      });
      this.units.clear();
      this.fx.forEach((f) => this.scene.remove(f.obj));
      this.fx = [];
      this.renderer.dispose();
    }
  };

  global.DCArena = Arena;
})(window);
