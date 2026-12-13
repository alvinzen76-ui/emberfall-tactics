'use strict';

(function (root) {
  var ET = root.ET = root.ET || {};

  var DIRS = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 }
  ];

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function manhattan(x1, y1, x2, y2) {
    return Math.abs(x1 - x2) + Math.abs(y1 - y2);
  }

  function inBounds(x, y) {
    return x >= 0 && x < ET.COLS && y >= 0 && y < ET.ROWS;
  }

  function nextRand(state) {
    var stepped = ET.mulberry32Step(state.rngState);
    state.rngState = stepped.state;
    return stepped.value;
  }

  function pushLog(state, text) {
    state.log.push(text);
    if (state.log.length > 64) {
      state.log.shift();
    }
  }

  function pushEvent(state, evt) {
    state.lastEvents.push(evt);
    state.turnEvents.push(evt);
  }

  function getTerrainId(state, x, y) {
    if (!inBounds(x, y)) return null;
    return state.grid[y][x];
  }

  function getTerrain(state, x, y) {
    var id = getTerrainId(state, x, y);
    return id ? ET.TERRAIN[id] : null;
  }

  function getUnit(state, unitOrId) {
    if (!unitOrId) return null;
    if (typeof unitOrId === 'object') return unitOrId;
    for (var i = 0; i < state.units.length; i++) {
      if (state.units[i].id === unitOrId) return state.units[i];
    }
    return null;
  }

  function getUnitAt(state, x, y) {
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (u.alive && u.hp > 0 && u.x === x && u.y === y) return u;
    }
    return null;
  }

  function getLivingUnits(state, side) {
    var list = [];
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (u.alive && u.hp > 0 && (!side || u.side === side)) {
        list.push(u);
      }
    }
    return list;
  }

  function sortByInitiative(units) {
    return units.slice().sort(function (a, b) {
      if (b.speed !== a.speed) return b.speed - a.speed;
      if (a.side !== b.side) return a.side === 'player' ? -1 : 1;
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });
  }

  function rebuildTurnQueue(state) {
    var sorted = sortByInitiative(getLivingUnits(state));
    state.turnQueue = [];
    for (var i = 0; i < sorted.length; i++) {
      state.turnQueue.push(sorted[i].id);
    }
    updateActiveHighlight(state);
    return state.turnQueue;
  }

  function findNextReadyPlayer(state) {
    for (var i = 0; i < state.turnQueue.length; i++) {
      var u = getUnit(state, state.turnQueue[i]);
      if (u && u.alive && u.side === 'player' && !u.acted) {
        return u;
      }
    }
    return null;
  }

  function isAllPlayersActed(state) {
    return findNextReadyPlayer(state) === null;
  }

  function updateActiveHighlight(state) {
    if (state.phase === 'player') {
      var sel = getUnit(state, state.selectedId);
      if (sel && sel.alive && sel.side === 'player' && !sel.acted) {
        state.activeUnitId = sel.id;
      } else {
        var nextReady = findNextReadyPlayer(state);
        state.activeUnitId = nextReady ? nextReady.id : (sel && sel.alive ? sel.id : null);
      }
    } else if (state.phase === 'enemy') {
      if (state.enemyQueue && state.enemyQueue.length > 0) {
        state.activeUnitId = state.enemyQueue[0];
      }
    } else {
      state.activeUnitId = null;
    }
    state.allPlayersActed = isAllPlayersActed(state);
  }

  function getTurnOrder(state) {
    var out = [];
    for (var i = 0; i < state.turnQueue.length; i++) {
      var u = getUnit(state, state.turnQueue[i]);
      if (!u || !u.alive) continue;
      out.push({
        id: u.id,
        side: u.side,
        cls: u.cls,
        name: u.name,
        speed: u.speed,
        acted: u.acted,
        hp: u.hp,
        maxHp: u.maxHp,
        color: u.color,
        isBoss: !!u.isBoss,
        isCurrent: u.id === state.activeUnitId
      });
    }
    return out;
  }

  function parseGrid(rows) {
    var grid = [];
    for (var y = 0; y < ET.ROWS; y++) {
      var rowStr = rows[y] || '';
      var row = [];
      for (var x = 0; x < ET.COLS; x++) {
        var ch = rowStr.charAt(x) || '.';
        row.push(ET.TERRAIN_BY_CHAR[ch] || 'plain');
      }
      grid.push(row);
    }
    return grid;
  }

  function buildUnit(id, side, spawn, bonuses, carryHp) {
    var def = ET.getClassDef(spawn.cls, side);
    var atkBonus = side === 'player' ? (bonuses.atk || 0) : 0;
    var moveBonus = side === 'player' ? (bonuses.move || 0) : 0;
    var hpBonus = side === 'player' ? (bonuses.maxHp || 0) : 0;
    var maxHp = def.hp + hpBonus;
    var hp = maxHp;
    if (typeof carryHp === 'number') {
      hp = clamp(carryHp, 1, maxHp);
    }
    return {
      id: id,
      side: side,
      cls: spawn.cls,
      name: spawn.name || def.defaultName || def.name,
      role: def.role || '',
      x: spawn.x,
      y: spawn.y,
      hp: hp,
      maxHp: maxHp,
      atk: def.atk + atkBonus,
      def: def.def,
      move: def.move + moveBonus,
      minRange: def.minRange || 1,
      range: def.range,
      speed: def.speed,
      acted: false,
      moved: false,
      alive: true,
      skillCd: 0,
      maxCd: def.cooldown || 2,
      facing: side === 'player' ? 1 : -1,
      isBoss: !!def.isBoss,
      color: def.color,
      accent: def.accent || def.color
    };
  }

  function createState(mapIndex, seed, carry) {
    var idx = clamp(typeof mapIndex === 'number' ? mapIndex : 0, 0, ET.MAPS.length - 1);
    var mapDef = ET.MAPS[idx];
    var cleanSeed = (typeof seed === 'number' ? (seed >>> 0) : (((idx + 1) * 7919 + 1337) >>> 0)) || 1;
    var bonuses = (carry && carry.campaignBonuses) ? {
      atk: carry.campaignBonuses.atk || 0,
      move: carry.campaignBonuses.move || 0,
      maxHp: carry.campaignBonuses.maxHp || 0
    } : { atk: 0, move: 0, maxHp: 0 };
    var rosterHp = (carry && carry.rosterHp) ? carry.rosterHp : null;

    var units = [];
    var pSpawns = mapDef.spawns.player;
    for (var i = 0; i < pSpawns.length; i++) {
      var pId = 'p' + (i + 1);
      var carried = rosterHp && typeof rosterHp[pSpawns[i].cls] === 'number'
        ? rosterHp[pSpawns[i].cls]
        : null;
      units.push(buildUnit(pId, 'player', pSpawns[i], bonuses, carried));
    }
    var eSpawns = mapDef.spawns.enemy;
    for (var j = 0; j < eSpawns.length; j++) {
      var eId = 'e' + (j + 1);
      units.push(buildUnit(eId, 'enemy', eSpawns[j], bonuses, null));
    }

    var state = {
      mapIndex: idx,
      mapId: mapDef.id,
      mapName: mapDef.name,
      mapSubtitle: mapDef.subtitle,
      objective: mapDef.objective,
      grid: parseGrid(mapDef.rows),
      units: units,
      turnQueue: [],
      enemyQueue: [],
      round: 1,
      phase: 'player',
      log: [],
      selectedId: null,
      activeUnitId: null,
      allPlayersActed: false,
      seed: cleanSeed,
      rngState: cleanSeed,
      campaignBonuses: bonuses,
      upgradeHistory: (carry && carry.upgradeHistory) ? carry.upgradeHistory.slice() : [],
      undoSnapshot: null,
      lastEvents: [],
      turnEvents: [],
      campaignComplete: false,
      stats: (carry && carry.stats) ? {
        kills: carry.stats.kills || 0,
        damageDealt: carry.stats.damageDealt || 0,
        healsDone: carry.stats.healsDone || 0,
        turnsTaken: carry.stats.turnsTaken || 0
      } : {
        kills: 0,
        damageDealt: 0,
        healsDone: 0,
        turnsTaken: 0
      }
    };

    rebuildTurnQueue(state);
    var firstPlayer = findNextReadyPlayer(state);
    state.selectedId = firstPlayer ? firstPlayer.id : null;
    updateActiveHighlight(state);

    pushLog(state, mapDef.subtitle + ': ' + mapDef.name + '.');
    pushLog(state, 'Objective: ' + mapDef.objective);
    pushLog(state, 'Round 1 — Player Phase.');

    return state;
  }

  function selectUnit(state, unitId) {
    var u = getUnit(state, unitId);
    if (!u || !u.alive) return false;
    // Moving another unit commits any pending undo on the previous unit
    if (state.undoSnapshot && state.undoSnapshot.unitId !== u.id) {
      state.undoSnapshot = null;
    }
    state.selectedId = u.id;
    updateActiveHighlight(state);
    return true;
  }

  // Weighted Dijkstra over 12x9 grid for accurate forest(cost 2) & obstacle handling
  function reachable(state, unitOrId) {
    var unit = getUnit(state, unitOrId || state.selectedId);
    if (!unit || !unit.alive || unit.acted || unit.moved) return [];

    var bestCost = [];
    var parent = [];
    for (var y = 0; y < ET.ROWS; y++) {
      bestCost[y] = [];
      parent[y] = [];
      for (var x = 0; x < ET.COLS; x++) {
        bestCost[y][x] = 9999;
        parent[y][x] = null;
      }
    }

    bestCost[unit.y][unit.x] = 0;
    var open = [{ x: unit.x, y: unit.y, cost: 0 }];

    while (open.length > 0) {
      // Pop lowest cost node (deterministic tie-break y, x)
      var bestIdx = 0;
      for (var i = 1; i < open.length; i++) {
        if (
          open[i].cost < open[bestIdx].cost ||
          (open[i].cost === open[bestIdx].cost && (
            open[i].y < open[bestIdx].y ||
            (open[i].y === open[bestIdx].y && open[i].x < open[bestIdx].x)
          ))
        ) {
          bestIdx = i;
        }
      }
      var cur = open.splice(bestIdx, 1)[0];
      if (cur.cost > bestCost[cur.y][cur.x]) continue;

      for (var d = 0; d < DIRS.length; d++) {
        var nx = cur.x + DIRS[d].dx;
        var ny = cur.y + DIRS[d].dy;
        if (!inBounds(nx, ny)) continue;

        var tile = getTerrain(state, nx, ny);
        if (!tile || !tile.passable) continue;

        var occ = getUnitAt(state, nx, ny);
        if (occ && occ.side !== unit.side) continue;

        var nextCost = cur.cost + tile.moveCost;
        if (nextCost <= unit.move && nextCost < bestCost[ny][nx]) {
          bestCost[ny][nx] = nextCost;
          parent[ny][nx] = { x: cur.x, y: cur.y };
          open.push({ x: nx, y: ny, cost: nextCost });
        }
      }
    }

    var results = [];
    for (var ry = 0; ry < ET.ROWS; ry++) {
      for (var rx = 0; rx < ET.COLS; rx++) {
        if (rx === unit.x && ry === unit.y) continue;
        if (bestCost[ry][rx] > unit.move) continue;
        // Cannot end movement on an occupied tile
        if (getUnitAt(state, rx, ry)) continue;

        var path = [];
        var px = rx;
        var py = ry;
        while (px !== null && py !== null) {
          path.push({ x: px, y: py });
          var p = parent[py][px];
          if (!p) break;
          px = p.x;
          py = p.y;
        }
        path.reverse();
        results.push({ x: rx, y: ry, cost: bestCost[ry][rx], path: path });
      }
    }
    return results;
  }

  function effectiveRange(state, unit, fromPos, customMin, customMax) {
    var ax = fromPos ? fromPos.x : unit.x;
    var ay = fromPos ? fromPos.y : unit.y;
    var minR = typeof customMin === 'number' ? customMin : unit.minRange;
    var maxR = typeof customMax === 'number' ? customMax : unit.range;
    var tile = getTerrain(state, ax, ay);
    if (tile && tile.rangeBonus > 0 && maxR >= 2) {
      maxR += tile.rangeBonus;
    }
    return { min: minR, max: maxR };
  }

  function attackTargets(state, unitOrId, fromPos) {
    var unit = getUnit(state, unitOrId || state.selectedId);
    if (!unit || !unit.alive) return [];
    if (!fromPos && unit.acted) return [];

    var ax = fromPos ? fromPos.x : unit.x;
    var ay = fromPos ? fromPos.y : unit.y;
    var rng = effectiveRange(state, unit, fromPos);
    var targets = [];

    for (var i = 0; i < state.units.length; i++) {
      var other = state.units[i];
      if (!other.alive || other.hp <= 0 || other.side === unit.side) continue;
      var dist = manhattan(ax, ay, other.x, other.y);
      if (dist >= rng.min && dist <= rng.max) {
        targets.push(other);
      }
    }
    return targets;
  }

  function computeFlankInfo(state, attacker, defender, ax, ay) {
    var flankCount = 0;
    var isPincer = false;
    var atkDx = defender.x - ax;
    var atkDy = defender.y - ay;

    for (var i = 0; i < state.units.length; i++) {
      var ally = state.units[i];
      if (!ally.alive || ally.hp <= 0) continue;
      if (ally.side !== attacker.side || ally.id === attacker.id) continue;
      if (manhattan(ally.x, ally.y, defender.x, defender.y) === 1) {
        flankCount++;
        var allyDx = defender.x - ally.x;
        var allyDy = defender.y - ally.y;
        if (
          (atkDx !== 0 && allyDx === -Math.sign(atkDx) && atkDy === 0 && allyDy === 0) ||
          (atkDy !== 0 && allyDy === -Math.sign(atkDy) && atkDx === 0 && allyDx === 0)
        ) {
          isPincer = true;
        }
      }
    }

    var bonusDmg = flankCount > 0 ? (isPincer ? 3 : 2) : 0;
    var bonusHit = flankCount > 0 ? 10 : 0;
    return {
      flanked: flankCount > 0,
      isPincer: isPincer,
      flankCount: flankCount,
      bonusDmg: bonusDmg,
      bonusHit: bonusHit
    };
  }

  function damagePreview(state, attackerOrId, defenderOrId, opts) {
    var attacker = getUnit(state, attackerOrId);
    var defender = getUnit(state, defenderOrId);
    if (!attacker || !defender || !attacker.alive || !defender.alive) return null;

    var o = opts || {};
    var ax = o.fromPos ? o.fromPos.x : attacker.x;
    var ay = o.fromPos ? o.fromPos.y : attacker.y;

    var atkTile = getTerrain(state, ax, ay);
    var defTile = getTerrain(state, defender.x, defender.y);

    var terrainDef = defTile ? defTile.defBonus : 0;
    var terrainAvoid = defTile ? defTile.avoidBonus : 0;
    var atkElev = atkTile ? atkTile.elev : 0;
    var defElev = defTile ? defTile.elev : 0;
    var heightDiff = atkElev - defElev;

    var heightBonusDmg = 0;
    var heightHitBonus = 0;
    if (heightDiff > 0) {
      heightBonusDmg = atkTile && atkTile.atkBonus ? atkTile.atkBonus : 2;
      heightHitBonus = 10;
    } else if (heightDiff < 0) {
      heightBonusDmg = -1;
      heightHitBonus = -5;
    }

    var flank = computeFlankInfo(state, attacker, defender, ax, ay);
    var power = typeof o.power === 'number' ? o.power : 1.0;
    var bonusDmg = typeof o.bonusDmg === 'number' ? o.bonusDmg : 0;
    var pierce = typeof o.pierce === 'number' ? o.pierce : 0;

    var rawAtk = Math.round(attacker.atk * power) + bonusDmg + heightBonusDmg + flank.bonusDmg;
    var effectiveDef = Math.max(0, defender.def + terrainDef - pierce);
    var damage = Math.max(1, rawAtk - effectiveDef);

    var dist = manhattan(ax, ay, defender.x, defender.y);
    var baseHit = o.isSkill ? 94 : (dist > 1 ? 88 : 92);
    var speedMod = clamp((attacker.speed - defender.speed) * 2, -10, 10);
    var hitChance = clamp(
      baseHit + speedMod - terrainAvoid + heightHitBonus + flank.bonusHit,
      55,
      98
    );

    var critChance = clamp(
      5 + (flank.flanked ? 10 : 0) + (heightDiff > 0 ? 5 : 0) + (o.isSkill ? 5 : 0),
      5,
      30
    );
    var critDamage = Math.max(damage + 1, Math.round(damage * 1.5));

    var reasons = [];
    if (heightBonusDmg > 0) reasons.push('High Ground +' + heightBonusDmg);
    if (heightBonusDmg < 0) reasons.push('Uphill ' + heightBonusDmg);
    if (flank.isPincer) reasons.push('Pincer +' + flank.bonusDmg);
    else if (flank.flanked) reasons.push('Flank +' + flank.bonusDmg);
    if (terrainDef > 0) reasons.push((defTile ? defTile.name : 'Cover') + ' DEF +' + terrainDef);
    if (pierce > 0) reasons.push('Pierce ' + pierce);

    return {
      attackerId: attacker.id,
      defenderId: defender.id,
      damage: damage,
      critDamage: critDamage,
      hitChance: hitChance,
      critChance: critChance,
      lethal: damage >= defender.hp,
      rawAtk: rawAtk,
      effectiveDef: effectiveDef,
      terrainDef: terrainDef,
      terrainAvoid: terrainAvoid,
      heightDiff: heightDiff,
      heightBonusDmg: heightBonusDmg,
      flanked: flank.flanked,
      isPincer: flank.isPincer,
      flankBonusDmg: flank.bonusDmg,
      reasons: reasons
    };
  }

  function findDashLanding(state, blade, enemy, fromPos) {
    var sx = fromPos ? fromPos.x : blade.x;
    var sy = fromPos ? fromPos.y : blade.y;
    var dist = manhattan(sx, sy, enemy.x, enemy.y);
    if (dist === 1) {
      return { x: sx, y: sy, dashed: false, path: [{ x: sx, y: sy }] };
    }

    var def = ET.getClassDef(blade.cls, blade.side);
    var maxDash = (def && def.skill && def.skill.dashRange) ? def.skill.dashRange : 2;
    if (dist > maxDash + 1) return null;

    // Short unweighted BFS up to maxDash steps (ignores forest slowdown during lunge, respects walls/rivers/enemies)
    var seen = {};
    var queue = [{ x: sx, y: sy, steps: 0, path: [{ x: sx, y: sy }] }];
    seen[sx + ',' + sy] = true;
    var reachableDash = {};
    reachableDash[sx + ',' + sy] = queue[0];

    while (queue.length > 0) {
      var cur = queue.shift();
      if (cur.steps >= maxDash) continue;
      for (var d = 0; d < DIRS.length; d++) {
        var nx = cur.x + DIRS[d].dx;
        var ny = cur.y + DIRS[d].dy;
        var key = nx + ',' + ny;
        if (!inBounds(nx, ny) || seen[key]) continue;
        var tile = getTerrain(state, nx, ny);
        if (!tile || !tile.passable) continue;
        var occ = getUnitAt(state, nx, ny);
        if (occ && occ.side !== blade.side) continue;
        seen[key] = true;
        var nextNode = {
          x: nx,
          y: ny,
          steps: cur.steps + 1,
          path: cur.path.concat([{ x: nx, y: ny }])
        };
        reachableDash[key] = nextNode;
        queue.push(nextNode);
      }
    }

    var best = null;
    for (var i = 0; i < DIRS.length; i++) {
      var lx = enemy.x + DIRS[i].dx;
      var ly = enemy.y + DIRS[i].dy;
      var lKey = lx + ',' + ly;
      var node = reachableDash[lKey];
      if (!node) continue;
      var occAtLand = getUnitAt(state, lx, ly);
      if (occAtLand && occAtLand.id !== blade.id) continue;

      var tileAtLand = getTerrain(state, lx, ly);
      var score = -node.steps * 10 + (tileAtLand ? tileAtLand.elev * 4 + tileAtLand.defBonus * 2 : 0);
      if (
        !best ||
        score > best.score ||
        (score === best.score && (ly < best.y || (ly === best.y && lx < best.x)))
      ) {
        best = { x: lx, y: ly, dashed: !(lx === sx && ly === sy), path: node.path, score: score };
      }
    }
    return best;
  }

  function skillArea(state, unitOrId, tx, ty) {
    var unit = getUnit(state, unitOrId || state.selectedId);
    if (!unit) return [];
    var def = ET.getClassDef(unit.cls, unit.side);
    var skill = def && def.skill;
    if (!skill) return [];

    var tiles = [];
    if (skill.kind === 'aoe') {
      if (inBounds(tx, ty)) tiles.push({ x: tx, y: ty });
      for (var d = 0; d < DIRS.length; d++) {
        var nx = tx + DIRS[d].dx;
        var ny = ty + DIRS[d].dy;
        if (inBounds(nx, ny)) tiles.push({ x: nx, y: ny });
      }
    } else if (skill.kind === 'selfAoe') {
      for (var s = 0; s < DIRS.length; s++) {
        var sx = unit.x + DIRS[s].dx;
        var sy = unit.y + DIRS[s].dy;
        if (inBounds(sx, sy)) tiles.push({ x: sx, y: sy });
      }
    } else {
      if (inBounds(tx, ty)) tiles.push({ x: tx, y: ty });
    }
    return tiles;
  }

  function skillTargets(state, unitOrId, fromPos) {
    var unit = getUnit(state, unitOrId || state.selectedId);
    if (!unit || !unit.alive) return [];
    if (!fromPos && (unit.acted || unit.skillCd > 0)) return [];
    if (fromPos && unit.skillCd > 0) return [];

    var def = ET.getClassDef(unit.cls, unit.side);
    var skill = def && def.skill;
    if (!skill) return [];

    var ax = fromPos ? fromPos.x : unit.x;
    var ay = fromPos ? fromPos.y : unit.y;
    var results = [];

    if (skill.kind === 'dash') {
      for (var i = 0; i < state.units.length; i++) {
        var enemy = state.units[i];
        if (!enemy.alive || enemy.side === unit.side) continue;
        var landing = findDashLanding(state, unit, enemy, fromPos);
        if (landing) {
          results.push({
            x: enemy.x,
            y: enemy.y,
            targetId: enemy.id,
            landX: landing.x,
            landY: landing.y,
            dashed: landing.dashed,
            path: landing.path
          });
        }
      }
      return results;
    }

    if (skill.kind === 'heal') {
      var hRng = effectiveRange(state, unit, fromPos, skill.minRange, skill.range);
      var casterTile = getTerrain(state, ax, ay);
      var healBonus = (casterTile && casterTile.elev > 0) ? 2 : 0;
      for (var h = 0; h < state.units.length; h++) {
        var ally = state.units[h];
        if (!ally.alive || ally.side !== unit.side) continue;
        var distH = manhattan(ax, ay, ally.x, ally.y);
        if (distH >= hRng.min && distH <= hRng.max) {
          results.push({
            x: ally.x,
            y: ally.y,
            targetId: ally.id,
            healAmount: (skill.healAmount || 14) + healBonus
          });
        }
      }
      return results;
    }

    if (skill.kind === 'selfAoe') {
      var adjTargets = [];
      for (var s = 0; s < DIRS.length; s++) {
        var uAdj = getUnitAt(state, ax + DIRS[s].dx, ay + DIRS[s].dy);
        if (uAdj && uAdj.side !== unit.side) adjTargets.push(uAdj);
      }
      if (adjTargets.length > 0) {
        results.push({
          x: ax,
          y: ay,
          area: DIRS.map(function (dir) { return { x: ax + dir.dx, y: ay + dir.dy }; })
            .filter(function (pt) { return inBounds(pt.x, pt.y); }),
          targets: adjTargets
        });
      }
      return results;
    }

    if (skill.kind === 'aoe') {
      var aRng = effectiveRange(state, unit, fromPos, skill.minRange, skill.range);
      for (var y = 0; y < ET.ROWS; y++) {
        for (var x = 0; x < ET.COLS; x++) {
          var distA = manhattan(ax, ay, x, y);
          if (distA < aRng.min || distA > aRng.max) continue;
          var area = skillArea(state, unit, x, y);
          var hitUnits = [];
          for (var a = 0; a < area.length; a++) {
            var occ = getUnitAt(state, area[a].x, area[a].y);
            if (occ && occ.side !== unit.side) hitUnits.push(occ);
          }
          results.push({
            x: x,
            y: y,
            area: area,
            targets: hitUnits,
            hasTargets: hitUnits.length > 0
          });
        }
      }
      return results;
    }

    if (skill.kind === 'attack') {
      var kRng = effectiveRange(state, unit, fromPos, skill.minRange, skill.range);
      for (var k = 0; k < state.units.length; k++) {
        var foe = state.units[k];
        if (!foe.alive || foe.side === unit.side) continue;
        var distK = manhattan(ax, ay, foe.x, foe.y);
        if (distK >= kRng.min && distK <= kRng.max) {
          results.push({ x: foe.x, y: foe.y, targetId: foe.id });
        }
      }
    }

    return results;
  }

  function applyStrike(state, attacker, defender, opts, verb) {
    var preview = damagePreview(state, attacker, defender, opts);
    if (!preview) return null;

    var hitRoll = nextRand(state) * 100;
    var hit = hitRoll < preview.hitChance;
    var isCrit = false;
    var dmg = 0;
    var killed = false;

    if (hit) {
      var critRoll = nextRand(state) * 100;
      isCrit = critRoll < preview.critChance;
      dmg = isCrit ? preview.critDamage : preview.damage;
      defender.hp = Math.max(0, defender.hp - dmg);
      if (attacker.side === 'player') {
        state.stats.damageDealt += dmg;
      }
      if (defender.hp <= 0) {
        defender.alive = false;
        killed = true;
        if (attacker.side === 'player') {
          state.stats.kills += 1;
        }
      }
    }

    var tag = '';
    if (preview.isPincer) tag = ' [Pincer]';
    else if (preview.flanked) tag = ' [Flank]';
    else if (preview.heightBonusDmg > 0) tag = ' [High Ground]';

    if (!hit) {
      pushLog(state, attacker.name + ' ' + verb + ' ' + defender.name + ' — missed!');
    } else {
      var prefix = isCrit ? 'CRIT! ' : '';
      var suffix = killed ? ' — defeated!' : ' (' + defender.hp + '/' + defender.maxHp + ' HP).';
      pushLog(state, prefix + attacker.name + ' ' + verb + ' ' + defender.name + ' for ' + dmg + ' DMG' + tag + suffix);
    }

    var evt = {
      type: 'strike',
      attackerId: attacker.id,
      defenderId: defender.id,
      from: { x: attacker.x, y: attacker.y },
      to: { x: defender.x, y: defender.y },
      hit: hit,
      crit: isCrit,
      damage: dmg,
      killed: killed,
      skillId: opts && opts.skillId ? opts.skillId : null
    };
    pushEvent(state, evt);
    return evt;
  }

  function finalizeUnitAction(state, unit) {
    unit.acted = true;
    unit.moved = true;
    state.undoSnapshot = null;
    rebuildTurnQueue(state);
    checkEnd(state);
    if (state.phase === 'player') {
      var nextReady = findNextReadyPlayer(state);
      if (nextReady) {
        state.selectedId = nextReady.id;
      }
      updateActiveHighlight(state);
    }
  }

  function moveUnit(state, unitId, tx, ty, internalAi) {
    if (!internalAi && state.phase !== 'player') {
      return { ok: false, reason: 'Not player phase' };
    }
    var unit = getUnit(state, unitId || state.selectedId);
    if (!unit || !unit.alive) return { ok: false, reason: 'Invalid unit' };
    if (!internalAi && unit.side !== 'player') return { ok: false, reason: 'Not a player unit' };
    if (unit.acted || unit.moved) return { ok: false, reason: 'Unit already moved or acted' };

    var cells = reachable(state, unit);
    var dest = null;
    for (var i = 0; i < cells.length; i++) {
      if (cells[i].x === tx && cells[i].y === ty) {
        dest = cells[i];
        break;
      }
    }
    if (!dest) return { ok: false, reason: 'Tile not reachable' };

    if (!internalAi) {
      state.lastEvents = [];
      state.undoSnapshot = {
        unitId: unit.id,
        x: unit.x,
        y: unit.y,
        facing: unit.facing
      };
    }

    var from = { x: unit.x, y: unit.y };
    if (tx !== unit.x) unit.facing = tx > unit.x ? 1 : -1;
    unit.x = tx;
    unit.y = ty;
    unit.moved = true;

    var evt = {
      type: 'move',
      unitId: unit.id,
      from: from,
      to: { x: tx, y: ty },
      path: dest.path
    };
    pushEvent(state, evt);
    return { ok: true, path: dest.path, event: evt };
  }

  function undoMove(state) {
    if (state.phase !== 'player' || !state.undoSnapshot) {
      return { ok: false, reason: 'Nothing to undo' };
    }
    var snap = state.undoSnapshot;
    var unit = getUnit(state, snap.unitId);
    if (!unit || !unit.alive || unit.acted) {
      state.undoSnapshot = null;
      return { ok: false, reason: 'Cannot undo' };
    }
    unit.x = snap.x;
    unit.y = snap.y;
    unit.facing = snap.facing;
    unit.moved = false;
    state.undoSnapshot = null;
    state.selectedId = unit.id;
    updateActiveHighlight(state);
    return { ok: true, unitId: unit.id };
  }

  function attack(state, attackerId, defenderId, internalAi) {
    if (!internalAi && state.phase !== 'player') {
      return { ok: false, reason: 'Not player phase' };
    }
    var attacker = getUnit(state, attackerId || state.selectedId);
    var defender = getUnit(state, defenderId);
    if (!attacker || !defender || !attacker.alive || !defender.alive) {
      return { ok: false, reason: 'Invalid combatant' };
    }
    if (!internalAi && attacker.side !== 'player') {
      return { ok: false, reason: 'Not a player unit' };
    }
    if (attacker.acted) return { ok: false, reason: 'Unit already acted' };

    var valid = attackTargets(state, attacker);
    var found = false;
    for (var i = 0; i < valid.length; i++) {
      if (valid[i].id === defender.id) {
        found = true;
        break;
      }
    }
    if (!found) return { ok: false, reason: 'Target out of range' };

    if (!internalAi) state.lastEvents = [];
    if (defender.x !== attacker.x) attacker.facing = defender.x > attacker.x ? 1 : -1;

    var evt = applyStrike(state, attacker, defender, {}, 'strikes');
    if (!internalAi) {
      finalizeUnitAction(state, attacker);
    } else {
      attacker.acted = true;
      attacker.moved = true;
      rebuildTurnQueue(state);
      checkEnd(state);
    }
    return { ok: true, event: evt };
  }

  function useSkill(state, unitId, targetArg, targetY, internalAi) {
    if (!internalAi && state.phase !== 'player') {
      return { ok: false, reason: 'Not player phase' };
    }
    var unit = getUnit(state, unitId || state.selectedId);
    if (!unit || !unit.alive) return { ok: false, reason: 'Invalid unit' };
    if (!internalAi && unit.side !== 'player') return { ok: false, reason: 'Not a player unit' };
    if (unit.acted) return { ok: false, reason: 'Unit already acted' };
    if (unit.skillCd > 0) return { ok: false, reason: 'Skill on cooldown' };

    var def = ET.getClassDef(unit.cls, unit.side);
    var skill = def && def.skill;
    if (!skill) return { ok: false, reason: 'No skill available' };

    var tx, ty, explicitUnit = null;
    if (typeof targetArg === 'string') {
      explicitUnit = getUnit(state, targetArg);
      if (!explicitUnit || !explicitUnit.alive) return { ok: false, reason: 'Invalid target unit' };
      tx = explicitUnit.x;
      ty = explicitUnit.y;
    } else if (targetArg && typeof targetArg === 'object') {
      tx = targetArg.x;
      ty = targetArg.y;
    } else {
      tx = targetArg;
      ty = targetY;
    }

    var options = skillTargets(state, unit);
    var chosen = null;
    for (var i = 0; i < options.length; i++) {
      if (options[i].x === tx && options[i].y === ty) {
        chosen = options[i];
        break;
      }
    }
    if (!chosen) return { ok: false, reason: 'Invalid skill target' };

    if (!internalAi) state.lastEvents = [];
    var events = [];

    if (skill.kind === 'heal') {
      var ally = getUnit(state, chosen.targetId);
      if (!ally || !ally.alive) return { ok: false, reason: 'Invalid heal target' };
      var before = ally.hp;
      ally.hp = Math.min(ally.maxHp, ally.hp + chosen.healAmount);
      var healed = ally.hp - before;
      if (unit.side === 'player') state.stats.healsDone += healed;
      pushLog(state, unit.name + ' casts ' + skill.name + ' on ' + ally.name + ' (+' + healed + ' HP, ' + ally.hp + '/' + ally.maxHp + ').');
      var healEvt = {
        type: 'heal',
        unitId: unit.id,
        targetId: ally.id,
        to: { x: ally.x, y: ally.y },
        amount: healed,
        skillId: skill.id
      };
      pushEvent(state, healEvt);
      events.push(healEvt);
    } else if (skill.kind === 'dash') {
      var foe = getUnit(state, chosen.targetId);
      if (!foe || !foe.alive) return { ok: false, reason: 'Invalid dash target' };
      if (chosen.dashed) {
        var prev = { x: unit.x, y: unit.y };
        if (chosen.landX !== unit.x) unit.facing = chosen.landX > unit.x ? 1 : -1;
        unit.x = chosen.landX;
        unit.y = chosen.landY;
        var dashEvt = {
          type: 'dash',
          unitId: unit.id,
          from: prev,
          to: { x: unit.x, y: unit.y },
          path: chosen.path,
          skillId: skill.id
        };
        pushEvent(state, dashEvt);
        events.push(dashEvt);
      }
      if (foe.x !== unit.x) unit.facing = foe.x > unit.x ? 1 : -1;
      var dashHit = applyStrike(state, unit, foe, {
        power: skill.power,
        bonusDmg: skill.bonusDmg,
        pierce: skill.pierce,
        isSkill: true,
        skillId: skill.id
      }, 'unleashes ' + skill.name + ' on');
      if (dashHit) events.push(dashHit);
    } else if (skill.kind === 'aoe' || skill.kind === 'selfAoe') {
      if (!chosen.targets || chosen.targets.length === 0) {
        return { ok: false, reason: 'No enemies in skill area' };
      }
      if (tx !== unit.x) unit.facing = tx > unit.x ? 1 : -1;
      var aoeEvt = {
        type: 'aoe',
        unitId: unit.id,
        center: { x: tx, y: ty },
        area: chosen.area,
        skillId: skill.id,
        skillName: skill.name
      };
      pushEvent(state, aoeEvt);
      events.push(aoeEvt);
      for (var t = 0; t < chosen.targets.length; t++) {
        var target = chosen.targets[t];
        if (!target.alive) continue;
        var aoeHit = applyStrike(state, unit, target, {
          power: skill.power,
          bonusDmg: skill.bonusDmg,
          pierce: skill.pierce,
          isSkill: true,
          skillId: skill.id
        }, 'blasts (' + skill.name + ')');
        if (aoeHit) events.push(aoeHit);
      }
    } else if (skill.kind === 'attack') {
      var targetUnit = getUnit(state, chosen.targetId);
      if (!targetUnit || !targetUnit.alive) return { ok: false, reason: 'Invalid skill target' };
      if (targetUnit.x !== unit.x) unit.facing = targetUnit.x > unit.x ? 1 : -1;
      var atkHit = applyStrike(state, unit, targetUnit, {
        power: skill.power,
        bonusDmg: skill.bonusDmg,
        pierce: skill.pierce,
        isSkill: true,
        skillId: skill.id
      }, 'uses ' + skill.name + ' on');
      if (atkHit) events.push(atkHit);
    }

    unit.skillCd = unit.maxCd;
    if (!internalAi) {
      finalizeUnitAction(state, unit);
    } else {
      unit.acted = true;
      unit.moved = true;
      rebuildTurnQueue(state);
      checkEnd(state);
    }
    return { ok: true, events: events };
  }

  function waitUnit(state, unitId, internalAi) {
    if (!internalAi && state.phase !== 'player') {
      return { ok: false, reason: 'Not player phase' };
    }
    var unit = getUnit(state, unitId || state.selectedId);
    if (!unit || !unit.alive) return { ok: false, reason: 'Invalid unit' };
    if (!internalAi && unit.side !== 'player') return { ok: false, reason: 'Not a player unit' };
    if (unit.acted) return { ok: false, reason: 'Unit already acted' };

    if (!internalAi) {
      state.lastEvents = [];
      pushLog(state, unit.name + ' holds position.');
    }
    var evt = { type: 'wait', unitId: unit.id, at: { x: unit.x, y: unit.y } };
    pushEvent(state, evt);

    if (!internalAi) {
      finalizeUnitAction(state, unit);
    } else {
      unit.acted = true;
      unit.moved = true;
      rebuildTurnQueue(state);
    }
    return { ok: true, event: evt };
  }

  // Full-map BFS/Dijkstra distance map from all living player tiles (navigates bridges & walls)
  function bfsDistanceFromPlayers(state, movingUnit) {
    var dist = [];
    for (var y = 0; y < ET.ROWS; y++) {
      dist[y] = [];
      for (var x = 0; x < ET.COLS; x++) {
        dist[y][x] = 9999;
      }
    }

    var players = getLivingUnits(state, 'player');
    var open = [];
    for (var i = 0; i < players.length; i++) {
      var p = players[i];
      // Slight bias toward low-HP players so enemies converge on wounded targets
      var hpBias = Math.floor((p.hp / p.maxHp) * 1.5);
      dist[p.y][p.x] = hpBias;
      open.push({ x: p.x, y: p.y, cost: hpBias });
    }

    while (open.length > 0) {
      var bestIdx = 0;
      for (var k = 1; k < open.length; k++) {
        if (open[k].cost < open[bestIdx].cost) bestIdx = k;
      }
      var cur = open.splice(bestIdx, 1)[0];
      if (cur.cost > dist[cur.y][cur.x]) continue;

      for (var d = 0; d < DIRS.length; d++) {
        var nx = cur.x + DIRS[d].dx;
        var ny = cur.y + DIRS[d].dy;
        if (!inBounds(nx, ny)) continue;
        var tile = getTerrain(state, nx, ny);
        if (!tile || !tile.passable) continue;
        var occ = getUnitAt(state, nx, ny);
        var crowdPenalty = (occ && occ.id !== movingUnit.id && occ.side === movingUnit.side) ? 1.5 : 0;
        var nextCost = cur.cost + tile.moveCost + crowdPenalty;
        if (nextCost < dist[ny][nx]) {
          dist[ny][nx] = nextCost;
          open.push({ x: nx, y: ny, cost: nextCost });
        }
      }
    }
    return dist;
  }

  function nearestPlayerDist(state, x, y) {
    var players = getLivingUnits(state, 'player');
    var best = 9999;
    for (var i = 0; i < players.length; i++) {
      var d = manhattan(x, y, players[i].x, players[i].y);
      if (d < best) best = d;
    }
    return best;
  }

  function runEnemyUnitAI(state, enemy) {
    if (!enemy || !enemy.alive || enemy.acted) return;
    var players = getLivingUnits(state, 'player');
    if (players.length === 0) return;

    var moves = reachable(state, enemy);
    var candidates = [{ x: enemy.x, y: enemy.y, cost: 0, isStay: true }].concat(moves);
    var isRanged = enemy.range >= 2;
    var lowHp = !enemy.isBoss && (enemy.hp / enemy.maxHp <= 0.30);

    var bestAction = null;
    var bestLethal = null;

    for (var c = 0; c < candidates.length; c++) {
      var pos = candidates[c];
      var posTile = getTerrain(state, pos.x, pos.y);
      var distToNearest = nearestPlayerDist(state, pos.x, pos.y);

      var posScore = 0;
      if (posTile) {
        posScore += posTile.defBonus * 3 + (posTile.elev > 0 ? 6 : 0);
      }
      if (isRanged) {
        if (distToNearest === 1) posScore -= 28;
        else if (distToNearest === enemy.range || distToNearest === enemy.range + 1) posScore += 14;
        else if (distToNearest >= 2) posScore += 8;
      }

      // 1) Evaluate basic attacks from this candidate position
      var atkTargets = attackTargets(state, enemy, pos);
      for (var t = 0; t < atkTargets.length; t++) {
        var target = atkTargets[t];
        var preview = damagePreview(state, enemy, target, { fromPos: pos });
        if (!preview) continue;
        var expected = preview.damage * (preview.hitChance / 100);
        var lowHpFocus = (1 - target.hp / target.maxHp) * 32 + Math.max(0, 32 - target.hp) * 0.6;
        var score = posScore + expected * 3.0 + lowHpFocus + (preview.lethal ? 65 : 0);

        var plan = {
          kind: 'attack',
          moveX: pos.x,
          moveY: pos.y,
          isStay: !!pos.isStay,
          targetId: target.id,
          lethal: preview.lethal,
          score: score
        };
        if (preview.lethal && (!bestLethal || plan.score > bestLethal.score)) {
          bestLethal = plan;
        }
        if (!bestAction || plan.score > bestAction.score) {
          bestAction = plan;
        }
      }

      // 2) Evaluate enemy skill from this candidate position (when off cooldown)
      if (enemy.skillCd === 0) {
        var def = ET.getClassDef(enemy.cls, enemy.side);
        var skill = def && def.skill;
        if (skill) {
          var sOpts = skillTargets(state, enemy, pos);
          for (var s = 0; s < sOpts.length; s++) {
            var opt = sOpts[s];
            var skillScore = posScore + 6;
            var anyLethal = false;
            var validSkill = false;

            if (skill.kind === 'aoe' || skill.kind === 'selfAoe') {
              if (!opt.targets || opt.targets.length === 0) continue;
              // Prefer AoE when hitting 2+ heroes or boss cataclysm on any hero
              if (opt.targets.length < 2 && !enemy.isBoss) continue;
              validSkill = true;
              for (var k = 0; k < opt.targets.length; k++) {
                var aTarget = opt.targets[k];
                var aPrev = damagePreview(state, enemy, aTarget, {
                  fromPos: pos,
                  power: skill.power,
                  bonusDmg: skill.bonusDmg,
                  pierce: skill.pierce,
                  isSkill: true
                });
                if (!aPrev) continue;
                skillScore += aPrev.damage * (aPrev.hitChance / 100) * 3.2;
                skillScore += (1 - aTarget.hp / aTarget.maxHp) * 24;
                if (aPrev.lethal) {
                  skillScore += 65;
                  anyLethal = true;
                }
              }
            } else if (skill.kind === 'attack' && opt.targetId) {
              var sTarget = getUnit(state, opt.targetId);
              if (!sTarget) continue;
              var sPrev = damagePreview(state, enemy, sTarget, {
                fromPos: pos,
                power: skill.power,
                bonusDmg: skill.bonusDmg,
                pierce: skill.pierce,
                isSkill: true
              });
              if (!sPrev) continue;
              validSkill = true;
              skillScore += sPrev.damage * (sPrev.hitChance / 100) * 3.1;
              skillScore += (1 - sTarget.hp / sTarget.maxHp) * 32 + Math.max(0, 32 - sTarget.hp) * 0.6;
              if (sPrev.lethal) {
                skillScore += 65;
                anyLethal = true;
              }
            }

            if (validSkill) {
              var sPlan = {
                kind: 'skill',
                moveX: pos.x,
                moveY: pos.y,
                isStay: !!pos.isStay,
                tx: opt.x,
                ty: opt.y,
                lethal: anyLethal,
                score: skillScore
              };
              if (anyLethal && (!bestLethal || sPlan.score > bestLethal.score)) {
                bestLethal = sPlan;
              }
              if (!bestAction || sPlan.score > bestAction.score) {
                bestAction = sPlan;
              }
            }
          }
        }
      }
    }

    // Retreat behavior when HP is low (unless a lethal finisher is available)
    if (lowHp && !bestLethal) {
      var bestRetreat = null;
      for (var r = 0; r < candidates.length; r++) {
        var rPos = candidates[r];
        var rTile = getTerrain(state, rPos.x, rPos.y);
        var rDist = nearestPlayerDist(state, rPos.x, rPos.y);
        var rScore = rDist * 12 + (rTile ? rTile.defBonus * 5 + (rTile.elev > 0 ? 4 : 0) : 0);
        if (!bestRetreat || rScore > bestRetreat.score) {
          bestRetreat = { x: rPos.x, y: rPos.y, isStay: !!rPos.isStay, score: rScore };
        }
      }
      if (bestRetreat && !bestRetreat.isStay) {
        moveUnit(state, enemy.id, bestRetreat.x, bestRetreat.y, true);
        pushLog(state, enemy.name + ' retreats to safety.');
      }
      // Ranged units may still fire a parting shot if safely at range >= 2
      if (isRanged && nearestPlayerDist(state, enemy.x, enemy.y) >= 2) {
        var safeTargets = attackTargets(state, enemy);
        if (safeTargets.length > 0) {
          safeTargets.sort(function (a, b) { return a.hp - b.hp; });
          attack(state, enemy.id, safeTargets[0].id, true);
          return;
        }
      }
      waitUnit(state, enemy.id, true);
      return;
    }

    // Execute highest-scoring attack or skill
    var chosenPlan = bestLethal || bestAction;
    if (chosenPlan) {
      if (!chosenPlan.isStay) {
        moveUnit(state, enemy.id, chosenPlan.moveX, chosenPlan.moveY, true);
      }
      if (chosenPlan.kind === 'skill') {
        useSkill(state, enemy.id, chosenPlan.tx, chosenPlan.ty, true);
      } else {
        attack(state, enemy.id, chosenPlan.targetId, true);
      }
      return;
    }

    // No target in range: BFS pathfind toward nearest hero (ranged tries to keep ideal range)
    var bfsDist = bfsDistanceFromPlayers(state, enemy);
    var bestMove = null;
    for (var m = 0; m < candidates.length; m++) {
      var mPos = candidates[m];
      var pathDist = bfsDist[mPos.y][mPos.x];
      var mTile = getTerrain(state, mPos.x, mPos.y);
      var mNearest = nearestPlayerDist(state, mPos.x, mPos.y);
      var moveScore;

      if (isRanged) {
        // Approach until optimal ranged distance (2..range), avoid closing to dist 1
        var idealDiff = Math.abs(pathDist - enemy.range);
        moveScore = -idealDiff * 14 - pathDist * 2 + (mNearest === 1 ? -25 : 0);
        if (mTile && mTile.elev > 0) moveScore += 5;
        if (mTile && mTile.defBonus > 0) moveScore += 3;
      } else {
        moveScore = -pathDist * 14 + (mTile ? mTile.defBonus * 2 + (mTile.elev > 0 ? 3 : 0) : 0);
      }

      // Slight preference to actually advance rather than stall if tied
      if (!mPos.isStay) moveScore += 0.25;

      if (!bestMove || moveScore > bestMove.score) {
        bestMove = { x: mPos.x, y: mPos.y, isStay: !!mPos.isStay, score: moveScore };
      }
    }

    if (bestMove && !bestMove.isStay) {
      moveUnit(state, enemy.id, bestMove.x, bestMove.y, true);
    }
    waitUnit(state, enemy.id, true);
  }

  function finishEnemyPhase(state) {
    if (checkEnd(state) !== 'enemy') {
      updateActiveHighlight(state);
      return state.phase;
    }

    state.round += 1;
    state.stats.turnsTaken += 1;
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (!u.alive) continue;
      u.acted = false;
      u.moved = false;
      if (u.skillCd > 0) u.skillCd -= 1;
    }

    state.phase = 'player';
    state.enemyQueue = [];
    state.undoSnapshot = null;
    rebuildTurnQueue(state);
    var firstReady = findNextReadyPlayer(state);
    state.selectedId = firstReady ? firstReady.id : null;
    updateActiveHighlight(state);
    pushLog(state, 'Round ' + state.round + ' — Player Phase.');
    return state.phase;
  }

  function stepEnemy(state) {
    if (state.phase !== 'enemy') {
      return { ok: false, done: true, phase: state.phase };
    }
    state.lastEvents = [];

    while (state.enemyQueue.length > 0) {
      var nextId = state.enemyQueue.shift();
      var enemy = getUnit(state, nextId);
      if (!enemy || !enemy.alive || enemy.acted) continue;

      state.activeUnitId = enemy.id;
      runEnemyUnitAI(state, enemy);
      checkEnd(state);

      if (state.phase !== 'enemy') {
        state.enemyQueue = [];
        updateActiveHighlight(state);
        return { ok: true, done: true, unitId: enemy.id, phase: state.phase, events: state.lastEvents.slice() };
      }

      if (state.enemyQueue.length === 0) {
        finishEnemyPhase(state);
        return { ok: true, done: true, unitId: enemy.id, phase: state.phase, events: state.lastEvents.slice() };
      }

      updateActiveHighlight(state);
      return { ok: true, done: false, unitId: enemy.id, phase: state.phase, events: state.lastEvents.slice() };
    }

    finishEnemyPhase(state);
    return { ok: true, done: true, phase: state.phase, events: state.lastEvents.slice() };
  }

  function endTurn(state, opts) {
    if (state.phase !== 'player') {
      return { ok: false, reason: 'Not player phase' };
    }

    state.undoSnapshot = null;
    state.lastEvents = [];
    state.turnEvents = [];

    // Mark any remaining player units as done for this round
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (u.alive && u.side === 'player') {
        u.acted = true;
        u.moved = true;
      }
    }

    if (checkEnd(state) !== 'player') {
      return { ok: true, phase: state.phase };
    }

    state.phase = 'enemy';
    pushLog(state, 'Round ' + state.round + ' — Ashen Host Phase.');

    var enemies = sortByInitiative(getLivingUnits(state, 'enemy'));
    state.enemyQueue = [];
    for (var e = 0; e < enemies.length; e++) {
      state.enemyQueue.push(enemies[e].id);
    }
    updateActiveHighlight(state);

    if (opts && opts.stepByStep) {
      return { ok: true, phase: state.phase, pendingEnemies: state.enemyQueue.length };
    }

    while (state.phase === 'enemy') {
      stepEnemy(state);
    }
    return { ok: true, phase: state.phase, events: state.turnEvents.slice() };
  }

  function checkEnd(state) {
    if (state.phase === 'victory' || state.phase === 'defeat') {
      return state.phase;
    }
    var playersAlive = getLivingUnits(state, 'player').length;
    var enemiesAlive = getLivingUnits(state, 'enemy').length;

    if (enemiesAlive === 0) {
      state.phase = 'victory';
      state.campaignComplete = state.mapIndex >= ET.MAPS.length - 1;
      state.activeUnitId = null;
      if (state.campaignComplete) {
        pushLog(state, 'Victory! The Ember Warden falls and the valley is saved!');
      } else {
        pushLog(state, 'Victory! ' + state.mapName + ' secured. Choose an upgrade.');
      }
    } else if (playersAlive === 0) {
      state.phase = 'defeat';
      state.activeUnitId = null;
      pushLog(state, 'Defeat — the vanguard has fallen in the ashes.');
    }
    return state.phase;
  }

  function nextMap(state, upgradeChoice) {
    var choice = upgradeChoice || 'heal';
    var nextIdx = state.mapIndex + 1;
    var bonuses = {
      atk: state.campaignBonuses.atk || 0,
      move: state.campaignBonuses.move || 0,
      maxHp: state.campaignBonuses.maxHp || 0
    };

    var upgradeHistory = state.upgradeHistory.slice();
    if (choice === 'heal') {
      bonuses.maxHp += 4;
      upgradeHistory.push('heal');
    } else if (choice === 'atk') {
      bonuses.atk += 2;
      upgradeHistory.push('atk');
    } else if (choice === 'move') {
      bonuses.move += 1;
      upgradeHistory.push('move');
    }

    // Carry hero HP forward between battles; 'heal' restores all heroes to full new maxHp
    var rosterHp = {};
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (u.side !== 'player') continue;
      var def = ET.getClassDef(u.cls, 'player');
      var newMax = def.hp + bonuses.maxHp;
      if (choice === 'heal') {
        rosterHp[u.cls] = newMax;
      } else if (u.alive && u.hp > 0) {
        rosterHp[u.cls] = Math.min(newMax, u.hp + 6);
      } else {
        // Revive fallen hero at half HP for the next battle
        rosterHp[u.cls] = Math.max(1, Math.ceil(newMax * 0.5));
      }
    }

    var nextSeed = ((state.rngState ^ (((nextIdx + 1) * 0x9E3779B9) >>> 0)) >>> 0) || 1;

    if (nextIdx >= ET.MAPS.length) {
      return createState(0, nextSeed);
    }

    var nextState = createState(nextIdx, nextSeed, {
      campaignBonuses: bonuses,
      upgradeHistory: upgradeHistory,
      rosterHp: rosterHp,
      stats: state.stats
    });

    var upgradeLabel = choice === 'heal'
      ? 'Ember Hearth (All healed, +4 Max HP)'
      : (choice === 'atk' ? 'Forged Steel (+2 ATK)' : 'Cinder Stride (+1 MOVE)');
    pushLog(nextState, 'Upgrade applied: ' + upgradeLabel + '.');
    return nextState;
  }

  ET.Engine = {
    inBounds: inBounds,
    manhattan: manhattan,
    getTerrain: getTerrain,
    getTerrainId: getTerrainId,
    getUnit: getUnit,
    getUnitAt: getUnitAt,
    getLivingUnits: getLivingUnits,
    getTurnOrder: getTurnOrder,
    isAllPlayersActed: isAllPlayersActed,
    createState: createState,
    selectUnit: selectUnit,
    reachable: reachable,
    attackTargets: attackTargets,
    skillArea: skillArea,
    skillTargets: skillTargets,
    damagePreview: damagePreview,
    moveUnit: moveUnit,
    undoMove: undoMove,
    attack: attack,
    useSkill: useSkill,
    waitUnit: waitUnit,
    endTurn: endTurn,
    stepEnemy: stepEnemy,
    checkEnd: checkEnd,
    nextMap: nextMap
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
