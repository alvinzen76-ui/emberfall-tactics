'use strict';

(function (root) {
  var ET = root.ET = root.ET || {};

  function parseQuery(search) {
    var out = { shot: '', seed: null };
    if (!search || search.length <= 1) return out;
    if (typeof URLSearchParams !== 'undefined') {
      var sp = new URLSearchParams(search);
      var sh = sp.get('shot');
      var sd = sp.get('seed');
      if (sh) out.shot = String(sh).trim().toLowerCase();
      if (sd !== null && sd !== '') out.seed = sd;
      return out;
    }
    var raw = search.charAt(0) === '?' ? search.slice(1) : search;
    var parts = raw.split('&');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      var k = decodeURIComponent(kv[0] || '').trim();
      var v = decodeURIComponent(kv[1] || '').trim();
      if (k === 'shot' && v) out.shot = v.toLowerCase();
      if (k === 'seed' && v !== '') out.seed = v;
    }
    return out;
  }

  function normalizeSeed(rawSeed) {
    if (typeof rawSeed === 'number' && isFinite(rawSeed)) return (rawSeed >>> 0) || 1337;
    if (typeof rawSeed === 'string' && rawSeed.length > 0) {
      var n = parseInt(rawSeed, 10);
      if (!isNaN(n) && isFinite(n)) return (n >>> 0) || 1337;
      var h = 2166136261;
      for (var i = 0; i < rawSeed.length; i++) {
        h ^= rawSeed.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0) || 1337;
    }
    return 1337;
  }

  function createDefaultUI() {
    return {
      time: 0,
      frozen: false,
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

  function snapshotCarry(state) {
    if (!state) return null;
    var rosterHp = {};
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (u.side === 'player') {
        rosterHp[u.cls] = u.hp;
      }
    }
    return {
      campaignBonuses: {
        atk: state.campaignBonuses ? (state.campaignBonuses.atk || 0) : 0,
        move: state.campaignBonuses ? (state.campaignBonuses.move || 0) : 0,
        maxHp: state.campaignBonuses ? (state.campaignBonuses.maxHp || 0) : 0
      },
      upgradeHistory: state.upgradeHistory ? state.upgradeHistory.slice() : [],
      rosterHp: rosterHp,
      stats: state.stats ? {
        kills: state.stats.kills || 0,
        damageDealt: state.stats.damageDealt || 0,
        healsDone: state.stats.healsDone || 0,
        turnsTaken: state.stats.turnsTaken || 0
      } : { kills: 0, damageDealt: 0, healsDone: 0, turnsTaken: 0 }
    };
  }

  function boot() {
    if (typeof document === 'undefined') return null;
    var canvas = document.getElementById('game');
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    canvas.width = ET.W;
    canvas.height = ET.H;

    var state = null;
    var ui = createDefaultUI();
    var mapEntryCarry = null;
    var unitAnims = [];
    var enemyStepTimer = 0;
    var lastPhase = 'player';
    var baseSeed = 1337;
    var lastFrameTs = 0;
    var rafId = 0;

    function fitCanvas() {
      var vw = root.innerWidth || ET.W;
      var vh = root.innerHeight || ET.H;
      var scale = Math.min(vw / ET.W, vh / ET.H);
      var drawW = Math.max(1, Math.floor(ET.W * scale));
      var drawH = Math.max(1, Math.floor(ET.H * scale));
      canvas.style.width = drawW + 'px';
      canvas.style.height = drawH + 'px';
    }

    function clearVisualQueues() {
      unitAnims.length = 0;
      enemyStepTimer = 0;
      ui.unitOffsets = {};
      ui.hitFlash = {};
      ui.floats = [];
      ui.particles = [];
      ui.flashes = [];
      ui.shake = null;
      ui.confirmTarget = null;
      ui.preview = null;
      ui.skillArea = null;
      ui.hoverPath = null;
      ui.tooltip = null;
      ui.attackTargets = null;
      if (ET.Render && typeof ET.Render.clearVfx === 'function') {
        ET.Render.clearVfx();
      }
    }

    function playSfx(name, opts) {
      if (ET.Audio && typeof ET.Audio.play === 'function') {
        ET.Audio.play(name, opts);
      }
    }

    function queueMoveAnim(unitId, path) {
      if (!unitId || !path || path.length < 2) return;
      var dur = Math.min(0.36, 0.08 + (path.length - 1) * 0.085);
      unitAnims.push({
        kind: 'path',
        unitId: unitId,
        path: path.slice(),
        elapsed: 0,
        duration: dur
      });
    }

    function queueLungeAnim(unitId, from, to) {
      if (!unitId || !from || !to) return;
      var dx = to.x - from.x;
      var dy = to.y - from.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      unitAnims.push({
        kind: 'lunge',
        unitId: unitId,
        dx: (dx / len) * 18,
        dy: (dy / len) * 18,
        elapsed: 0,
        duration: 0.18
      });
    }

    function checkPhaseTransition() {
      if (!state) return;
      if (state.phase === lastPhase) return;
      lastPhase = state.phase;

      if (state.phase === 'victory') {
        enemyStepTimer = 0;
        ui.mode = 'auto';
        ui.confirmTarget = null;
        ui.preview = null;
        ui.completedMaps[state.mapIndex] = true;
        if (state.mapIndex + 1 < ET.MAPS.length) {
          ui.unlockedMapIndex = Math.max(ui.unlockedMapIndex, state.mapIndex + 1);
        }
        ui.screen = 'victory';
        playSfx('victory');
      } else if (state.phase === 'defeat') {
        enemyStepTimer = 0;
        ui.mode = 'auto';
        ui.confirmTarget = null;
        ui.preview = null;
        ui.screen = 'defeat';
        playSfx('defeat');
      }
    }

    function handleEngineEvents(events) {
      if (!events || !events.length) {
        checkPhaseTransition();
        return;
      }

      if (ET.Render && typeof ET.Render.ingestEvents === 'function') {
        ET.Render.ingestEvents(state, events);
      }

      var playedSkill = false;
      var playedHit = false;
      var playedMiss = false;

      for (var i = 0; i < events.length; i++) {
        var e = events[i];
        if (!e) continue;

        if (e.type === 'move') {
          queueMoveAnim(e.unitId, e.path);
          playSfx('move');
        } else if (e.type === 'dash') {
          queueMoveAnim(e.unitId, e.path);
          if (!playedSkill) {
            playSfx('skill');
            playedSkill = true;
          }
        } else if (e.type === 'aoe') {
          if (!playedSkill) {
            playSfx('skill');
            playedSkill = true;
          }
        } else if (e.type === 'heal') {
          playSfx('heal');
        } else if (e.type === 'strike') {
          queueLungeAnim(e.attackerId, e.from, e.to);
          if (e.hit) {
            if (e.defenderId) {
              ui.hitFlash[e.defenderId] = e.crit ? 0.85 : 0.65;
            }
            if (!playedHit) {
              playSfx('hit', { crit: !!e.crit });
              playedHit = true;
            }
          } else if (!playedMiss) {
            playSfx('miss');
            playedMiss = true;
          }
        }
      }

      checkPhaseTransition();
    }

    function startMap(mapIndex, carry) {
      clearVisualQueues();
      var idx = Math.max(0, Math.min(ET.MAPS.length - 1, mapIndex || 0));
      var mapSeed = ((baseSeed + (idx + 1) * 7919) >>> 0) || 1;
      state = ET.Engine.createState(idx, mapSeed, carry || null);
      mapEntryCarry = snapshotCarry(state);
      lastPhase = state.phase;

      ui.frozen = false;
      ui.mode = 'auto';
      ui.screen = 'battle';
      ui.showCampaign = false;
      ui.showUpgrade = false;
      ui.showHelp = false;
      ui.victoryBadge = false;
      ui.selectedMapIndex = idx;
      ui.hoveredButtonId = null;
    }

    function loadShot(name, seed) {
      clearVisualQueues();
      var scene = ET.Shots.setup(name, seed);
      state = scene.state;
      // Copy scene ui fields onto shared ui object so ET.Input keeps the same reference
      for (var k in ui) {
        if (Object.prototype.hasOwnProperty.call(ui, k)) {
          delete ui[k];
        }
      }
      for (var sk in scene.ui) {
        if (Object.prototype.hasOwnProperty.call(scene.ui, sk)) {
          ui[sk] = scene.ui[sk];
        }
      }
      ui.frozen = !!scene.freeze;
      mapEntryCarry = snapshotCarry(state);
      lastPhase = state ? state.phase : 'player';
      renderFrame();
    }

    function handleAction(action, payload) {
      var p = payload || {};

      if (action === 'unfreeze') {
        ui.frozen = false;
        ui.attackTargets = null;
        ui.shake = null;
        return;
      }

      if (action === 'toggleMute') {
        if (ET.Audio) {
          ui.muted = ET.Audio.toggleMute();
          if (!ui.muted) playSfx('select');
        } else {
          ui.muted = !ui.muted;
        }
        return;
      }

      if (action === 'openHelp') {
        ui.showHelp = true;
        ui.hoveredButtonId = null;
        return;
      }

      if (action === 'closeHelp') {
        ui.showHelp = false;
        if (ui.screen === 'help') ui.screen = 'battle';
        ui.hoveredButtonId = null;
        return;
      }

      if (action === 'openCampaign') {
        ui.showHelp = false;
        ui.showUpgrade = false;
        ui.victoryBadge = false;
        ui.showCampaign = true;
        ui.screen = 'campaign';
        ui.selectedMapIndex = state ? state.mapIndex : (ui.selectedMapIndex || 0);
        ui.canResume = !!(state && state.phase !== 'victory' && state.phase !== 'defeat');
        ui.hoveredButtonId = null;
        return;
      }

      if (action === 'closeOverlay') {
        ui.showCampaign = false;
        ui.showHelp = false;
        ui.showUpgrade = false;
        ui.victoryBadge = false;
        ui.screen = (state && (state.phase === 'victory' || state.phase === 'defeat')) ? state.phase : 'battle';
        ui.hoveredButtonId = null;
        return;
      }

      if (action === 'selectMap') {
        if (typeof p.mapIndex === 'number') {
          ui.selectedMapIndex = p.mapIndex;
        }
        return;
      }

      if (action === 'deployMap') {
        var targetIdx = typeof p.mapIndex === 'number' ? p.mapIndex : (ui.selectedMapIndex || 0);
        var useCarry = (state && targetIdx === state.mapIndex && mapEntryCarry) ? mapEntryCarry : null;
        startMap(targetIdx, useCarry);
        return;
      }

      if (action === 'openUpgrade') {
        ui.showCampaign = false;
        ui.showHelp = false;
        ui.showUpgrade = true;
        ui.victoryBadge = true;
        ui.screen = 'upgrade';
        ui.hoveredButtonId = null;
        return;
      }

      if (action === 'chooseUpgrade') {
        if (!state || !ET.Engine) return;
        playSfx('heal');
        clearVisualQueues();
        state = ET.Engine.nextMap(state, p.upgradeId || 'heal');
        mapEntryCarry = snapshotCarry(state);
        lastPhase = state.phase;
        ui.unlockedMapIndex = Math.max(ui.unlockedMapIndex, state.mapIndex);
        ui.selectedMapIndex = state.mapIndex;
        ui.showUpgrade = false;
        ui.victoryBadge = false;
        ui.showCampaign = false;
        ui.showHelp = false;
        ui.screen = 'battle';
        ui.mode = 'auto';
        ui.hoveredButtonId = null;
        return;
      }

      if (action === 'retryMap') {
        var idx = state ? state.mapIndex : 0;
        startMap(idx, mapEntryCarry);
        return;
      }

      if (action === 'newCampaign') {
        ui.unlockedMapIndex = 0;
        ui.completedMaps = {};
        ui.selectedMapIndex = 0;
        baseSeed = ((baseSeed + 101) >>> 0) || 1;
        startMap(0, null);
        return;
      }

      if (action === 'endTurn') {
        if (!state || !ET.Engine || state.phase !== 'player') return;
        var res = ET.Engine.endTurn(state, { stepByStep: true });
        if (res && res.ok) {
          enemyStepTimer = 0.36;
          checkPhaseTransition();
        }
      }
    }

    function updateUnitAnims(dt) {
      ui.unitOffsets = {};
      var ts = (ET.BOARD && ET.BOARD.tile) ? ET.BOARD.tile : 66;

      for (var i = unitAnims.length - 1; i >= 0; i--) {
        var anim = unitAnims[i];
        anim.elapsed += dt;
        var t = Math.min(1, anim.elapsed / Math.max(0.01, anim.duration));

        if (anim.kind === 'path') {
          var path = anim.path;
          var segCount = path.length - 1;
          var dest = path[segCount];
          var scaled = t * segCount;
          var idx = Math.min(segCount - 1, Math.floor(scaled));
          var frac = scaled - idx;
          var a = path[idx];
          var b = path[idx + 1];
          var curX = a.x + (b.x - a.x) * frac;
          var curY = a.y + (b.y - a.y) * frac;
          var hop = Math.sin(frac * Math.PI) * -6;
          ui.unitOffsets[anim.unitId] = {
            x: (curX - dest.x) * ts,
            y: (curY - dest.y) * ts + hop
          };
        } else if (anim.kind === 'lunge') {
          var wave = Math.sin(t * Math.PI);
          ui.unitOffsets[anim.unitId] = {
            x: anim.dx * wave,
            y: anim.dy * wave
          };
        }

        if (t >= 1) {
          unitAnims.splice(i, 1);
        }
      }

      // Decay unit hit-flash alpha
      for (var uid in ui.hitFlash) {
        if (!Object.prototype.hasOwnProperty.call(ui.hitFlash, uid)) continue;
        ui.hitFlash[uid] -= dt * 2.8;
        if (ui.hitFlash[uid] <= 0) {
          delete ui.hitFlash[uid];
        }
      }
    }

    function updateUiVfx(dt) {
      if (ET.Render && typeof ET.Render.updateVfx === 'function') {
        ET.Render.updateVfx(dt);
      }

      for (var i = ui.floats.length - 1; i >= 0; i--) {
        var f = ui.floats[i];
        f.life -= dt;
        if (typeof f.vy === 'number') {
          f.y += f.vy * dt;
          f.vy *= 0.94;
        } else {
          f.y -= 32 * dt;
        }
        if (f.life <= 0) ui.floats.splice(i, 1);
      }

      for (var p = ui.particles.length - 1; p >= 0; p--) {
        var pt = ui.particles[p];
        pt.life -= dt;
        pt.x += (pt.vx || 0) * dt;
        pt.y += (pt.vy || 0) * dt;
        pt.vx = (pt.vx || 0) * 0.95;
        pt.vy = (pt.vy || 0) + 90 * dt;
        if (pt.life <= 0) ui.particles.splice(p, 1);
      }

      for (var k = ui.flashes.length - 1; k >= 0; k--) {
        ui.flashes[k].life -= dt;
        if (ui.flashes[k].life <= 0) ui.flashes.splice(k, 1);
      }
    }

    function updateEnemyTurn(dt) {
      if (!state || state.phase !== 'enemy') return;
      if (unitAnims.length > 0) return;

      enemyStepTimer -= dt;
      if (enemyStepTimer > 0) return;

      var res = ET.Engine.stepEnemy(state);
      if (res && res.events && res.events.length > 0) {
        handleEngineEvents(res.events);
      } else {
        checkPhaseTransition();
      }

      if (state.phase === 'enemy') {
        enemyStepTimer = 0.48;
      } else {
        enemyStepTimer = 0;
      }
    }

    function update(dt) {
      if (ui.frozen) return;
      ui.time += dt;
      updateUnitAnims(dt);
      updateUiVfx(dt);
      updateEnemyTurn(dt);
    }

    function renderFrame() {
      if (ET.Render && typeof ET.Render.draw === 'function') {
        ET.Render.draw(ctx, state, ui);
      }
      if (ET.Hud && typeof ET.Hud.draw === 'function') {
        ET.Hud.draw(ctx, state, ui);
      }
      if (ET.Shots && typeof ET.Shots.drawOverlay === 'function') {
        ET.Shots.drawOverlay(ctx, state, ui);
      }
    }

    function loop(ts) {
      var dt = 0.016;
      if (lastFrameTs > 0 && ts >= lastFrameTs) {
        dt = Math.min(0.05, (ts - lastFrameTs) / 1000);
      }
      lastFrameTs = ts;

      update(dt);
      renderFrame();

      if (typeof root.requestAnimationFrame === 'function') {
        rafId = root.requestAnimationFrame(loop);
      }
    }

    // Boot query parameters (?shot=&seed=)
    var query = parseQuery(root.location ? root.location.search : '');
    baseSeed = normalizeSeed(query.seed);

    if (query.shot && ET.Shots && typeof ET.Shots.setup === 'function') {
      loadShot(query.shot, baseSeed);
    } else {
      startMap(0, null);
    }

    // Attach mouse & keyboard input
    var detachInput = ET.Input && typeof ET.Input.attach === 'function'
      ? ET.Input.attach(canvas, function () { return state; }, ui, {
        onEvents: handleEngineEvents,
        onAction: handleAction,
        onChange: renderFrame
      })
      : function () {};

    fitCanvas();
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('resize', fitCanvas);
    }

    // Immediate initial draw before first rAF tick
    renderFrame();
    if (typeof root.requestAnimationFrame === 'function') {
      rafId = root.requestAnimationFrame(loop);
    }

    var api = {
      getState: function () { return state; },
      getUI: function () { return ui; },
      startMap: startMap,
      loadShot: loadShot,
      renderNow: renderFrame,
      fitCanvas: fitCanvas,
      destroy: function () {
        if (rafId && typeof root.cancelAnimationFrame === 'function') {
          root.cancelAnimationFrame(rafId);
        }
        detachInput();
        if (typeof root.removeEventListener === 'function') {
          root.removeEventListener('resize', fitCanvas);
        }
      }
    };

    ET.App = api;
    return api;
  }

  ET.Main = {
    boot: boot,
    parseQuery: parseQuery
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
