'use strict';

var ET = (typeof globalThis !== 'undefined' && globalThis.ET) ? globalThis.ET : {};
if (typeof globalThis !== 'undefined') {
  globalThis.ET = ET;
}

ET.W = 1280;
ET.H = 720;
ET.COLS = 12;
ET.ROWS = 9;

// Shared board geometry for 12x9 tactical grid inside 1280x720 canvas
ET.BOARD = {
  x: 240,
  y: 72,
  tile: 60,
  w: 720,
  h: 540
};

// Pure Mulberry32 step (returns next uint32 state and float in [0, 1))
ET.mulberry32Step = function (state) {
  var a = ((state >>> 0) + 0x6D2B79F5) | 0;
  var t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  var value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { state: a >>> 0, value: value };
};

// Standard Mulberry32 PRNG factory
ET.mulberry32 = function (seed) {
  var a = (seed >>> 0) || 1;
  return function () {
    var stepped = ET.mulberry32Step(a);
    a = stepped.state;
    return stepped.value;
  };
};

// Ember-lit volcanic valley palette
ET.PALETTE = {
  bgDeep: '#0d0605',
  bgMid: '#180c09',
  bgGlow: '#2c130c',
  panel: '#1a0e0c',
  panelAlt: '#241411',
  panelBorder: '#572d20',
  panelAccent: '#c95a2b',
  textPrimary: '#f5e7d6',
  textSecondary: '#c7aa93',
  textMuted: '#8f7261',

  emberBright: '#ff9642',
  emberMid: '#e85d24',
  emberDeep: '#8f2614',
  ashLight: '#6e5c55',
  ashDark: '#2f2320',

  // Terrain colors
  plainFill: '#3b2821',
  plainAlt: '#34231d',
  forestFill: '#243022',
  forestCanopy: '#364a2d',
  forestEmber: '#b85324',
  highFill: '#5a3f34',
  highRim: '#7d5948',
  riverFill: '#5e1e12',
  riverCore: '#d95322',
  riverGlow: '#ff9838',
  wallFill: '#22191b',
  wallHighlight: '#4a3a3d',
  bridgeFill: '#694b38',
  bridgePlank: '#8c664d',

  // Tactical highlights
  moveFill: 'rgba(72, 168, 224, 0.28)',
  moveBorder: 'rgba(116, 206, 255, 0.78)',
  attackFill: 'rgba(232, 74, 48, 0.34)',
  attackBorder: 'rgba(255, 118, 84, 0.90)',
  skillFill: 'rgba(255, 162, 54, 0.34)',
  skillBorder: 'rgba(255, 204, 102, 0.92)',
  healFill: 'rgba(84, 212, 164, 0.32)',
  healBorder: 'rgba(128, 242, 198, 0.90)',
  selectRing: '#ffd166',
  hoverRing: 'rgba(255, 232, 196, 0.65)',
  pathLine: '#8ad8ff',

  // Faction & HP bars
  playerColor: '#f0b84c',
  playerTrim: '#ffe099',
  enemyColor: '#d94832',
  enemyTrim: '#ff8a6b',
  hpBg: '#1c0f0e',
  hpGood: '#52c48c',
  hpWarn: '#e8a838',
  hpLow: '#e04838'
};

// Terrain definitions
ET.TERRAIN = {
  plain: {
    id: 'plain',
    char: '.',
    name: 'Ash Plain',
    moveCost: 1,
    passable: true,
    blocksSight: false,
    defBonus: 0,
    atkBonus: 0,
    rangeBonus: 0,
    avoidBonus: 0,
    elev: 0,
    desc: 'Open volcanic valley floor. No modifiers.'
  },
  forest: {
    id: 'forest',
    char: 'f',
    name: 'Charred Thicket',
    moveCost: 2,
    passable: true,
    blocksSight: true,
    defBonus: 2,
    atkBonus: 0,
    rangeBonus: 0,
    avoidBonus: 10,
    elev: 0,
    desc: 'Dense ember-pine cover. +2 DEF, +10% avoid, costs 2 move.'
  },
  high: {
    id: 'high',
    char: '^',
    name: 'Basalt Ridge',
    moveCost: 1,
    passable: true,
    blocksSight: false,
    defBonus: 1,
    atkBonus: 2,
    rangeBonus: 1,
    avoidBonus: 5,
    elev: 1,
    desc: 'Elevated ground. +2 DMG vs lower tiles, +1 ranged reach, +1 DEF.'
  },
  river: {
    id: 'river',
    char: '~',
    name: 'Cinder River',
    moveCost: 99,
    passable: false,
    blocksSight: false,
    defBonus: 0,
    atkBonus: 0,
    rangeBonus: 0,
    avoidBonus: 0,
    elev: -1,
    desc: 'Molten-warm gorge stream. Impassable; projectiles fly over.'
  },
  wall: {
    id: 'wall',
    char: '#',
    name: 'Obsidian Ruin',
    moveCost: 99,
    passable: false,
    blocksSight: true,
    defBonus: 0,
    atkBonus: 0,
    rangeBonus: 0,
    avoidBonus: 0,
    elev: 2,
    desc: 'Ancient volcanic stonework. Impassable obstacle.'
  },
  bridge: {
    id: 'bridge',
    char: '=',
    name: 'Ember Bridge',
    moveCost: 1,
    passable: true,
    blocksSight: false,
    defBonus: 0,
    atkBonus: 0,
    rangeBonus: 0,
    avoidBonus: 0,
    elev: 0,
    desc: 'Narrow stone crossing spanning the Cinder River.'
  }
};

ET.TERRAIN_BY_CHAR = {
  '.': 'plain',
  'f': 'forest',
  'T': 'forest',
  '^': 'high',
  'h': 'high',
  '~': 'river',
  '#': 'wall',
  '=': 'bridge'
};

// Player hero classes
ET.CLASSES = {
  blade: {
    id: 'blade',
    name: 'Emberblade',
    defaultName: 'Vael',
    side: 'player',
    hp: 34,
    atk: 12,
    def: 5,
    move: 4,
    minRange: 1,
    range: 1,
    speed: 14,
    skill: {
      id: 'dashStrike',
      name: 'Dash Strike',
      kind: 'dash',
      minRange: 1,
      range: 3,
      dashRange: 2,
      radius: 0,
      power: 1.35,
      bonusDmg: 3,
      pierce: 0,
      desc: 'Lunge up to 2 tiles onto an enemy and deliver a heavy cleaving blow.'
    },
    cooldown: 2,
    color: '#e86a33',
    accent: '#ffd08a',
    role: 'Vanguard'
  },
  archer: {
    id: 'archer',
    name: 'Ashbow',
    defaultName: 'Lyra',
    side: 'player',
    hp: 25,
    atk: 11,
    def: 3,
    move: 3,
    minRange: 2,
    range: 3,
    speed: 16,
    skill: {
      id: 'volley',
      name: 'Cinder Volley',
      kind: 'aoe',
      minRange: 2,
      range: 3,
      radius: 1,
      power: 0.85,
      bonusDmg: 1,
      pierce: 0,
      desc: 'Rain barbed ember arrows on a target tile and adjacent foes.'
    },
    cooldown: 3,
    color: '#e6b84c',
    accent: '#fff0b8',
    role: 'Marksman'
  },
  mage: {
    id: 'mage',
    name: 'Pyre Mage',
    defaultName: 'Orin',
    side: 'player',
    hp: 22,
    atk: 13,
    def: 2,
    move: 3,
    minRange: 1,
    range: 2,
    speed: 12,
    skill: {
      id: 'emberBlast',
      name: 'Ember Blast',
      kind: 'aoe',
      minRange: 1,
      range: 2,
      radius: 1,
      power: 1.15,
      bonusDmg: 0,
      pierce: 2,
      desc: 'Detonate volcanic fire across a cross area, piercing 2 DEF.'
    },
    cooldown: 2,
    color: '#d94862',
    accent: '#ffb3c0',
    role: 'Arcanist'
  },
  cleric: {
    id: 'cleric',
    name: 'Dawn Cleric',
    defaultName: 'Sera',
    side: 'player',
    hp: 26,
    atk: 8,
    def: 4,
    move: 3,
    minRange: 1,
    range: 2,
    speed: 11,
    skill: {
      id: 'mend',
      name: 'Sun Mend',
      kind: 'heal',
      minRange: 0,
      range: 2,
      radius: 0,
      healAmount: 14,
      desc: 'Restore 14 HP to an ally or self within range 2 (+2 on high ground).'
    },
    cooldown: 2,
    color: '#5ec9a8',
    accent: '#c2f7e5',
    role: 'Healer'
  }
};

// Enemy Ashen Host archetypes
ET.ENEMIES = {
  husk: {
    id: 'husk',
    name: 'Ashen Husk',
    defaultName: 'Ashen Husk',
    side: 'enemy',
    hp: 22,
    atk: 9,
    def: 3,
    move: 3,
    minRange: 1,
    range: 1,
    speed: 10,
    skill: {
      id: 'ashSlash',
      name: 'Ash Rend',
      kind: 'attack',
      minRange: 1,
      range: 1,
      radius: 0,
      power: 1.25,
      bonusDmg: 1,
      pierce: 0,
      desc: 'Jagged cinder slash dealing bonus melee damage.'
    },
    cooldown: 3,
    color: '#9c867e',
    accent: '#e0cfc8',
    role: 'Infantry'
  },
  spitter: {
    id: 'spitter',
    name: 'Cinder Spitter',
    defaultName: 'Cinder Spitter',
    side: 'enemy',
    hp: 18,
    atk: 10,
    def: 2,
    move: 3,
    minRange: 2,
    range: 3,
    speed: 13,
    skill: {
      id: 'slagSpit',
      name: 'Slag Glob',
      kind: 'attack',
      minRange: 2,
      range: 3,
      radius: 0,
      power: 1.2,
      bonusDmg: 1,
      pierce: 1,
      desc: 'Arcing molten globule that pierces 1 DEF.'
    },
    cooldown: 3,
    color: '#cc5b2e',
    accent: '#ffb380',
    role: 'Skirmisher'
  },
  brute: {
    id: 'brute',
    name: 'Basalt Brute',
    defaultName: 'Basalt Brute',
    side: 'enemy',
    hp: 36,
    atk: 13,
    def: 6,
    move: 2,
    minRange: 1,
    range: 1,
    speed: 7,
    skill: {
      id: 'quakeSlam',
      name: 'Basalt Slam',
      kind: 'selfAoe',
      minRange: 1,
      range: 1,
      radius: 1,
      power: 1.0,
      bonusDmg: 1,
      pierce: 1,
      desc: 'Crushing shockwave hitting all adjacent heroes.'
    },
    cooldown: 3,
    color: '#6e4e49',
    accent: '#c99387',
    role: 'Juggernaut'
  },
  boss: {
    id: 'boss',
    name: 'Ember Warden',
    defaultName: 'Ember Warden',
    side: 'enemy',
    isBoss: true,
    hp: 58,
    atk: 15,
    def: 6,
    move: 3,
    minRange: 1,
    range: 2,
    speed: 12,
    skill: {
      id: 'cataclysm',
      name: 'Ember Nova',
      kind: 'aoe',
      minRange: 1,
      range: 2,
      radius: 1,
      power: 1.1,
      bonusDmg: 1,
      pierce: 2,
      desc: 'Unleashes a scorching furnace blast across a cross area.'
    },
    cooldown: 3,
    color: '#ff4824',
    accent: '#ffcf6b',
    role: 'Boss'
  }
};

// Between-map campaign upgrade choices
ET.UPGRADES = [
  {
    id: 'heal',
    name: 'Ember Hearth',
    short: 'Heal All (+4 Max HP)',
    desc: 'Restore all heroes to full HP and grant +4 Max HP for the campaign.'
  },
  {
    id: 'atk',
    name: 'Forged Steel',
    short: '+2 ATK (All Heroes)',
    desc: 'Temper every hero weapon in caldera fire: permanent +2 ATK.'
  },
  {
    id: 'move',
    name: 'Cinder Stride',
    short: '+1 MOVE (All Heroes)',
    desc: 'Bless the vanguard with swift footing: permanent +1 MOVE.'
  }
];

// 3-Map Campaign vs the Ashen Host (each map is 12 cols x 9 rows)
// Terrain chars: '.' plain, 'f' forest, '^' high, '~' river, '#' wall, '=' bridge
ET.MAPS = [
  {
    id: 'ashen-crossing',
    index: 0,
    name: 'Ashen Crossing',
    subtitle: 'Act I — The Cinder River',
    objective: 'Cross the Cinder River and rout the Ashen Host vanguard.',
    rows: [
      '..f..~..^...',
      '.^...~..f...',
      '..f..=......',
      '.....~..f..#',
      '.f...~....^.',
      '.....~..#...',
      '..^..=......',
      '.f...~..f...',
      '.....~....^.'
    ],
    spawns: {
      player: [
        { cls: 'blade', name: 'Vael', x: 3, y: 2 },
        { cls: 'archer', name: 'Lyra', x: 1, y: 1 },
        { cls: 'mage', name: 'Orin', x: 2, y: 4 },
        { cls: 'cleric', name: 'Sera', x: 2, y: 6 }
      ],
      enemy: [
        { cls: 'husk', name: 'Ashen Husk I', x: 7, y: 2 },
        { cls: 'husk', name: 'Ashen Husk II', x: 7, y: 6 },
        { cls: 'spitter', name: 'Cinder Spitter', x: 10, y: 4 },
        { cls: 'husk', name: 'Ashen Husk III', x: 9, y: 7 }
      ]
    }
  },
  {
    id: 'shattered-watchtower',
    index: 1,
    name: 'Shattered Watchtower',
    subtitle: 'Act II — Basalt Ramparts',
    objective: 'Storm the ruined watchtower and shatter the Ashen garrison.',
    rows: [
      '..#....#..^.',
      '.f....^..f..',
      '...##..#....',
      '..^....f..#.',
      '.f...^^.....',
      '..#....#..f.',
      '.....f...~..',
      '.^....#..=..',
      '..f......~..'
    ],
    spawns: {
      player: [
        { cls: 'blade', name: 'Vael', x: 2, y: 3 },
        { cls: 'archer', name: 'Lyra', x: 1, y: 7 },
        { cls: 'mage', name: 'Orin', x: 1, y: 4 },
        { cls: 'cleric', name: 'Sera', x: 0, y: 5 }
      ],
      enemy: [
        { cls: 'brute', name: 'Basalt Brute', x: 6, y: 4 },
        { cls: 'husk', name: 'Tower Husk I', x: 6, y: 2 },
        { cls: 'husk', name: 'Tower Husk II', x: 7, y: 6 },
        { cls: 'spitter', name: 'Ridge Spitter', x: 10, y: 0 },
        { cls: 'spitter', name: 'Bridge Spitter', x: 10, y: 7 }
      ]
    }
  },
  {
    id: 'caldera-sanctum',
    index: 2,
    name: 'Caldera Sanctum',
    subtitle: 'Act III — Throne of Embers',
    objective: 'Slay the Ember Warden and extinguish the Ashen Host.',
    rows: [
      '..f..~..#..^',
      '.^...=...^..',
      '.....~..f...',
      '..#..~....^.',
      '.f...=..^^..',
      '..#..~....^.',
      '.....~..f...',
      '.^...=...^..',
      '..f..~..#..^'
    ],
    spawns: {
      player: [
        { cls: 'blade', name: 'Vael', x: 3, y: 4 },
        { cls: 'archer', name: 'Lyra', x: 1, y: 1 },
        { cls: 'mage', name: 'Orin', x: 2, y: 6 },
        { cls: 'cleric', name: 'Sera', x: 1, y: 7 }
      ],
      enemy: [
        { cls: 'boss', name: 'Ember Warden', x: 9, y: 4 },
        { cls: 'brute', name: 'Sanctum Brute', x: 7, y: 4 },
        { cls: 'husk', name: 'Ash Guard I', x: 7, y: 1 },
        { cls: 'husk', name: 'Ash Guard II', x: 7, y: 7 },
        { cls: 'spitter', name: 'Caldera Spitter I', x: 10, y: 3 },
        { cls: 'spitter', name: 'Caldera Spitter II', x: 10, y: 5 }
      ]
    }
  }
];

ET.getClassDef = function (cls, side) {
  if (side === 'enemy' && ET.ENEMIES[cls]) return ET.ENEMIES[cls];
  if (side === 'player' && ET.CLASSES[cls]) return ET.CLASSES[cls];
  return ET.CLASSES[cls] || ET.ENEMIES[cls] || null;
};
