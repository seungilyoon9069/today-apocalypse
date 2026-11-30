/* =========================================================
   DIMENSION CLASH — data layer
   12 dimensions x 30 heroes = 360 roster, all original names.
   Everything gameplay-facing is derived from FACTIONS so the
   roster can be expanded by adding entries here only.
   ========================================================= */
(function (global) {
  'use strict';

  const FACTIONS = [
    {
      id: 'murim', name: '무림계', short: '무림', color: '#e0344a', color2: '#ffb35c',
      tag: '강호의 검과 주먹', art: ['hero_bloodblade', 'hero_tiger'],
      prefix: ['청룡', '백호', '흑룡', '설랑', '적염', '금강'],
      suffix: ['검객', '도객', '권사', '검성', '야행'],
      skillA: ['일격', '검풍', '파천검', '혈염참', '쌍룡각', '낙화도'],
      skillB: ['무영검', '폭풍참', '천마군무', '호령권', '사혼도', '진공파'],
      ult: ['천외마검', '혈마강림', '무극검진', '백호강림', '참혼난무', '천마일도']
    },
    {
      id: 'fantasy', name: '판타지계', short: '판타지', color: '#f2c14e', color2: '#fff3c4',
      tag: '성광의 기사단', art: ['hero_paladin'],
      prefix: ['성광', '백은', '황금', '철벽', '성화', '서약'],
      suffix: ['기사', '수호자', '성기사', '방패병', '성전사'],
      skillA: ['성광격', '방패치기', '심판의검', '빛의창', '철벽돌격', '서약의일격'],
      skillB: ['성역강타', '황금십자', '수호의맹세', '정의의심판', '빛의방벽', '성화폭발'],
      ult: ['천상의심판', '성광기사단', '황금성역', '불굴의서약', '빛의강림', '성전개시']
    },
    {
      id: 'isekai', name: '이세계계', short: '이세계', color: '#67d5e8', color2: '#d9fbff',
      tag: '차원을 건너온 치유', art: ['hero_pearl'],
      prefix: ['수정', '심해', '진주', '월광', '파도', '산호'],
      suffix: ['여신', '예언자', '사제', '현자', '치유사'],
      skillA: ['정화의빛', '파도의노래', '진주물결', '월광가호', '산호치유', '심해의축복'],
      skillB: ['차원의눈물', '해일의기도', '수정성가', '달빛세례', '산호방벽', '진주소나타'],
      ult: ['이세계의새벽', '심연의어머니', '차원치유진', '월광대성가', '진주강림', '산호성역']
    },
    {
      id: 'future', name: '미래계', short: '미래', color: '#ff9a3c', color2: '#ffe0b8',
      tag: '궤도 위의 화력', art: ['hero_mecha'],
      prefix: ['네온', '강철', '궤도', '광자', '제로', '플라즈마'],
      suffix: ['메카', '파일럿', '캐논', '가디언', '드라이버'],
      skillA: ['광자포', '궤도사격', '플라즈마탄', '강철펀치', '제로빔', '네온버스트'],
      skillB: ['위성폭격', '오버드라이브', '플레어캐논', '궤도레이저', '광자과부하', '강철진형'],
      ult: ['오비탈스트라이크', '제로시퀀스', '플라즈마심판', '궤도요새', '광자붕괴', '강철거신']
    },
    {
      id: 'mutant', name: '뮤턴트계', short: '뮤턴트', color: '#7ee04a', color2: '#e6ffcc',
      tag: '변화한 육체', art: ['hero_mutant'],
      prefix: ['독니', '균열', '변이', '점액', '재생', '포식'],
      suffix: ['괴수', '돌연변이', '포식자', '야수', '실험체'],
      skillA: ['독니물기', '균열갈퀴', '산성침', '재생타격', '포식돌진', '변이참격'],
      skillB: ['독액분사', '육체폭주', '점액속박', '재생분열', '포식본능', '균열파동'],
      ult: ['최종변이', '포식자의만찬', '균열확산', '재생의광란', '독니왕', '실험체각성']
    },
    {
      id: 'primal', name: '원시계', short: '원시', color: '#d97a35', color2: '#ffd9a8',
      tag: '태고의 분노', art: ['hero_primal'],
      prefix: ['화산', '빙하', '대지', '폭풍', '맘모스', '원한'],
      suffix: ['전사', '부족장', '사냥꾼', '광전사', '투사'],
      skillA: ['도끼강타', '대지분쇄', '화산일격', '빙하참격', '폭풍돌격', '원한의몽둥이'],
      skillB: ['지진강타', '맘모스돌진', '화산폭발', '빙결분쇄', '폭풍의함성', '원시의분노'],
      ult: ['태고의심판', '맘모스군단', '화산거인', '빙하왕좌', '대지의부름', '원한폭발']
    },
    {
      id: 'smallfolk', name: '소인계', short: '소인', color: '#c9a05a', color2: '#ffeac4',
      tag: '작은 손의 큰 발명', art: ['hero_gnome'],
      prefix: ['톱니', '구리', '도토리', '반짝', '송곳', '수레'],
      suffix: ['발명가', '공학자', '기술자', '폭탄병', '정찰병'],
      skillA: ['톱니망치', '구리폭탄', '도토리탄', '반짝렌치', '송곳찌르기', '수레돌격'],
      skillB: ['기계함정', '화염폭탄', '나사사격', '증기분사', '정찰용폭약', '톱니함정'],
      ult: ['대발명품', '톱니거신', '폭약창고', '증기기관폭주', '구리요새', '소인연합']
    },
    {
      id: 'magical', name: '매지컬계', short: '매지컬', color: '#a98bff', color2: '#eee4ff',
      tag: '성좌의 마법', art: ['hero_arcane'],
      prefix: ['별빛', '성좌', '달빛', '수정', '은하', '마도'],
      suffix: ['마법사', '아크메이지', '소서러', '마녀', '현자'],
      skillA: ['별빛탄', '성좌빔', '달빛화살', '수정창', '은하충격', '마도구'],
      skillB: ['유성소환', '성좌폭발', '달빛결계', '수정빙결', '은하소용돌이', '마력과부하'],
      ult: ['성좌의심판', '은하수강림', '월광대마법', '수정궁전', '별의종말', '마도폭주']
    },
    {
      id: 'ranger', name: '전대계', short: '전대', color: '#ff4d4d', color2: '#ffd2d2',
      tag: '정의의 합체', art: ['hero_ranger'],
      prefix: ['적광', '청뢰', '황성', '백은', '흑요', '오색'],
      suffix: ['레인저', '워리어', '브레이커', '가디언', '스트라이커'],
      skillA: ['정의의주먹', '레인저킥', '번개베기', '오색광선', '백은일격', '흑요참'],
      skillB: ['합체돌격', '번개폭풍', '오색연격', '황성방패', '청뢰강타', '적광필살'],
      ult: ['전대합체', '오색대폭발', '정의의심판', '번개거신', '황금성수', '최종필살']
    },
    {
      id: 'sea', name: '해왕계', short: '해왕', color: '#3aa7ff', color2: '#cdeaff',
      tag: '심연의 지배자', art: ['hero_tide'],
      prefix: ['심연', '해일', '청새치', '백상아리', '산호', '조류'],
      suffix: ['군주', '해적', '창병', '수호자', '사제'],
      skillA: ['삼지창찌르기', '해일베기', '조류돌격', '산호창', '심연의일격', '백상아리니'],
      skillB: ['해일강타', '소용돌이', '심연의파도', '청새치돌진', '산호방패', '조류폭풍'],
      ult: ['심연의왕좌', '대해일', '백상아리군단', '산호신전', '해왕강림', '조류심판']
    },
    {
      id: 'hunter', name: '헌터계', short: '헌터', color: '#b06cff', color2: '#ecd9ff',
      tag: '그림자 추적자', art: ['hero_hunter'],
      prefix: ['그림자', '월야', '독침', '은신', '검은', '붉은'],
      suffix: ['헌터', '암살자', '추적자', '처형인', '그림자'],
      skillA: ['급소찌르기', '그림자베기', '독침사격', '은신일격', '월야참', '붉은표식'],
      skillB: ['연속암살', '그림자분신', '독무덤', '처형선고', '월야습격', '붉은사냥'],
      ult: ['그림자처형', '월야의밤', '천개의칼날', '은신의왕', '붉은사냥꾼', '암살자의맹세']
    },
    {
      id: 'normal', name: '일반세계', short: '일반', color: '#2fe0a8', color2: '#ccfff0',
      tag: '게임에 동기화된 도시', art: ['hero_street'],
      prefix: ['네온', '스트릿', '새벽', '러시', '도시', '번개'],
      suffix: ['히어로', '파이터', '러너', '태그', '블레이드'],
      skillA: ['태그펀치', '스트릿킥', '번개러시', '도시질주', '새벽일격', '네온태그'],
      skillB: ['홀로그램난타', '러시콤보', '도시폭주', '새벽돌격', '번개연격', '네온버스트'],
      ult: ['게임동기화', '스트릿히어로', '도시의새벽', '번개질풍', '네온레전드', '태그마스터']
    }
  ];

  const ROLES = {
    tank:    { name: '탱커',   icon: '🛡', hp: 620, atk: 42, def: 58, spd: 62, crit: 0.06, passive: '체력 +12%, 받는 피해 6% 감소' },
    melee:   { name: '근접',   icon: '⚔', hp: 470, atk: 62, def: 36, spd: 78, crit: 0.18, passive: '공격력 +10%, 치명타 피해 +12%' },
    ranged:  { name: '원거리', icon: '🏹', hp: 420, atk: 58, def: 30, spd: 86, crit: 0.22, passive: '치명타 확률 +8%, 속도 +6%' },
    mage:    { name: '마법',   icon: '✦', hp: 390, atk: 68, def: 26, spd: 72, crit: 0.14, passive: '스킬 피해 +14%, 마법 관통 +8%' },
    support: { name: '지원',   icon: '✚', hp: 450, atk: 36, def: 32, spd: 82, crit: 0.08, passive: '치유량 +22%, 아군 공격력 +5%' }
  };
  const ROLE_KEYS = ['tank', 'melee', 'ranged', 'mage', 'support'];

  /* ---------- skill archetypes (2 actives + ultimate) ---------- */
  function skillSet(role, names, visual) {
    const v = visual;
    if (role === 'tank') return {
      a: { name: names[0], target: 'single', mult: 1.75, visual: v, cd: 7, desc: '적 1명을 강타하고 자신의 방어력이 6초간 20% 상승합니다.' },
      b: { name: names[1], target: 'all', mult: 1.05, visual: 'shock', cd: 12, desc: '적 전체를 내리쳐 공격력을 8초간 12% 감소시킵니다.', debuff: 'atkDown' },
      u: { name: names[2], target: 'all', mult: 1.55, visual: 'shock', desc: '적 전체를 강타하고 아군 전체에 최대 체력 15% 보호막을 부여합니다.', teamShield: 0.15 }
    };
    if (role === 'melee') return {
      a: { name: names[0], target: 'single', mult: 2.25, visual: v, cd: 7, desc: '적 1명에게 강력한 일격을 가합니다.' },
      b: { name: names[1], target: 'row', mult: 1.45, visual: 'slash', cd: 12, desc: '적 전열 전체를 베어 넘깁니다.' },
      u: { name: names[2], target: 'all', mult: 2.05, visual: 'slash', desc: '적 전체를 난도질하는 궁극기입니다.' }
    };
    if (role === 'ranged') return {
      a: { name: names[0], target: 'single', mult: 2.05, visual: v, cd: 6.5, desc: '적 1명을 정확히 저격합니다.' },
      b: { name: names[1], target: 'random3', mult: 1.05, visual: 'laser', cd: 11, desc: '무작위 적 3명에게 연사합니다.' },
      u: { name: names[2], target: 'all', mult: 1.95, visual: 'laser', desc: '적 전체를 꿰뚫는 궁극 사격입니다.' }
    };
    if (role === 'mage') return {
      a: { name: names[0], target: 'all', mult: 1.15, visual: v, cd: 8, desc: '적 전체에게 마법 폭발을 일으킵니다.' },
      b: { name: names[1], target: 'single', mult: 3.1, visual: 'meteor', cd: 13, desc: '적 1명에게 유성을 떨어뜨리고 6초간 화상을 입힙니다.', dot: 0.35 },
      u: { name: names[2], target: 'all', mult: 2.45, visual: 'meteor', desc: '차원을 태우는 대마법으로 적 전체를 덮칩니다.' }
    };
    return {
      a: { name: names[0], target: 'allyAll', heal: 1.45, visual: 'heal', cd: 8, desc: '아군 전체의 체력을 공격력의 145%만큼 회복합니다.' },
      b: { name: names[1], target: 'allyAll', buff: 'atkUp', visual: 'heal', cd: 14, desc: '아군 전체의 공격력을 10초간 25% 높입니다.' },
      u: { name: names[2], target: 'allyAll', heal: 2.2, visual: 'heal', desc: '아군 전체를 크게 회복하고 12초간 방어력을 30% 높입니다.', teamShield: 0.1 }
    };
  }

  const VISUAL_BY_FACTION = {
    murim: 'slash', fantasy: 'shock', isekai: 'heal', future: 'laser', mutant: 'orb',
    primal: 'shock', smallfolk: 'orb', magical: 'meteor', ranger: 'laser', sea: 'wave',
    hunter: 'slash', normal: 'orb'
  };

  /* ---------- roster ---------- */
  const HEROES = [];
  const HERO_BY_ID = {};
  FACTIONS.forEach((f, fi) => {
    let n = 0;
    f.prefix.forEach((pre) => {
      f.suffix.forEach((suf) => {
        const role = ROLE_KEYS[n % ROLE_KEYS.length];
        const r = ROLES[role];
        const id = `${f.id}_${n}`;
        const jitter = 0.94 + ((n * 37 + fi * 11) % 13) / 100; // 0.94 ~ 1.06
        const tier = n >= 28 ? 3 : n >= 18 ? 2 : 1;
        const serial = n;
        const hero = {
          id, faction: f.id, index: n, name: `${pre} ${suf}`, role, tier,
          art: f.art[serial % f.art.length],
          color: f.color,
          base: {
            hp: Math.round(r.hp * jitter * (tier === 3 ? 1.08 : tier === 2 ? 1.03 : 1)),
            atk: Math.round(r.atk * jitter * (tier === 3 ? 1.08 : tier === 2 ? 1.03 : 1)),
            def: Math.round(r.def * jitter),
            spd: Math.round(r.spd + (n % 5) * 2),
            crit: r.crit
          },
          passive: r.passive,
          skills: skillSet(role, [f.skillA[serial % 6], f.skillB[serial % 6], f.ult[serial % 6]], VISUAL_BY_FACTION[f.id])
        };
        // skills get faction-flavoured names even where the visual is shared
        HEROES.push(hero);
        HERO_BY_ID[id] = hero;
        n++;
      });
    });
  });

  /* ---------- enemy waves & content ---------- */
  const STAGES = FACTIONS.map((f, i) => ({
    id: 'stage_' + i,
    index: i,
    faction: f.id,
    name: `${f.name} 균열`,
    subtitle: `${f.tag} — ${i + 1}번째 차원`,
    level: 1 + i * 2,
    star: Math.min(6, 2 + Math.floor(i / 2)),
    waveCount: i === FACTIONS.length - 1 ? 3 : 3,
    keyCost: 1,
    gold: 900 + i * 450,
    ruby: 20 + i * 4,
    firstRuby: 60 + i * 10
  }));

  const TOWER_MAX = 30;
  const WORLD_BOSS = {
    id: 'boss_ruin',
    name: '차원포식자 아그라한',
    title: 'DIMENSION DEVOURER',
    hp: 4000000,
    level: 40,
    star: 6,
    attempts: 3,
    duration: 90,
    rewardTiers: [
      { dmg: 8000, gold: 20000, ruby: 300 },
      { dmg: 20000, gold: 40000, ruby: 500 },
      { dmg: 45000, gold: 70000, ruby: 800 },
      { dmg: 85000, gold: 120000, ruby: 1400 }
    ]
  };

  const DAILY_MISSIONS = [
    { id: 'login', name: '차원 접속', desc: '게임에 접속합니다.', goal: 1, gold: 3000, ruby: 20 },
    { id: 'battle', name: '균열 정화', desc: '모험 또는 무한의 탑에서 3회 승리합니다.', goal: 3, gold: 6000, ruby: 40 },
    { id: 'summon', name: '영웅 소환', desc: '영웅을 1회 소환합니다.', goal: 1, gold: 3000, ruby: 30 },
    { id: 'enhance', name: '영웅 강화', desc: '영웅을 1회 강화합니다.', goal: 1, gold: 3000, ruby: 30 },
    { id: 'fuse', name: '차원 합성', desc: '영웅을 1회 합성합니다.', goal: 1, gold: 5000, ruby: 60 },
    { id: 'boss', name: '월드보스 참전', desc: '월드보스에 1회 도전합니다.', goal: 1, gold: 5000, ruby: 50 }
  ];

  const ACHIEVEMENTS = [
    { id: 'summon20', name: '소환의 시작', desc: '영웅을 누적 20회 소환', goal: 20, stat: 'summons', gold: 15000, ruby: 150 },
    { id: 'summon100', name: '차원 수집가', desc: '영웅을 누적 100회 소환', goal: 100, stat: 'summons', gold: 50000, ruby: 400 },
    { id: 'fuse3', name: '합성의 미학', desc: '영웅을 누적 3회 합성', goal: 3, stat: 'fusions', gold: 20000, ruby: 200 },
    { id: 'battle30', name: '균열 사냥꾼', desc: '전투에서 누적 30회 승리', goal: 30, stat: 'wins', gold: 30000, ruby: 250 },
    { id: 'tower10', name: '탑의 등반자', desc: '무한의 탑 10층 돌파', goal: 10, stat: 'towerBest', gold: 40000, ruby: 300 },
    { id: 'stage12', name: '차원 통합자', desc: '모든 차원 균열 정화', goal: 12, stat: 'stageClear', gold: 60000, ruby: 500 },
    { id: 'boss1m', name: '아그라한의 상처', desc: '월드보스 누적 피해 100만', goal: 1000000, stat: 'bossDamage', gold: 80000, ruby: 600 }
  ];

  const SUMMON_POOLS = {
    normal: { name: '일반 소환', stars: [1, 2, 3], weights: [45, 38, 17], costGold: 5000, costRuby: null, ticket: 'normal' },
    premium: { name: '고급 소환', stars: [3, 4, 5], weights: [62, 30, 8], costRuby: 300, ticket: 'premium' }
  };

  const FORMATIONS = {
    basic: { id: 'basic', name: '기본 진형', front: 3, back: 2, desc: '전열 3 · 후열 2의 표준 진형', bonus: { hp: 0.02, atk: 0.02, def: 0.02 } },
    balance: { id: 'balance', name: '밸런스 진형', front: 2, back: 3, desc: '전열 2 · 후열 3의 균형 진형', bonus: { atk: 0.05, spd: 0.03 } },
    guard: { id: 'guard', name: '보호 진형', front: 4, back: 1, desc: '전열 4 · 후열 1의 방어 진형', bonus: { hp: 0.12, def: 0.08 } },
    assault: { id: 'assault', name: '공격 진형', front: 1, back: 4, desc: '전열 1 · 후열 4의 공격 진형', bonus: { atk: 0.12, spd: 0.05, hp: -0.05 } }
  };

  const TIER_NAME = { 1: '일반', 2: '희귀', 3: '전설' };
  const STAR_COLOR = { 1: '#9aa4b2', 2: '#7fd06a', 3: '#58b6ff', 4: '#b06cff', 5: '#ffb43a', 6: '#ff4d6a' };

  // intrinsic sprite sizes (w x h) so 3D sprites keep their aspect ratio
  const ART_DIMS = {
    hero_street: [345, 700], hero_tide: [672, 700], hero_ranger: [602, 700],
    hero_arcane: [515, 700], hero_bloodblade: [701, 700], hero_tiger: [629, 700],
    hero_paladin: [603, 700], hero_mecha: [716, 700], hero_hunter: [748, 700],
    hero_primal: [531, 700], hero_pearl: [520, 700], hero_gnome: [548, 700],
    hero_mutant: [660, 700], boss_ruin: [830, 900]
  };

  function pickHero(pool) {
    return pool[Math.floor(Math.random() * pool.length)];
  }

  global.DCData = {
    FACTIONS, FACTIONS_BY_ID: Object.fromEntries(FACTIONS.map((f) => [f.id, f])),
    ROLES, ROLE_KEYS, HEROES, HERO_BY_ID, STAGES, TOWER_MAX, WORLD_BOSS,
    DAILY_MISSIONS, ACHIEVEMENTS, SUMMON_POOLS, FORMATIONS,
    TIER_NAME, STAR_COLOR, ART_DIMS, pickHero,
    heroesOfFaction: (fid) => HEROES.filter((h) => h.faction === fid),
    randomHero: (matcher) => {
      const pool = HEROES.filter(matcher || (() => true));
      return pickHero(pool);
    }
  };
})(window);
