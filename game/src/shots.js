'use strict';

(function (root) {
  var ET = root.ET = root.ET || {};

  function parseSeed(seed) {
    if (typeof seed === 'number' && isFinite(seed)) {
      return (seed >>> 0) || 42;
    }
    if (typeof seed === 'string' && seed.length > 0) {
      var n = parseInt(seed, 10);
      if (!isNaN(n) && isFinite(n)) return (n >>> 0) || 42;
      var h = 2166136261;
      for (var i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0) || 42;
    }
    return 42;
  }

  function createBaseUI(time) {
    return {
      time: typeof time === 'number' ? time : 1.74,
      frozen: true,
      mode: 'auto',
      screen: 'battle',
      showHelp: false,
      showCampaign: false,
      showUpgrade: false,
      canResume: true,
      unlockedMapIndex: 0,
      selectedMapIndex: 0,
      completedMaps: {},
      allowAnyMap: false,
      hoveredButtonId: null,
      hoverTile: null,
      hoverPath: null,
      skillArea: null,
      attackTargets: null,
      preview: null,
      confirmTarget: null,
      tooltip: null,
      mouse: null,
      muted: ET.Audio ? ET.Audio.isMuted() : false,
      unitOffsets: {},
      hitFlash: {},
      floats: [],
      particles: [],
      flashes: [],
      shake: null,
      victoryBadge: false
    };
  }

  function placeUnit(state, id, props) {
    var u = ET.Engine.getUnit(state, id);
    if (!u) return null;
    for (var k in props) {
      if (Object.prototype.hasOwnProperty.call(props, k)) {
        u[k] = props[k];
      }
    }
    return u;
  }

  function tileCenter(gx, gy) {
    if (ET.Render && ET.Render.tileToScreen) {
      return ET.Render.tileToScreen(gx, gy);
    }
    var ts = (ET.BOARD && ET.BOARD.tile) ? ET.BOARD.tile : 66;
    var bx = (ET.BOARD && ET.BOARD.x) ? ET.BOARD.x : 44;
    var by = (ET.BOARD && ET.BOARD.y) ? ET.BOARD.y : 66;
    return {
      x: bx + gx * ts,
      y: by + gy * ts,
      cx: bx + gx * ts + ts * 0.5,
      cy: by + gy * ts + ts * 0.5,
      size: ts
    };
  }

  function addSeededParticles(list, gx, gy, count, colors, rng, opts) {
    var pos = tileCenter(gx, gy);
    var o = opts || {};
    for (var i = 0; i < count; i++) {
      var ang = (Math.PI * 2 * i) / count + (rng() - 0.5) * 0.45;
      var dist = (o.minR || 8) + rng() * (o.maxR || 30);
      list.push({
        x: pos.cx + Math.cos(ang) * dist,
        y: pos.cy + Math.sin(ang) * dist - (o.lift || 4),
        vx: Math.cos(ang) * (40 + rng() * 65),
        vy: Math.sin(ang) * (40 + rng() * 65) - 24,
        size: (o.size || 4.4) * (0.65 + rng() * 0.75),
        color: colors[Math.floor(rng() * colors.length)],
        life: 0.36 + rng() * 0.24,
        maxLife: 0.6
      });
    }
  }

  // ---- Shot 1: cover ----
  // Map 1 mid-battle, archer selected on Basalt Ridge, blue move tiles + red range tiles
  // + turn order + damage preview visible, both armies active.
  function setupCover(seed) {
    var state = ET.Engine.createState(0, seed);
    var ui = createBaseUI(1.745);

    state.round = 3;
    state.phase = 'player';
    state.stats = { kills: 0, damageDealt: 46, healsDone: 10, turnsTaken: 2 };

    // Player vanguard pushing across the Cinder River bridges
    var vael = placeUnit(state, 'p1', { x: 4, y: 6, hp: 26, acted: true, moved: true, facing: 1 });
    var lyra = placeUnit(state, 'p2', { x: 2, y: 6, hp: 21, acted: false, moved: false, facing: 1 });
    var orin = placeUnit(state, 'p3', { x: 3, y: 2, hp: 19, acted: false, moved: false, skillCd: 1, facing: 1 });
    var sera = placeUnit(state, 'p4', { x: 1, y: 4, hp: 24, acted: true, moved: true, facing: 1 });

    // Ashen Host contesting both crossings (3 enemies inside Lyra's 2-4 High Ground bow range)
    var husk1 = placeUnit(state, 'e1', { x: 4, y: 4, hp: 16, acted: false, facing: -1 });
    var husk2 = placeUnit(state, 'e2', { x: 5, y: 6, hp: 11, acted: false, facing: -1 });
    var spitter = placeUnit(state, 'e3', { x: 7, y: 3, hp: 15, acted: false, facing: -1 });
    var husk3 = placeUnit(state, 'e4', { x: 6, y: 6, hp: 17, acted: false, facing: -1 });

    ET.Engine.selectUnit(state, lyra.id);

    // Build blue reachable set and non-overlapping red bow-range fringe + enemy targets
    var moveCells = ET.Engine.reachable(state, lyra);
    var moveMap = {};
    for (var m = 0; m < moveCells.length; m++) {
      moveMap[moveCells[m].x + ',' + moveCells[m].y] = true;
    }

    var enemyTargets = ET.Engine.attackTargets(state, lyra);
    var redTiles = enemyTargets.slice();
    var redSeen = {};
    for (var et = 0; et < redTiles.length; et++) {
      redSeen[redTiles[et].x + ',' + redTiles[et].y] = true;
    }

    // Add outer bow-range ring (dist 4 from Basalt Ridge) not covered by blue move tiles
    for (var gy = 0; gy < ET.ROWS; gy++) {
      for (var gx = 0; gx < ET.COLS; gx++) {
        var dist = ET.Engine.manhattan(lyra.x, lyra.y, gx, gy);
        var key = gx + ',' + gy;
        if (dist === 4 && !moveMap[key] && !redSeen[key]) {
          var occ = ET.Engine.getUnitAt(state, gx, gy);
          if (!occ || occ.side === 'enemy') {
            redSeen[key] = true;
            redTiles.push({ x: gx, y: gy });
          }
        }
      }
    }

    ui.mode = 'auto';
    ui.attackTargets = redTiles;
    ui.hoverTile = { x: husk2.x, y: husk2.y };
    ui.preview = ET.Engine.damagePreview(state, lyra, husk2);

    state.log = [
      'Round 2 — Player Phase.',
      vael.name + ' strikes ' + husk2.name + ' for 11 DMG (11/22 HP).',
      sera.name + ' casts Sun Mend on ' + vael.name + ' (+10 HP, 26/34).',
      'Round 2 — Ashen Host Phase.',
      spitter.name + ' strikes ' + lyra.name + ' for 4 DMG (21/25 HP).',
      'Round 3 — Player Phase. ' + lyra.name + ' holds the Basalt Ridge.'
    ];

    void orin;
    void husk1;
    void husk3;

    return { state: state, ui: ui, freeze: true, shot: 'cover' };
  }

  // ---- Shot 2: skill ----
  // Mage AoE Ember Blast hitting 3 enemies simultaneously with crisp damage numbers + VFX.
  function setupSkill(seed) {
    var rng = ET.mulberry32(seed ^ 0x51a7b00d);
    var state = ET.Engine.createState(1, seed, {
      campaignBonuses: { atk: 2, move: 0, maxHp: 0 },
      upgradeHistory: ['atk'],
      stats: { kills: 4, damageDealt: 132, healsDone: 14, turnsTaken: 5 }
    });
    var ui = createBaseUI(1.74);

    state.round = 2;
    state.phase = 'player';

    // Vanguard heroes positioned around the Shattered Watchtower center
    var vael = placeUnit(state, 'p1', { x: 5, y: 3, hp: 28, acted: true, moved: true, facing: 1 });
    var lyra = placeUnit(state, 'p2', { x: 2, y: 3, hp: 23, acted: false, moved: false, facing: 1 });
    var orin = placeUnit(state, 'p3', { x: 4, y: 4, hp: 20, acted: false, moved: true, skillCd: 0, facing: 1 });
    var sera = placeUnit(state, 'p4', { x: 3, y: 5, hp: 24, acted: true, moved: true, facing: 1 });

    // 3 enemies clustered inside Ember Blast cross centered at (6, 4), plus 2 eastern foes
    var brute = placeUnit(state, 'e1', { x: 6, y: 4, hp: 36, acted: false, facing: -1 });
    var husk1 = placeUnit(state, 'e2', { x: 6, y: 3, hp: 22, acted: false, facing: -1 });
    var husk2 = placeUnit(state, 'e3', { x: 8, y: 6, hp: 22, acted: false, facing: -1 });
    var spitter1 = placeUnit(state, 'e4', { x: 7, y: 4, hp: 18, acted: false, facing: -1 });
    var spitter2 = placeUnit(state, 'e5', { x: 10, y: 7, hp: 18, acted: false, facing: -1 });

    ET.Engine.selectUnit(state, orin.id);

    var center = { x: 6, y: 4 };
    var area = ET.Engine.skillArea(state, orin, center.x, center.y);
    var skillDef = ET.CLASSES.mage.skill;
    var strikeOpts = {
      power: skillDef.power,
      bonusDmg: skillDef.bonusDmg,
      pierce: skillDef.pierce,
      isSkill: true
    };

    var prevBrute = ET.Engine.damagePreview(state, orin, brute, strikeOpts);
    var prevHusk = ET.Engine.damagePreview(state, orin, husk1, strikeOpts);
    var prevSpitter = ET.Engine.damagePreview(state, orin, spitter1, strikeOpts);

    // Apply exact impact damage while keeping all 3 silhouettes visible at low HP on the impact frame
    var dmgBrute = prevBrute ? prevBrute.damage : 11;
    var dmgHusk = prevHusk ? Math.min(husk1.hp - 2, prevHusk.critDamage) : 20;
    var dmgSpitter = prevSpitter ? Math.min(spitter1.hp - 2, prevSpitter.damage) : 15;

    brute.hp = Math.max(1, brute.hp - dmgBrute);
    husk1.hp = Math.max(1, husk1.hp - dmgHusk);
    spitter1.hp = Math.max(1, spitter1.hp - dmgSpitter);
    state.stats.damageDealt += dmgBrute + dmgHusk + dmgSpitter;

    ui.mode = 'skill';
    ui.hoverTile = center;
    ui.skillArea = area;
    ui.shake = { x: 2.5, y: -1.8 };
    ui.hitFlash = {};
    ui.hitFlash[brute.id] = 0.45;
    ui.hitFlash[husk1.id] = 0.62;
    ui.hitFlash[spitter1.id] = 0.48;

    // Preview panel shows Ember Blast (3 FOES)
    if (prevBrute) {
      prevBrute.skillName = skillDef.name;
      prevBrute.aoeCount = 3;
      ui.preview = prevBrute;
    }

    // Layered AoE blast flashes on all 5 cross tiles
    ui.flashes = [
      { tiles: area, color: '#ff5d2e', kind: 'blast', life: 0.44, maxLife: 0.58 },
      { tiles: [center, { x: husk1.x, y: husk1.y }, { x: spitter1.x, y: spitter1.y }], color: '#ffcf54', kind: 'blast', life: 0.34, maxLife: 0.58 }
    ];

    // Seeded fiery embers & blast sparks
    var fireColors = ['#fff3ad', '#ffc247', '#ff7b2e', '#f04224'];
    for (var a = 0; a < area.length; a++) {
      addSeededParticles(ui.particles, area[a].x, area[a].y, a === 0 ? 16 : 9, fireColors, rng, {
        minR: 6,
        maxR: a === 0 ? 36 : 26,
        size: a === 0 ? 5.2 : 4.1
      });
    }

    // Crisp floating damage numbers over all 3 hit enemies
    var posB = tileCenter(brute.x, brute.y);
    var posH = tileCenter(husk1.x, husk1.y);
    var posS = tileCenter(spitter1.x, spitter1.y);

    ui.floats = [
      { x: posB.cx, y: posB.cy - 22, text: '-' + dmgBrute, color: '#ff5e3a', stroke: '#180907', size: 25, life: 0.95, maxLife: 1.15 },
      { x: posH.cx, y: posH.cy - 26, text: 'CRIT -' + dmgHusk + '!', color: '#ffdf5e', stroke: '#180907', size: 26, life: 1.0, maxLife: 1.2 },
      { x: posS.cx, y: posS.cy - 22, text: '-' + dmgSpitter, color: '#ff5e3a', stroke: '#180907', size: 25, life: 0.95, maxLife: 1.15 },
      { x: posB.cx, y: posB.cy - 50, text: 'EMBER BLAST!', color: '#ffc966', stroke: '#180907', size: 15, life: 1.0, maxLife: 1.15 }
    ];

    state.log = [
      'Act II — Basalt Ramparts: Shattered Watchtower.',
      vael.name + ' moves into flank position on the rampart.',
      orin.name + ' unleashes Ember Blast across 3 foes!',
      orin.name + ' blasts (Ember Blast) ' + brute.name + ' for ' + dmgBrute + ' DMG (' + brute.hp + '/' + brute.maxHp + ' HP).',
      'CRIT! ' + orin.name + ' blasts (Ember Blast) ' + husk1.name + ' for ' + dmgHusk + ' DMG [Flank].',
      orin.name + ' blasts (Ember Blast) ' + spitter1.name + ' for ' + dmgSpitter + ' DMG (' + spitter1.hp + '/' + spitter1.maxHp + ' HP).'
    ];

    void lyra;
    void sera;
    void husk2;
    void spitter2;

    return { state: state, ui: ui, freeze: true, shot: 'skill' };
  }

  // ---- Shot 3: campaign ----
  // Campaign map route with 3 nodes leading to Caldera Sanctum Boss Endpoint.
  function setupCampaign(seed) {
    var state = ET.Engine.createState(2, seed, {
      campaignBonuses: { atk: 2, move: 0, maxHp: 4 },
      upgradeHistory: ['atk', 'heal'],
      stats: { kills: 9, damageDealt: 274, healsDone: 28, turnsTaken: 9 }
    });
    var ui = createBaseUI(1.74);

    ui.screen = 'campaign';
    ui.showCampaign = true;
    ui.unlockedMapIndex = 2;
    ui.selectedMapIndex = 2;
    ui.completedMaps = { 0: true, 1: true };
    ui.canResume = true;

    return { state: state, ui: ui, freeze: true, shot: 'campaign' };
  }

  // ---- Shot 4: victory ----
  // Victory panel + battle summary + 3 campaign upgrade cards + party roster.
  function setupVictory(seed) {
    var state = ET.Engine.createState(0, seed);
    var ui = createBaseUI(1.74);

    state.round = 4;
    state.phase = 'victory';
    state.campaignComplete = false;
    state.activeUnitId = null;
    state.stats = { kills: 4, damageDealt: 112, healsDone: 14, turnsTaken: 3 };

    // Victorious heroes after crossing the Cinder River
    placeUnit(state, 'p1', { x: 7, y: 3, hp: 22, acted: true, moved: true, facing: 1 });
    placeUnit(state, 'p2', { x: 5, y: 2, hp: 20, acted: false, moved: false, facing: 1 });
    placeUnit(state, 'p3', { x: 6, y: 5, hp: 17, acted: true, moved: true, facing: 1 });
    placeUnit(state, 'p4', { x: 5, y: 6, hp: 23, acted: false, moved: false, facing: 1 });

    // All Ashen Host enemies vanquished
    for (var i = 0; i < state.units.length; i++) {
      if (state.units[i].side === 'enemy') {
        state.units[i].hp = 0;
        state.units[i].alive = false;
      }
    }

    state.log = [
      'Round 4 — Player Phase.',
      'Vael unleashes Dash Strike on Cinder Spitter for 15 DMG — defeated!',
      'Victory! Ashen Crossing secured. Choose an upgrade.'
    ];

    ui.screen = 'upgrade';
    ui.showUpgrade = true;
    ui.victoryBadge = true;
    ui.hoveredButtonId = 'upgrade:atk';
    ui.unlockedMapIndex = 1;
    ui.completedMaps = { 0: true };

    return { state: state, ui: ui, freeze: true, shot: 'victory' };
  }

  // Unified Victory & Battle Summary header panels flanking the Upgrade Choices screen
  function drawOverlay(ctx, state, ui) {
    if (!ctx || !state || !ui) return;
    if (!ui.victoryBadge || !(ui.showUpgrade || ui.screen === 'upgrade')) return;

    var roundRect = ET.Render && ET.Render.roundRectPath ? ET.Render.roundRectPath : null;
    function boxPath(x, y, w, h, r) {
      if (roundRect) {
        roundRect(ctx, x, y, w, h, r);
      } else {
        ctx.beginPath();
        ctx.rect(x, y, w, h);
      }
    }

    var stats = state.stats || { kills: 0, damageDealt: 0, healsDone: 0 };
    var living = ET.Engine ? ET.Engine.getLivingUnits(state, 'player').length : 4;
    var total = 0;
    for (var i = 0; i < state.units.length; i++) {
      if (state.units[i].side === 'player') total++;
    }

    ctx.save();

    // Left Flanking Victory Crest Panel (x: 48..328, y: 44..134)
    var lx = 48, ly = 44, lw = 280, lh = 90;
    boxPath(lx, ly, lw, lh, 12);
    var lg = ctx.createLinearGradient(lx, ly, lx, ly + lh);
    lg.addColorStop(0, '#331c13');
    lg.addColorStop(1, '#1a0d0a');
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.strokeStyle = '#f5ba52';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (ET.Render && ET.Render.drawEmberCrest) {
      ET.Render.drawEmberCrest(ctx, lx + 34, ly + 45, 20);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 24px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#ffe599';
    ctx.fillText('VICTORY!', lx + 64, ly + 28);

    ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f5e7d6';
    ctx.fillText((state.mapName || 'Stage') + ' Secured', lx + 64, ly + 52);

    ctx.font = '12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#80f5c4';
    ctx.fillText(living + '/' + Math.max(1, total) + ' Heroes Standing', lx + 64, ly + 72);

    // Right Flanking Battle Summary Panel (x: 952..1232, y: 44..134)
    var rx = 952, ry = 44, rw = 280, rh = 90;
    boxPath(rx, ry, rw, rh, 12);
    var rg = ctx.createLinearGradient(rx, ry, rx, ry + rh);
    rg.addColorStop(0, '#2a1611');
    rg.addColorStop(1, '#160b09');
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.strokeStyle = '#b86434';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = '#ffaa54';
    ctx.fillText('BATTLE SUMMARY', rx + rw * 0.5, ry + 16);

    var items = [
      { k: 'ROUNDS', v: String(state.round || 1), c: '#ffe082' },
      { k: 'SLAIN', v: String(stats.kills || 0), c: '#ff8a5b' },
      { k: 'DAMAGE', v: String(stats.damageDealt || 0), c: '#ffad5c' },
      { k: 'HEALED', v: String(stats.healsDone || 0), c: '#76f0b8' }
    ];
    var cw = 60;
    var gap = 6;
    var sx = rx + 11;
    for (var s = 0; s < items.length; s++) {
      var bx = sx + s * (cw + gap);
      var by = ry + 28;
      boxPath(bx, by, cw, 50, 6);
      ctx.fillStyle = '#140908';
      ctx.fill();
      ctx.strokeStyle = '#522c1e';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = 'bold 9.5px system-ui, sans-serif';
      ctx.fillStyle = '#b5947f';
      ctx.fillText(items[s].k, bx + cw * 0.5, by + 14);
      ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = items[s].c;
      ctx.fillText(items[s].v, bx + cw * 0.5, by + 35);
    }

    ctx.restore();
  }

  function setup(name, seed) {
    if (ET.Render && typeof ET.Render.clearVfx === 'function') {
      ET.Render.clearVfx();
    }
    var cleanSeed = parseSeed(seed);
    var key = String(name || 'cover').trim().toLowerCase();

    if (key === 'skill' || key === 'aoe' || key === 'blast') {
      return setupSkill(cleanSeed);
    }
    if (key === 'campaign' || key === 'map' || key === 'route') {
      return setupCampaign(cleanSeed);
    }
    if (key === 'victory' || key === 'upgrade' || key === 'win') {
      return setupVictory(cleanSeed);
    }
    return setupCover(cleanSeed);
  }

  ET.Shots = {
    setup: setup,
    drawOverlay: drawOverlay
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
