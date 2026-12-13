'use strict';

(function (root) {
  var ET = root.ET = root.ET || {};

  // Align shared board geometry into left ~880px battlefield area of 1280x720 canvas
  ET.BOARD = ET.BOARD || {};
  ET.BOARD.tile = 66;
  ET.BOARD.w = ET.COLS * ET.BOARD.tile; // 792
  ET.BOARD.h = ET.ROWS * ET.BOARD.tile; // 594
  ET.BOARD.x = 44;                      // 44..836 inside left 880px stage
  ET.BOARD.y = 66;                      // 66..660 below 54px title bar

  // Shared UI layout metrics referenced by render.js, hud.js, and input.js
  var LAYOUT = {
    topBar: { x: 0, y: 0, w: ET.W, h: 54 },
    boardArea: { x: 0, y: 54, w: 880, h: ET.H - 54 },
    bottomBar: { x: 44, y: 668, w: 792, h: 42 },
    rightPanel: { x: 884, y: 60, w: 384, h: 650 },
    rightInnerX: 896,
    rightInnerW: 360,
    sections: {
      objective: { y: 66, h: 56 },
      turnOrder: { y: 128, h: 74 },
      unitCard: { y: 208, h: 174 },
      preview: { y: 388, h: 114 },
      endTurn: { y: 508, h: 48 },
      log: { y: 562, h: 140 }
    }
  };

  // Internal VFX state (supports both built-in VFX and external ui arrays)
  var vfx = {
    floats: [],
    flashes: [],
    particles: [],
    shakeTimer: 0,
    shakeMag: 0
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function hash2D(x, y) {
    var h = (Math.imul(x + 17, 374761393) + Math.imul(y + 31, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function tileToScreen(gx, gy) {
    var ts = ET.BOARD.tile;
    return {
      x: ET.BOARD.x + gx * ts,
      y: ET.BOARD.y + gy * ts,
      cx: ET.BOARD.x + gx * ts + ts * 0.5,
      cy: ET.BOARD.y + gy * ts + ts * 0.5,
      size: ts
    };
  }

  function screenToTile(px, py) {
    var gx = Math.floor((px - ET.BOARD.x) / ET.BOARD.tile);
    var gy = Math.floor((py - ET.BOARD.y) / ET.BOARD.tile);
    if (gx < 0 || gx >= ET.COLS || gy < 0 || gy >= ET.ROWS) return null;
    return { x: gx, y: gy };
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r || 0, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    if (!text) return [];
    var words = String(text).split(/\s+/);
    var lines = [];
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? (cur + ' ' + words[i]) : words[i];
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = words[i];
        if (maxLines && lines.length >= maxLines - 1) {
          var rem = words.slice(i + 1).join(' ');
          var last = rem ? (cur + ' ' + rem) : cur;
          while (last.length > 3 && ctx.measureText(last + '...').width > maxWidth) {
            last = last.slice(0, -1);
          }
          if (rem && ctx.measureText(cur + ' ' + rem).width > maxWidth) {
            last = last.replace(/\s+$/, '') + '...';
          }
          lines.push(last);
          return lines;
        }
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  // ---- Built-in VFX helpers ----

  function spawnFloat(gx, gy, text, color, opts) {
    var pos = tileToScreen(gx, gy);
    var o = opts || {};
    vfx.floats.push({
      x: pos.cx + (o.ox || 0),
      y: pos.cy - 18 + (o.oy || 0),
      vy: o.vy || -38,
      text: String(text),
      color: color || '#ffd166',
      stroke: o.stroke || '#180907',
      size: o.size || 22,
      life: o.life || 1.15,
      maxLife: o.life || 1.15,
      scale: o.scale || 1
    });
  }

  function spawnAoeFlash(tiles, color, kind) {
    if (!tiles || !tiles.length) return;
    vfx.flashes.push({
      tiles: tiles.slice(),
      color: color || '#ff7b2e',
      kind: kind || 'blast',
      life: 0.58,
      maxLife: 0.58
    });
  }

  function spawnParticles(gx, gy, count, color, opts) {
    var pos = tileToScreen(gx, gy);
    var o = opts || {};
    var n = count || 12;
    for (var i = 0; i < n; i++) {
      var ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.55;
      var spd = (o.speed || 75) * (0.45 + Math.random() * 0.85);
      vfx.particles.push({
        x: pos.cx + (Math.random() - 0.5) * 14,
        y: pos.cy + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + (o.gravityBias || -24),
        size: (o.size || 4.2) * (0.6 + Math.random() * 0.7),
        color: color || '#ff9642',
        life: (o.life || 0.55) * (0.7 + Math.random() * 0.5),
        maxLife: o.life || 0.55
      });
    }
  }

  function triggerShake(magnitude, duration) {
    vfx.shakeMag = Math.max(vfx.shakeMag, magnitude || 5);
    vfx.shakeTimer = Math.max(vfx.shakeTimer, duration || 0.22);
  }

  function ingestEvents(state, events) {
    if (!events || !events.length) return;
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (!e) continue;
      if (e.type === 'strike' && e.to) {
        if (!e.hit) {
          spawnFloat(e.to.x, e.to.y, 'MISS', '#c7aa93', { size: 19, oy: -4 });
          spawnParticles(e.to.x, e.to.y, 6, '#9c867e', { speed: 45, size: 3 });
        } else {
          var label = e.crit ? ('CRIT -' + e.damage + '!') : ('-' + e.damage);
          var col = e.crit ? '#ffdf5e' : '#ff5e3a';
          spawnFloat(e.to.x, e.to.y, label, col, { size: e.crit ? 26 : 22, life: 1.25 });
          spawnParticles(e.to.x, e.to.y, e.crit ? 20 : 12, e.crit ? '#ffd166' : '#ff6b3d', {
            speed: e.crit ? 115 : 80,
            size: e.crit ? 5 : 4
          });
          if (e.crit || e.killed) triggerShake(e.crit ? 7 : 5, 0.24);
          if (e.killed) {
            spawnFloat(e.to.x, e.to.y, 'DEFEATED!', '#ff9b71', { size: 17, oy: -24, life: 1.35 });
            spawnParticles(e.to.x, e.to.y, 18, '#ff9642', { speed: 95, size: 4.5, life: 0.72 });
          }
        }
      } else if (e.type === 'heal' && e.to) {
        spawnFloat(e.to.x, e.to.y, '+' + e.amount + ' HP', '#64f0ba', { size: 22, life: 1.2 });
        spawnAoeFlash([e.to], '#52e0ad', 'heal');
        spawnParticles(e.to.x, e.to.y, 14, '#7af5c9', { speed: 55, gravityBias: -55, size: 3.8, life: 0.65 });
      } else if (e.type === 'aoe' && e.area) {
        var aoeCol = e.skillId === 'volley' ? '#ffbe4d' : '#ff5d2e';
        spawnAoeFlash(e.area, aoeCol, 'blast');
        for (var a = 0; a < e.area.length; a++) {
          spawnParticles(e.area[a].x, e.area[a].y, 7, aoeCol, { speed: 85, size: 4 });
        }
        triggerShake(6, 0.28);
      } else if (e.type === 'dash' && e.to) {
        spawnAoeFlash(e.path || [e.to], '#ffa447', 'dash');
        spawnParticles(e.to.x, e.to.y, 10, '#ffd08a', { speed: 70, size: 3.5 });
      }
    }
  }

  function updateVfx(dt) {
    var step = Math.min(0.1, Math.max(0, dt || 0.016));
    for (var i = vfx.floats.length - 1; i >= 0; i--) {
      var f = vfx.floats[i];
      f.life -= step;
      f.y += f.vy * step;
      f.vy *= 0.94;
      if (f.life <= 0) vfx.floats.splice(i, 1);
    }
    for (var j = vfx.flashes.length - 1; j >= 0; j--) {
      var fl = vfx.flashes[j];
      fl.life -= step;
      if (fl.life <= 0) vfx.flashes.splice(j, 1);
    }
    for (var k = vfx.particles.length - 1; k >= 0; k--) {
      var p = vfx.particles[k];
      p.life -= step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vx *= 0.95;
      p.vy += 90 * step;
      if (p.life <= 0) vfx.particles.splice(k, 1);
    }
    if (vfx.shakeTimer > 0) {
      vfx.shakeTimer = Math.max(0, vfx.shakeTimer - step);
      if (vfx.shakeTimer === 0) vfx.shakeMag = 0;
    }
  }

  function clearVfx() {
    vfx.floats.length = 0;
    vfx.flashes.length = 0;
    vfx.particles.length = 0;
    vfx.shakeTimer = 0;
    vfx.shakeMag = 0;
  }

  // ---- Background & Title Bar ----

  function drawBackdrop(ctx, time) {
    var bg = ctx.createLinearGradient(0, 0, ET.W, ET.H);
    bg.addColorStop(0, '#140a08');
    bg.addColorStop(0.55, '#1d0d0a');
    bg.addColorStop(1, '#100706');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, ET.W, ET.H);

    // Subtle volcanic glow behind board
    var glow = ctx.createRadialGradient(440, 370, 60, 440, 370, 520);
    glow.addColorStop(0, 'rgba(218, 86, 30, 0.14)');
    glow.addColorStop(0.6, 'rgba(130, 36, 18, 0.06)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 54, 880, ET.H - 54);

    // Ambient floating embers in outer margin
    ctx.save();
    for (var i = 0; i < 18; i++) {
      var seed = hash2D(i * 3, 91);
      var ex = (seed * 880 + Math.sin(time * 0.7 + i * 2.1) * 24 + 880) % 880;
      var ey = ET.H - ((time * (18 + (i % 5) * 5) + hash2D(i, 47) * ET.H) % (ET.H - 54));
      var alpha = 0.18 + 0.25 * Math.sin(time * 2.4 + i);
      ctx.fillStyle = i % 3 === 0
        ? 'rgba(255, 198, 92, ' + alpha.toFixed(2) + ')'
        : 'rgba(242, 102, 42, ' + alpha.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(ex, ey, 1.4 + (i % 3) * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawEmberCrest(ctx, cx, cy, r) {
    ctx.save();
    ctx.translate(cx, cy);
    // Outer forged diamond
    ctx.fillStyle = '#33150e';
    ctx.strokeStyle = '#ff9642';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.85, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.85, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner flame tongue
    var fg = ctx.createLinearGradient(0, r * 0.6, 0, -r * 0.7);
    fg.addColorStop(0, '#d9381e');
    fg.addColorStop(0.55, '#ff852e');
    fg.addColorStop(1, '#fff0a6');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.68);
    ctx.quadraticCurveTo(r * 0.48, -r * 0.05, r * 0.22, r * 0.5);
    ctx.quadraticCurveTo(0, r * 0.28, -r * 0.22, r * 0.5);
    ctx.quadraticCurveTo(-r * 0.48, -r * 0.05, 0, -r * 0.68);
    ctx.fill();
    ctx.restore();
  }

  function drawTopBar(ctx, state, ui) {
    var bar = LAYOUT.topBar;
    var grad = ctx.createLinearGradient(0, 0, 0, bar.h);
    grad.addColorStop(0, '#27130e');
    grad.addColorStop(1, '#160b09');
    ctx.fillStyle = grad;
    ctx.fillRect(bar.x, bar.y, bar.w, bar.h);

    // Bottom ember trim
    var trim = ctx.createLinearGradient(0, bar.h - 2, bar.w, bar.h - 2);
    trim.addColorStop(0, '#6e2d1a');
    trim.addColorStop(0.35, '#e86a33');
    trim.addColorStop(0.7, '#ff9d47');
    trim.addColorStop(1, '#6e2d1a');
    ctx.fillStyle = trim;
    ctx.fillRect(0, bar.h - 2, bar.w, 2);

    // Crest + Game Title
    drawEmberCrest(ctx, 28, 27, 15);
    ctx.save();
    ctx.font = 'bold 23px Georgia, "Times New Roman", serif';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#090302';
    ctx.fillText('EMBERFALL TACTICS', 52, 29);
    ctx.fillStyle = '#f8e9d6';
    ctx.fillText('EMBERFALL TACTICS', 50, 27);

    // Map Name Banner
    var mapTitle = state ? ((state.mapSubtitle ? state.mapSubtitle + ' · ' : '') + (state.mapName || '')) : 'Volcanic Valley';
    roundRectPath(ctx, 332, 10, 404, 34, 7);
    ctx.fillStyle = 'rgba(15, 7, 5, 0.72)';
    ctx.fill();
    ctx.strokeStyle = '#6b3624';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.font = 'bold 16px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#ffbe78';
    ctx.textAlign = 'center';
    ctx.fillText(mapTitle, 534, 27);

    // Round & Phase Badge
    var roundTxt = 'ROUND ' + (state ? state.round : 1);
    var isEnemy = state && state.phase === 'enemy';
    var isVictory = state && state.phase === 'victory';
    var isDefeat = state && state.phase === 'defeat';
    var phaseTxt = isEnemy ? 'ASHEN HOST' : (isVictory ? 'VICTORY' : (isDefeat ? 'DEFEAT' : 'PLAYER TURN'));
    var phaseBg = isEnemy ? '#571916' : (isVictory ? '#1c4a35' : (isDefeat ? '#4a1515' : '#4a2b14'));
    var phaseBorder = isEnemy ? '#e04f3a' : (isVictory ? '#56d196' : (isDefeat ? '#d94832' : '#f0b84c'));

    roundRectPath(ctx, 748, 10, 210, 34, 7);
    ctx.fillStyle = phaseBg;
    ctx.fill();
    ctx.strokeStyle = phaseBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f5e7d6';
    ctx.fillText(roundTxt, 760, 27);
    ctx.fillStyle = phaseBorder;
    ctx.textAlign = 'right';
    ctx.fillText(phaseTxt, 946, 27);

    // Top-right Utility Buttons: Map, Help, Sound
    var topBtns = getTopButtons(ui);
    for (var i = 0; i < topBtns.length; i++) {
      var b = topBtns[i];
      var hovered = ui && ui.hoveredButtonId === b.id;
      roundRectPath(ctx, b.x, b.y, b.w, b.h, 6);
      ctx.fillStyle = hovered ? '#3e2017' : '#24130f';
      ctx.fill();
      ctx.strokeStyle = hovered ? '#ff9c4a' : '#6c3b28';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = hovered ? '#fff0d8' : '#e6cfb8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + b.h * 0.5 + 0.5);
    }
    ctx.restore();
  }

  function getTopButtons(ui) {
    var muted = ui && ui.muted;
    return [
      { id: 'openCampaign', action: 'openCampaign', x: 970, y: 10, w: 100, h: 34, label: 'Campaign', tooltip: 'Open Campaign Map [M]' },
      { id: 'openHelp', action: 'openHelp', x: 1078, y: 10, w: 88, h: 34, label: 'Help [?]', tooltip: 'View Controls & Tactical Guide [H]' },
      { id: 'toggleMute', action: 'toggleMute', x: 1174, y: 10, w: 92, h: 34, label: muted ? 'SFX: Off' : 'SFX: On', tooltip: 'Toggle Sound Effects' }
    ];
  }

  // ---- Isometric-feel 12x9 Terrain Board ----

  function drawBoardFrame(ctx) {
    var b = ET.BOARD;
    var pad = 16;

    // Outer drop shadow
    ctx.save();
    roundRectPath(ctx, b.x - pad - 2, b.y - pad + 4, b.w + pad * 2 + 4, b.h + pad * 2 + 6, 12);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.fill();

    // Forged stone tabletop bezel
    var fg = ctx.createLinearGradient(b.x - pad, b.y - pad, b.x - pad, b.y + b.h + pad);
    fg.addColorStop(0, '#36211b');
    fg.addColorStop(0.5, '#251512');
    fg.addColorStop(1, '#1a0e0c');
    roundRectPath(ctx, b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, 10);
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.strokeStyle = '#6c3926';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner recessed bevel
    ctx.strokeStyle = '#120806';
    ctx.lineWidth = 3;
    ctx.strokeRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);

    // Column & row coordinate markings with crisp readability
    ctx.font = 'bold 11.5px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#d8bc9f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var cols = 'ABCDEFGHIJKL';
    for (var c = 0; c < ET.COLS; c++) {
      ctx.fillText(cols.charAt(c), b.x + c * b.tile + b.tile * 0.5, b.y - 9);
    }
    for (var r = 0; r < ET.ROWS; r++) {
      ctx.fillText(String(r + 1), b.x - 9, b.y + r * b.tile + b.tile * 0.5);
    }
    ctx.restore();
  }

  function drawPlainTile(ctx, x, y, ts, gx, gy) {
    var alt = (gx + gy) % 2 === 0;
    // Rich volcanic-meadow grass checkerboard
    var g = ctx.createLinearGradient(x, y, x, y + ts);
    if (alt) {
      g.addColorStop(0, '#495a38');
      g.addColorStop(1, '#3b492e');
    } else {
      g.addColorStop(0, '#3e4d30');
      g.addColorStop(1, '#313d26');
    }
    ctx.fillStyle = g;
    ctx.fillRect(x, y, ts, ts);

    // Isometric bevel lighting (warm top-left highlight, cool bottom-right edge)
    ctx.fillStyle = 'rgba(255, 232, 185, 0.08)';
    ctx.fillRect(x, y, ts, 2);
    ctx.fillRect(x, y, 2, ts);
    ctx.fillStyle = 'rgba(12, 8, 6, 0.24)';
    ctx.fillRect(x, y + ts - 2, ts, 2);
    ctx.fillRect(x + ts - 2, y, 2, ts);

    // Procedural grass tufts & subtle ash pebbles
    var h1 = hash2D(gx, gy);
    var h2 = hash2D(gx + 19, gy + 7);
    ctx.strokeStyle = alt ? 'rgba(122, 148, 84, 0.45)' : 'rgba(104, 128, 72, 0.42)';
    ctx.lineWidth = 1.3;
    var tx1 = x + 10 + h1 * (ts - 22);
    var ty1 = y + 16 + h2 * (ts - 26);
    ctx.beginPath();
    ctx.moveTo(tx1, ty1);
    ctx.lineTo(tx1 - 3, ty1 - 6);
    ctx.moveTo(tx1, ty1);
    ctx.lineTo(tx1 + 1, ty1 - 7);
    ctx.moveTo(tx1, ty1);
    ctx.lineTo(tx1 + 4, ty1 - 5);
    ctx.stroke();

    if (h1 > 0.52) {
      var tx2 = x + 12 + hash2D(gx + 5, gy + 23) * (ts - 24);
      var ty2 = y + 18 + hash2D(gx + 11, gy + 3) * (ts - 26);
      ctx.fillStyle = 'rgba(84, 66, 56, 0.45)';
      ctx.beginPath();
      ctx.ellipse(tx2, ty2, 3, 1.8, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawForestTile(ctx, x, y, ts, gx, gy, time) {
    // Deep mossy woodland base
    var g = ctx.createLinearGradient(x, y, x, y + ts);
    g.addColorStop(0, '#2a3c27');
    g.addColorStop(1, '#1e2c1c');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, ts, ts);

    ctx.fillStyle = 'rgba(255, 224, 170, 0.06)';
    ctx.fillRect(x, y, ts, 2);
    ctx.fillStyle = 'rgba(8, 12, 8, 0.30)';
    ctx.fillRect(x, y + ts - 2, ts, 2);

    // Draw 3 stylized layered pine/ember trees clustered to leave center readable for units
    var sway = Math.sin(time * 1.4 + gx * 0.9 + gy * 1.3) * 1.1;
    var spots = [
      { ox: 0.24, oy: 0.30, s: 0.88 },
      { ox: 0.76, oy: 0.33, s: 0.84 },
      { ox: 0.50, oy: 0.22, s: 0.94 }
    ];
    for (var i = 0; i < spots.length; i++) {
      var sp = spots[i];
      var jx = (hash2D(gx + i * 7, gy) - 0.5) * 4;
      var jy = (hash2D(gx, gy + i * 11) - 0.5) * 3;
      var tx = x + ts * sp.ox + jx;
      var ty = y + ts * sp.oy + jy;
      var sc = sp.s;

      // Ground shadow
      ctx.fillStyle = 'rgba(8, 12, 7, 0.45)';
      ctx.beginPath();
      ctx.ellipse(tx + 2, ty + 11 * sc, 11 * sc, 5 * sc, 0, 0, Math.PI * 2);
      ctx.fill();

      // Trunk
      ctx.fillStyle = '#4a3123';
      ctx.fillRect(tx - 2.2 * sc, ty + 2 * sc, 4.4 * sc, 9 * sc);

      // Lower pine tier
      ctx.fillStyle = '#254224';
      ctx.beginPath();
      ctx.moveTo(tx + sway * 0.5, ty - 11 * sc);
      ctx.lineTo(tx + 12 * sc, ty + 5 * sc);
      ctx.lineTo(tx - 12 * sc, ty + 5 * sc);
      ctx.closePath();
      ctx.fill();

      // Upper pine tier with warm sunlit edge
      ctx.fillStyle = '#385e32';
      ctx.beginPath();
      ctx.moveTo(tx + sway, ty - 17 * sc);
      ctx.lineTo(tx + 9 * sc, ty - 2 * sc);
      ctx.lineTo(tx - 9 * sc, ty - 2 * sc);
      ctx.closePath();
      ctx.fill();

      // Subtle autumn ember foliage accent
      ctx.fillStyle = 'rgba(214, 110, 48, 0.52)';
      ctx.beginPath();
      ctx.moveTo(tx + sway, ty - 17 * sc);
      ctx.lineTo(tx + 4 * sc, ty - 8 * sc);
      ctx.lineTo(tx - 3 * sc, ty - 9 * sc);
      ctx.closePath();
      ctx.fill();
    }

    // High-contrast shield/cover micro-indicator in bottom-left
    roundRectPath(ctx, x + 3, y + ts - 16, 26, 13, 3);
    ctx.fillStyle = 'rgba(12, 22, 12, 0.80)';
    ctx.fill();
    ctx.fillStyle = 'rgba(196, 247, 178, 0.94)';
    ctx.font = 'bold 10.5px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('+2D', x + 5, y + ts - 4);
  }

  function drawHighTile(ctx, x, y, ts, gx, gy) {
    // Isometric raised rocky cliff skirt at bottom
    var lift = 5;
    ctx.fillStyle = '#3b261e';
    ctx.fillRect(x, y + ts - lift - 2, ts, lift + 2);
    // Cliff rock striations
    ctx.fillStyle = '#2a1a14';
    ctx.fillRect(x + 6, y + ts - lift, 10, lift);
    ctx.fillRect(x + 28, y + ts - lift, 12, lift);
    ctx.fillRect(x + 50, y + ts - lift, 9, lift);

    // Elevated plateau top
    var topG = ctx.createLinearGradient(x, y - lift, x, y + ts - lift);
    topG.addColorStop(0, '#805d4a');
    topG.addColorStop(0.55, '#6b4c3d');
    topG.addColorStop(1, '#593e31');
    ctx.fillStyle = topG;
    ctx.fillRect(x + 1, y - lift + 1, ts - 2, ts - 2);

    // Rim highlight (bright sunlit sandstone/basalt bevel)
    ctx.strokeStyle = '#a87d63';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 1, y + ts - lift - 1);
    ctx.lineTo(x + 1, y - lift + 1);
    ctx.lineTo(x + ts - 1, y - lift + 1);
    ctx.stroke();

    ctx.strokeStyle = '#332018';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + ts - 1, y - lift + 1);
    ctx.lineTo(x + ts - 1, y + ts - lift - 1);
    ctx.lineTo(x + 1, y + ts - lift - 1);
    ctx.stroke();

    // Faceted highland boulders in upper corners
    var r1x = x + 13 + hash2D(gx, gy) * 6;
    var r1y = y + 9;
    ctx.fillStyle = '#4e352b';
    ctx.beginPath();
    ctx.moveTo(r1x - 8, r1y + 5);
    ctx.lineTo(r1x - 3, r1y - 4);
    ctx.lineTo(r1x + 5, r1y - 2);
    ctx.lineTo(r1x + 8, r1y + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#9e755e';
    ctx.beginPath();
    ctx.moveTo(r1x - 3, r1y - 4);
    ctx.lineTo(r1x + 5, r1y - 2);
    ctx.lineTo(r1x + 1, r1y + 2);
    ctx.closePath();
    ctx.fill();

    // Secondary smaller rock bottom-right
    var r2x = x + ts - 14;
    var r2y = y + ts - 16;
    ctx.fillStyle = '#4c342a';
    ctx.beginPath();
    ctx.moveTo(r2x - 6, r2y + 4);
    ctx.lineTo(r2x - 1, r2y - 3);
    ctx.lineTo(r2x + 6, r2y + 2);
    ctx.closePath();
    ctx.fill();

    // Subtle elevation chevron badge top-right
    ctx.strokeStyle = 'rgba(255, 222, 168, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + ts - 14, y + 6);
    ctx.lineTo(x + ts - 9, y + 1);
    ctx.lineTo(x + ts - 4, y + 6);
    ctx.stroke();
  }

  function drawRiverTile(ctx, x, y, ts, gx, gy, state, time) {
    // Deep recessed volcanic gorge river (rich indigo-teal water with animated wave crests)
    var g = ctx.createLinearGradient(x, y, x, y + ts);
    g.addColorStop(0, '#17374a');
    g.addColorStop(0.5, '#1e4a62');
    g.addColorStop(1, '#143040');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, ts, ts);

    // Recessed rocky riverbanks where neighboring tiles are not river/bridge
    var up = gy > 0 ? state.grid[gy - 1][gx] : 'river';
    var left = gx > 0 ? state.grid[gy][gx - 1] : 'river';
    var right = gx < ET.COLS - 1 ? state.grid[gy][gx + 1] : 'river';
    if (up !== 'river' && up !== 'bridge') {
      ctx.fillStyle = '#2d1c17';
      ctx.fillRect(x, y, ts, 5);
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(x, y + 5, ts, 4);
    }
    if (left !== 'river' && left !== 'bridge') {
      ctx.fillStyle = 'rgba(22, 14, 12, 0.55)';
      ctx.fillRect(x, y, 4, ts);
    }
    if (right !== 'river' && right !== 'bridge') {
      ctx.fillStyle = 'rgba(22, 14, 12, 0.45)';
      ctx.fillRect(x + ts - 4, y, 4, ts);
    }

    // Animated sinusoidal river waves flowing downward
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 2, y + 2, ts - 4, ts - 4);
    ctx.clip();

    var flow = (time * 18) % ts;
    for (var w = -1; w <= 2; w++) {
      var wy = y + ((w * 22 + flow + (gx % 2) * 10) % (ts + 16)) - 6;
      ctx.strokeStyle = (w % 2 === 0) ? 'rgba(136, 218, 245, 0.46)' : 'rgba(255, 168, 92, 0.24)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (var sx = 4; sx <= ts - 4; sx += 6) {
        var sy = wy + Math.sin((sx * 0.16) + time * 2.8 + gy + w) * 2.4;
        if (sx === 4) ctx.moveTo(x + sx, sy);
        else ctx.lineTo(x + sx, sy);
      }
      ctx.stroke();
    }

    // Specular foam flecks
    var fx = x + 14 + ((hash2D(gx, gy) * 34 + Math.sin(time * 2 + gy) * 6) % 36);
    var fy = y + ((time * 24 + hash2D(gy, gx) * ts) % ts);
    ctx.fillStyle = 'rgba(215, 246, 255, 0.45)';
    ctx.fillRect(fx, fy, 7, 1.8);
    ctx.restore();
  }

  function drawWallTile(ctx, x, y, ts, gx, gy) {
    // Tall 3D obsidian ruin block
    var lift = 9;

    // Cast shadow onto bottom edge
    ctx.fillStyle = 'rgba(6, 3, 4, 0.55)';
    ctx.fillRect(x, y + ts - 4, ts, 4);

    // Front masonry face
    var faceG = ctx.createLinearGradient(x, y + ts - lift - 8, x, y + ts);
    faceG.addColorStop(0, '#362a2d');
    faceG.addColorStop(1, '#1d1517');
    ctx.fillStyle = faceG;
    ctx.fillRect(x + 1, y + ts - lift - 8, ts - 2, lift + 7);

    // Front stone brick mortar
    ctx.strokeStyle = '#120c0e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 2, y + ts - 9);
    ctx.lineTo(x + ts - 2, y + ts - 9);
    ctx.moveTo(x + ts * 0.34, y + ts - 17);
    ctx.lineTo(x + ts * 0.34, y + ts - 9);
    ctx.moveTo(x + ts * 0.68, y + ts - 9);
    ctx.lineTo(x + ts * 0.68, y + ts - 1);
    ctx.stroke();

    // Raised stone roof cap
    var topG = ctx.createLinearGradient(x, y - lift, x, y + ts - lift - 8);
    topG.addColorStop(0, '#59484c');
    topG.addColorStop(1, '#3b2e31');
    ctx.fillStyle = topG;
    ctx.fillRect(x + 2, y - lift + 1, ts - 4, ts - 10);

    // Battlement bevel & cracks
    ctx.strokeStyle = '#7e6a6e';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 2.5, y - lift + 1.5, ts - 5, ts - 11);

    ctx.strokeStyle = '#251c1e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y - lift + 12);
    ctx.lineTo(x + ts - 12, y - lift + 12);
    ctx.moveTo(x + ts * 0.5, y - lift + 12);
    ctx.lineTo(x + ts * 0.5, y - lift + ts - 20);
    ctx.stroke();

    // Subtle glowing ember rune vein on ruin walls
    if (hash2D(gx, gy) > 0.35) {
      ctx.strokeStyle = 'rgba(232, 98, 42, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + 16, y - lift + 26);
      ctx.lineTo(x + 24, y - lift + 22);
      ctx.lineTo(x + 30, y - lift + 29);
      ctx.stroke();
    }
  }

  function drawBridgeTile(ctx, x, y, ts, gx, gy, state, time) {
    // Draw river beneath the bridge edges first
    drawRiverTile(ctx, x, y, ts, gx, gy, state, time);

    var upRiver = gy > 0 && state.grid[gy - 1][gx] === 'river';
    var downRiver = gy < ET.ROWS - 1 && state.grid[gy + 1][gx] === 'river';
    var horizontalSpan = upRiver || downRiver; // River flows N-S -> bridge spans E-W

    ctx.save();
    if (horizontalSpan) {
      var padY = 6;
      // Bridge shadow on water
      ctx.fillStyle = 'rgba(8, 12, 16, 0.5)';
      ctx.fillRect(x, y + ts - padY, ts, 5);

      // Deck base
      ctx.fillStyle = '#6f4d37';
      ctx.fillRect(x, y + padY, ts, ts - padY * 2);

      // Wooden planks running vertically across E-W bridge
      var planks = 6;
      var pw = ts / planks;
      for (var p = 0; p < planks; p++) {
        var px = x + p * pw;
        ctx.fillStyle = (p % 2 === 0) ? '#8d664a' : '#7b573e';
        ctx.fillRect(px + 1, y + padY + 4, pw - 2, ts - padY * 2 - 8);
        // Nail studs
        ctx.fillStyle = '#382317';
        ctx.fillRect(px + pw * 0.5 - 1, y + padY + 7, 2, 2);
        ctx.fillRect(px + pw * 0.5 - 1, y + ts - padY - 9, 2, 2);
      }

      // Top & bottom stone/timber railings
      ctx.fillStyle = '#4e3426';
      ctx.fillRect(x, y + padY, ts, 4);
      ctx.fillRect(x, y + ts - padY - 4, ts, 4);
      ctx.fillStyle = '#b38969';
      ctx.fillRect(x, y + padY, ts, 1.5);
      // Corner posts
      ctx.fillStyle = '#3d271c';
      ctx.fillRect(x + 2, y + padY - 2, 6, 7);
      ctx.fillRect(x + ts - 8, y + padY - 2, 6, 7);
      ctx.fillRect(x + 2, y + ts - padY - 5, 6, 7);
      ctx.fillRect(x + ts - 8, y + ts - padY - 5, 6, 7);
    } else {
      var padX = 6;
      ctx.fillStyle = '#6f4d37';
      ctx.fillRect(x + padX, y, ts - padX * 2, ts);
      var hPlanks = 6;
      var ph = ts / hPlanks;
      for (var hp = 0; hp < hPlanks; hp++) {
        var py = y + hp * ph;
        ctx.fillStyle = (hp % 2 === 0) ? '#8d664a' : '#7b573e';
        ctx.fillRect(x + padX + 4, py + 1, ts - padX * 2 - 8, ph - 2);
      }
      ctx.fillStyle = '#4e3426';
      ctx.fillRect(x + padX, y, 4, ts);
      ctx.fillRect(x + ts - padX - 4, y, 4, ts);
    }
    ctx.restore();
  }

  function drawGrid(ctx, state, time) {
    var ts = ET.BOARD.tile;
    for (var gy = 0; gy < ET.ROWS; gy++) {
      for (var gx = 0; gx < ET.COLS; gx++) {
        var x = ET.BOARD.x + gx * ts;
        var y = ET.BOARD.y + gy * ts;
        var tid = state.grid[gy][gx];
        if (tid === 'plain') drawPlainTile(ctx, x, y, ts, gx, gy);
        else if (tid === 'forest') drawForestTile(ctx, x, y, ts, gx, gy, time);
        else if (tid === 'high') drawHighTile(ctx, x, y, ts, gx, gy);
        else if (tid === 'river') drawRiverTile(ctx, x, y, ts, gx, gy, state, time);
        else if (tid === 'wall') drawWallTile(ctx, x, y, ts, gx, gy);
        else if (tid === 'bridge') drawBridgeTile(ctx, x, y, ts, gx, gy, state, time);
        else drawPlainTile(ctx, x, y, ts, gx, gy);
      }
    }
  }

  // ---- Tactical Highlight Overlays & Path Preview ----

  function resolveTacticalData(state, ui) {
    var sel = state && ET.Engine ? ET.Engine.getUnit(state, state.selectedId) : null;
    var mode = (ui && ui.mode) ? ui.mode : 'auto';
    var isPlayerPhase = state && state.phase === 'player';
    var canControl = isPlayerPhase && sel && sel.alive && sel.side === 'player';

    var moveCells = [];
    var atkTargets = [];
    var skTargets = [];
    var skArea = [];

    if (canControl && ET.Engine) {
      if (mode === 'skill' && !sel.acted && sel.skillCd === 0) {
        skTargets = (ui && ui.skillTargets) ? ui.skillTargets : ET.Engine.skillTargets(state, sel);
      } else {
        if (mode !== 'attack' && !sel.moved && !sel.acted) {
          moveCells = (ui && ui.reachable) ? ui.reachable : ET.Engine.reachable(state, sel);
        }
        if (!sel.acted) {
          atkTargets = (ui && ui.attackTargets) ? ui.attackTargets : ET.Engine.attackTargets(state, sel);
        }
      }
    }

    var hoverTile = ui && ui.hoverTile ? ui.hoverTile : null;

    // Resolve path preview on hovered reachable tile
    var path = (ui && ui.hoverPath && ui.hoverPath.length) ? ui.hoverPath
      : ((ui && ui.path && ui.path.length) ? ui.path : null);
    if (!path && hoverTile && moveCells.length) {
      for (var i = 0; i < moveCells.length; i++) {
        if (moveCells[i].x === hoverTile.x && moveCells[i].y === hoverTile.y) {
          path = moveCells[i].path;
          break;
        }
      }
    }

    // Resolve hovered skill AoE area or dash path
    var dashLanding = null;
    if (mode === 'skill' && hoverTile && skTargets.length) {
      for (var s = 0; s < skTargets.length; s++) {
        if (skTargets[s].x === hoverTile.x && skTargets[s].y === hoverTile.y) {
          if (skTargets[s].area) skArea = skTargets[s].area;
          if (typeof skTargets[s].landX === 'number') {
            dashLanding = { x: skTargets[s].landX, y: skTargets[s].landY, path: skTargets[s].path };
          }
          break;
        }
      }
    }
    if (ui && ui.skillArea && ui.skillArea.length) {
      skArea = ui.skillArea;
    }

    // Resolve attack range tiles for visual clarity
    var attackRangeTiles = [];
    if (canControl && !sel.acted && mode !== 'skill' && ET.Engine) {
      var tileAtSel = ET.Engine.getTerrain(state, sel.x, sel.y);
      var maxR = sel.range + ((tileAtSel && tileAtSel.rangeBonus > 0 && sel.range >= 2) ? tileAtSel.rangeBonus : 0);
      var minR = sel.minRange || 1;
      for (var gy = 0; gy < ET.ROWS; gy++) {
        for (var gx = 0; gx < ET.COLS; gx++) {
          var d = Math.abs(gx - sel.x) + Math.abs(gy - sel.y);
          if (d >= minR && d <= maxR) {
            attackRangeTiles.push({ x: gx, y: gy });
          }
        }
      }
    }

    // Auto-resolve combat / heal preview when targeting
    var preview = (ui && ui.preview) ? ui.preview : null;
    if (!preview && canControl && !sel.acted && hoverTile && ET.Engine) {
      var hoveredUnit = ET.Engine.getUnitAt(state, hoverTile.x, hoverTile.y);
      if (mode === 'skill' && sel.skillCd === 0) {
        var def = ET.getClassDef(sel.cls, sel.side);
        var sk = def && def.skill;
        for (var k = 0; k < skTargets.length; k++) {
          if (skTargets[k].x === hoverTile.x && skTargets[k].y === hoverTile.y) {
            if (sk && sk.kind === 'heal' && hoveredUnit && hoveredUnit.side === sel.side) {
              preview = {
                isHeal: true,
                skillName: sk.name,
                attackerId: sel.id,
                defenderId: hoveredUnit.id,
                healAmount: skTargets[k].healAmount
              };
            } else if (sk && sk.kind === 'dash' && hoveredUnit && hoveredUnit.side !== sel.side) {
              var dp = ET.Engine.damagePreview(state, sel, hoveredUnit, {
                fromPos: { x: skTargets[k].landX, y: skTargets[k].landY },
                power: sk.power,
                bonusDmg: sk.bonusDmg,
                pierce: sk.pierce,
                isSkill: true
              });
              if (dp) {
                dp.skillName = sk.name;
                preview = dp;
              }
            } else if (sk && sk.kind === 'aoe' && skTargets[k].targets && skTargets[k].targets.length) {
              var firstT = skTargets[k].targets[0];
              var ap = ET.Engine.damagePreview(state, sel, firstT, {
                power: sk.power,
                bonusDmg: sk.bonusDmg,
                pierce: sk.pierce,
                isSkill: true
              });
              if (ap) {
                ap.skillName = sk.name;
                ap.aoeCount = skTargets[k].targets.length;
                preview = ap;
              }
            }
            break;
          }
        }
      } else if (hoveredUnit && hoveredUnit.side !== sel.side) {
        for (var t = 0; t < atkTargets.length; t++) {
          if (atkTargets[t].id === hoveredUnit.id) {
            preview = ET.Engine.damagePreview(state, sel, hoveredUnit);
            break;
          }
        }
      }
    }

    return {
      selected: sel,
      mode: mode,
      moveCells: moveCells,
      atkTargets: atkTargets,
      attackRangeTiles: attackRangeTiles,
      skTargets: skTargets,
      skArea: skArea,
      dashLanding: dashLanding,
      path: path,
      preview: preview,
      hoverTile: hoverTile
    };
  }

  function drawTileHighlight(ctx, gx, gy, fill, stroke, pulse, inset) {
    var ts = ET.BOARD.tile;
    var pad = inset || 3;
    var x = ET.BOARD.x + gx * ts + pad;
    var y = ET.BOARD.y + gy * ts + pad;
    var s = ts - pad * 2;
    ctx.save();
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, s, s);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.8 + (pulse || 0) * 0.7;
    ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);

    // Corner accent ticks
    var c = 7;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
    ctx.moveTo(x + s - c, y); ctx.lineTo(x + s, y); ctx.lineTo(x + s, y + c);
    ctx.moveTo(x, y + s - c); ctx.lineTo(x, y + s); ctx.lineTo(x + c, y + s);
    ctx.moveTo(x + s - c, y + s); ctx.lineTo(x + s, y + s); ctx.lineTo(x + s, y + s - c);
    ctx.stroke();
    ctx.restore();
  }

  function drawTacticalOverlays(ctx, state, tac, time) {
    var pulse = 0.5 + 0.5 * Math.sin(time * 4.5);

    // 1) Blue reachable move tiles
    for (var i = 0; i < tac.moveCells.length; i++) {
      var m = tac.moveCells[i];
      drawTileHighlight(
        ctx, m.x, m.y,
        'rgba(62, 166, 232, ' + (0.24 + pulse * 0.08).toFixed(2) + ')',
        'rgba(128, 214, 255, ' + (0.68 + pulse * 0.22).toFixed(2) + ')',
        pulse * 0.5, 3
      );
    }

    // 2) Red attack range tiles (soft wash for range, intense reticle on actual targets)
    var showFullRange = tac.mode === 'attack' || (tac.selected && tac.selected.moved && !tac.selected.acted);
    if (showFullRange) {
      for (var r = 0; r < tac.attackRangeTiles.length; r++) {
        var rt = tac.attackRangeTiles[r];
        drawTileHighlight(
          ctx, rt.x, rt.y,
          'rgba(228, 66, 44, 0.20)',
          'rgba(255, 118, 88, 0.62)',
          0, 4
        );
      }
    }

    for (var a = 0; a < tac.atkTargets.length; a++) {
      var foe = tac.atkTargets[a];
      drawTileHighlight(
        ctx, foe.x, foe.y,
        'rgba(235, 62, 42, ' + (0.34 + pulse * 0.14).toFixed(2) + ')',
        'rgba(255, 124, 92, ' + (0.85 + pulse * 0.15).toFixed(2) + ')',
        pulse, 2
      );
    }

    // 3) Skill targeting highlights
    if (tac.mode === 'skill' && tac.selected) {
      var def = ET.getClassDef(tac.selected.cls, tac.selected.side);
      var isHeal = def && def.skill && def.skill.kind === 'heal';
      for (var s = 0; s < tac.skTargets.length; s++) {
        var st = tac.skTargets[s];
        var fill = isHeal
          ? 'rgba(72, 218, 164, ' + (0.28 + pulse * 0.10).toFixed(2) + ')'
          : 'rgba(255, 152, 42, ' + (st.hasTargets === false ? 0.16 : (0.30 + pulse * 0.12)).toFixed(2) + ')';
        var border = isHeal ? 'rgba(136, 250, 206, 0.92)' : 'rgba(255, 204, 96, 0.92)';
        drawTileHighlight(ctx, st.x, st.y, fill, border, pulse * 0.8, 3);
      }
      // Hovered AoE cross blast zone
      for (var z = 0; z < tac.skArea.length; z++) {
        var az = tac.skArea[z];
        drawTileHighlight(
          ctx, az.x, az.y,
          isHeal ? 'rgba(104, 245, 192, 0.36)' : 'rgba(255, 96, 36, 0.42)',
          isHeal ? '#b8ffdf' : '#ffe078',
          1, 2
        );
      }
      if (tac.dashLanding) {
        drawTileHighlight(ctx, tac.dashLanding.x, tac.dashLanding.y, 'rgba(255, 206, 98, 0.30)', '#ffe28c', 1, 5);
      }
    }

    // 4) Path preview dots (move or dash)
    var drawPath = tac.path || (tac.dashLanding ? tac.dashLanding.path : null);
    if (drawPath && drawPath.length >= 2) {
      ctx.save();
      var isDash = !tac.path && !!tac.dashLanding;
      ctx.strokeStyle = isDash ? 'rgba(255, 214, 108, 0.85)' : 'rgba(148, 224, 255, 0.86)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -time * 26;
      ctx.beginPath();
      for (var p = 0; p < drawPath.length; p++) {
        var pt = tileToScreen(drawPath[p].x, drawPath[p].y);
        if (p === 0) ctx.moveTo(pt.cx, pt.cy);
        else ctx.lineTo(pt.cx, pt.cy);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Waypoint dots along path
      for (var d = 1; d < drawPath.length; d++) {
        var dp = tileToScreen(drawPath[d].x, drawPath[d].y);
        var isEnd = d === drawPath.length - 1;
        ctx.fillStyle = isDash ? '#ffe082' : '#d6f4ff';
        ctx.strokeStyle = isDash ? '#b84b14' : '#1b5a8a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dp.cx, dp.cy, isEnd ? (7 + pulse * 2) : 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5) Hover tile corner reticle
    if (tac.hoverTile) {
      var ht = tileToScreen(tac.hoverTile.x, tac.hoverTile.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 238, 206, 0.88)';
      ctx.lineWidth = 2.4;
      var pad = 2;
      var c = 12;
      var x = ht.x + pad;
      var y = ht.y + pad;
      var s = ht.size - pad * 2;
      ctx.beginPath();
      ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
      ctx.moveTo(x + s - c, y); ctx.lineTo(x + s, y); ctx.lineTo(x + s, y + c);
      ctx.moveTo(x, y + s - c); ctx.lineTo(x, y + s); ctx.lineTo(x + c, y + s);
      ctx.moveTo(x + s - c, y + s); ctx.lineTo(x + s, y + s); ctx.lineTo(x + s, y + s - c);
      ctx.stroke();
      ctx.restore();
    }
  }

  // ---- Distinct Class Silhouette Renderer (shared by Board & Portraits) ----

  function drawUnitSilhouette(ctx, cls, side, cx, cy, scale, opts) {
    var o = opts || {};
    var def = ET.getClassDef(cls, side) || { color: '#d96b38', accent: '#ffe0a8' };
    var mainCol = o.color || def.color;
    var accCol = o.accent || def.accent || '#ffe6b8';
    var facing = o.facing || (side === 'enemy' ? -1 : 1);
    var s = scale || 1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(facing * s, s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (cls === 'blade') {
      // Emberblade: Crested knight + kite shield + raised broadsword
      // Flowing cloak behind
      ctx.fillStyle = '#7d2415';
      ctx.beginPath();
      ctx.moveTo(-6, -8);
      ctx.lineTo(-16, 13);
      ctx.lineTo(-4, 15);
      ctx.closePath();
      ctx.fill();

      // Armored body
      ctx.fillStyle = mainCol;
      ctx.strokeStyle = '#1b0d0a';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, -9, -7, 16, 21, 5);
      ctx.fill();
      ctx.stroke();

      // Crested helm
      ctx.fillStyle = '#473633';
      ctx.beginPath();
      ctx.arc(-1, -13, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Helm plume
      ctx.fillStyle = accCol;
      ctx.beginPath();
      ctx.moveTo(-2, -21);
      ctx.quadraticCurveTo(-12, -23, -14, -14);
      ctx.lineTo(-5, -16);
      ctx.closePath();
      ctx.fill();
      // Visor glow slit
      ctx.fillStyle = '#ffe599';
      ctx.fillRect(0, -14.5, 6, 2.2);

      // Raised Ember Greatsword
      ctx.strokeStyle = '#24120c';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-17, -23);
      ctx.stroke();
      ctx.strokeStyle = '#f2ede6';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-17, -23);
      ctx.stroke();
      ctx.strokeStyle = '#ff9c42';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-7, -2);
      ctx.lineTo(-16, -21);
      ctx.stroke();
      // Crossguard
      ctx.strokeStyle = accCol;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-11, 2);
      ctx.lineTo(-2, -3);
      ctx.stroke();

      // Kite Shield in front
      ctx.fillStyle = '#3a221c';
      ctx.strokeStyle = accCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(4, -5);
      ctx.lineTo(16, -3);
      ctx.lineTo(15, 9);
      ctx.lineTo(9, 17);
      ctx.lineTo(3, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Shield ember chevron
      ctx.fillStyle = '#ff8c38';
      ctx.beginPath();
      ctx.moveTo(9.5, -1);
      ctx.lineTo(13, 6);
      ctx.lineTo(9.5, 12);
      ctx.lineTo(6, 6);
      ctx.closePath();
      ctx.fill();
    } else if (cls === 'archer') {
      // Ashbow: Hooded scout + quiver + drawn curved bow & glowing arrow
      // Quiver on back
      ctx.fillStyle = '#5c3824';
      ctx.strokeStyle = '#1b0d0a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-11, -12);
      ctx.lineTo(-5, -10);
      ctx.lineTo(-9, 6);
      ctx.lineTo(-15, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Ranger tunic & cloak
      ctx.fillStyle = mainCol;
      ctx.beginPath();
      ctx.moveTo(-7, -7);
      ctx.lineTo(6, -7);
      ctx.lineTo(9, 14);
      ctx.lineTo(-11, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hooded head
      ctx.fillStyle = '#543c22';
      ctx.beginPath();
      ctx.arc(-1, -13, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f2d3b1';
      ctx.beginPath();
      ctx.arc(2, -12.5, 4.2, -Math.PI * 0.4, Math.PI * 0.45);
      ctx.fill();
      // Hood peak
      ctx.fillStyle = mainCol;
      ctx.beginPath();
      ctx.moveTo(-10, -14);
      ctx.lineTo(-1, -22);
      ctx.lineTo(6, -15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Large recurve bow
      ctx.strokeStyle = '#1b0d0a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(6, -1, 16, -Math.PI * 0.44, Math.PI * 0.44);
      ctx.stroke();
      ctx.strokeStyle = accCol;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(6, -1, 16, -Math.PI * 0.44, Math.PI * 0.44);
      ctx.stroke();

      // Bowstring drawn back
      ctx.strokeStyle = 'rgba(255, 245, 224, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(9, -16);
      ctx.lineTo(1, -1);
      ctx.lineTo(9, 14);
      ctx.stroke();

      // Glowing ember arrow
      ctx.strokeStyle = '#ffe599';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(1, -1);
      ctx.lineTo(23, -1);
      ctx.stroke();
      ctx.fillStyle = '#ff6a2b';
      ctx.beginPath();
      ctx.moveTo(25, -1);
      ctx.lineTo(19, -4.5);
      ctx.lineTo(19, 2.5);
      ctx.closePath();
      ctx.fill();
    } else if (cls === 'mage') {
      // Pyre Mage: Pointed wizard hat + layered robe + flame orb staff
      // Flowing robe
      ctx.fillStyle = mainCol;
      ctx.strokeStyle = '#1b0b0f';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-6, -7);
      ctx.lineTo(6, -7);
      ctx.lineTo(12, 16);
      ctx.lineTo(-12, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Gold robe trim
      ctx.strokeStyle = accCol;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 15);
      ctx.stroke();

      // Face under hat
      ctx.fillStyle = '#261419';
      ctx.beginPath();
      ctx.arc(0, -11, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffcb6b';
      ctx.fillRect(1, -12, 2.2, 2);
      ctx.fillRect(-3.2, -12, 2.2, 2);

      // Iconic wide-brimmed pointed wizard hat
      ctx.fillStyle = '#6e1d32';
      ctx.strokeStyle = '#1b0b0f';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, -15, 14, 4.2, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-9, -15);
      ctx.quadraticCurveTo(-5, -26, -10, -29);
      ctx.quadraticCurveTo(3, -27, 9, -15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Hat band
      ctx.strokeStyle = accCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, -16);
      ctx.lineTo(8, -16);
      ctx.stroke();

      // Arcane Staff + Glowing Fire Orb
      ctx.strokeStyle = '#47271c';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(12, 16);
      ctx.lineTo(14, -18);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 130, 48, 0.38)';
      ctx.beginPath();
      ctx.arc(14, -20, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff6b2b';
      ctx.beginPath();
      ctx.arc(14, -20, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff2a6';
      ctx.beginPath();
      ctx.arc(14, -20, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (cls === 'cleric') {
      // Dawn Cleric: Vestment robe + luminous halo cowl + radiant cross staff
      ctx.fillStyle = mainCol;
      ctx.strokeStyle = '#10241d';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-7, -7);
      ctx.lineTo(7, -7);
      ctx.lineTo(12, 16);
      ctx.lineTo(-12, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // White/gold stole across chest
      ctx.fillStyle = '#f2efe6';
      ctx.fillRect(-3.5, -6, 7, 21);
      // Small cross on chest
      ctx.fillStyle = '#d9962b';
      ctx.fillRect(-1.2, -2, 2.4, 10);
      ctx.fillRect(-4, 1, 8, 2.4);

      // Hood & radiant halo
      ctx.strokeStyle = '#ffe599';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -14, 10.5, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();

      ctx.fillStyle = '#e5f5ee';
      ctx.strokeStyle = '#10241d';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -13, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0cfb0';
      ctx.beginPath();
      ctx.arc(1.5, -12.5, 4.4, 0, Math.PI * 2);
      ctx.fill();

      // Tall Cross Staff
      ctx.strokeStyle = '#c4963b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(13, 16);
      ctx.lineTo(13, -22);
      ctx.stroke();
      ctx.strokeStyle = '#fff2bd';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(13, -25);
      ctx.lineTo(13, -12);
      ctx.moveTo(7, -19);
      ctx.lineTo(19, -19);
      ctx.stroke();
    } else if (cls === 'husk') {
      // Ashen Husk: Hunched cinder soldier with horned skull-helm & jagged cleaver
      ctx.fillStyle = '#3d312e';
      ctx.strokeStyle = '#120a09';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-9, -6);
      ctx.lineTo(7, -8);
      ctx.lineTo(10, 14);
      ctx.lineTo(-11, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Rib/ash armor plates
      ctx.strokeStyle = mainCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -2); ctx.lineTo(6, -2);
      ctx.moveTo(-6, 3); ctx.lineTo(6, 3);
      ctx.stroke();

      // Horned skull helm
      ctx.fillStyle = mainCol;
      ctx.strokeStyle = '#120a09';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(1, -13, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Horns
      ctx.beginPath();
      ctx.moveTo(-3, -18); ctx.lineTo(-9, -24); ctx.lineTo(-1, -20);
      ctx.moveTo(5, -18); ctx.lineTo(10, -23); ctx.lineTo(7, -16);
      ctx.fill();
      // Glowing red eye
      ctx.fillStyle = '#ff4d2e';
      ctx.fillRect(2, -14, 3.5, 2.2);

      // Jagged cleaver sword
      ctx.fillStyle = '#cfc2bc';
      ctx.strokeStyle = '#120a09';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(9, 4);
      ctx.lineTo(19, -14);
      ctx.lineTo(22, -10);
      ctx.lineTo(14, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (cls === 'spitter') {
      // Cinder Spitter: Crouched volcanic stalker with glowing molten throat & dorsal spikes
      // Dorsal spikes
      ctx.fillStyle = '#5e2314';
      ctx.strokeStyle = '#160907';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-12, -2); ctx.lineTo(-17, -11); ctx.lineTo(-6, -8);
      ctx.lineTo(-10, -17); ctx.lineTo(0, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Hunched body
      ctx.fillStyle = mainCol;
      ctx.beginPath();
      ctx.ellipse(-2, 2, 11, 10, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing magma throat sac
      ctx.fillStyle = '#ff9838';
      ctx.beginPath();
      ctx.ellipse(7, -2, 6, 5, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe88a';
      ctx.beginPath();
      ctx.arc(8, -2, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Snout head
      ctx.fillStyle = '#7a2d18';
      ctx.beginPath();
      ctx.moveTo(-2, -13);
      ctx.lineTo(13, -10);
      ctx.lineTo(9, -4);
      ctx.lineTo(-5, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff08a';
      ctx.fillRect(4, -10.5, 3, 2);

      // Floating slag glob
      ctx.fillStyle = '#ff6b26';
      ctx.beginPath();
      ctx.arc(19, -9, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (cls === 'brute') {
      // Basalt Brute: Bigger hulking rocky juggernaut with magma cracks & heavy stone maul
      ctx.scale(1.16, 1.16);
      // Huge torso & rocky pauldrons
      ctx.fillStyle = mainCol;
      ctx.strokeStyle = '#140a09';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-15, -11);
      ctx.lineTo(-8, -16);
      ctx.lineTo(8, -16);
      ctx.lineTo(15, -10);
      ctx.lineTo(13, 14);
      ctx.lineTo(-13, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing lava chest fissure
      ctx.strokeStyle = '#ff7d32';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-4, -8);
      ctx.lineTo(1, -1);
      ctx.lineTo(-2, 6);
      ctx.moveTo(1, -1);
      ctx.lineTo(6, 3);
      ctx.stroke();

      // Low armored head
      ctx.fillStyle = '#47312d';
      ctx.beginPath();
      ctx.arc(1, -15, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff5b2e';
      ctx.fillRect(0, -16, 5, 2.2);

      // Massive basalt maul
      ctx.strokeStyle = '#3b241c';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(12, 13);
      ctx.lineTo(16, -15);
      ctx.stroke();
      ctx.fillStyle = '#5c423d';
      ctx.strokeStyle = '#140a09';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, 9, -22, 15, 11, 2);
      ctx.fill();
      ctx.stroke();
    } else if (cls === 'boss') {
      // Ember Warden: Towering Boss warlord with flaming crown, sweeping cape & furnace halberd
      ctx.scale(1.28, 1.28);
      // Sweeping dark flame cape
      ctx.fillStyle = '#611410';
      ctx.strokeStyle = '#140605';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-14, -12);
      ctx.lineTo(-21, 16);
      ctx.lineTo(17, 16);
      ctx.lineTo(14, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Heavy obsidian warlord armor
      ctx.fillStyle = '#2d1514';
      ctx.strokeStyle = '#ff9838';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-13, -10);
      ctx.lineTo(13, -10);
      ctx.lineTo(10, 14);
      ctx.lineTo(-10, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Blazing furnace core on chest
      ctx.fillStyle = '#ff4d1f';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(6, 1);
      ctx.lineTo(0, 9);
      ctx.lineTo(-6, 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe585';
      ctx.beginPath();
      ctx.arc(0, 1, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Crowned Helm + Blazing Horns
      ctx.fillStyle = '#241010';
      ctx.strokeStyle = '#140605';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -15, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Jagged flame crown
      ctx.fillStyle = '#ffbe47';
      ctx.beginPath();
      ctx.moveTo(-9, -19);
      ctx.lineTo(-11, -28);
      ctx.lineTo(-4, -22);
      ctx.lineTo(0, -30);
      ctx.lineTo(4, -22);
      ctx.lineTo(11, -28);
      ctx.lineTo(9, -19);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing eyes
      ctx.fillStyle = '#fff08a';
      ctx.fillRect(-4, -16, 3, 2.2);
      ctx.fillRect(2, -16, 3, 2.2);

      // Massive Rune Furnace Halberd
      ctx.strokeStyle = '#2b1814';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(15, 16);
      ctx.lineTo(17, -26);
      ctx.stroke();
      ctx.fillStyle = '#ff6b26';
      ctx.strokeStyle = '#ffe085';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(17, -27);
      ctx.lineTo(25, -16);
      ctx.lineTo(17, -9);
      ctx.lineTo(13, -17);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Fallback emblem
      ctx.fillStyle = mainCol;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawUnits(ctx, state, ui, time) {
    // Depth sort by row (top to bottom) for clean isometric overlap
    var units = [];
    for (var i = 0; i < state.units.length; i++) {
      if (state.units[i].alive && state.units[i].hp > 0) units.push(state.units[i]);
    }
    units.sort(function (a, b) {
      return a.y !== b.y ? (a.y - b.y) : (a.x - b.x);
    });

    var offsets = (ui && ui.unitOffsets) ? ui.unitOffsets : null;
    var hitFlash = (ui && ui.hitFlash) ? ui.hitFlash : null;

    for (var k = 0; k < units.length; k++) {
      var u = units[k];
      var pos = tileToScreen(u.x, u.y);
      var tile = state.grid[u.y] ? state.grid[u.y][u.x] : 'plain';
      var elevLift = tile === 'high' ? -5 : 0;
      var ox = (offsets && offsets[u.id]) ? (offsets[u.id].x || 0) : 0;
      var oy = (offsets && offsets[u.id]) ? (offsets[u.id].y || 0) : 0;
      var cx = pos.cx + ox;
      var cy = pos.cy + elevLift + oy;

      var isSelected = state.selectedId === u.id;
      var isCurrent = state.activeUnitId === u.id;
      var isPlayer = u.side === 'player';
      var isActed = !!u.acted;
      var pulse = 0.5 + 0.5 * Math.sin(time * 5.2 + k);
      var bob = isActed ? 0 : Math.sin(time * 3.1 + k * 1.7) * 1.5;

      ctx.save();

      // Current / Selected Unit Glow + Pulse Ring
      if (isCurrent || isSelected) {
        var glowR = (u.isBoss ? 33 : 27) + pulse * 5;
        var rg = ctx.createRadialGradient(cx, cy + 8, 4, cx, cy + 8, glowR);
        if (isPlayer) {
          rg.addColorStop(0, 'rgba(255, 214, 102, 0.52)');
          rg.addColorStop(0.6, 'rgba(255, 162, 54, 0.24)');
          rg.addColorStop(1, 'rgba(255, 162, 54, 0)');
        } else {
          rg.addColorStop(0, 'rgba(255, 92, 62, 0.52)');
          rg.addColorStop(0.6, 'rgba(220, 48, 32, 0.22)');
          rg.addColorStop(1, 'rgba(220, 48, 32, 0)');
        }
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(cx, cy + 8, glowR, 0, Math.PI * 2);
        ctx.fill();

        // Pulsing outer tactical selection ring
        ctx.strokeStyle = isPlayer ? '#ffe078' : '#ff8a6b';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 12, (u.isBoss ? 25 : 21) + pulse * 2.5, (u.isBoss ? 12 : 10) + pulse * 1.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Ground contact shadow
      ctx.fillStyle = 'rgba(8, 4, 4, 0.58)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 13, u.isBoss ? 22 : (u.cls === 'brute' ? 19 : 16), u.isBoss ? 9 : 7.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Team ring on ground
      var ringColor = isPlayer ? ET.PALETTE.playerColor : ET.PALETTE.enemyColor;
      var ringTrim = isPlayer ? ET.PALETTE.playerTrim : ET.PALETTE.enemyTrim;
      ctx.strokeStyle = isActed ? 'rgba(130, 114, 104, 0.65)' : ringColor;
      ctx.lineWidth = u.isBoss ? 3.2 : 2.6;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 12, u.isBoss ? 21 : (u.cls === 'brute' ? 18 : 16), u.isBoss ? 8.5 : 6.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (!isActed) {
        ctx.strokeStyle = ringTrim;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 12, u.isBoss ? 18 : 13.5, u.isBoss ? 7 : 5.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Dimming when acted
      if (isActed) {
        ctx.globalAlpha = 0.54;
      }

      // Unit class silhouette
      drawUnitSilhouette(ctx, u.cls, u.side, cx, cy - 3 + bob, 1.0, {
        facing: u.facing,
        color: u.color,
        accent: u.accent
      });

      // Hit flash overlay
      if (hitFlash && hitFlash[u.id] > 0) {
        ctx.globalAlpha = clamp(hitFlash[u.id], 0, 0.8);
        ctx.fillStyle = '#fff3d6';
        ctx.beginPath();
        ctx.arc(cx, cy - 3, u.isBoss ? 22 : 16, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;

      // Boss crown tag
      if (u.isBoss) {
        roundRectPath(ctx, cx - 22, cy - 38, 44, 16, 4);
        ctx.fillStyle = '#731510';
        ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.font = 'bold 10.5px system-ui, sans-serif';
        ctx.fillStyle = '#fff2bd';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BOSS', cx, cy - 30);
      }

      // HP Bar (crisp, readable)
      var bw = u.isBoss ? 52 : 44;
      var bh = u.isBoss ? 7 : 6;
      var bx = Math.round(cx - bw * 0.5);
      var by = Math.round(pos.y + pos.size - 11);
      var pct = clamp(u.hp / Math.max(1, u.maxHp), 0, 1);

      ctx.fillStyle = 'rgba(14, 7, 6, 0.92)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = '#2d1916';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = pct > 0.55 ? ET.PALETTE.hpGood : (pct > 0.28 ? ET.PALETTE.hpWarn : ET.PALETTE.hpLow);
      ctx.fillRect(bx, by, Math.max(2, Math.round(bw * pct)), bh);
      ctx.strokeStyle = isPlayer ? 'rgba(255, 224, 153, 0.55)' : 'rgba(255, 138, 107, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);

      // Skill-ready amber diamond pip beside HP bar for ready player units
      if (isPlayer && !isActed && u.skillCd === 0) {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.moveTo(bx + bw + 5, by - 1);
        ctx.lineTo(bx + bw + 8, by + 3);
        ctx.lineTo(bx + bw + 5, by + 7);
        ctx.lineTo(bx + bw + 2, by + 3);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp acted badge
      if (isActed && isPlayer && state.phase === 'player') {
        roundRectPath(ctx, cx - 18, by - 14, 36, 13, 3);
        ctx.fillStyle = 'rgba(18, 10, 8, 0.92)';
        ctx.fill();
        ctx.strokeStyle = '#7a5c4c';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.fillStyle = '#f0dfd0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('DONE', cx, by - 7.5);
      }

      ctx.restore();
    }
  }

  // ---- VFX Rendering (AoE Flashes, Particles, Floating Damage Numbers) ----

  function drawVfx(ctx, ui) {
    // 1) Skill AoE Flashes (internal + ui)
    var flashes = vfx.flashes.slice();
    if (ui && ui.flashes) flashes = flashes.concat(ui.flashes);
    if (ui && ui.aoeFlashes) flashes = flashes.concat(ui.aoeFlashes);

    for (var i = 0; i < flashes.length; i++) {
      var fl = flashes[i];
      var frac = clamp((fl.life != null && fl.maxLife) ? (fl.life / fl.maxLife) : (fl.alpha != null ? fl.alpha : 0.6), 0, 1);
      var tiles = fl.tiles || (fl.area ? fl.area : (fl.x != null ? [{ x: fl.x, y: fl.y }] : []));
      ctx.save();
      for (var t = 0; t < tiles.length; t++) {
        var tp = tileToScreen(tiles[t].x, tiles[t].y);
        var rad = tp.size * (0.35 + (1 - frac) * 0.55);
        var rg = ctx.createRadialGradient(tp.cx, tp.cy, 2, tp.cx, tp.cy, rad);
        rg.addColorStop(0, 'rgba(255, 250, 220, ' + (frac * 0.85).toFixed(2) + ')');
        rg.addColorStop(0.5, fl.color || '#ff7b2e');
        rg.addColorStop(1, 'rgba(255, 90, 30, 0)');
        ctx.globalAlpha = frac * 0.85;
        ctx.fillStyle = rg;
        ctx.fillRect(tp.x, tp.y, tp.size, tp.size);

        ctx.strokeStyle = '#fff0b8';
        ctx.lineWidth = 2.5 * frac;
        ctx.beginPath();
        ctx.arc(tp.cx, tp.cy, rad * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2) Particles (internal + ui)
    var parts = vfx.particles.slice();
    if (ui && ui.particles) parts = parts.concat(ui.particles);
    ctx.save();
    for (var p = 0; p < parts.length; p++) {
      var pt = parts[p];
      var pf = clamp((pt.life != null && pt.maxLife) ? (pt.life / pt.maxLife) : (pt.alpha != null ? pt.alpha : 0.8), 0, 1);
      ctx.globalAlpha = pf;
      ctx.fillStyle = pt.color || '#ff9642';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(1, (pt.size || 3.5) * (0.4 + pf * 0.6)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3) Damage Numbers & Floating Text (internal + ui)
    var floats = vfx.floats.slice();
    if (ui && ui.floats) floats = floats.concat(ui.floats);
    if (ui && ui.floatingTexts) floats = floats.concat(ui.floatingTexts);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var f = 0; f < floats.length; f++) {
      var flt = floats[f];
      var ff = clamp((flt.life != null && flt.maxLife) ? (flt.life / flt.maxLife) : 0.9, 0, 1);
      var alpha = ff < 0.25 ? (ff / 0.25) : 1;
      var sz = flt.size || 22;
      var fx = flt.x;
      var fy = flt.y;
      if (flt.gx != null && flt.gy != null && fx == null) {
        var pos = tileToScreen(flt.gx, flt.gy);
        fx = pos.cx;
        fy = pos.cy - 18;
      }
      ctx.globalAlpha = alpha;
      ctx.font = 'bold ' + sz + 'px system-ui, -apple-system, sans-serif';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = flt.stroke || '#180907';
      ctx.strokeText(flt.text, fx, fy);
      ctx.fillStyle = flt.color || '#ffd166';
      ctx.fillText(flt.text, fx, fy);
    }
    ctx.restore();
  }

  // ---- Bottom Action & Terrain Strip under Board ----

  function getActionButtons(state, ui) {
    var sel = state && ET.Engine ? ET.Engine.getUnit(state, state.selectedId) : null;
    var isPlayer = state && state.phase === 'player' && sel && sel.alive && sel.side === 'player';
    var mode = (ui && ui.mode) ? ui.mode : 'auto';
    var y = LAYOUT.bottomBar.y + 4;
    var h = 34;
    var canAct = !!(isPlayer && !sel.acted);
    var canSkill = !!(canAct && sel.skillCd === 0);
    var canUndo = !!(state && state.phase === 'player' && state.undoSnapshot);

    return [
      { id: 'actAttack', action: 'modeAttack', x: 468, y: y, w: 92, h: h, label: 'Attack [A]', active: mode === 'attack', disabled: !canAct, tooltip: 'Highlight Attack Range [A]' },
      { id: 'actSkill', action: 'modeSkill', x: 566, y: y, w: 92, h: h, label: 'Skill [S]', active: mode === 'skill', disabled: !canSkill, tooltip: 'Use Class Skill [S]' },
      { id: 'actWait', action: 'waitUnit', x: 664, y: y, w: 82, h: h, label: 'Wait [W]', active: false, disabled: !canAct, tooltip: 'Hold Position & End Unit Turn [W]' },
      { id: 'actUndo', action: 'undoMove', x: 752, y: y, w: 84, h: h, label: 'Undo [Z]', active: false, disabled: !canUndo, tooltip: 'Undo Last Move [Z]' }
    ];
  }

  function drawBottomBar(ctx, state, ui, tac) {
    var bar = LAYOUT.bottomBar;
    ctx.save();
    roundRectPath(ctx, bar.x, bar.y, bar.w, bar.h, 8);
    ctx.fillStyle = 'rgba(24, 13, 11, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#5a2f20';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Left: Hovered tile terrain info (or selected unit tile)
    var refTile = tac.hoverTile || (tac.selected ? { x: tac.selected.x, y: tac.selected.y } : null);
    var terrain = (refTile && state && ET.Engine) ? ET.Engine.getTerrain(state, refTile.x, refTile.y) : null;
    if (terrain) {
      var swatchColors = {
        plain: '#495a38',
        forest: '#2e4a2a',
        high: '#7c5947',
        river: '#1e4a62',
        wall: '#4a3a3d',
        bridge: '#8c664d'
      };
      roundRectPath(ctx, bar.x + 10, bar.y + 8, 26, 26, 5);
      ctx.fillStyle = swatchColors[terrain.id] || '#4a3a33';
      ctx.fill();
      ctx.strokeStyle = '#c99372';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#f5e7d6';
      var coord = 'ABCDEFGHIJKL'.charAt(refTile.x) + (refTile.y + 1);
      ctx.fillText(terrain.name + ' (' + coord + ')', bar.x + 44, bar.y + 15);

      var mods = [];
      if (!terrain.passable) mods.push('Impassable');
      else mods.push('Move ' + terrain.moveCost);
      if (terrain.defBonus > 0) mods.push('+' + terrain.defBonus + ' DEF');
      if (terrain.avoidBonus > 0) mods.push('+' + terrain.avoidBonus + '% Avoid');
      if (terrain.atkBonus > 0) mods.push('+' + terrain.atkBonus + ' High DMG');
      if (terrain.rangeBonus > 0) mods.push('+' + terrain.rangeBonus + ' RNG');

      ctx.font = '13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#eed9c5';
      ctx.fillText(mods.join(' · '), bar.x + 44, bar.y + 31);
    }

    // Right: Quick action buttons
    var btns = getActionButtons(state, ui);
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var hovered = ui && ui.hoveredButtonId === b.id && !b.disabled;
      roundRectPath(ctx, b.x, b.y, b.w, b.h, 6);
      if (b.disabled) {
        ctx.fillStyle = '#1b100e';
        ctx.strokeStyle = '#52342a';
      } else if (b.active) {
        ctx.fillStyle = '#753118';
        ctx.strokeStyle = '#ffc163';
      } else if (hovered) {
        ctx.fillStyle = '#472216';
        ctx.strokeStyle = '#ff9c4a';
      } else {
        ctx.fillStyle = '#2c1712';
        ctx.strokeStyle = '#78402b';
      }
      ctx.lineWidth = b.active ? 2 : 1.25;
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = b.disabled ? '#9e8476' : (b.active ? '#fff5dc' : '#f7e6d4');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + b.h * 0.5 + 0.5);
    }
    ctx.restore();
  }

  // ---- Right Tactical Panel ----

  function drawSectionBox(ctx, x, y, w, h, borderCol, fillCol) {
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fillStyle = fillCol || '#1f110e';
    ctx.fill();
    ctx.strokeStyle = borderCol || '#522b1f';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  function getEndTurnRect() {
    var sec = LAYOUT.sections.endTurn;
    return {
      id: 'endTurn',
      action: 'endTurn',
      x: LAYOUT.rightInnerX,
      y: sec.y,
      w: LAYOUT.rightInnerW,
      h: sec.h
    };
  }

  function getSkillCardRect() {
    var sec = LAYOUT.sections.unitCard;
    return {
      id: 'skillCard',
      action: 'modeSkill',
      x: LAYOUT.rightInnerX + 10,
      y: sec.y + 112,
      w: LAYOUT.rightInnerW - 20,
      h: 54
    };
  }

  function getTurnPortraitRects(state) {
    var out = [];
    if (!state || !ET.Engine) return out;
    var order = ET.Engine.getTurnOrder(state);
    var sec = LAYOUT.sections.turnOrder;
    var maxShow = Math.min(order.length, 8);
    var padX = LAYOUT.rightInnerX + 8;
    var availW = LAYOUT.rightInnerW - 16;
    var gap = 5;
    var cardW = Math.min(42, Math.floor((availW - gap * Math.max(0, maxShow - 1)) / Math.max(1, maxShow)));
    var cardH = 46;
    var cy = sec.y + 22;

    for (var i = 0; i < maxShow; i++) {
      var item = order[i];
      out.push({
        id: 'turnUnit:' + item.id,
        action: 'selectUnit',
        unitId: item.id,
        item: item,
        x: padX + i * (cardW + gap),
        y: cy,
        w: cardW,
        h: cardH
      });
    }
    return out;
  }

  function drawRightPanel(ctx, state, ui, tac, time) {
    var rp = LAYOUT.rightPanel;
    var ix = LAYOUT.rightInnerX;
    var iw = LAYOUT.rightInnerW;

    ctx.save();
    // Main right panel shell
    var pg = ctx.createLinearGradient(rp.x, rp.y, rp.x, rp.y + rp.h);
    pg.addColorStop(0, '#1c0f0d');
    pg.addColorStop(1, '#140a08');
    roundRectPath(ctx, rp.x, rp.y, rp.w, rp.h, 10);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = '#633322';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 1) OBJECTIVE & ROUND SECTION
    var sObj = LAYOUT.sections.objective;
    drawSectionBox(ctx, ix, sObj.y, iw, sObj.h, '#663423', '#251410');

    var pAlive = ET.Engine ? ET.Engine.getLivingUnits(state, 'player').length : 0;
    var eAlive = ET.Engine ? ET.Engine.getLivingUnits(state, 'enemy').length : 0;

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#ff9c4a';
    ctx.fillText('ROUND ' + (state.round || 1) + '  ·  OBJECTIVE', ix + 10, sObj.y + 14);

    ctx.textAlign = 'right';
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#ffe099';
    ctx.fillText('Heroes ' + pAlive, ix + iw - 74, sObj.y + 14);
    ctx.fillStyle = '#8f7261';
    ctx.fillText('·', ix + iw - 64, sObj.y + 14);
    ctx.fillStyle = '#ff8a6b';
    ctx.fillText('Foes ' + eAlive, ix + iw - 10, sObj.y + 14);

    ctx.textAlign = 'left';
    ctx.font = '13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f5e7d6';
    var objLines = wrapLines(ctx, state.objective || 'Defeat all enemies.', iw - 20, 2);
    for (var ol = 0; ol < objLines.length; ol++) {
      ctx.fillText(objLines[ol], ix + 10, sObj.y + 32 + ol * 15);
    }

    // 2) TURN ORDER QUEUE PORTRAITS
    var sTurn = LAYOUT.sections.turnOrder;
    drawSectionBox(ctx, ix, sTurn.y, iw, sTurn.h, '#582d1f', '#1c0f0c');
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f0c49b';
    ctx.textAlign = 'left';
    ctx.fillText('TURN ORDER (SPEED)', ix + 10, sTurn.y + 12);

    var portraits = getTurnPortraitRects(state);
    var pulse = 0.5 + 0.5 * Math.sin(time * 5);
    for (var pi = 0; pi < portraits.length; pi++) {
      var pr = portraits[pi];
      var it = pr.item;
      var isP = it.side === 'player';
      var isCur = it.isCurrent;
      var isSel = state.selectedId === it.id;

      roundRectPath(ctx, pr.x, pr.y, pr.w, pr.h, 6);
      ctx.fillStyle = isCur ? (isP ? '#4a2f15' : '#4a1815') : (isP ? '#281913' : '#261212');
      ctx.fill();
      ctx.strokeStyle = isCur
        ? (isP ? '#ffe078' : '#ff8a6b')
        : (isSel ? '#f0b84c' : (isP ? '#7a5a2c' : '#732922'));
      ctx.lineWidth = isCur ? (2.2 + pulse * 0.6) : 1.2;
      ctx.stroke();

      // Current active pointer triangle on top
      if (isCur) {
        ctx.fillStyle = isP ? '#ffe078' : '#ff7b5e';
        ctx.beginPath();
        ctx.moveTo(pr.x + pr.w * 0.5, pr.y - 1);
        ctx.lineTo(pr.x + pr.w * 0.5 - 5, pr.y - 7);
        ctx.lineTo(pr.x + pr.w * 0.5 + 5, pr.y - 7);
        ctx.closePath();
        ctx.fill();
      }

      // Portrait silhouette
      ctx.save();
      if (it.acted) ctx.globalAlpha = 0.42;
      drawUnitSilhouette(ctx, it.cls, it.side, pr.x + pr.w * 0.5, pr.y + 22, 0.54, {
        facing: isP ? 1 : -1,
        color: it.color
      });
      ctx.restore();

      // Speed pip top-left with dark contrast backing
      roundRectPath(ctx, pr.x + 2, pr.y + 2, 16, 12, 3);
      ctx.fillStyle = 'rgba(14, 7, 6, 0.84)';
      ctx.fill();
      ctx.font = 'bold 10.5px system-ui, sans-serif';
      ctx.fillStyle = '#fff3dc';
      ctx.textAlign = 'center';
      ctx.fillText(String(it.speed), pr.x + 10, pr.y + 8.5);

      // Tiny HP bar at portrait bottom
      var hpFrac = clamp(it.hp / Math.max(1, it.maxHp), 0, 1);
      ctx.fillStyle = '#140a08';
      ctx.fillRect(pr.x + 4, pr.y + pr.h - 7, pr.w - 8, 4);
      ctx.fillStyle = hpFrac > 0.55 ? ET.PALETTE.hpGood : (hpFrac > 0.28 ? ET.PALETTE.hpWarn : ET.PALETTE.hpLow);
      ctx.fillRect(pr.x + 4, pr.y + pr.h - 7, Math.max(1, Math.round((pr.w - 8) * hpFrac)), 4);
    }

    // 3) SELECTED UNIT CARD
    var sUnit = LAYOUT.sections.unitCard;
    var dispUnit = tac.selected;
    if (!dispUnit && tac.hoverTile && ET.Engine) {
      dispUnit = ET.Engine.getUnitAt(state, tac.hoverTile.x, tac.hoverTile.y);
    }
    drawSectionBox(ctx, ix, sUnit.y, iw, sUnit.h, dispUnit && dispUnit.side === 'player' ? '#7a4d28' : '#6e2e24', '#231310');

    if (dispUnit) {
      var uDef = ET.getClassDef(dispUnit.cls, dispUnit.side) || {};
      var isHero = dispUnit.side === 'player';

      // Portrait frame
      roundRectPath(ctx, ix + 10, sUnit.y + 10, 56, 56, 8);
      ctx.fillStyle = isHero ? '#332016' : '#331514';
      ctx.fill();
      ctx.strokeStyle = isHero ? '#f0b84c' : '#d94832';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      drawUnitSilhouette(ctx, dispUnit.cls, dispUnit.side, ix + 38, sUnit.y + 42, 0.92, {
        facing: 1,
        color: dispUnit.color,
        accent: dispUnit.accent
      });

      // Name & Class
      ctx.textAlign = 'left';
      ctx.font = 'bold 19px Georgia, "Times New Roman", serif';
      ctx.fillStyle = '#fbf0e2';
      ctx.fillText(dispUnit.name, ix + 76, sUnit.y + 22);

      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = isHero ? '#ffcb7d' : '#ff9478';
      ctx.fillText((uDef.name || dispUnit.cls) + (dispUnit.role ? (' · ' + dispUnit.role) : ''), ix + 76, sUnit.y + 40);

      // Status pill top-right
      var stText = dispUnit.isBoss ? 'BOSS' : (dispUnit.acted ? 'ACTED' : (dispUnit.moved ? 'MOVED' : 'READY'));
      var stBg = dispUnit.isBoss ? '#6e1612' : (dispUnit.acted ? '#332420' : (dispUnit.moved ? '#4d3518' : '#1f4d36'));
      var stCol = dispUnit.isBoss ? '#ffdf78' : (dispUnit.acted ? '#a68c7d' : (dispUnit.moved ? '#ffcf73' : '#7ef2be'));
      roundRectPath(ctx, ix + iw - 68, sUnit.y + 10, 58, 22, 5);
      ctx.fillStyle = stBg;
      ctx.fill();
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillStyle = stCol;
      ctx.textAlign = 'center';
      ctx.fillText(stText, ix + iw - 39, sUnit.y + 21);

      // Large HP Bar
      var hpX = ix + 76;
      var hpY = sUnit.y + 52;
      var hpW = iw - 86;
      var hpH = 16;
      var uHpPct = clamp(dispUnit.hp / Math.max(1, dispUnit.maxHp), 0, 1);
      roundRectPath(ctx, hpX, hpY, hpW, hpH, 4);
      ctx.fillStyle = '#140a08';
      ctx.fill();
      roundRectPath(ctx, hpX + 1, hpY + 1, Math.max(4, (hpW - 2) * uHpPct), hpH - 2, 3);
      ctx.fillStyle = uHpPct > 0.55 ? ET.PALETTE.hpGood : (uHpPct > 0.28 ? ET.PALETTE.hpWarn : ET.PALETTE.hpLow);
      ctx.fill();
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(14, 6, 5, 0.90)';
      ctx.strokeText('HP  ' + dispUnit.hp + ' / ' + dispUnit.maxHp, hpX + hpW * 0.5, hpY + hpH * 0.5 + 0.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('HP  ' + dispUnit.hp + ' / ' + dispUnit.maxHp, hpX + hpW * 0.5, hpY + hpH * 0.5 + 0.5);

      // 5 Stat Chips: ATK, DEF, MOV, RNG, SPD
      var stats = [
        { k: 'ATK', v: String(dispUnit.atk), c: '#ff9c5c' },
        { k: 'DEF', v: String(dispUnit.def), c: '#9cd0f5' },
        { k: 'MOV', v: String(dispUnit.move), c: '#86ebc0' },
        { k: 'RNG', v: dispUnit.minRange > 1 ? (dispUnit.minRange + '-' + dispUnit.range) : String(dispUnit.range), c: '#ffda78' },
        { k: 'SPD', v: String(dispUnit.speed), c: '#ecc4ff' }
      ];
      var chipW = Math.floor((iw - 20 - 16) / 5);
      var chipY = sUnit.y + 74;
      for (var si = 0; si < stats.length; si++) {
        var cxp = ix + 10 + si * (chipW + 4);
        roundRectPath(ctx, cxp, chipY, chipW, 32, 5);
        ctx.fillStyle = '#180c0a';
        ctx.fill();
        ctx.strokeStyle = '#573123';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillStyle = '#dec3ae';
        ctx.fillText(stats[si].k, cxp + chipW * 0.5, chipY + 9.5);
        ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = stats[si].c;
        ctx.fillText(stats[si].v, cxp + chipW * 0.5, chipY + 23.5);
      }

      // Skill + Cooldown Box
      var skRect = getSkillCardRect();
      var sk = uDef.skill;
      var skActive = tac.mode === 'skill' && isHero && !dispUnit.acted && dispUnit.skillCd === 0;
      var skHov = ui && ui.hoveredButtonId === 'skillCard' && isHero && !dispUnit.acted && dispUnit.skillCd === 0;
      roundRectPath(ctx, skRect.x, skRect.y, skRect.w, skRect.h, 6);
      ctx.fillStyle = skActive ? '#542412' : (skHov ? '#381c14' : '#180d0b');
      ctx.fill();
      ctx.strokeStyle = skActive ? '#ffd166' : (dispUnit.skillCd === 0 && isHero ? '#9e542a' : '#42251d');
      ctx.lineWidth = skActive ? 1.8 : 1.2;
      ctx.stroke();

      if (sk) {
        ctx.textAlign = 'left';
        ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = sk.kind === 'heal' ? '#7af5c9' : '#ffbe66';
        ctx.fillText(sk.name, skRect.x + 10, skRect.y + 15);

        // Cooldown badge
        var cdReady = dispUnit.skillCd === 0;
        var cdLabel = cdReady ? 'READY' : ('CD ' + dispUnit.skillCd + 'T');
        roundRectPath(ctx, skRect.x + skRect.w - 64, skRect.y + 6, 56, 18, 4);
        ctx.fillStyle = cdReady ? '#1f4d36' : '#3a221c';
        ctx.fill();
        ctx.font = 'bold 11.5px system-ui, sans-serif';
        ctx.fillStyle = cdReady ? '#8ef7cb' : '#f2b29e';
        ctx.textAlign = 'center';
        ctx.fillText(cdLabel, skRect.x + skRect.w - 36, skRect.y + 15);

        ctx.textAlign = 'left';
        ctx.font = '12.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#f2e2d2';
        var skLines = wrapLines(ctx, sk.desc, skRect.w - 20, 2);
        for (var sl = 0; sl < skLines.length; sl++) {
          ctx.fillText(skLines[sl], skRect.x + 10, skRect.y + 32 + sl * 14.5);
        }
      }
    } else {
      ctx.textAlign = 'center';
      ctx.font = '15px Georgia, serif';
      ctx.fillStyle = '#a88c7a';
      ctx.fillText('Click a unit to inspect stats & skills', ix + iw * 0.5, sUnit.y + sUnit.h * 0.5);
    }

    // 4) DAMAGE PREVIEW BOX (when targeting) OR TACTICAL BRIEF
    var sPrev = LAYOUT.sections.preview;
    var prev = tac.preview;
    if (prev && ET.Engine) {
      var att = ET.Engine.getUnit(state, prev.attackerId);
      var defU = ET.Engine.getUnit(state, prev.defenderId);
      if (prev.isHeal && att && defU) {
        drawSectionBox(ctx, ix, sPrev.y, iw, sPrev.h, '#4ec99e', '#132a22');
        ctx.textAlign = 'left';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = '#7ef5c8';
        ctx.fillText('HEAL FORECAST · ' + (prev.skillName || 'Sun Mend').toUpperCase(), ix + 10, sPrev.y + 15);

        var newHp = Math.min(defU.maxHp, defU.hp + (prev.healAmount || 14));
        ctx.font = 'bold 16px Georgia, serif';
        ctx.fillStyle = '#f5e7d6';
        ctx.fillText(att.name + '  ->  ' + defU.name, ix + 10, sPrev.y + 38);

        ctx.font = 'bold 24px system-ui, sans-serif';
        ctx.fillStyle = '#6af5be';
        ctx.fillText('+' + (newHp - defU.hp) + ' HP', ix + 10, sPrev.y + 68);

        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.fillStyle = '#d6f5e8';
        ctx.fillText('HP: ' + defU.hp + ' -> ' + newHp + ' / ' + defU.maxHp, ix + 126, sPrev.y + 68);

        ctx.font = '12px system-ui, sans-serif';
        ctx.fillStyle = '#9fdcc5';
        ctx.fillText('Guaranteed heal (100% accuracy)', ix + 10, sPrev.y + 96);
      } else if (att && defU) {
        drawSectionBox(ctx, ix, sPrev.y, iw, sPrev.h, prev.lethal ? '#ff6242' : '#d96e32', '#2b1310');

        ctx.textAlign = 'left';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = '#ffb566';
        var hdr = prev.skillName ? ('SKILL FORECAST · ' + prev.skillName.toUpperCase()) : 'COMBAT FORECAST';
        if (prev.aoeCount && prev.aoeCount > 1) hdr += ' (' + prev.aoeCount + ' FOES)';
        ctx.fillText(hdr, ix + 10, sPrev.y + 15);

        if (prev.lethal) {
          roundRectPath(ctx, ix + iw - 74, sPrev.y + 6, 64, 18, 4);
          ctx.fillStyle = '#c92a22';
          ctx.fill();
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.fillStyle = '#fff0c8';
          ctx.textAlign = 'center';
          ctx.fillText('LETHAL!', ix + iw - 42, sPrev.y + 15);
        }

        // Target line + projected HP
        var projHp = Math.max(0, defU.hp - prev.damage);
        ctx.textAlign = 'left';
        ctx.font = 'bold 15px Georgia, serif';
        ctx.fillStyle = '#f8e9d6';
        ctx.fillText(att.name + '  ->  ' + defU.name, ix + 10, sPrev.y + 36);
        ctx.textAlign = 'right';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillStyle = projHp === 0 ? '#ff7c61' : '#f0c8a8';
        ctx.fillText('HP ' + defU.hp + ' -> ' + projHp, ix + iw - 10, sPrev.y + 36);

        // Compute Counter / Retaliation estimate (or use explicit prev.counter if provided)
        var counterLabel = 'None';
        var counterCol = '#93d6b4';
        if (typeof prev.counter === 'string') {
          counterLabel = prev.counter;
          counterCol = '#ff9c82';
        } else if (typeof prev.counter === 'number') {
          counterLabel = prev.counter > 0 ? (prev.counter + ' DMG') : 'None';
          counterCol = prev.counter > 0 ? '#ff9c82' : '#93d6b4';
        } else if (!prev.lethal) {
          var dist = ET.Engine.manhattan(att.x, att.y, defU.x, defU.y);
          var defTile = ET.Engine.getTerrain(state, defU.x, defU.y);
          var defMaxR = defU.range + ((defTile && defTile.rangeBonus > 0 && defU.range >= 2) ? defTile.rangeBonus : 0);
          if (dist >= (defU.minRange || 1) && dist <= defMaxR) {
            var cPrev = ET.Engine.damagePreview(state, defU, att);
            if (cPrev) {
              counterLabel = cPrev.damage + ' (' + cPrev.hitChance + '%)';
              counterCol = '#ff9c82';
            }
          }
        }

        // 3 clear forecast columns: DMG | HIT% | COUNTER
        var colW = Math.floor((iw - 28) / 3);
        var cols = [
          { label: 'DMG', val: String(prev.damage), sub: 'Crit ' + prev.critChance + '%', col: '#ff8a47' },
          { label: 'HIT %', val: prev.hitChance + '%', sub: 'DEF ' + prev.effectiveDef, col: '#ffe299' },
          { label: 'COUNTER', val: counterLabel, sub: prev.lethal ? 'Target KO' : 'Threat', col: counterCol }
        ];
        for (var ci = 0; ci < 3; ci++) {
          var bx = ix + 10 + ci * (colW + 4);
          var by = sPrev.y + 47;
          roundRectPath(ctx, bx, by, colW, 40, 5);
          ctx.fillStyle = '#190b09';
          ctx.fill();
          ctx.strokeStyle = '#522c1f';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.fillStyle = '#e0c5b0';
          ctx.fillText(cols[ci].label, bx + colW * 0.5, by + 10.5);
          ctx.font = 'bold ' + (ci === 2 && counterLabel.length > 6 ? '13.5' : '18') + 'px system-ui, sans-serif';
          ctx.fillStyle = cols[ci].col;
          ctx.fillText(cols[ci].val, bx + colW * 0.5, by + 27.5);
        }

        // Tactical modifier tags along bottom
        var reasons = (prev.reasons && prev.reasons.length) ? prev.reasons.join(' · ') : 'Standard engagement';
        ctx.textAlign = 'left';
        ctx.font = '12.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#f0dbc7';
        ctx.fillText(reasons, ix + 10, sPrev.y + 100);
      }
    } else {
      // Tactical Guide / Hints when not targeting
      drawSectionBox(ctx, ix, sPrev.y, iw, sPrev.h, '#522c1f', '#1c0f0c');
      ctx.textAlign = 'left';
      ctx.font = 'bold 12.5px system-ui, sans-serif';
      ctx.fillStyle = '#ffb56b';
      ctx.fillText('TACTICAL BRIEF', ix + 10, sPrev.y + 16);

      var bonuses = state.campaignBonuses || {};
      var bonusTxt = [];
      if (bonuses.maxHp) bonusTxt.push('+' + bonuses.maxHp + ' MaxHP');
      if (bonuses.atk) bonusTxt.push('+' + bonuses.atk + ' ATK');
      if (bonuses.move) bonusTxt.push('+' + bonuses.move + ' MOV');
      if (bonusTxt.length) {
        ctx.textAlign = 'right';
        ctx.font = 'bold 11.5px system-ui, sans-serif';
        ctx.fillStyle = '#8ef5c4';
        ctx.fillText(bonusTxt.join(' '), ix + iw - 10, sPrev.y + 16);
      }

      ctx.textAlign = 'left';
      ctx.font = '13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#f2e0ce';
      ctx.fillText('• Hover an enemy in red range for combat forecast.', ix + 10, sPrev.y + 39);
      ctx.fillText('• Basalt Ridge: +2 DMG, +10% Hit, +1 Ranged.', ix + 10, sPrev.y + 60);
      ctx.fillText('• Flank with an adjacent ally for +2/+3 DMG.', ix + 10, sPrev.y + 81);
      ctx.fillStyle = '#dfc4ae';
      ctx.font = '12.5px system-ui, sans-serif';
      ctx.fillText('Keys: [A] Attack · [S] Skill · [W] Wait · [Tab] Next', ix + 10, sPrev.y + 101);
    }

    // 5) END TURN BUTTON AREA
    var etBtn = getEndTurnRect();
    var canEnd = state && state.phase === 'player';
    var readyCount = 0;
    var totalPlayers = 0;
    for (var uIdx = 0; uIdx < state.units.length; uIdx++) {
      var pu = state.units[uIdx];
      if (pu.alive && pu.side === 'player') {
        totalPlayers++;
        if (!pu.acted) readyCount++;
      }
    }
    var allDone = canEnd && readyCount === 0;
    var etHover = ui && ui.hoveredButtonId === 'endTurn' && canEnd;

    roundRectPath(ctx, etBtn.x, etBtn.y, etBtn.w, etBtn.h, 8);
    var etGrad = ctx.createLinearGradient(etBtn.x, etBtn.y, etBtn.x, etBtn.y + etBtn.h);
    if (!canEnd) {
      etGrad.addColorStop(0, '#2b1b18');
      etGrad.addColorStop(1, '#1d110f');
    } else if (allDone || etHover) {
      etGrad.addColorStop(0, '#e8682c');
      etGrad.addColorStop(1, '#a63317');
    } else {
      etGrad.addColorStop(0, '#963b1c');
      etGrad.addColorStop(1, '#612111');
    }
    ctx.fillStyle = etGrad;
    ctx.fill();
    ctx.strokeStyle = !canEnd ? '#4a312b' : (allDone ? '#ffe082' : (etHover ? '#ffbc6b' : '#d46a38'));
    ctx.lineWidth = allDone ? (2.2 + pulse * 1.1) : 1.6;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 17px Georgia, "Times New Roman", serif';
    ctx.fillStyle = canEnd ? '#fff4e3' : '#8c7468';
    var etTitle = !canEnd
      ? (state.phase === 'enemy' ? 'ASHEN HOST ACTING...' : 'BATTLE ENDED')
      : (allDone ? 'END TURN  [SPACE]' : 'END TURN  [SPACE]');
    ctx.fillText(etTitle, etBtn.x + etBtn.w * 0.5, etBtn.y + 18);

    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = !canEnd ? '#786258' : (allDone ? '#fff0a6' : '#f2c8a2');
    var etSub = !canEnd
      ? 'Watch enemy maneuvers'
      : (allDone ? 'All heroes acted — pass to Ashen Host' : (readyCount + ' of ' + totalPlayers + ' heroes ready'));
    ctx.fillText(etSub, etBtn.x + etBtn.w * 0.5, etBtn.y + 36);

    // 6) BATTLE LOG LINES
    var sLog = LAYOUT.sections.log;
    drawSectionBox(ctx, ix, sLog.y, iw, sLog.h, '#4d291d', '#150b09');
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = '#f0ba88';
    ctx.fillText('COMBAT LOG', ix + 10, sLog.y + 13);

    var logList = (state && state.log) ? state.log : [];
    var recent = logList.slice(-6);
    var ly = sLog.y + 30;
    ctx.font = '13px system-ui, -apple-system, sans-serif';
    for (var li = 0; li < recent.length; li++) {
      var line = recent[li];
      var isNewest = li === recent.length - 1;
      if (line.indexOf('CRIT!') !== -1) ctx.fillStyle = '#ffe480';
      else if (line.indexOf('defeated') !== -1 || line.indexOf('Defeat') !== -1) ctx.fillStyle = '#ff9275';
      else if (line.indexOf('+') !== -1 && line.indexOf('HP') !== -1) ctx.fillStyle = '#8ef5c8';
      else if (line.indexOf('Round ') === 0) ctx.fillStyle = '#ffc582';
      else ctx.fillStyle = isNewest ? '#fff6ea' : '#dec7b5';

      // Truncate cleanly to fit panel width
      var shown = line;
      while (shown.length > 6 && ctx.measureText(shown).width > iw - 20) {
        shown = shown.slice(0, -4) + '...';
      }
      ctx.fillText(shown, ix + 10, ly);
      ly += 18;
    }

    ctx.restore();
  }

  // ---- Main Render Entry Point ----

  function draw(ctx, state, ui) {
    if (!ctx) return;
    var u = ui || {};
    var time = typeof u.time === 'number' ? u.time : (Date.now() * 0.001);

    ctx.save();
    drawBackdrop(ctx, time);

    if (state) {
      var tac = resolveTacticalData(state, u);

      // Apply optional impact screen shake to battlefield
      var sx = 0;
      var sy = 0;
      if (vfx.shakeTimer > 0 && vfx.shakeMag > 0) {
        sx = (Math.sin(time * 73) * vfx.shakeMag);
        sy = (Math.cos(time * 89) * vfx.shakeMag * 0.7);
      } else if (u.shake) {
        sx = typeof u.shake === 'number' ? (Math.sin(time * 70) * u.shake) : (u.shake.x || 0);
        sy = typeof u.shake === 'number' ? (Math.cos(time * 83) * u.shake) : (u.shake.y || 0);
      }

      ctx.save();
      if (sx || sy) ctx.translate(sx, sy);
      drawBoardFrame(ctx);
      drawGrid(ctx, state, time);
      drawTacticalOverlays(ctx, state, tac, time);
      drawUnits(ctx, state, u, time);
      drawVfx(ctx, u);
      ctx.restore();

      drawBottomBar(ctx, state, u, tac);
      drawRightPanel(ctx, state, u, tac, time);
    }

    drawTopBar(ctx, state, u);
    ctx.restore();
  }

  function getBaseButtons(state, ui) {
    var list = getTopButtons(ui);
    if (state) {
      var acts = getActionButtons(state, ui);
      for (var i = 0; i < acts.length; i++) list.push(acts[i]);

      var et = getEndTurnRect();
      et.disabled = state.phase !== 'player';
      et.label = 'End Turn';
      et.tooltip = 'End Player Phase [Space]';
      list.push(et);

      var sel = ET.Engine ? ET.Engine.getUnit(state, state.selectedId) : null;
      if (sel && sel.alive && sel.side === 'player') {
        var sk = getSkillCardRect();
        sk.disabled = state.phase !== 'player' || sel.acted || sel.skillCd > 0;
        sk.tooltip = 'Toggle Class Skill [S]';
        list.push(sk);
      }

      var portraits = getTurnPortraitRects(state);
      for (var p = 0; p < portraits.length; p++) {
        list.push(portraits[p]);
      }
    }
    return list;
  }

  ET.Render = {
    LAYOUT: LAYOUT,
    draw: draw,
    tileToScreen: tileToScreen,
    screenToTile: screenToTile,
    drawUnitSilhouette: drawUnitSilhouette,
    drawEmberCrest: drawEmberCrest,
    roundRectPath: roundRectPath,
    wrapLines: wrapLines,
    getBaseButtons: getBaseButtons,
    getTopButtons: getTopButtons,
    getActionButtons: getActionButtons,
    getEndTurnRect: getEndTurnRect,
    getTurnPortraitRects: getTurnPortraitRects,
    spawnFloat: spawnFloat,
    spawnAoeFlash: spawnAoeFlash,
    spawnParticles: spawnParticles,
    triggerShake: triggerShake,
    ingestEvents: ingestEvents,
    updateVfx: updateVfx,
    clearVfx: clearVfx
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
