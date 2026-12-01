/* 2D 관절(본) 애니메이션 뷰어 — Canvas 2D, 외부 라이브러리 없음 */
(() => {
  'use strict';
  const R = window.RIG;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const nameEl = document.getElementById('motionName');
  const boneBtn = document.getElementById('boneBtn');

  // ───────────────────────────── rig ─────────────────────────────
  const PIV = R.pivots;
  const BONES = {
    root:   { pivot: PIV.ground,     parent: null },
    pelvis: { pivot: PIV.pelvis,     parent: 'root' },
    torso:  { pivot: PIV.pelvis,     parent: 'pelvis' },
    head:   { pivot: PIV.neck,       parent: 'torso' },
    hair:   { pivot: PIV.hair,       parent: 'head' },
    armR:   { pivot: PIV.shoulder_r, parent: 'torso' },
    armL:   { pivot: PIV.shoulder_l, parent: 'torso' },
    hipR:   { pivot: PIV.hip_r,      parent: 'pelvis' },
    hipL:   { pivot: PIV.hip_l,      parent: 'pelvis' },
    kneeR:  { pivot: PIV.knee_r,     parent: 'hipR' },
    kneeL:  { pivot: PIV.knee_l,     parent: 'hipL' },
  };
  const BONE_ORDER = ['root', 'pelvis', 'torso', 'head', 'hair', 'armR', 'armL', 'hipR', 'kneeR', 'hipL', 'kneeL'];
  const ATTACH = {
    hair_back: 'hair', thigh_r: 'hipR', shin_r: 'kneeR', thigh_l: 'hipL', shin_l: 'kneeL',
    arm_r: 'armR', arm_l: 'armL', torso: 'torso', head: 'head',
  };
  // 그리기 순서: 다리 → 몸통 → 팔 → 뒷머리 → 머리 (팔이 몸통 앞으로 나와야 스윙이 보임)
  // 정강이는 허벅지 위에 그려 무릎 원형 캡 이음매가 자연스럽게 겹치게 한다.
  const DRAW = ['thigh_r', 'shin_r', 'thigh_l', 'shin_l', 'torso', 'hair_back', 'arm_r', 'arm_l', 'head'];
  const ORIGIN = PIV.ground;
  const BOX = {}, IMG = {};
  R.order.forEach(n => { BOX[n] = R.parts[n].box; });
  let ready = 0;
  R.order.forEach(n => {
    const im = new Image();
    im.onload = () => { ready++; if (n === 'head') sampleEyeSkin(); };
    im.src = R.parts[n].file;
    IMG[n] = im;
  });

  // ───────────────────────────── matrix math ─────────────────────────────
  const ID = [1, 0, 0, 1, 0, 0];
  const mul = (m, n) => [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
  const T = (x, y) => [1, 0, 0, 1, x, y];
  const Ss = (x, y) => [x, 0, 0, y, 0, 0];
  const Rt = a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; };
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

  // ───────────────────────────── pose helpers ─────────────────────────────
  const ZERO = () => {
    const p = {};
    BONE_ORDER.forEach(b => { p[b] = { a: 0, x: 0, y: 0, sx: 1, sy: 1 }; });
    return p;
  };
  const lerp = (a, b, k) => a + (b - a) * k;
  const lerpPose = (a, b, k) => {
    const o = {};
    for (const bone in b) {
      const A = a[bone] || { a: 0, x: 0, y: 0, sx: 1, sy: 1 }, B = b[bone];
      o[bone] = {
        a: lerp(A.a, B.a, k), x: lerp(A.x, B.x, k), y: lerp(A.y, B.y, k),
        sx: lerp(A.sx, B.sx, k), sy: lerp(A.sy, B.sy, k),
      };
    }
    return o;
  };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1); return t * t * (3 - 2 * t); };

  // 오른손은 바지 주머니에 넣은 포즈 — 어깨에서 흔들면 손이 주머니에서 빠져나온다.
  // 상체 체인(root→pelvis→torso) 회전을 상쇄해 손을 허리춤에 붙이고,
  // 상체가 옆으로 밀릴 때만 아주 미세하게 따라가게 한다.
  function plantArmR(p, extra) {
    const chain = p.root.a + p.pelvis.a + p.torso.a;
    p.armR.a = -chain * 0.92 + (extra || 0);
    p.armR.x = 0.55 * p.torso.x;
    p.armR.y = 0;
    return p;
  }
  // 무릎 굽힘은 정강이 '회전'이 아니라 '세로 원근 단축(sy)'으로 처리한다.
  // 파츠가 무릎 원형 캡을 축으로 돌기 때문에 어떤 각도에서도 이음매는 벌어지지 않는다.

  function keyPose(keys, t) {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const A = keys[i], B = keys[i + 1];
    let k = clamp((t - A.t) / ((B.t - A.t) || 1), 0, 1);
    k = k * k * (3 - 2 * k);
    const out = ZERO();
    for (const bone in out) {
      const a = A[bone] || {}, b = B[bone] || a;
      for (const f of ['a', 'x', 'y', 'sx', 'sy']) {
        const dv = (f === 'sx' || f === 'sy') ? 1 : 0;
        out[bone][f] = lerp(a[f] !== undefined ? a[f] : dv, b[f] !== undefined ? b[f] : dv, k);
      }
    }
    return out;
  }

  // ───────────────────────────── motions ─────────────────────────────
  const MOTIONS = {
    idle: {
      label: '대기 (Idle)',
      pose(t) {
        const p = ZERO();
        const b = Math.sin(t * 1.55), b2 = Math.sin(t * 1.55 - 0.62), sw = Math.sin(t * 0.82);
        p.root.y = -2 - 3.2 * b;
        p.root.a = 0.004 * sw;
        p.torso.a = 0.010 * b + 0.008 * sw;
        p.torso.sy = 1 + 0.008 * b;
        p.torso.sx = 1 - 0.005 * b;
        p.torso.x = 1.4 * sw;
        p.head.a = 0.028 * b2;
        p.head.x = 2.6 * sw;
        p.head.y = 1.4 * b2;
        p.hair.a = 0.055 * Math.sin(t * 1.12 - 0.4) + 0.02 * sw;
        p.hair.x = 2.0 * Math.sin(t * 1.05);
        p.kneeR.a = -0.012 - 0.008 * b;
        p.kneeL.a = 0.010 + 0.008 * b2;
        p.kneeR.sy = 1 - 0.004 * b;
        p.kneeL.sy = 1 - 0.004 * b2;
        p.armL.a = -0.045 * b2;
        p.armL.y = 1.2 * b;
        return plantArmR(p, 0.006 * b2);
      },
    },
    walk: {
      label: '걷기 (Walk)',
      pose(t) {
        const w = 6.1, ph = t * w, s = Math.sin(ph), c = Math.cos(ph);
        // 유각(발이 떨어지는) 구간: 다리가 뒤에서 앞으로 넘어갈 때만 들린다
        const swR = Math.max(0, c), swL = Math.max(0, -c);
        const eR = swR * swR * (3 - 2 * swR), eL = swL * swL * (3 - 2 * swL);
        const p = ZERO();
        // 정면/반측면 보행: 다리를 좌우로 꺾지 않는다. 세로 원근(sy) + 들어올림(y)만으로 앞으로 내딛는다.
        // · 허벅지·정강이를 같은 배율로 세로 압축 → 다리가 몸 앞(카메라 쪽)으로 누우며 짧아져 발이 뜬다
        //   (두 파츠를 같은 변환으로 줄이면 무릎 이음매 윤곽이 어긋나지 않아 팬츠에 이음선이 생기지 않는다)
        // · 무릎 회전은 쓰지 않는다(정면에서 정강이를 옆으로 꺾으면 다리가 바깥으로 벌어져 보임)
        // · 뒤쪽(왼) 다리는 원근상 단축·들림을 조금 덜 준다
        const FAR = 0.9, T_SY = 0.19, LIFT = 8;
        p.hipR.sy = 1 - T_SY * eR;
        p.hipL.sy = 1 - T_SY * FAR * eL;
        p.hipR.sx = 1 + 0.035 * eR;
        p.hipL.sx = 1 + 0.03 * FAR * eL;
        p.hipR.y = -LIFT * eR;
        p.hipL.y = -LIFT * FAR * eL;
        p.root.y = -3 - Math.abs(c) * 3.5;
        p.root.x = 2.6 * s;
        p.root.a = 0.016 * s;
        p.pelvis.a = -0.012 * s;
        p.torso.a = 0.05 + 0.030 * Math.sin(t * w * 2);
        p.torso.sy = 1 + 0.012 * c;
        p.torso.x = 2.2 * s;
        p.head.a = -0.035 + 0.035 * Math.sin(t * w * 2 + 0.5);
        p.head.x = -2.0 * s;
        p.hair.a = 0.10 * Math.sin(t * w - 0.9) + 0.07;
        p.hair.x = 4.0 * Math.sin(t * w - 1.2);
        // 왼팔만 자연스럽게 흔든다
        p.armL.a = 0.24 * s - 0.05;
        p.armL.y = 2.0 * c;
        return plantArmR(p, 0.010 * s);
      },
    },
    attack: {
      label: '공격 (Attack)', dur: 1.15,
      keys: [
        { t: 0.00 },
        { t: 0.12, root: { y: 3, x: -6 }, torso: { a: -0.04 }, head: { a: -0.02 }, armL: { a: -0.60 }, armR: { a: 0.10 }, hair: { a: -0.03 }, kneeR: { a: -0.05, sy: 0.99 }, kneeL: { a: 0.03 } },
        { t: 0.30, root: { y: -6, x: -18, a: -0.012 }, torso: { a: -0.11, x: -4 }, head: { a: -0.04 }, armL: { a: -1.55 }, armR: { a: 0.16 }, hair: { a: -0.08, x: -4 }, hipR: { a: -0.025 }, hipL: { a: 0.02 }, kneeR: { a: -0.10, sy: 0.94 }, kneeL: { a: 0.06, sy: 0.98 } },
        { t: 0.42, root: { y: -8, x: 48, a: 0.015 }, torso: { a: 0.15, x: 6 }, head: { a: 0.05 }, armL: { a: 0.32 }, armR: { a: 0.02 }, hair: { a: 0.14, x: 8 }, hipR: { a: -0.05, sy: 0.98 }, hipL: { a: 0.05, sy: 0.99 }, kneeR: { a: -0.13, sy: 0.90 }, kneeL: { a: 0.04, sy: 0.97 } },
        { t: 0.56, root: { y: -4, x: 44, a: 0.01 }, torso: { a: 0.10, x: 4 }, head: { a: 0.03 }, armL: { a: 0.14 }, hair: { a: 0.09, x: 5 }, hipR: { a: -0.035, sy: 0.99 }, hipL: { a: 0.04, sy: 0.99 }, kneeR: { a: -0.10, sy: 0.92 }, kneeL: { a: 0.03, sy: 0.98 } },
        { t: 0.80, root: { x: 16 }, torso: { a: 0.03 }, armL: { a: -0.02 }, hair: { a: 0.03, x: 2 }, kneeR: { a: -0.04, sy: 0.98 } },
        { t: 1.15 },
      ],
      pose(t) { const p = keyPose(this.keys, t); return plantArmR(p, p.armR.a * 0.12); },
      fx: [
        { t: 0.32, f: 'slash', dur: 0.40 },
        { t: 0.42, f: 'impact', dur: 0.32 },
        { t: 0.34, f: 'dust', dur: 0.30 },
      ],
    },
    skill: {
      label: '스킬 (Skill)', dur: 2.05,
      keys: [
        { t: 0.00 },
        { t: 0.16, root: { y: 5 }, torso: { a: 0.03 }, head: { a: 0.02 }, armR: { a: 0.18 }, armL: { a: -0.18 }, hair: { a: -0.03 }, kneeR: { a: -0.04, sy: 0.99 }, kneeL: { a: 0.04, sy: 0.99 } },
        { t: 0.40, root: { y: 30, sy: 0.98 }, torso: { a: 0.06, sy: 0.97, sx: 1.02 }, head: { a: 0.05 }, armR: { a: 0.50 }, armL: { a: -0.50 }, hipR: { a: -0.02, sy: 0.985 }, hipL: { a: 0.02, sy: 0.985 }, hair: { a: 0.06 }, kneeR: { a: -0.07, sy: 0.96 }, kneeL: { a: 0.07, sy: 0.96 } },
        { t: 0.56, root: { y: -62, sy: 1.02 }, torso: { a: -0.05, sy: 1.03, sx: 0.99 }, head: { a: -0.03 }, armR: { a: 0.95 }, armL: { a: -0.95 }, hipR: { a: -0.035, sy: 0.95 }, hipL: { a: 0.03, sy: 0.95 }, hair: { a: -0.16 }, kneeR: { a: -0.11, sy: 0.90 }, kneeL: { a: 0.11, sy: 0.90 } },
        { t: 0.76, root: { y: -96 }, torso: { a: -0.07, sy: 1.04 }, head: { a: -0.05 }, armR: { a: 1.35 }, armL: { a: -1.35 }, hipR: { a: -0.04, sy: 0.91 }, hipL: { a: 0.035, sy: 0.91 }, hair: { a: -0.24 }, kneeR: { a: -0.12, sy: 0.88 }, kneeL: { a: 0.12, sy: 0.88 } },
        { t: 1.02, root: { y: -92 }, torso: { a: -0.03, sy: 1.03 }, head: { a: -0.02 }, armR: { a: 1.30 }, armL: { a: -1.30 }, hipR: { a: -0.035, sy: 0.92 }, hipL: { a: 0.03, sy: 0.92 }, hair: { a: -0.12 }, kneeR: { a: -0.11, sy: 0.89 }, kneeL: { a: 0.11, sy: 0.89 } },
        { t: 1.24, root: { y: -52 }, torso: { a: 0.01, sy: 1.0 }, head: { a: 0.02 }, armR: { a: 0.75 }, armL: { a: -0.75 }, hipR: { a: -0.02, sy: 0.97 }, hipL: { a: 0.02, sy: 0.97 }, hair: { a: 0.12 }, kneeR: { a: -0.08, sy: 0.94 }, kneeL: { a: 0.08, sy: 0.94 } },
        { t: 1.42, root: { y: 32, sy: 0.96 }, torso: { a: 0.08, sy: 0.95, sx: 1.03 }, head: { a: 0.07 }, armR: { a: 0.42 }, armL: { a: -0.42 }, hipR: { a: -0.02, sy: 0.99 }, hipL: { a: 0.02, sy: 0.99 }, hair: { a: 0.18 }, kneeR: { a: -0.09, sy: 0.92 }, kneeL: { a: 0.09, sy: 0.92 } },
        { t: 1.64, root: { y: 6, sy: 1.01 }, torso: { a: 0.02, sy: 1.01 }, head: { a: 0.02 }, armR: { a: 0.12 }, armL: { a: -0.12 }, hipR: { a: -0.01 }, hipL: { a: 0.01 }, hair: { a: 0.05 }, kneeR: { a: -0.04, sy: 0.98 }, kneeL: { a: 0.04, sy: 0.98 } },
        { t: 2.05 },
      ],
      pose(t) { const p = keyPose(this.keys, t); return plantArmR(p, p.armR.a * 0.10); },
      fx: [
        { t: 0.18, f: 'charge', dur: 0.44 },
        { t: 0.54, f: 'burst', dur: 0.45 },
        { t: 0.62, f: 'rise', dur: 0.40 },
        { t: 1.40, f: 'shock', dur: 0.60 },
      ],
    },
    hit: {
      label: '피격 (Hit)', dur: 0.70,
      keys: [
        { t: 0.00 },
        { t: 0.05, root: { x: -40, a: -0.025, sy: 0.99 }, torso: { a: -0.19 }, head: { a: -0.10 }, armR: { a: -0.36 }, armL: { a: 0.40 }, hair: { a: 0.20 }, hipR: { a: 0.02, sy: 0.99 }, hipL: { a: -0.02, sy: 0.98 }, kneeR: { a: -0.05, sy: 0.98 }, kneeL: { a: 0.07, sy: 0.95 } },
        { t: 0.20, root: { x: -52, a: -0.018 }, torso: { a: -0.12 }, head: { a: -0.06 }, armR: { a: -0.18 }, armL: { a: 0.20 }, hair: { a: 0.11 }, hipR: { a: 0.015, sy: 0.99 }, hipL: { a: -0.015, sy: 0.97 }, kneeR: { a: -0.06, sy: 0.97 }, kneeL: { a: 0.08, sy: 0.94 } },
        { t: 0.42, root: { x: -14, a: -0.005 }, torso: { a: -0.03 }, head: { a: -0.01 }, armR: { a: -0.05 }, armL: { a: 0.06 }, hair: { a: 0.03 }, kneeR: { a: -0.03, sy: 0.99 }, kneeL: { a: 0.04, sy: 0.98 } },
        { t: 0.70 },
      ],
      pose(t) { const p = keyPose(this.keys, t); return plantArmR(p, p.armR.a * 0.16); },
      fx: [{ t: 0, f: 'hitflash', dur: 0.45 }],
    },
  };

  // ───────────────────────────── state ─────────────────────────────
  const S = {
    motion: 'idle', act: null, actT: 0, actFx: null,
    bone: false, t: 0, last: performance.now(),
    blinkClock: 0, blinkAt: 2.2, blinkStart: -10,
    followX: 0, followTarget: 0,
    shake: 0, flash: 0,
    dust: [], sparks: [], fx: [],
  };

  // ───────────────────────────── canvas sizing ─────────────────────────────
  let W = 800, H = 600, dpr = 1, scale = 0.6, cx = 400, feetY = 520;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    W = cv.clientWidth || window.innerWidth;
    H = cv.clientHeight || window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const portrait = H >= W;
    const landSmall = !portrait && H < 540;
    feetY = H * (landSmall ? 0.94 : portrait ? 0.86 : 0.9);
    const availH = feetY - (landSmall ? 18 : portrait ? 104 : 64);
    scale = Math.min(availH / (landSmall ? 1150 : 1200), (W * 0.94) / 560);
    cx = W * (landSmall ? 0.33 : 0.5);
  }
  window.addEventListener('resize', resize);

  // ───────────────────────────── background ─────────────────────────────
  const dustBg = [];
  for (let i = 0; i < 46; i++) {
    dustBg.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.8, s: 0.01 + Math.random() * 0.03, p: Math.random() * 6.28 });
  }
  function drawBackground(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a0d16'); g.addColorStop(0.55, '#080a11'); g.addColorStop(1, '#04050a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    const rgl = ctx.createRadialGradient(cx + S.followX * 0.6, feetY - 280, 10, cx + S.followX * 0.6, feetY - 240, Math.max(W, H) * 0.78);
    rgl.addColorStop(0, 'rgba(64,120,180,0.26)');
    rgl.addColorStop(0.45, 'rgba(40,60,120,0.11)');
    rgl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rgl; ctx.fillRect(0, 0, W, H);

    const fy = feetY + 4;
    const fg = ctx.createLinearGradient(0, fy - 40, 0, H);
    fg.addColorStop(0, 'rgba(80,150,200,0.00)');
    fg.addColorStop(0.2, 'rgba(90,170,220,0.10)');
    fg.addColorStop(1, 'rgba(8,16,30,0.6)');
    ctx.fillStyle = fg; ctx.fillRect(0, fy - 40, W, H - fy + 40);

    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = 'rgba(120,200,255,0.15)';
    ctx.lineWidth = 1;
    const scroll = (S.motion === 'walk' ? (t * 70) % 62 : (t * 8) % 62);
    for (let i = -9; i <= 9; i++) {
      const x = cx + S.followX * 0.75 + i * 62;
      ctx.beginPath(); ctx.moveTo(x, fy); ctx.lineTo(x + i * 30, H); ctx.stroke();
    }
    for (let i = 0; i < 10; i++) {
      const k = i / 9;
      const yy = fy + Math.pow(k, 1.9) * (H - fy) + (scroll / 9) * Math.pow(k, 1.2);
      if (yy > H) continue;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of dustBg) {
      const x = ((d.x + t * d.s * 0.7) % 1) * W;
      const y = (d.y * H + Math.sin(t * 0.5 + d.p) * 14) % H;
      const a = 0.08 + 0.16 * (0.5 + 0.5 * Math.sin(t * 0.9 + d.p));
      ctx.fillStyle = `rgba(150,215,255,${a})`;
      ctx.beginPath(); ctx.arc(x, y, d.r, 0, 6.2832); ctx.fill();
    }
    ctx.restore();

    const vg = ctx.createRadialGradient(W / 2, H * 0.52, Math.min(W, H) * 0.26, W / 2, H * 0.52, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.68)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  // ───────────────────────────── character ─────────────────────────────
  function baseMatrix(shx, shy) {
    return mul(mul(T(cx + S.followX + (shx || 0), feetY + (shy || 0)), Ss(scale, scale)), T(-ORIGIN[0], -ORIGIN[1]));
  }
  function worldMatrices(pose) {
    const out = {};
    for (const b of BONE_ORDER) {
      const bone = BONES[b], p = pose[b];
      const px = bone.pivot[0], py = bone.pivot[1];
      const local = mul(mul(T(p.x, p.y), mul(T(px, py), mul(Rt(p.a), Ss(p.sx, p.sy)))), T(-px, -py));
      out[b] = bone.parent ? mul(out[bone.parent], local) : local;
    }
    return out;
  }

  function drawShadow(pose, shx, shy) {
    const lift = Math.max(0, -(pose.root.y));
    const k = clamp(1 - lift / 220, 0.42, 1);
    const g = ctx.createRadialGradient(cx + S.followX + shx, feetY + shy, 4, cx + S.followX + shx, feetY + shy, 200 * scale * k);
    g.addColorStop(0, `rgba(0,0,0,${0.55 * k})`);
    g.addColorStop(0.55, `rgba(60,110,160,${0.13 * k})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx + S.followX + shx, feetY + shy, 200 * scale * k, 48 * scale * k, 0, 0, 6.2832);
    ctx.fill();
  }

  function drawParts(pose, M, BASE) {
    for (const name of DRAW) {
      const im = IMG[name];
      if (!im || !im.complete) continue;
      const m = mul(BASE, M[ATTACH[name]]);
      const b = BOX[name];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.drawImage(im, b[0], b[1], b[2], b[3]);
    }
    const bl = blinkAmount();
    if (bl > 0.01) drawBlink(bl, mul(BASE, M.head));
  }

  let EYE_SKIN = null;
  function sampleEyeSkin() {
    const head = IMG.head;
    if (!head || !head.complete || !head.naturalWidth) return;
    try {
      const c = document.createElement('canvas');
      c.width = head.naturalWidth; c.height = head.naturalHeight;
      const g2 = c.getContext('2d');
      g2.drawImage(head, 0, 0);
      const hb = BOX.head;
      const kx = head.naturalWidth / hb[2], ky = head.naturalHeight / hb[3];
      EYE_SKIN = R.eyes.map(e => {
        const [x, y, w, h] = e.box;
        const pts = [[x + w * 0.5, y - 12], [x + w * 0.5, y + h + 14], [x - 10, y + h * 0.45], [x + w + 10, y + h * 0.45]];
        let r = 0, g = 0, b = 0, n = 0;
        for (const [px, py] of pts) {
          const sx = Math.round((px - hb[0]) * kx), sy = Math.round((py - hb[1]) * ky);
          if (sx < 0 || sy < 0 || sx >= c.width || sy >= c.height) continue;
          const d = g2.getImageData(sx, sy, 1, 1).data;
          if (d[3] < 200 || d[0] < 150) continue;
          r += d[0]; g += d[1]; b += d[2]; n++;
        }
        if (!n) return [236, 200, 182];
        return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
      });
    } catch (_) { EYE_SKIN = null; }
  }

  function blinkAmount() {
    const k = (S.t - S.blinkStart) / 0.12;
    if (k < 0 || k > 1) return 0;
    return Math.sin(Math.PI * k);
  }

  function drawBlink(bl, m) {
    const head = IMG.head;
    if (!head || !head.complete) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    R.eyes.forEach((eye, i) => {
      const ex = eye.box[0], ey = eye.box[1], ew = eye.box[2], eh = eye.box[3];
      const ecx = eye.center[0], ecy = eye.center[1];
      const rw = ew * 0.44, rh = eh * 0.44;
      const sk0 = (EYE_SKIN && EYE_SKIN[i]) || [236, 200, 182];
      const sk = [Math.round(sk0[0] * 0.94), Math.round(sk0[1] * 0.93), Math.round(sk0[2] * 0.93)];
      const c0 = `rgba(${sk[0]},${sk[1]},${sk[2]},`;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ecx, ecy, rw, rh, 0, 0, 6.2832);
      ctx.clip();
      const g = ctx.createRadialGradient(ecx, ecy - rh * 0.3, rw * 0.15, ecx, ecy, rw * 1.05);
      g.addColorStop(0, c0 + `${0.92 + 0.07 * bl})`);
      g.addColorStop(0.72, c0 + `${0.9 + 0.09 * bl})`);
      g.addColorStop(1, c0 + '0)');
      ctx.fillStyle = g;
      ctx.fillRect(ecx - rw, ecy - rh, rw * 2, rh * 2);
      const sh = Math.max(2, eh * (1 - 0.9 * bl));
      ctx.globalAlpha = Math.min(1, bl * 1.7);
      ctx.drawImage(head, ex, ey, ew, eh, ex, ecy - sh / 2 + 3, ew, sh);
      ctx.restore();
    });
  }

  // ───────────────────────────── skeleton overlay ─────────────────────────────
  const JOINT_LABEL = {
    root: 'Root', pelvis: 'Pelvis', torso: 'Torso', head: 'Head',
    hair: 'Hair', armR: 'Arm.R', armL: 'Arm.L', hipR: 'Thigh.R', hipL: 'Thigh.L',
    kneeR: 'Knee.R', kneeL: 'Knee.L',
  };
  function drawSkeleton(pose, BASE, M) {
    const scr = b => apply(mul(BASE, M[b]), BONES[b].pivot[0], BONES[b].pivot[1]);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    for (const b of BONE_ORDER) {
      if (!BONES[b].parent) continue;
      const a = scr(BONES[b].parent), c = scr(b);
      ctx.strokeStyle = 'rgba(110,231,255,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke();
      const ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len > 18) {
        const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2;
        ctx.fillStyle = 'rgba(110,231,255,0.45)';
        ctx.beginPath();
        ctx.moveTo(mx + Math.cos(ang) * 7, my + Math.sin(ang) * 7);
        ctx.lineTo(mx + Math.cos(ang + 2.5) * 5, my + Math.sin(ang + 2.5) * 5);
        ctx.lineTo(mx + Math.cos(ang - 2.5) * 5, my + Math.sin(ang - 2.5) * 5);
        ctx.closePath(); ctx.fill();
      }
    }
    for (const b of BONE_ORDER) {
      const p = scr(b);
      ctx.beginPath(); ctx.arc(p[0], p[1], b === 'root' ? 6 : 4.2, 0, 6.2832);
      ctx.fillStyle = b === 'root' ? 'rgba(255,95,162,0.95)' : 'rgba(160,245,255,0.95)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,20,30,0.85)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    ctx.font = `600 ${Math.max(9, Math.round(11 * clamp(scale * 2.1, 0.85, 1.5)))}px system-ui,sans-serif`;
    ctx.fillStyle = 'rgba(200,248,255,0.92)';
    ctx.textAlign = 'center';
    for (const b of BONE_ORDER) {
      const p = scr(b);
      let dx = 0, dy = 17;
      if (b === 'head') { dx = 46; dy = 5; }
      else if (b === 'hair') { dx = 60; dy = 26; }
      else if (b === 'pelvis') dy = 40;
      else if (b === 'torso') dy = 20;
      else if (b === 'root') dy = 20;
      else if (b === 'kneeR') { dx = -40; dy = 16; }
      else if (b === 'kneeL') { dx = 40; dy = 16; }
      else if (b === 'hipR') { dx = -30; dy = 14; }
      else if (b === 'hipL') { dx = 30; dy = 14; }
      ctx.fillText(JOINT_LABEL[b], p[0] + dx, p[1] + dy);
    }
    ctx.textAlign = 'start';
  }

  // ───────────────────────────── effects ─────────────────────────────
  const METRIC = { cx: 0, cy: 0, h: 0, w: 0 };
  function charScreenMetrics() {
    METRIC.cx = cx + S.followX; METRIC.cy = feetY;
    METRIC.h = 1122 * scale; METRIC.w = 512 * scale;
    return METRIC;
  }
  function screen() { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }

  const FX = {
    slash(f, k) {
      const p = charScreenMetrics();
      const A = [p.cx + p.h * 0.38, p.cy - p.h * 0.50];
      const C = [p.cx + p.h * 0.03, p.cy - p.h * 0.60];
      const B = [p.cx - p.h * 0.40, p.cy - p.h * 0.04];
      const bez = (t) => [
        (1 - t) * (1 - t) * A[0] + 2 * (1 - t) * t * C[0] + t * t * B[0],
        (1 - t) * (1 - t) * A[1] + 2 * (1 - t) * t * C[1] + t * t * B[1],
      ];
      const fade = 1 - smooth(0.72, 1, k);
      const t1 = clamp(k * 1.3, 0, 1);
      const wmax = p.h * 0.05;
      const N = 28;
      screen(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      let prev = bez(0);
      for (let i = 1; i <= N; i++) {
        const tt = t1 * i / N;
        const q = bez(tt);
        const w = wmax * Math.sin(Math.PI * Math.min(1, 0.12 + tt * 0.9));
        const al = fade * (0.55 + 0.45 * (1 - tt));
        ctx.strokeStyle = `rgba(140,228,255,${0.42 * al})`;
        ctx.lineWidth = Math.max(1, w);
        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${0.8 * al})`;
        ctx.lineWidth = Math.max(1, w * 0.3);
        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
        prev = q;
      }
    },
    impact(f, k) {
      const p = charScreenMetrics();
      const x = p.cx - p.h * 0.40, y = p.cy - p.h * 0.04;
      const a = Math.sin(Math.PI * clamp(k * 1.2, 0, 1));
      const rr = p.h * 0.035 + p.h * 0.15 * k;
      screen(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, `rgba(255,255,255,${0.95 * a})`);
      g.addColorStop(0.4, `rgba(160,240,255,${0.45 * a})`);
      g.addColorStop(1, 'rgba(80,160,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = `rgba(230,250,255,${0.55 * a})`;
      ctx.lineWidth = Math.max(1.2, p.h * 0.005);
      for (let i = 0; i < 11; i++) {
        const ang = (i / 11) * 6.2832 + k * 1.2;
        const r0 = rr * 0.3, r1 = rr * (0.85 + 0.6 * ((i * 37) % 11) / 11);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0);
        ctx.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1);
        ctx.stroke();
      }
    },
    dust(f, k) {
      if (f.spawned) return;
      f.spawned = true;
      const p = charScreenMetrics();
      for (let i = 0; i < 12; i++) {
        S.dust.push({
          x: p.cx - p.w * 0.2 + Math.random() * p.w * 0.4, y: p.cy - 4,
          vx: (Math.random() - 0.5) * 130, vy: -30 - Math.random() * 80,
          life: 0, max: 0.5 + Math.random() * 0.4, r: 2 + Math.random() * 4,
        });
      }
    },
    charge(f, k) {
      const p = charScreenMetrics();
      screen(); ctx.globalCompositeOperation = 'lighter';
      const a = Math.min(1, k * 2.4) * (1 - Math.max(0, (k - 0.82) / 0.18));
      for (let i = 0; i < 3; i++) {
        const phase = (k * 1.9 + i / 3) % 1;
        const rr = p.h * (0.1 + 0.26 * phase);
        ctx.strokeStyle = `rgba(${130 + i * 40},${220 - i * 20},255,${0.35 * a * (1 - phase)})`;
        ctx.lineWidth = Math.max(1.5, p.h * 0.006);
        ctx.beginPath();
        ctx.ellipse(p.cx, p.cy - p.h * 0.34, rr, rr * 0.3, 0, 0, 6.2832);
        ctx.stroke();
      }
      if (!f.spawned) {
        f.spawned = true;
        for (let i = 0; i < 16; i++) {
          const ang = Math.random() * 6.2832;
          S.sparks.push({
            x: p.cx + Math.cos(ang) * p.w * 0.33, y: p.cy - p.h * 0.38 + Math.sin(ang) * p.h * 0.14,
            vx: -Math.cos(ang) * 70, vy: -Math.sin(ang) * 45 - 20,
            life: 0, max: 0.6 + Math.random() * 0.4, r: 1.5 + Math.random() * 2,
          });
        }
      }
    },
    burst(f, k) {
      const p = charScreenMetrics();
      screen(); ctx.globalCompositeOperation = 'lighter';
      const a = Math.sin(Math.PI * clamp(k * 1.4, 0, 1));
      const rr = p.h * (0.08 + 0.26 * k);
      const g = ctx.createRadialGradient(p.cx, p.cy - p.h * 0.12, 0, p.cx, p.cy - p.h * 0.12, rr);
      g.addColorStop(0, `rgba(255,255,255,${0.34 * a})`);
      g.addColorStop(0.35, `rgba(140,230,255,${0.18 * a})`);
      g.addColorStop(1, 'rgba(80,140,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.cx, p.cy - p.h * 0.12, rr, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = `rgba(200,250,255,${0.22 * a})`;
      ctx.lineWidth = Math.max(1.2, p.h * 0.006);
      ctx.beginPath(); ctx.ellipse(p.cx, p.cy - p.h * 0.12, p.h * (0.12 + 0.3 * k), p.h * (0.05 + 0.13 * k), 0, 0, 6.2832); ctx.stroke();
      if (!f.spawned) {
        f.spawned = true;
        for (let i = 0; i < 22; i++) {
          const ang = Math.random() * 6.2832;
          S.sparks.push({
            x: p.cx, y: p.cy - p.h * 0.14,
            vx: Math.cos(ang) * (140 + Math.random() * 220),
            vy: Math.sin(ang) * (110 + Math.random() * 200) - 110,
            life: 0, max: 0.55 + Math.random() * 0.5, r: 1.6 + Math.random() * 2.6,
          });
        }
      }
    },
    rise(f, k) {
      if (f.spawned) return;
      f.spawned = true;
      const p = charScreenMetrics();
      for (let i = 0; i < 18; i++) {
        S.sparks.push({
          x: p.cx + (Math.random() - 0.5) * p.w * 0.7,
          y: p.cy - Math.random() * p.h * 0.18,
          vx: (Math.random() - 0.5) * 30, vy: -170 - Math.random() * 200,
          life: 0, max: 0.7 + Math.random() * 0.5, r: 1.4 + Math.random() * 2.2,
        });
      }
    },
    shock(f, k) {
      const p = charScreenMetrics();
      screen(); ctx.globalCompositeOperation = 'lighter';
      const a = Math.max(0, 1 - k) * 0.8;
      const rr = p.w * (0.2 + 0.8 * Math.sqrt(k));
      ctx.strokeStyle = `rgba(150,235,255,${a})`;
      ctx.lineWidth = Math.max(2, p.h * 0.012 * (1 - k * 0.6));
      ctx.beginPath(); ctx.ellipse(p.cx, p.cy, rr, rr * 0.24, 0, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${a * 0.5})`;
      ctx.lineWidth = Math.max(1, p.h * 0.004);
      ctx.beginPath(); ctx.ellipse(p.cx, p.cy, rr * 0.7, rr * 0.16, 0, 0, 6.2832); ctx.stroke();
      const g = ctx.createRadialGradient(p.cx, p.cy, 0, p.cx, p.cy, rr);
      g.addColorStop(0, `rgba(120,220,255,${0.2 * a})`);
      g.addColorStop(1, 'rgba(120,220,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(p.cx, p.cy, rr, rr * 0.26, 0, 0, 6.2832); ctx.fill();
      if (!f.spawned) {
        f.spawned = true;
        for (let i = 0; i < 16; i++) {
          const ang = Math.random() * 6.2832;
          S.dust.push({
            x: p.cx + Math.cos(ang) * p.w * 0.12, y: p.cy - 2,
            vx: Math.cos(ang) * (90 + Math.random() * 140), vy: -20 - Math.random() * 60,
            life: 0, max: 0.55 + Math.random() * 0.4, r: 2 + Math.random() * 5,
          });
        }
      }
    },
    hitflash(f, k) {
      S.flash = Math.max(S.flash, (1 - k) * 0.8);
      S.shake = Math.max(S.shake, (1 - k) * 1);
    },
  };

  function spawnFx(name, dur) { S.fx.push({ name, t: 0, dur: dur || 0.42, spawned: false }); }

  function updateFx(dt) {
    for (let i = S.fx.length - 1; i >= 0; i--) {
      const f = S.fx[i];
      f.t += dt;
      const k = clamp(f.t / f.dur, 0, 1);
      if (FX[f.name]) { ctx.save(); FX[f.name](f, k); ctx.restore(); }
      if (k >= 1) S.fx.splice(i, 1);
    }
    for (let i = S.dust.length - 1; i >= 0; i--) {
      const d = S.dust[i];
      d.life += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 140 * dt; d.vx *= 0.98;
      if (d.life > d.max) S.dust.splice(i, 1);
    }
    for (let i = S.sparks.length - 1; i >= 0; i--) {
      const d = S.sparks[i];
      d.life += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= 0.96; d.vy *= 0.98;
      if (d.life > d.max) S.sparks.splice(i, 1);
    }
  }

  function drawParticles() {
    screen();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of S.dust) {
      const a = 1 - d.life / d.max;
      ctx.fillStyle = `rgba(190,215,235,${0.28 * a})`;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r * (1 + d.life * 1.4), 0, 6.2832); ctx.fill();
    }
    for (const d of S.sparks) {
      const a = 1 - d.life / d.max;
      ctx.fillStyle = `rgba(200,248,255,${0.85 * a})`;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r * (0.6 + a), 0, 6.2832); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ───────────────────────────── loop ─────────────────────────────
  function updateBadge(name) {
    nameEl.textContent = MOTIONS[name].label;
    document.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === name));
  }

  function currentPose(dt) {
    const base = MOTIONS[S.motion].pose(S.t);
    if (!S.act) return base;
    const m = MOTIONS[S.act];
    S.actT += dt;
    const t = S.actT;
    if (!S.actFx) S.actFx = m.fx.map(() => false);
    m.fx.forEach((f, i) => {
      if (!S.actFx[i] && t >= f.t) { S.actFx[i] = true; spawnFx(f.f, f.dur); }
    });
    if (t >= m.dur) {
      S.act = null; S.actT = 0; S.actFx = null;
      updateBadge(S.motion);
      return base;
    }
    const w = smooth(0, 0.07, t) * (1 - smooth(m.dur - 0.22, m.dur, t));
    return lerpPose(base, m.pose(t), w);
  }

  function tick(dt) {
    S.t += dt;

    if (cv.clientWidth !== lastW || cv.clientHeight !== lastH) {
      lastW = cv.clientWidth; lastH = cv.clientHeight; resize();
    }

    S.blinkClock += dt;
    if (S.blinkClock > S.blinkAt) { S.blinkStart = S.t; S.blinkClock = 0; S.blinkAt = 2.2 + Math.random() * 3.4; }

    S.followX += (S.followTarget - S.followX) * Math.min(1, dt * 6);

    const pose = currentPose(dt);

    S.shake = Math.max(0, S.shake - dt * 2.4);
    S.flash = Math.max(0, S.flash - dt * 2.6);
    const sh = S.shake * S.shake;
    const shx = (Math.random() - 0.5) * 24 * sh;
    const shy = (Math.random() - 0.5) * 16 * sh;

    screen();
    drawBackground(S.t);

    const BASE = baseMatrix(shx, shy);
    const M = worldMatrices(pose);
    drawShadow(pose, shx, shy);
    drawParts(pose, M, BASE);
    if (S.bone) drawSkeleton(pose, BASE, M);
    updateFx(dt);
    drawParticles();

    if (S.flash > 0.01) {
      screen();
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.08, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, `rgba(255,70,90,${0.22 * S.flash})`);
      g.addColorStop(0.6, `rgba(255,20,50,${0.4 * S.flash})`);
      g.addColorStop(1, `rgba(120,0,20,${0.55 * S.flash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  }

  let running = true;
  function loop(now) {
    const dt = Math.min(0.05, (now - S.last) / 1000) || 0.016;
    S.last = now;
    if (running) tick(dt);
    requestAnimationFrame(loop);
  }

  // ───────────────────────────── input ─────────────────────────────
  function setMotion(name) {
    if (!MOTIONS[name]) return;
    if (name === 'attack' || name === 'skill' || name === 'hit') {
      S.act = name; S.actT = 0; S.actFx = null;
    } else {
      S.motion = name;
    }
    updateBadge(name);
  }

  document.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => setMotion(b.dataset.m)));
  boneBtn.addEventListener('click', () => {
    S.bone = !S.bone;
    boneBtn.classList.toggle('on', S.bone);
    boneBtn.setAttribute('aria-pressed', String(S.bone));
  });
  window.addEventListener('keydown', e => {
    const map = { '1': 'idle', '2': 'walk', '3': 'attack', '4': 'skill', '5': 'hit' };
    if (map[e.key]) setMotion(map[e.key]);
    if (e.key === 'b' || e.key === 'B') boneBtn.click();
  });

  let dragging = false;
  cv.addEventListener('pointerdown', e => {
    dragging = true;
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    S.followTarget = clamp(e.clientX - W * 0.5, -W * 0.24, W * 0.24);
  });
  cv.addEventListener('pointermove', e => {
    if (!dragging) return;
    S.followTarget = clamp(e.clientX - W * 0.5, -W * 0.24, W * 0.24);
  });
  cv.addEventListener('pointerup', () => { dragging = false; });
  cv.addEventListener('pointercancel', () => { dragging = false; });

  let lastW = cv.clientWidth, lastH = cv.clientHeight;
  resize();
  requestAnimationFrame(loop);

  window.__spine = {
    S, setMotion, MOTIONS, ready: () => ready, R,
    eyeSkin: () => EYE_SKIN,
    pause() { running = false; },
    play() { running = true; S.last = performance.now(); },
    step(dt) { running = false; tick(dt); },
  };
})();
