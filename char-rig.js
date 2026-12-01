/* 2D 관절(본) 리깅 — 투데이 아포칼립스 플레이어 캐릭터
 * ─────────────────────────────────────────────────────────────
 *  · 기존 256×256 캐릭터 PNG를 그대로 잘라 9개 파츠로 나눠 그립니다.
 *    (그림을 새로 그리지 않고, 이미 있는 그림의 픽셀만 관절로 움직입니다)
 *  · 부모→자식 뼈대(어깨·허리·무릎) 행렬로 숨쉬기 / 걷기 / 공격 / 피격을 만듭니다.
 *  · 무기 손(손목)까지 2관절 IK 팔을 그려 어깨-팔꿈치-손목이 이어지게 합니다.
 *
 *  좌표계: 원본 그림과 같은 256×256 (캐릭터 상자는 화면에서 128px)
 */
(function (root) {
  'use strict';

  // ── 캐릭터별 뼈대 (256 기준) ─────────────────────────────────
  //  neck    : 목(머리 회전축)
  //  pelvis  : 허리(상체 회전축)
  //  hip/knee: 다리 관절
  //  thigh/shin: 잘라 낼 사각형 [x, y, w, h]  (겹치게 잘라 이음새를 덮습니다)
  const RIGS = {
    char1: {
      neck: [128, 106], pelvis: [129, 197],
      legA: { hip: [111, 197], knee: [111, 229], x0: 82, x1: 127 },
      legB: { hip: [145, 197], knee: [144, 231], x0: 127, x1: 176 },
      arm: { shoulder: [157, 120], upper: 21, fore: 20, w: 13 },
    },
    char2: {
      neck: [131, 117], pelvis: [129, 193],
      legA: { hip: [117, 193], knee: [116, 227], x0: 88, x1: 131 },
      legB: { hip: [144, 193], knee: [143, 229], x0: 131, x1: 170 },
      arm: { shoulder: [156, 130], upper: 21, fore: 20, w: 13 },
    },
    char3: {
      neck: [128, 109], pelvis: [130, 200],
      legA: { hip: [110, 200], knee: [109, 231], x0: 80, x1: 131 },
      legB: { hip: [153, 200], knee: [152, 233], x0: 131, x1: 178 },
      arm: { shoulder: [160, 124], upper: 21, fore: 20, w: 13 },
    },
    char4: {
      neck: [128, 105], pelvis: [130, 192],
      legA: { hip: [114, 192], knee: [113, 226], x0: 85, x1: 130 },
      legB: { hip: [147, 192], knee: [146, 228], x0: 130, x1: 174 },
      arm: { shoulder: [158, 119], upper: 21, fore: 20, w: 13 },
    },
    char5: {
      neck: [128, 109], pelvis: [130, 197],
      legA: { hip: [112, 197], knee: [111, 229], x0: 82, x1: 130 },
      legB: { hip: [145, 197], knee: [145, 231], x0: 130, x1: 176 },
      arm: { shoulder: [159, 123], upper: 21, fore: 20, w: 13 },
    },
    // ── 2026-12-01 추가 캐릭터 (char6 흰 가운 / char7 검은 크롭 점퍼 / char8 베이지 후드) ──
    char6: {
      neck: [128, 108], pelvis: [128, 208],
      legA: { hip: [115, 208], knee: [115, 240], x0: 88, x1: 130 },
      legB: { hip: [141, 208], knee: [141, 240], x0: 130, x1: 166 },
      arm: { shoulder: [156, 122], upper: 22, fore: 21, w: 12 },
    },
    char7: {
      neck: [128, 156], pelvis: [126, 186],
      legA: { hip: [107, 186], knee: [107, 228], x0: 88, x1: 126 },
      legB: { hip: [142, 186], knee: [143, 228], x0: 126, x1: 166 },
      arm: { shoulder: [154, 170], upper: 22, fore: 21, w: 12 },
    },
    char8: {
      neck: [124, 126], pelvis: [126, 190],
      legA: { hip: [107, 190], knee: [107, 234], x0: 90, x1: 126 },
      legB: { hip: [143, 190], knee: [143, 234], x0: 126, x1: 160 },
      arm: { shoulder: [152, 140], upper: 22, fore: 21, w: 12 },
    },
  };
  // 다리 파츠 사각형: 허벅지는 무릎 조금 아래까지, 정강이는 무릎 조금 위부터
  // (겹친 부분은 허벅지가 위에 그려져 이음새가 보이지 않습니다)
  for (const key in RIGS) {
    const r = RIGS[key];
    for (const s of ['legA', 'legB']) {
      const L = r[s], ky = L.knee[1], hy = L.hip[1], w = L.x1 - L.x0;
      L.thigh = [L.x0, hy - 11, w, (ky + 3) - (hy - 11)];
      L.shin = [L.x0, ky - 6, w, 264 - (ky - 6)];
    }
  }
  // 머리·몸통은 목/허리 기준으로 잘라 냅니다 (겹치게 잘라 이음새를 가립니다)
  function partsOf(r) {
    const [nx, ny] = r.neck, [px, py] = r.pelvis;
    return {
      head: [nx - 74, 0, 148, ny + 14],                       // 턱 조금 아래까지
      torso: [px - 62, ny + 1, 124, (py - ny) + 24],           // 목 바로 아래 ~ 골반 아래
    };
  }

  // ── 행렬 (a,b,c,d,e,f) ──────────────────────────────────────
  const ID = [1, 0, 0, 1, 0, 0];
  const mul = (m, n) => [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
  const T = (x, y) => [1, 0, 0, 1, x, y];
  const S = (x, y) => [x, 0, 0, y, 0, 0];
  const R = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; };
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const easeOut = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
  const Z = () => ({ a: 0, x: 0, y: 0, sx: 1, sy: 1 });

  // 뼈대 정의: 이름 → { 축(그림 좌표), 부모 }
  function bonesOf(r) {
    const P = partsOf(r);
    return {
      P,
      order: ['root', 'torso', 'head', 'legA', 'kneeA', 'legB', 'kneeB'],
      bone: {
        root: { pivot: [r.pelvis[0], 255], parent: null },
        torso: { pivot: r.pelvis, parent: 'root' },
        head: { pivot: r.neck, parent: 'torso' },
        legA: { pivot: r.legA.hip, parent: 'root' },
        kneeA: { pivot: r.legA.knee, parent: 'legA' },
        legB: { pivot: r.legB.hip, parent: 'root' },
        kneeB: { pivot: r.legB.knee, parent: 'legB' },
      },
    };
  }

  // ── 자세 계산 ───────────────────────────────────────────────
  //  st: { state, time(ms), speed(0..1), stride, action:{name,t,dur}, ranged, ctrl, climb }
  function pose(r, st) {
    const p = { root: Z(), torso: Z(), head: Z(), legA: Z(), kneeA: Z(), legB: Z(), kneeB: Z() };
    const t = (st.time || 0) / 1000;
    const k = clamp(st.speed || 0, 0, 1);              // 걷기 정도
    const br = Math.sin(t * 1.62);                     // 숨쉬기
    const sw = Math.sin(t * 0.81);                     // 좌우 무게 이동
    const state = st.state || 'idle';
    const act = st.action && st.action.t != null ? st.action : null;
    const ap = act ? clamp(act.t / (act.dur || 600), 0, 1) : 0;

    // ── 기본: 숨쉬기 ──
    p.root.y = -0.9 - 1.5 * br;
    p.root.x = 0.8 * sw;
    p.torso.sy = 1 + 0.011 * br;
    p.torso.sx = 1 - 0.008 * br;
    p.torso.a = 0.008 * br * 0.4 + 0.011 * sw;
    p.torso.x = 0.9 * sw;
    p.head.a = -0.016 * Math.sin(t * 1.62 - 0.7);
    p.head.y = 0.7 * Math.sin(t * 1.62 - 0.5);
    p.head.x = 1.3 * sw;
    p.kneeA.sy = 1 - 0.006 * br;
    p.kneeB.sy = 1 - 0.006 * Math.sin(t * 1.62 - 0.3);

    // ── 걷기: 무릎 굽힘(정강이 세로 단축) + 발 들기 (좌우 쏠림 없이 자연스럽게) ──
    if (k > 0.01 && state !== 'climb') {
      const ph = st.stride || 0;
      const s = Math.sin(ph), c = Math.cos(ph);
      const swingA = Math.max(0, c), swingB = Math.max(0, -c);
      const eA = swingA * swingA * (3 - 2 * swingA), eB = swingB * swingB * (3 - 2 * swingB);
      const LIFT = 8.0, BEND = 0.28;
      p.legA.y = -LIFT * eA * k;
      p.kneeA.sy = 1 - BEND * eA * k;
      p.legB.y = -LIFT * eB * k;
      p.kneeB.sy = 1 - BEND * eB * k;
      // 땅에 붙은(디딤) 다리는 그대로 — 발이 바닥에서 떨어지지 않게 합니다
      p.root.y = -1.0 - Math.abs(c) * 1.4 * k;
      p.root.x = 0.3 * s * k;
      p.root.a = 0.008 * s * k;
      p.torso.a = 0.045 * k + 0.015 * Math.sin(2 * ph) * k;
      p.torso.x = 0.4 * s * k;
      p.torso.y = 0.8 * Math.cos(2 * ph) * k;
      p.torso.sy = 1 + 0.010 * c * k;
      p.head.a = -0.035 * k + 0.015 * Math.sin(2 * ph + 0.5) * k;
      p.head.x = -0.3 * s * k;
      p.head.y = -0.5 * Math.cos(2 * ph) * k;
    }

    // ── 오르기(사다리): 두 다리를 번갈아 굽혀 오릅니다 ──
    if (state === 'climb') {
      const ph = t * 7.4, s = Math.sin(ph);
      p.legA.y = -5.5 - 4.5 * s; p.kneeA.sy = 1 - 0.20 * (0.5 + 0.5 * s);
      p.legB.y = -5.5 + 4.5 * s; p.kneeB.sy = 1 - 0.20 * (0.5 - 0.5 * s);
      p.root.y = 1.2 * Math.sin(ph * 2);
      p.torso.a = 0.06;
    }

    // ── 공격 ──
    if (state === 'attack' && act) {
      const p2 = ap, rng = !!st.ranged;
      if (rng) {                                   // 총: 어깨가 뒤로 밀리는 반동
        const rc = Math.exp(-(act.t || 0) / 105) * (1 - ap * 0.25);
        p.torso.x = -3.4 * rc; p.torso.a = -0.035 * rc;
        p.head.x = -1.6 * rc; p.head.a = 0.022 * rc;
        p.kneeA.sy = 1 - 0.05 * rc; p.kneeB.sy = 1 - 0.04 * rc;
        p.root.x = -1.5 * rc;
      } else {                                      // 근접: 힘 모으고(뒤) → 내리치고(앞)
        let lean = 0, step = 0;
        if (p2 < 0.237) { const e = easeOut(p2 / 0.237); lean = -0.11 * e; step = -3.5 * e; }
        else if (p2 < 0.395) { const q = easeOut((p2 - 0.237) / 0.158); lean = lerp(-0.11, 0.13, q); step = lerp(-3.5, 7.5, q); }
        else if (p2 < 0.55) { lean = 0.13; step = 7.5; }
        else { const q = smooth(clamp((p2 - 0.55) / 0.45, 0, 1)); lean = lerp(0.13, 0, q); step = lerp(7.5, 0, q); }
        p.torso.a = lean; p.torso.x = step; p.head.a = -lean * 0.55; p.head.x = step * 0.35;
        p.root.x = step * 0.30;
        p.kneeA.sy = 1 - 0.09 * Math.max(0, -lean) * 3; p.kneeB.sy = 1 - 0.09 * Math.max(0, lean) * 3;
        p.legA.y = -1.5 * Math.max(0, lean) * 3; p.legB.y = -1.0 * Math.max(0, -lean) * 3;
      }
    }

    // ── 점프 · 착지 ──
    if (state === 'hop') {
      const t2 = act ? act.t : 0;
      let bend = 0;
      if (t2 < 140) bend = smooth(t2 / 140);                    // 웅크리기
      else if (t2 < 620) bend = Math.sin(Math.PI * (t2 - 140) / 480) * 0.35;   // 공중: 다리 살짝 접기
      else bend = Math.exp(-((t2 - 620) / 180) * 3) * 0.9;      // 착지
      p.kneeA.sy = 1 - 0.26 * bend; p.kneeB.sy = 1 - 0.26 * bend;
      p.legA.y = 2.2 * bend; p.legB.y = 2.2 * bend;
      p.torso.a = 0.03 * bend; p.head.a = -0.02 * bend;
    }
    if (state === 'land') {
      const q = clamp((act ? act.t : 0) / (act ? act.dur : 320), 0, 1);
      const bend = Math.exp(-q * 4) * Math.cos(q * 9) * (st.land || 1);
      p.kneeA.sy = 1 - 0.22 * bend; p.kneeB.sy = 1 - 0.22 * bend;
      p.legA.y = 2 * bend; p.legB.y = 2 * bend;
      p.torso.a = 0.05 * bend;
    }

    // ── 피격 ──
    if (state === 'hurt') {
      const q = 1 - ap;
      p.torso.a = -0.16 * q; p.torso.x = -3.2 * q; p.head.a = -0.14 * q; p.head.x = -2 * q;
      p.kneeA.sy = 1 - 0.07 * q; p.kneeB.sy = 1 - 0.05 * q;
      p.root.x = -2 * q;
    }

    // ── 도착(승리) ──
    if (state === 'victory') {
      const s = Math.abs(Math.sin((Math.PI * (act ? act.t : 0)) / 650));
      p.legA.y = -2.5 * s; p.legB.y = -2.5 * s;
      p.kneeA.sy = 1 - 0.12 * (1 - s); p.kneeB.sy = 1 - 0.12 * (1 - s);
      p.head.a = -0.06 * s;
    }

    // ── 공중 · 매달림 ──
    if (state === 'drag' || state === 'fly' || state === 'fall' || state === 'wall' || state === 'down') {
      const d = state === 'fly' || state === 'wall' ? 1 : 0.6;
      p.legA.y = -3 * d; p.legB.y = -3 * d;
      p.kneeA.sy = 1 - 0.16 * d; p.kneeB.sy = 1 - 0.14 * d;
    }
    return p;
  }

  function worldMatrices(r, p) {
    const B = bonesOf(r).bone, out = {};
    for (const name of ['root', 'torso', 'head', 'legA', 'kneeA', 'legB', 'kneeB']) {
      const b = B[name], v = p[name] || Z();
      const [px, py] = b.pivot;
      const local = mul(mul(T(v.x, v.y), mul(T(px, py), mul(R(v.a), S(v.sx, v.sy)))), T(-px, -py));
      out[name] = b.parent ? mul(out[b.parent], local) : local;
    }
    return out;
  }

  // ── 그리기 ──────────────────────────────────────────────────
  //  tex: 이미 음영 처리된 256×256 캔버스 (원본 그림)
  //  ctx: 캐릭터 캔버스(petCv) 2D 컨텍스트
  //  o: { align:[dx,dy], pose, sleeve, hand:{x,y,a}|null, showArm }
  const DRAW = ['shinA', 'thighA', 'shinB', 'thighB', 'torso', 'head'];

  function draw(ctx, tex, r, o) {
    const M = worldMatrices(r, o.pose);
    const P = partsOf(r);
    const box = {
      head: P.head, torso: P.torso,
      thighA: r.legA.thigh, shinA: r.legA.shin,
      thighB: r.legB.thigh, shinB: r.legB.shin,
    };
    const boneOf = {
      head: 'head', torso: 'torso',
      thighA: 'legA', shinA: 'kneeA', thighB: 'legB', shinB: 'kneeB',
    };
    const al = o.align || [0, 0];
    const BASE = T(al[0], al[1]);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, 256, 256);
    for (const key of DRAW) {
      if (o.only && o.only.indexOf(key) < 0) continue;
      const m = mul(BASE, M[boneOf[key]]);
      const b = box[key];
      ctx.save();
      ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.beginPath();
      ctx.rect(b[0], b[1], b[2], b[3]);
      ctx.clip();
      ctx.drawImage(tex, 0, 0);
      ctx.restore();
    }
    return M;
  }

  // 어깨 → 팔꿈치 → 손목 (2관절 IK) 팔을 캐릭터 캔버스에 그립니다
  //  shoulder/hand: 그림 좌표(256). sleeve: 소매 색
  function drawArm(ctx, r, o, M, shoulder, hand, phi) {
    const A = r.arm;
    const L1 = A.upper, L2 = A.fore;
    const base = T((o.align || [0, 0])[0], (o.align || [0, 0])[1]);
    const Sh = apply(mul(base, M.torso), r.arm.shoulder[0], r.arm.shoulder[1]);
    let dx = hand[0] - Sh[0], dy = hand[1] - Sh[1];
    let d = Math.hypot(dx, dy) || 0.001;
    const maxd = L1 + L2 - 0.5;
    if (d > maxd) { dx *= maxd / d; dy *= maxd / d; d = maxd; }
    const Hd = [Sh[0] + dx, Sh[1] + dy];
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const ux = dx / d, uy = dy / d;
    // 팔꿈치는 아래·뒤쪽(몸 쪽)으로 꺾입니다
    const sign = (ux >= 0 ? 1 : -1) * -1;
    const E = [Sh[0] + ux * a + (-uy) * h * sign, Sh[1] + uy * a + ux * h * sign];
    const col = o.sleeve || '#24242d';
    const col2 = o.sleeveDark || shade(col, -0.35);
    const col3 = o.sleeveLight || shade(col, 0.22);
    ctx.save();
    ctx.lineCap = 'round';
    // 위팔
    ctx.strokeStyle = col2; ctx.lineWidth = A.w + 1.2;
    line(ctx, Sh, E);
    ctx.strokeStyle = col; ctx.lineWidth = A.w;
    line(ctx, Sh, E);
    ctx.strokeStyle = col3; ctx.lineWidth = A.w * 0.34;      // 위쪽 하이라이트
    line(ctx, [Sh[0] - 1, Sh[1] - A.w * 0.26], [E[0] - 1, E[1] - A.w * 0.26]);
    // 팔꿈치 관절
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(E[0], E[1], A.w * 0.52, 0, 6.2832); ctx.fill();
    ctx.fillStyle = col3; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(E[0] - 1, E[1] - 1.5, A.w * 0.28, 0, 6.2832); ctx.fill();
    ctx.globalAlpha = 1;
    // 아래팔 (손목 쪽으로 살짝 가늘게)
    ctx.strokeStyle = col2; ctx.lineWidth = A.w * 0.92 + 1.2;
    line(ctx, E, Hd);
    ctx.strokeStyle = col; ctx.lineWidth = A.w * 0.88;
    line(ctx, E, Hd);
    ctx.strokeStyle = col3; ctx.lineWidth = A.w * 0.26;
    line(ctx, [E[0] - 0.8, E[1] - A.w * 0.24], [Hd[0] - 0.8, Hd[1] - A.w * 0.24]);
    // 소매 끝(커프)
    const ang = Math.atan2(Hd[1] - E[1], Hd[0] - E[0]);
    ctx.save();
    ctx.translate(Hd[0], Hd[1]); ctx.rotate(ang);
    ctx.fillStyle = col2;
    ctx.beginPath(); ctx.ellipse(-1.5, 0, 3.0, A.w * 0.5, 0, 0, 6.2832); ctx.fill();
    ctx.restore();
    ctx.restore();
    return { shoulder: Sh, elbow: E, hand: Hd, phi };
  }
  function line(ctx, A, B) { ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); }
  function shade(hex, k) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return k > 0 ? 'rgba(255,255,255,.25)' : 'rgba(0,0,0,.3)';
    let v = parseInt(m[1], 16);
    let r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
    if (k > 0) { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
    else { r *= 1 + k; g *= 1 + k; b *= 1 + k; }
    return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
  }

  // ── 그림 정렬: 포즈 그림마다 발 위치가 달라서, 발바닥·발 중심을 기준 그림에 맞춥니다 ──
  //    (기준 그림 대비 차이만큼만 옮기므로 기준 그림은 [0,0] 입니다)
  const feetCache = {};
  function feetOf(img) {
    const key = img && img.src;
    if (!key) return { bottom: 254, cx: 128 };
    if (feetCache[key]) return feetCache[key];
    let res = { bottom: 254, cx: 128 };
    try {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, 256, 256);
      const d = x.getImageData(0, 0, 256, 256).data;
      let bottom = -1, minX = 999, maxX = -1;
      for (let y = 255; y >= 0 && bottom < 0; y--) {
        for (let xx = 0; xx < 256; xx++) if (d[(y * 256 + xx) * 4 + 3] > 40) { bottom = y; break; }
      }
      if (bottom >= 0) {
        // 발이 있는 아래쪽 16줄의 좌우 끝으로 발 중심을 잡습니다 (팔이 뻗은 그림에도 흔들리지 않음)
        for (let y = Math.max(0, bottom - 15); y <= bottom; y++) {
          for (let xx = 0; xx < 256; xx++) if (d[(y * 256 + xx) * 4 + 3] > 40) { if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; }
        }
        res = { bottom, cx: maxX >= 0 ? (minX + maxX) / 2 : 128 };
      }
    } catch (e) {}
    feetCache[key] = res;
    return res;
  }
  function alignOf(img, refImg) {
    const a = feetOf(img), b = refImg ? feetOf(refImg) : { bottom: a.bottom, cx: a.cx };
    return [Math.round((b.cx - a.cx) * 2) / 2, b.bottom - a.bottom];
  }

  root.CHAR_RIG = { RIGS, pose, draw, drawArm, alignOf, bonesOf, worldMatrices, partsOf, shade };
})(window);
