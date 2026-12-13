'use strict';

(function (root) {
  var ET = root.ET = root.ET || {};

  function resolveUI(uiOrGetter) {
    return typeof uiOrGetter === 'function' ? uiOrGetter() : uiOrGetter;
  }

  function playSfx(name, opts) {
    if (ET.Audio && typeof ET.Audio.play === 'function') {
      ET.Audio.play(name, opts);
    }
  }

  function unlockAudio() {
    if (ET.Audio && typeof ET.Audio.unlock === 'function') {
      ET.Audio.unlock();
    }
  }

  function isModalOpen(state, u) {
    if (!u) return false;
    return !!(
      u.showHelp ||
      u.screen === 'help' ||
      u.showCampaign ||
      u.screen === 'campaign' ||
      u.screen === 'map' ||
      u.screen === 'title' ||
      u.showUpgrade ||
      u.screen === 'upgrade' ||
      u.screen === 'victory' ||
      u.screen === 'defeat' ||
      (state && (state.phase === 'victory' || state.phase === 'defeat'))
    );
  }

  function toCanvasPoint(canvas, evt) {
    var rect = canvas.getBoundingClientRect();
    var w = rect.width || ET.W;
    var h = rect.height || ET.H;
    return {
      x: (evt.clientX - rect.left) * (ET.W / w),
      y: (evt.clientY - rect.top) * (ET.H / h)
    };
  }

  function clearTransient(u) {
    if (!u) return;
    u.confirmTarget = null;
    u.preview = null;
    u.skillArea = null;
    u.hoverPath = null;
    u.tooltip = null;
  }

  function computeSkillPreview(state, sel, opt) {
    if (!ET.Engine || !sel || !opt) return null;
    var def = ET.getClassDef(sel.cls, sel.side);
    var sk = def && def.skill;
    if (!sk) return null;

    if (sk.kind === 'heal' && opt.targetId) {
      return {
        isHeal: true,
        skillName: sk.name,
        attackerId: sel.id,
        defenderId: opt.targetId,
        healAmount: opt.healAmount || sk.healAmount || 14
      };
    }

    if (sk.kind === 'dash' && opt.targetId) {
      var dashFoe = ET.Engine.getUnit(state, opt.targetId);
      if (!dashFoe) return null;
      var dp = ET.Engine.damagePreview(state, sel, dashFoe, {
        fromPos: { x: opt.landX, y: opt.landY },
        power: sk.power,
        bonusDmg: sk.bonusDmg,
        pierce: sk.pierce,
        isSkill: true
      });
      if (dp) dp.skillName = sk.name;
      return dp;
    }

    if (sk.kind === 'aoe' && opt.targets && opt.targets.length > 0) {
      var ap = ET.Engine.damagePreview(state, sel, opt.targets[0], {
        power: sk.power,
        bonusDmg: sk.bonusDmg,
        pierce: sk.pierce,
        isSkill: true
      });
      if (ap) {
        ap.skillName = sk.name;
        ap.aoeCount = opt.targets.length;
      }
      return ap;
    }

    if (sk.kind === 'attack' && opt.targetId) {
      var atkFoe = ET.Engine.getUnit(state, opt.targetId);
      if (!atkFoe) return null;
      var kp = ET.Engine.damagePreview(state, sel, atkFoe, {
        power: sk.power,
        bonusDmg: sk.bonusDmg,
        pierce: sk.pierce,
        isSkill: true
      });
      if (kp) kp.skillName = sk.name;
      return kp;
    }

    return null;
  }

  function refreshHoverPreview(state, u) {
    if (!state || !u || !ET.Engine) return false;

    u.hoverPath = null;
    u.skillArea = null;

    var tile = u.hoverTile;
    var sel = ET.Engine.getUnit(state, state.selectedId);
    var canControl = state.phase === 'player' && sel && sel.alive && sel.side === 'player';

    // Preserve locked confirm preview until cancelled or executed
    if (u.confirmTarget) {
      var lockAtt = ET.Engine.getUnit(state, u.confirmTarget.attackerId);
      var lockDef = ET.Engine.getUnit(state, u.confirmTarget.unitId);
      if (lockAtt && lockDef && lockAtt.alive && lockDef.alive && !lockAtt.acted && state.phase === 'player') {
        u.preview = ET.Engine.damagePreview(state, lockAtt, lockDef);
        if (tile && tile.x === lockDef.x && tile.y === lockDef.y) {
          u.tooltip = {
            title: 'Confirm Attack',
            lines: ['Click ' + lockDef.name + ' again to strike', 'Right-click or Esc to cancel'],
            opts: { borderColor: '#ff7854', titleColor: '#ffe082', maxWidth: 240 }
          };
          return true;
        }
        u.tooltip = null;
      } else {
        u.confirmTarget = null;
        u.preview = null;
        u.tooltip = null;
      }
    } else {
      u.preview = null;
      u.tooltip = null;
    }

    if (!tile || !canControl) {
      if (tile && state) {
        var anyUnit = ET.Engine.getUnitAt(state, tile.x, tile.y);
        return !!anyUnit;
      }
      return false;
    }

    if (u.mode === 'skill' && !sel.acted && sel.skillCd === 0) {
      var skOpts = ET.Engine.skillTargets(state, sel);
      for (var s = 0; s < skOpts.length; s++) {
        if (skOpts[s].x === tile.x && skOpts[s].y === tile.y) {
          if (skOpts[s].area) u.skillArea = skOpts[s].area;
          if (!u.confirmTarget) {
            u.preview = computeSkillPreview(state, sel, skOpts[s]);
          }
          return true;
        }
      }
      return false;
    }

    var hoveredUnit = ET.Engine.getUnitAt(state, tile.x, tile.y);

    // Hovered red enemy in attack range -> show live damage preview
    if (!sel.acted && hoveredUnit && hoveredUnit.side !== sel.side) {
      var targets = ET.Engine.attackTargets(state, sel);
      for (var t = 0; t < targets.length; t++) {
        if (targets[t].id === hoveredUnit.id) {
          if (!u.confirmTarget) {
            u.preview = ET.Engine.damagePreview(state, sel, hoveredUnit);
          }
          return true;
        }
      }
      return true;
    }

    // Hovered blue reachable move tile -> show movement path preview
    if (!sel.moved && !sel.acted && u.mode !== 'attack' && !hoveredUnit) {
      var moves = ET.Engine.reachable(state, sel);
      for (var m = 0; m < moves.length; m++) {
        if (moves[m].x === tile.x && moves[m].y === tile.y) {
          u.hoverPath = moves[m].path;
          return true;
        }
      }
    }

    return !!hoveredUnit;
  }

  function cycleUnits(state, u, cb) {
    if (!state || !ET.Engine) return;
    var players = ET.Engine.getLivingUnits(state, 'player');
    if (players.length === 0) return;

    var ready = [];
    for (var i = 0; i < players.length; i++) {
      if (!players[i].acted) ready.push(players[i]);
    }
    var pool = ready.length > 0 ? ready : players;

    var idx = -1;
    for (var j = 0; j < pool.length; j++) {
      if (pool[j].id === state.selectedId) {
        idx = j;
        break;
      }
    }
    var next = pool[(idx + 1) % pool.length];
    clearTransient(u);
    u.mode = 'auto';
    ET.Engine.selectUnit(state, next.id);
    playSfx('select');
    if (cb && cb.onChange) cb.onChange();
  }

  function doWait(state, u, cb) {
    if (!state || !ET.Engine || state.phase !== 'player') return false;
    var sel = ET.Engine.getUnit(state, state.selectedId);
    if (!sel || !sel.alive || sel.side !== 'player' || sel.acted) return false;

    clearTransient(u);
    u.mode = 'auto';
    var res = ET.Engine.waitUnit(state, sel.id);
    if (res && res.ok) {
      playSfx('select');
      if (cb && cb.onEvents) cb.onEvents(res.event ? [res.event] : []);
      if (cb && cb.onChange) cb.onChange();
      return true;
    }
    return false;
  }

  function toggleSkillForSelected(state, u, cb) {
    if (!state || !ET.Engine || state.phase !== 'player') return false;
    var sel = ET.Engine.getUnit(state, state.selectedId);
    if (!sel || !sel.alive || sel.side !== 'player' || sel.acted || sel.skillCd > 0) {
      return false;
    }
    clearTransient(u);
    u.mode = (u.mode === 'skill') ? 'auto' : 'skill';
    playSfx('select');
    refreshHoverPreview(state, u);
    if (cb && cb.onChange) cb.onChange();
    return true;
  }

  function activateSkillSlot(slotIndex, state, u, cb) {
    if (!state || !ET.Engine || state.phase !== 'player') return false;
    var sel = ET.Engine.getUnit(state, state.selectedId);
    var players = ET.Engine.getLivingUnits(state, 'player');

    // Key '1' activates/toggles the currently selected ready hero's skill first
    if (slotIndex === 0 && sel && sel.alive && sel.side === 'player' && !sel.acted && sel.skillCd === 0) {
      return toggleSkillForSelected(state, u, cb);
    }

    // Keys 1-4 can also jump directly to hero slot p1..p4 and enter skill targeting
    var slotId = 'p' + (slotIndex + 1);
    var hero = ET.Engine.getUnit(state, slotId) || players[slotIndex];
    if (hero && hero.alive && hero.side === 'player' && !hero.acted && hero.skillCd === 0) {
      if (state.selectedId === hero.id) {
        return toggleSkillForSelected(state, u, cb);
      }
      clearTransient(u);
      ET.Engine.selectUnit(state, hero.id);
      u.mode = 'skill';
      playSfx('select');
      refreshHoverPreview(state, u);
      if (cb && cb.onChange) cb.onChange();
      return true;
    }

    // Fallback: toggle selected hero's skill if available
    return toggleSkillForSelected(state, u, cb);
  }

  function executeConfirmedAttack(state, u, cb) {
    if (!state || !u || !u.confirmTarget || !ET.Engine) return false;
    var ct = u.confirmTarget;
    var res = ET.Engine.attack(state, ct.attackerId, ct.unitId);
    clearTransient(u);
    u.mode = 'auto';
    if (res && res.ok) {
      if (cb && cb.onEvents) cb.onEvents(res.event ? [res.event] : []);
      if (cb && cb.onChange) cb.onChange();
      return true;
    }
    return false;
  }

  function handleCancel(state, u, cb) {
    if (!u) return;
    if (u.showHelp || u.screen === 'help') {
      if (cb && cb.onAction) cb.onAction('closeHelp');
      else {
        u.showHelp = false;
        if (u.screen === 'help') u.screen = 'battle';
      }
      playSfx('select');
      return;
    }
    if ((u.showCampaign || u.screen === 'campaign') && u.canResume !== false && state) {
      if (cb && cb.onAction) cb.onAction('closeOverlay');
      else {
        u.showCampaign = false;
        if (u.screen === 'campaign') u.screen = 'battle';
      }
      playSfx('select');
      return;
    }
    if (u.confirmTarget) {
      clearTransient(u);
      playSfx('select');
      refreshHoverPreview(state, u);
      if (cb && cb.onChange) cb.onChange();
      return;
    }
    if (u.mode === 'skill' || u.mode === 'attack') {
      clearTransient(u);
      u.mode = 'auto';
      playSfx('select');
      refreshHoverPreview(state, u);
      if (cb && cb.onChange) cb.onChange();
    }
  }

  function handleHudButton(btn, state, u, cb) {
    if (!btn || btn.disabled) return;
    var action = btn.action;

    if (action === 'selectMap') {
      u.selectedMapIndex = btn.mapIndex;
      playSfx('select');
      if (cb && cb.onAction) cb.onAction('selectMap', { mapIndex: btn.mapIndex });
      return;
    }

    if (
      action === 'deployMap' ||
      action === 'chooseUpgrade' ||
      action === 'openUpgrade' ||
      action === 'openCampaign' ||
      action === 'closeOverlay' ||
      action === 'openHelp' ||
      action === 'closeHelp' ||
      action === 'newCampaign' ||
      action === 'retryMap' ||
      action === 'toggleMute' ||
      action === 'endTurn'
    ) {
      clearTransient(u);
      if (action === 'endTurn') u.mode = 'auto';
      if (action !== 'toggleMute' && action !== 'chooseUpgrade') {
        playSfx('select');
      }
      if (cb && cb.onAction) {
        cb.onAction(action, { mapIndex: btn.mapIndex, upgradeId: btn.upgradeId, button: btn });
      } else if (action === 'toggleMute' && ET.Audio) {
        u.muted = ET.Audio.toggleMute();
      } else if (action === 'openHelp') {
        u.showHelp = true;
      } else if (action === 'closeHelp') {
        u.showHelp = false;
        if (u.screen === 'help') u.screen = 'battle';
      } else if (action === 'openCampaign') {
        u.showCampaign = true;
        u.screen = 'campaign';
      } else if (action === 'closeOverlay') {
        u.showCampaign = false;
        u.showHelp = false;
        u.screen = 'battle';
      } else if (action === 'endTurn' && state && ET.Engine) {
        ET.Engine.endTurn(state, { stepByStep: true });
      }
      if (cb && cb.onChange) cb.onChange();
      return;
    }

    if (action === 'modeAttack') {
      clearTransient(u);
      u.mode = (u.mode === 'attack') ? 'auto' : 'attack';
      playSfx('select');
      refreshHoverPreview(state, u);
      if (cb && cb.onChange) cb.onChange();
      return;
    }

    if (action === 'modeSkill') {
      toggleSkillForSelected(state, u, cb);
      return;
    }

    if (action === 'waitUnit') {
      doWait(state, u, cb);
      return;
    }

    if (action === 'undoMove') {
      if (state && ET.Engine) {
        var undone = ET.Engine.undoMove(state);
        if (undone && undone.ok) {
          clearTransient(u);
          u.mode = 'auto';
          playSfx('select');
          refreshHoverPreview(state, u);
          if (cb && cb.onChange) cb.onChange();
        }
      }
      return;
    }

    if (action === 'selectUnit' && btn.unitId && state && ET.Engine) {
      clearTransient(u);
      u.mode = 'auto';
      ET.Engine.selectUnit(state, btn.unitId);
      playSfx('select');
      if (cb && cb.onChange) cb.onChange();
    }
  }

  function handleBoardClick(tile, state, u, cb) {
    if (!state || !ET.Engine || state.phase !== 'player') return;
    if (!tile) {
      if (u.confirmTarget) {
        clearTransient(u);
        if (cb && cb.onChange) cb.onChange();
      }
      return;
    }

    var clickedUnit = ET.Engine.getUnitAt(state, tile.x, tile.y);
    var sel = ET.Engine.getUnit(state, state.selectedId);
    var canAct = !!(sel && sel.alive && sel.side === 'player' && !sel.acted);

    // 1) Skill targeting click
    if (u.mode === 'skill' && canAct && sel.skillCd === 0) {
      var skOpts = ET.Engine.skillTargets(state, sel);
      var matched = null;
      for (var s = 0; s < skOpts.length; s++) {
        if (skOpts[s].x === tile.x && skOpts[s].y === tile.y) {
          matched = skOpts[s];
          break;
        }
      }
      if (matched) {
        var skRes = ET.Engine.useSkill(state, sel.id, tile.x, tile.y);
        if (skRes && skRes.ok) {
          clearTransient(u);
          u.mode = 'auto';
          if (cb && cb.onEvents) cb.onEvents(skRes.events || []);
          if (cb && cb.onChange) cb.onChange();
          return;
        }
        // Invalid AoE tile with zero foes inside -> stay in skill mode
        playSfx('miss');
        return;
      }

      // Clicking another player unit outside skill targets switches selection
      if (clickedUnit && clickedUnit.side === 'player' && clickedUnit.id !== sel.id) {
        clearTransient(u);
        u.mode = 'auto';
        ET.Engine.selectUnit(state, clickedUnit.id);
        playSfx('select');
        if (cb && cb.onChange) cb.onChange();
        return;
      }

      // Clicking elsewhere exits skill targeting
      clearTransient(u);
      u.mode = 'auto';
      playSfx('select');
      if (cb && cb.onChange) cb.onChange();
      return;
    }

    // 2) Clicking a red enemy in range -> preview confirm (1st click preview, 2nd click attack)
    if (canAct && clickedUnit && clickedUnit.side === 'enemy') {
      var targets = ET.Engine.attackTargets(state, sel);
      var inRange = false;
      for (var t = 0; t < targets.length; t++) {
        if (targets[t].id === clickedUnit.id) {
          inRange = true;
          break;
        }
      }

      if (inRange) {
        if (
          u.confirmTarget &&
          u.confirmTarget.attackerId === sel.id &&
          u.confirmTarget.unitId === clickedUnit.id
        ) {
          executeConfirmedAttack(state, u, cb);
          return;
        }

        // First click locks combat preview & asks for confirm click
        u.confirmTarget = {
          attackerId: sel.id,
          unitId: clickedUnit.id,
          x: clickedUnit.x,
          y: clickedUnit.y
        };
        u.preview = ET.Engine.damagePreview(state, sel, clickedUnit);
        u.tooltip = {
          title: 'Confirm Attack',
          lines: ['Click ' + clickedUnit.name + ' again to strike', 'Right-click or Esc to cancel'],
          opts: { borderColor: '#ff7854', titleColor: '#ffe082', maxWidth: 240 }
        };
        playSfx('select');
        if (cb && cb.onChange) cb.onChange();
        return;
      }

      // Out-of-range enemy: inspect unit stats
      clearTransient(u);
      u.mode = 'auto';
      ET.Engine.selectUnit(state, clickedUnit.id);
      playSfx('select');
      if (cb && cb.onChange) cb.onChange();
      return;
    }

    // 3) Clicking a player unit selects it
    if (clickedUnit && clickedUnit.side === 'player') {
      clearTransient(u);
      u.mode = 'auto';
      ET.Engine.selectUnit(state, clickedUnit.id);
      playSfx('select');
      refreshHoverPreview(state, u);
      if (cb && cb.onChange) cb.onChange();
      return;
    }

    // 4) Clicking an empty reachable blue tile moves selected unit
    if (canAct && !sel.moved && u.mode !== 'attack' && !clickedUnit) {
      var moves = ET.Engine.reachable(state, sel);
      for (var m = 0; m < moves.length; m++) {
        if (moves[m].x === tile.x && moves[m].y === tile.y) {
          clearTransient(u);
          var mvRes = ET.Engine.moveUnit(state, sel.id, tile.x, tile.y);
          if (mvRes && mvRes.ok) {
            if (cb && cb.onEvents) cb.onEvents(mvRes.event ? [mvRes.event] : []);
            refreshHoverPreview(state, u);
            if (cb && cb.onChange) cb.onChange();
          }
          return;
        }
      }
    }

    // 5) Clicking any other tile cancels confirm / targeting mode
    if (u.confirmTarget || u.mode !== 'auto') {
      clearTransient(u);
      u.mode = 'auto';
      playSfx('select');
      if (cb && cb.onChange) cb.onChange();
    }
  }

  function attach(canvas, getState, ui, callbacks) {
    if (!canvas) return function () {};
    var cb = callbacks || {};

    function unfreezeIfNeeded(u) {
      if (u && u.frozen) {
        u.frozen = false;
        if (cb.onAction) cb.onAction('unfreeze');
      }
    }

    function onMouseMove(evt) {
      var u = resolveUI(ui);
      var state = typeof getState === 'function' ? getState() : null;
      if (!u) return;

      var pt = toCanvasPoint(canvas, evt);
      u.mouse = pt;

      var hitBtn = ET.Hud && ET.Hud.hitTest ? ET.Hud.hitTest(pt.x, pt.y) : null;
      u.hoveredButtonId = hitBtn ? hitBtn.id : null;

      if (hitBtn || isModalOpen(state, u)) {
        u.hoverTile = null;
        u.hoverPath = null;
        u.skillArea = null;
        if (!u.confirmTarget) u.preview = null;
        u.tooltip = null;
        canvas.style.cursor = hitBtn ? 'pointer' : 'default';
        return;
      }

      var tile = ET.Render && ET.Render.screenToTile ? ET.Render.screenToTile(pt.x, pt.y) : null;
      u.hoverTile = tile;
      var interactive = refreshHoverPreview(state, u);
      canvas.style.cursor = interactive ? 'pointer' : 'default';
    }

    function onMouseLeave() {
      var u = resolveUI(ui);
      if (!u) return;
      u.mouse = null;
      u.hoveredButtonId = null;
      u.hoverTile = null;
      u.hoverPath = null;
      u.skillArea = null;
      if (!u.confirmTarget) {
        u.preview = null;
      }
      u.tooltip = null;
      canvas.style.cursor = 'default';
    }

    function onMouseDown(evt) {
      unlockAudio();
      var u = resolveUI(ui);
      var state = typeof getState === 'function' ? getState() : null;
      if (!u) return;

      if (evt.button === 2) {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        handleCancel(state, u, cb);
        return;
      }
      if (evt.button !== 0) return;

      unfreezeIfNeeded(u);
      var pt = toCanvasPoint(canvas, evt);
      u.mouse = pt;

      // 1) HUD & Modal screen buttons always take priority
      var hitBtn = ET.Hud && ET.Hud.hitTest ? ET.Hud.hitTest(pt.x, pt.y) : null;
      if (hitBtn) {
        handleHudButton(hitBtn, state, u, cb);
        return;
      }

      // 2) Modal overlays block board interaction
      if (isModalOpen(state, u)) return;

      // 3) Tactical grid interaction
      var tile = ET.Render && ET.Render.screenToTile ? ET.Render.screenToTile(pt.x, pt.y) : null;
      u.hoverTile = tile;
      handleBoardClick(tile, state, u, cb);
    }

    function onContextMenu(evt) {
      evt.preventDefault();
    }

    function onKeyDown(evt) {
      var tag = evt.target && evt.target.tagName ? evt.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      unlockAudio();
      var u = resolveUI(ui);
      var state = typeof getState === 'function' ? getState() : null;
      if (!u) return;

      var key = evt.key || '';
      var lower = key.toLowerCase();

      // Global shortcuts: H (help), M (mute), Esc (cancel)
      if (lower === 'h' || key === '?') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        if (u.showHelp || u.screen === 'help') {
          if (cb.onAction) cb.onAction('closeHelp');
          else {
            u.showHelp = false;
            if (u.screen === 'help') u.screen = 'battle';
          }
        } else {
          if (cb.onAction) cb.onAction('openHelp');
          else u.showHelp = true;
        }
        playSfx('select');
        return;
      }

      if (lower === 'm') {
        evt.preventDefault();
        if (cb.onAction) cb.onAction('toggleMute');
        else if (ET.Audio) u.muted = ET.Audio.toggleMute();
        if (cb.onChange) cb.onChange();
        return;
      }

      if (key === 'Escape') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        handleCancel(state, u, cb);
        return;
      }

      // Upgrade overlay quick-pick keys 1-3
      if ((u.showUpgrade || u.screen === 'upgrade') && (key === '1' || key === '2' || key === '3')) {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        var upIdx = parseInt(key, 10) - 1;
        var up = ET.UPGRADES && ET.UPGRADES[upIdx];
        if (up && cb.onAction) {
          cb.onAction('chooseUpgrade', { upgradeId: up.id });
        }
        return;
      }

      if (isModalOpen(state, u)) return;
      if (!state || state.phase !== 'player') return;

      if (key === 'Tab') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        cycleUnits(state, u, cb);
        return;
      }

      if (evt.code === 'Space' || key === ' ') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        if (!doWait(state, u, cb)) {
          // If all units already acted, Space conveniently passes the turn
          if (ET.Engine && ET.Engine.isAllPlayersActed(state)) {
            clearTransient(u);
            u.mode = 'auto';
            playSfx('select');
            if (cb.onAction) cb.onAction('endTurn');
          }
        }
        return;
      }

      if (lower === 'w') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        doWait(state, u, cb);
        return;
      }

      if (lower === 'e') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        clearTransient(u);
        u.mode = 'auto';
        playSfx('select');
        if (cb.onAction) cb.onAction('endTurn');
        return;
      }

      if (key === '1' || key === '2' || key === '3' || key === '4') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        activateSkillSlot(parseInt(key, 10) - 1, state, u, cb);
        return;
      }

      if (lower === 's') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        toggleSkillForSelected(state, u, cb);
        return;
      }

      if (lower === 'a') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        clearTransient(u);
        u.mode = (u.mode === 'attack') ? 'auto' : 'attack';
        playSfx('select');
        refreshHoverPreview(state, u);
        if (cb.onChange) cb.onChange();
        return;
      }

      if (lower === 'z') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        if (ET.Engine) {
          var uRes = ET.Engine.undoMove(state);
          if (uRes && uRes.ok) {
            clearTransient(u);
            u.mode = 'auto';
            playSfx('select');
            refreshHoverPreview(state, u);
            if (cb.onChange) cb.onChange();
          }
        }
        return;
      }

      if (lower === 'c') {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        clearTransient(u);
        playSfx('select');
        if (cb.onAction) cb.onAction('openCampaign');
        return;
      }

      if (key === 'Enter' && u.confirmTarget) {
        evt.preventDefault();
        unfreezeIfNeeded(u);
        executeConfirmedAttack(state, u, cb);
      }
    }

    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mouseleave', onMouseLeave);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('contextmenu', onContextMenu);
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('keydown', onKeyDown);
    }

    return function detach() {
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mouseleave', onMouseLeave);
      canvas.removeEventListener('mousedown', onMouseDown);
      canvas.removeEventListener('contextmenu', onContextMenu);
      if (typeof root.removeEventListener === 'function') {
        root.removeEventListener('keydown', onKeyDown);
      }
    };
  }

  ET.Input = {
    attach: attach,
    isModalOpen: isModalOpen,
    refreshHoverPreview: refreshHoverPreview
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
