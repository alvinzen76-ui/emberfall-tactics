'use strict';

(function (root) {
  var ET = root.ET = root.ET || {};

  // Active button rectangle registry for input hit-testing
  var buttons = [];

  function roundRect(ctx, x, y, w, h, r) {
    if (ET.Render && ET.Render.roundRectPath) {
      ET.Render.roundRectPath(ctx, x, y, w, h, r);
      return;
    }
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

  function wrapLines(ctx, text, maxW, maxLines) {
    if (ET.Render && ET.Render.wrapLines) {
      return ET.Render.wrapLines(ctx, text, maxW, maxLines);
    }
    return text ? [String(text)] : [];
  }

  function clearButtons() {
    buttons.length = 0;
  }

  function registerButton(btn) {
    if (!btn || !btn.id) return btn;
    buttons.push(btn);
    return btn;
  }

  function getButton(id) {
    for (var i = buttons.length - 1; i >= 0; i--) {
      if (buttons[i].id === id) return buttons[i];
    }
    return null;
  }

  function hitTest(px, py, opts) {
    var includeDisabled = opts && opts.includeDisabled;
    for (var i = buttons.length - 1; i >= 0; i--) {
      var b = buttons[i];
      if (!includeDisabled && b.disabled) continue;
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return b;
      }
    }
    return null;
  }

  function drawStyledButton(ctx, btn, ui, style) {
    registerButton(btn);
    var st = style || {};
    var hovered = !btn.disabled && ui && ui.hoveredButtonId === btn.id;
    var variant = st.variant || btn.variant || 'secondary';

    ctx.save();
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, st.radius || 8);

    var g = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
    if (btn.disabled) {
      g.addColorStop(0, '#2a1b18');
      g.addColorStop(1, '#1d1210');
    } else if (variant === 'primary') {
      g.addColorStop(0, hovered ? '#f07834' : '#d45a24');
      g.addColorStop(1, hovered ? '#b03917' : '#8f2912');
    } else if (variant === 'emerald') {
      g.addColorStop(0, hovered ? '#349e74' : '#257d5a');
      g.addColorStop(1, hovered ? '#1e694b' : '#16523a');
    } else if (variant === 'danger') {
      g.addColorStop(0, hovered ? '#c73a2c' : '#9c281f');
      g.addColorStop(1, hovered ? '#821c15' : '#631410');
    } else {
      g.addColorStop(0, hovered ? '#46251a' : '#2c1712');
      g.addColorStop(1, hovered ? '#2d1610' : '#1c0f0c');
    }
    ctx.fillStyle = g;
    ctx.fill();

    ctx.strokeStyle = btn.disabled
      ? '#63463d'
      : (hovered ? '#ffe08a' : (variant === 'primary' ? '#ffaa54' : (variant === 'emerald' ? '#70e8b8' : '#7d442d')));
    ctx.lineWidth = hovered ? 2.2 : 1.5;
    ctx.stroke();

    ctx.font = (st.font || 'bold 16px Georgia, "Times New Roman", serif');
    ctx.fillStyle = btn.disabled ? '#a89084' : '#fff6eb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(btn.label || '', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 0.5);
    ctx.restore();
  }

  function drawDimBackdrop(ctx, alpha) {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 4, 4, ' + (alpha != null ? alpha : 0.78) + ')';
    ctx.fillRect(0, 0, ET.W, ET.H);
    ctx.restore();
  }

  // ---- Tooltip Helpers ----

  function drawTooltip(ctx, anchorX, anchorY, title, lines, opts) {
    if (!ctx) return;
    var o = opts || {};
    var padX = 12;
    var padY = 10;
    var maxW = o.maxWidth || 288;
    var lineH = 18;

    ctx.save();
    ctx.font = 'bold 15px Georgia, "Times New Roman", serif';
    var titleW = title ? ctx.measureText(title).width : 0;
    var badgeW = o.badge ? (ctx.measureText(o.badge).width + 20) : 0;

    ctx.font = '13.5px system-ui, -apple-system, sans-serif';
    var wrapped = [];
    var rawLines = Array.isArray(lines) ? lines : (lines ? [String(lines)] : []);
    for (var i = 0; i < rawLines.length; i++) {
      var parts = wrapLines(ctx, rawLines[i], maxW - padX * 2, 4);
      for (var p = 0; p < parts.length; p++) wrapped.push(parts[p]);
    }

    var contentW = Math.max(titleW + badgeW + (badgeW ? 12 : 0), 120);
    for (var j = 0; j < wrapped.length; j++) {
      var w = ctx.measureText(wrapped[j]).width;
      if (w > contentW) contentW = w;
    }

    var boxW = Math.min(maxW, Math.ceil(contentW + padX * 2));
    var boxH = padY * 2 + (title ? 20 : 0) + wrapped.length * lineH + (title && wrapped.length ? 4 : 0);

    // Clamp cleanly inside 1280x720 canvas
    var bx = anchorX + 16;
    var by = anchorY + 14;
    if (bx + boxW > ET.W - 12) bx = anchorX - boxW - 14;
    if (by + boxH > ET.H - 12) by = anchorY - boxH - 12;
    bx = Math.max(10, Math.min(ET.W - boxW - 10, bx));
    by = Math.max(10, Math.min(ET.H - boxH - 10, by));

    // Shadow + Box
    roundRect(ctx, bx + 2, by + 3, boxW, boxH, 8);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    ctx.fill();

    roundRect(ctx, bx, by, boxW, boxH, 8);
    ctx.fillStyle = 'rgba(18, 9, 8, 0.97)';
    ctx.fill();
    ctx.strokeStyle = o.borderColor || '#e0783d';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    var ty = by + padY + 9;
    ctx.textBaseline = 'middle';
    if (title) {
      ctx.textAlign = 'left';
      ctx.font = 'bold 15px Georgia, "Times New Roman", serif';
      ctx.fillStyle = o.titleColor || '#ffdc94';
      ctx.fillText(title, bx + padX, ty);

      if (o.badge) {
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillStyle = o.badgeColor || '#8cf7c5';
        ctx.fillText(o.badge, bx + boxW - padX, ty);
      }
      ty += 22;
    }

    ctx.textAlign = 'left';
    ctx.font = '13.5px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f7ebde';
    for (var k = 0; k < wrapped.length; k++) {
      ctx.fillText(wrapped[k], bx + padX, ty + k * lineH);
    }
    ctx.restore();
  }

  function drawUnitTooltip(ctx, state, unit, px, py) {
    if (!unit) return;
    var def = ET.getClassDef(unit.cls, unit.side) || {};
    var sk = def.skill;
    var lines = [
      'HP ' + unit.hp + '/' + unit.maxHp + '  ·  ATK ' + unit.atk + '  ·  DEF ' + unit.def,
      'MOV ' + unit.move + '  ·  RNG ' + (unit.minRange > 1 ? (unit.minRange + '-' + unit.range) : unit.range) + '  ·  SPD ' + unit.speed
    ];
    if (sk) {
      lines.push('Skill: ' + sk.name + (unit.skillCd > 0 ? (' (CD ' + unit.skillCd + ')') : ' (Ready)'));
    }
    drawTooltip(ctx, px, py, unit.name + ' (' + (def.name || unit.cls) + ')', lines, {
      badge: unit.isBoss ? 'BOSS' : (unit.acted ? 'ACTED' : 'READY'),
      badgeColor: unit.isBoss ? '#ffdf78' : (unit.acted ? '#a88c79' : '#7ef2be'),
      borderColor: unit.side === 'player' ? '#f0b84c' : '#d94832',
      maxWidth: 290
    });
  }

  function drawTerrainTooltip(ctx, terrain, px, py) {
    if (!terrain) return;
    var mods = [];
    if (!terrain.passable) mods.push('Impassable');
    else mods.push('Move Cost: ' + terrain.moveCost);
    if (terrain.defBonus) mods.push('+' + terrain.defBonus + ' DEF');
    if (terrain.avoidBonus) mods.push('+' + terrain.avoidBonus + '% Avoid');
    if (terrain.atkBonus) mods.push('+' + terrain.atkBonus + ' High DMG');
    if (terrain.rangeBonus) mods.push('+' + terrain.rangeBonus + ' Ranged Reach');
    drawTooltip(ctx, px, py, terrain.name, [mods.join(' · '), terrain.desc || ''], {
      borderColor: '#9e6240',
      maxWidth: 280
    });
  }

  // ---- Overlay 1: Campaign Map Select Screen (3 Nodes Route + Boss Endpoint) ----

  function drawMapNodeIcon(ctx, idx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    if (idx === 0) {
      // Act I: Bridge over river icon
      ctx.strokeStyle = '#6ec8eb';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-16, 12); ctx.quadraticCurveTo(0, 6, 16, 12);
      ctx.moveTo(-14, 18); ctx.quadraticCurveTo(0, 12, 14, 18);
      ctx.stroke();
      ctx.fillStyle = '#d9a473';
      ctx.strokeStyle = '#29150e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-20, 4);
      ctx.quadraticCurveTo(0, -10, 20, 4);
      ctx.lineTo(20, 9);
      ctx.quadraticCurveTo(0, -3, -20, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-15, -3, 4, 8);
      ctx.fillRect(11, -3, 4, 8);
    } else if (idx === 1) {
      // Act II: Shattered Watchtower icon
      ctx.fillStyle = '#c4a89c';
      ctx.strokeStyle = '#241411';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-13, 18);
      ctx.lineTo(-10, -14);
      ctx.lineTo(-4, -14);
      ctx.lineTo(-4, -9);
      ctx.lineTo(2, -9);
      ctx.lineTo(2, -16);
      ctx.lineTo(9, -12);
      ctx.lineTo(13, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff8b38';
      ctx.fillRect(-3, -2, 6, 9);
    } else {
      // Act III Boss Endpoint: Volcanic Caldera + Crowned Boss Skull
      ctx.fillStyle = '#5e1a12';
      ctx.strokeStyle = '#ffbe4f';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-24, 20);
      ctx.lineTo(-10, -8);
      ctx.lineTo(10, -8);
      ctx.lineTo(24, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Lava plume + crown
      ctx.fillStyle = '#ff6b26';
      ctx.beginPath();
      ctx.moveTo(-10, -8);
      ctx.lineTo(-14, -22);
      ctx.lineTo(-5, -14);
      ctx.lineTo(0, -26);
      ctx.lineTo(5, -14);
      ctx.lineTo(14, -22);
      ctx.lineTo(10, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe994';
      ctx.beginPath();
      ctx.arc(0, 4, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCampaignMap(ctx, state, ui) {
    clearButtons();
    var u = ui || {};
    var time = typeof u.time === 'number' ? u.time : (Date.now() * 0.001);
    var pulse = 0.5 + 0.5 * Math.sin(time * 4.2);

    var curMapIdx = state ? (state.mapIndex || 0) : 0;
    var unlocked = typeof u.unlockedMapIndex === 'number' ? u.unlockedMapIndex : Math.max(curMapIdx, 0);
    var selectedIdx = typeof u.selectedMapIndex === 'number' ? u.selectedMapIndex : curMapIdx;
    var completed = u.completedMaps || {};
    var allowAny = !!u.allowAnyMap;

    ctx.save();
    // Deep volcanic map canvas background
    var bg = ctx.createLinearGradient(0, 0, ET.W, ET.H);
    bg.addColorStop(0, '#160b09');
    bg.addColorStop(0.5, '#21100c');
    bg.addColorStop(1, '#120706');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, ET.W, ET.H);

    // Parchment-obsidian strategic map frame
    var mx = 46, my = 86, mw = ET.W - 92, mh = 450;
    roundRect(ctx, mx, my, mw, mh, 14);
    var mapG = ctx.createLinearGradient(mx, my, mx + mw, my + mh);
    mapG.addColorStop(0, '#231612');
    mapG.addColorStop(0.55, '#2b1812');
    mapG.addColorStop(1, '#3a1610');
    ctx.fillStyle = mapG;
    ctx.fill();
    ctx.strokeStyle = '#854528';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Clipped illustrated valley geography inside map frame
    ctx.save();
    roundRect(ctx, mx + 2, my + 2, mw - 4, mh - 4, 12);
    ctx.clip();

    // Glowing caldera aura on right (boss territory)
    var calGlow = ctx.createRadialGradient(1020, 340, 20, 1020, 340, 310);
    calGlow.addColorStop(0, 'rgba(255, 86, 32, 0.34)');
    calGlow.addColorStop(0.55, 'rgba(176, 38, 18, 0.14)');
    calGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = calGlow;
    ctx.fillRect(mx, my, mw, mh);

    // Subtle map grid lines
    ctx.strokeStyle = 'rgba(220, 170, 126, 0.06)';
    ctx.lineWidth = 1;
    for (var gx = mx + 80; gx < mx + mw; gx += 80) {
      ctx.beginPath(); ctx.moveTo(gx, my); ctx.lineTo(gx, my + mh); ctx.stroke();
    }
    for (var gy = my + 75; gy < my + mh; gy += 75) {
      ctx.beginPath(); ctx.moveTo(mx, gy); ctx.lineTo(mx + mw, gy); ctx.stroke();
    }

    // Winding Cinder River cutting past Act I
    ctx.strokeStyle = 'rgba(42, 118, 150, 0.42)';
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(310, my - 10);
    ctx.bezierCurveTo(360, 220, 270, 340, 345, my + mh + 10);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(128, 212, 240, 0.32)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(310, my - 10);
    ctx.bezierCurveTo(360, 220, 270, 340, 345, my + mh + 10);
    ctx.stroke();

    // Stylized mountain ridge silhouettes across northern flank & caldera
    ctx.fillStyle = 'rgba(22, 12, 10, 0.55)';
    ctx.beginPath();
    ctx.moveTo(mx, my + 125);
    ctx.lineTo(155, my + 56); ctx.lineTo(255, my + 108);
    ctx.lineTo(440, my + 48); ctx.lineTo(560, my + 95);
    ctx.lineTo(740, my + 42); ctx.lineTo(885, my + 104);
    ctx.lineTo(1040, my + 34); ctx.lineTo(mx + mw, my + 112);
    ctx.lineTo(mx + mw, my); ctx.lineTo(mx, my);
    ctx.closePath();
    ctx.fill();

    // Compass rose in bottom-left of map
    ctx.save();
    ctx.translate(mx + 62, my + mh - 56);
    ctx.strokeStyle = 'rgba(214, 166, 120, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 178, 96, 0.48)';
    ctx.beginPath();
    ctx.moveTo(0, -24); ctx.lineTo(5, 0); ctx.lineTo(0, 24); ctx.lineTo(-5, 0); ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-24, 0); ctx.lineTo(0, -5); ctx.lineTo(24, 0); ctx.lineTo(0, 5); ctx.closePath();
    ctx.fill();
    ctx.font = 'bold 10px Georgia, serif';
    ctx.fillStyle = 'rgba(240, 204, 164, 0.65)';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -29);
    ctx.restore();

    // 3 Campaign Route Nodes + Boss Endpoint
    var nodes = [
      { idx: 0, x: 255, y: 375, r: 44, isBoss: false },
      { idx: 1, x: 625, y: 268, r: 44, isBoss: false },
      { idx: 2, x: 1000, y: 345, r: 54, isBoss: true }
    ];

    // Draw connecting route paths (Node 0 -> Node 1 -> Node 2 Boss Endpoint)
    for (var s = 0; s < nodes.length - 1; s++) {
      var nA = nodes[s];
      var nB = nodes[s + 1];
      var segUnlocked = allowAny || unlocked >= s + 1 || !!completed[s];
      var midX = (nA.x + nB.x) * 0.5;
      var midY = (nA.y + nB.y) * 0.5 + (s === 0 ? -42 : 46);

      // Dark backing road
      ctx.strokeStyle = 'rgba(14, 7, 6, 0.72)';
      ctx.lineWidth = 10;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(nA.x, nA.y);
      ctx.quadraticCurveTo(midX, midY, nB.x, nB.y);
      ctx.stroke();

      // Dashed ember route trail
      ctx.strokeStyle = segUnlocked ? '#ff9c42' : '#6b4d40';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = segUnlocked ? (-time * 24) : 0;
      ctx.beginPath();
      ctx.moveTo(nA.x, nA.y);
      ctx.quadraticCurveTo(midX, midY, nB.x, nB.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw each of the 3 campaign nodes
    for (var ni = 0; ni < nodes.length; ni++) {
      var nd = nodes[ni];
      var mapDef = ET.MAPS[nd.idx] || { name: 'Battle ' + (ni + 1), subtitle: '' };
      var isCleared = !!completed[nd.idx];
      var isUnlocked = allowAny || nd.idx <= unlocked || isCleared;
      var isSelected = nd.idx === selectedIdx;
      var btnId = 'mapNode:' + nd.idx;
      var isHover = u.hoveredButtonId === btnId && isUnlocked;

      registerButton({
        id: btnId,
        action: 'selectMap',
        mapIndex: nd.idx,
        x: nd.x - nd.r - 12,
        y: nd.y - nd.r - 12,
        w: (nd.r + 12) * 2,
        h: (nd.r + 12) * 2 + 44,
        disabled: !isUnlocked,
        label: mapDef.name,
        tooltip: isUnlocked ? ('Select ' + mapDef.name) : 'Clear previous battle to unlock'
      });

      // Pulsing halo for selected or Boss node
      if (isSelected || nd.isBoss) {
        var haloR = nd.r + 14 + pulse * 6;
        var hg = ctx.createRadialGradient(nd.x, nd.y, nd.r * 0.4, nd.x, nd.y, haloR);
        hg.addColorStop(0, nd.isBoss ? 'rgba(255, 76, 36, 0.50)' : 'rgba(255, 198, 86, 0.45)');
        hg.addColorStop(1, 'rgba(255, 120, 40, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(nd.x, nd.y, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Node medallion
      ctx.beginPath();
      ctx.arc(nd.x, nd.y, nd.r + (isHover ? 3 : 0), 0, Math.PI * 2);
      var ng = ctx.createRadialGradient(nd.x, nd.y - 10, 6, nd.x, nd.y, nd.r);
      if (!isUnlocked) {
        ng.addColorStop(0, '#362724');
        ng.addColorStop(1, '#1c1312');
      } else if (nd.isBoss) {
        ng.addColorStop(0, '#781d15');
        ng.addColorStop(1, '#3b0c0a');
      } else if (isCleared) {
        ng.addColorStop(0, '#2c5942');
        ng.addColorStop(1, '#163325');
      } else {
        ng.addColorStop(0, '#5e2e1b');
        ng.addColorStop(1, '#2b130d');
      }
      ctx.fillStyle = ng;
      ctx.fill();
      ctx.strokeStyle = isSelected
        ? '#ffe588'
        : (nd.isBoss ? '#ff6c38' : (isCleared ? '#62e0a8' : (isUnlocked ? '#d98442' : '#57423c')));
      ctx.lineWidth = isSelected ? 4 : (nd.isBoss ? 3.2 : 2.4);
      ctx.stroke();

      // Inner artwork icon
      ctx.save();
      if (!isUnlocked) ctx.globalAlpha = 0.45;
      drawMapNodeIcon(ctx, nd.idx, nd.x, nd.y);
      ctx.restore();

      // Boss endpoint crown ribbon above Node 3
      if (nd.isBoss) {
        roundRect(ctx, nd.x - 66, nd.y - nd.r - 30, 132, 24, 6);
        ctx.fillStyle = '#8f1914';
        ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = '#ffe999';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BOSS ENDPOINT', nd.x, nd.y - nd.r - 18);
      }

      // Status ribbon below medallion
      var pillY = nd.y + nd.r + 14;
      roundRect(ctx, nd.x - 99, pillY, 198, 50, 8);
      ctx.fillStyle = isSelected ? 'rgba(50, 22, 14, 0.97)' : 'rgba(20, 10, 9, 0.94)';
      ctx.fill();
      ctx.strokeStyle = isSelected ? '#ffc86b' : '#7a422c';
      ctx.lineWidth = isSelected ? 2 : 1.3;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 16px Georgia, "Times New Roman", serif';
      ctx.fillStyle = isUnlocked ? '#fff5e8' : '#c9b1a3';
      ctx.fillText(mapDef.name, nd.x, pillY + 17);

      ctx.font = 'bold 12.5px system-ui, sans-serif';
      var statusTxt = isCleared
        ? 'CLEARED'
        : (nd.isBoss ? 'BOSS · EMBER WARDEN' : (isUnlocked ? (mapDef.subtitle || 'READY') : 'LOCKED'));
      ctx.fillStyle = isCleared ? '#8cf7c5' : (nd.isBoss ? '#ffa482' : (isUnlocked ? '#ffcb82' : '#b39b8e'));
      ctx.fillText(statusTxt, nd.x, pillY + 37);
    }

    ctx.restore(); // end map frame clip

    // Top Header Title
    if (ET.Render && ET.Render.drawEmberCrest) {
      ET.Render.drawEmberCrest(ctx, 78, 44, 20);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 32px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#fbf0e2';
    ctx.fillText('EMBERFALL TACTICS', 110, 36);
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#e09a64';
    ctx.fillText('CAMPAIGN ROUTE  —  VANQUISH THE ASHEN HOST', 112, 62);

    // Bottom Dossier & Deploy Bar
    var selMap = ET.MAPS[selectedIdx] || ET.MAPS[0];
    roundRect(ctx, 46, 554, ET.W - 92, 134, 12);
    ctx.fillStyle = '#1d0f0d';
    ctx.fill();
    ctx.strokeStyle = '#703a24';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffb466';
    ctx.fillText((selMap.subtitle || 'BATTLE').toUpperCase(), 70, 578);

    ctx.font = 'bold 24px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#fff5e8';
    ctx.fillText(selMap.name, 70, 606);

    ctx.font = '16px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f7e8d8';
    ctx.fillText('Objective: ' + selMap.objective, 70, 636);

    var foes = selMap.spawns && selMap.spawns.enemy ? selMap.spawns.enemy.length : 0;
    var hasBoss = selMap.spawns && selMap.spawns.enemy && selMap.spawns.enemy.some(function (e) { return e.cls === 'boss'; });
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillStyle = '#ebd0ba';
    ctx.fillText('Forces: 4 Vanguard Heroes  vs  ' + foes + ' Ashen Host' + (hasBoss ? ' (Includes Ember Warden Boss)' : ''), 70, 664);

    // Action Buttons on Bottom Right
    var canDeploy = allowAny || selectedIdx <= unlocked || !!completed[selectedIdx];
    drawStyledButton(ctx, {
      id: 'deployMap',
      action: 'deployMap',
      mapIndex: selectedIdx,
      x: 944,
      y: 574,
      w: 266,
      h: 52,
      disabled: !canDeploy,
      label: selectedIdx === 2 ? 'ASSAULT SANCTUM' : 'DEPLOY TO BATTLE'
    }, u, { variant: 'primary', font: 'bold 18px Georgia, serif' });

    drawStyledButton(ctx, {
      id: 'openHelp',
      action: 'openHelp',
      x: 944,
      y: 634,
      w: 128,
      h: 38,
      label: 'Controls [H]'
    }, u, { variant: 'secondary', font: 'bold 13px system-ui, sans-serif' });

    if (u.canResume !== false && state) {
      drawStyledButton(ctx, {
        id: 'closeCampaign',
        action: 'closeOverlay',
        x: 1082,
        y: 634,
        w: 128,
        h: 38,
        label: 'Resume'
      }, u, { variant: 'secondary', font: 'bold 13px system-ui, sans-serif' });
    }

    ctx.restore();
  }

  // ---- Overlay 2: Upgrade Choice (3 Cards Between Maps) ----

  function drawUpgradeEmblem(ctx, id, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    // Emblem medallion circle
    ctx.fillStyle = '#1b0d0b';
    ctx.strokeStyle = id === 'heal' ? '#6ae8b4' : (id === 'atk' ? '#ff8b42' : '#7cd0ff');
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (id === 'heal') {
      // Radiant cross + hearth glow
      var hg = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
      hg.addColorStop(0, 'rgba(110, 245, 190, 0.42)');
      hg.addColorStop(1, 'rgba(110, 245, 190, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#6cf0ba';
      ctx.strokeStyle = '#143829';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7, -22); ctx.lineTo(7, -22); ctx.lineTo(7, -7);
      ctx.lineTo(22, -7); ctx.lineTo(22, 7); ctx.lineTo(7, 7);
      ctx.lineTo(7, 22); ctx.lineTo(-7, 22); ctx.lineTo(-7, 7);
      ctx.lineTo(-22, 7); ctx.lineTo(-22, -7); ctx.lineTo(-7, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'atk') {
      // Crossed forged ember blades
      ctx.lineCap = 'round';
      for (var dir = -1; dir <= 1; dir += 2) {
        ctx.save();
        ctx.scale(dir, 1);
        ctx.strokeStyle = '#ff9848';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-18, 18);
        ctx.lineTo(20, -20);
        ctx.stroke();
        ctx.strokeStyle = '#fff0c8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-16, 16);
        ctx.lineTo(18, -18);
        ctx.stroke();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-16, 6);
        ctx.lineTo(-6, 16);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Swift winged boot / ember stride chevrons
      ctx.strokeStyle = '#7ad4ff';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var c = -1; c <= 1; c++) {
        var ox = c * 11;
        ctx.beginPath();
        ctx.moveTo(ox - 6, -15);
        ctx.lineTo(ox + 8, 0);
        ctx.lineTo(ox - 6, 15);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawUpgradeChoices(ctx, state, ui) {
    clearButtons();
    var u = ui || {};
    drawDimBackdrop(ctx, 0.84);

    ctx.save();
    // Header
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillStyle = '#ffaa54';
    ctx.fillText('STAGE CLEARED  —  PREPARE FOR THE NEXT BATTLE', ET.W * 0.5, 58);

    ctx.font = 'bold 34px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#fbf0e2';
    ctx.fillText('Choose a Campaign Upgrade', ET.W * 0.5, 96);

    var nextMap = state && ET.MAPS[state.mapIndex + 1] ? ET.MAPS[state.mapIndex + 1] : null;
    if (nextMap) {
      ctx.font = '16px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#d4b8a2';
      ctx.fillText('Next Destination: ' + nextMap.subtitle + ' — ' + nextMap.name, ET.W * 0.5, 130);
    }

    // 3 Upgrade Cards
    var upgrades = ET.UPGRADES || [];
    var cardW = 326;
    var cardH = 354;
    var gap = 36;
    var totalW = upgrades.length * cardW + Math.max(0, upgrades.length - 1) * gap;
    var startX = Math.round((ET.W - totalW) * 0.5);
    var cardY = 166;

    for (var i = 0; i < upgrades.length; i++) {
      var up = upgrades[i];
      var cx = startX + i * (cardW + gap);
      var btnId = 'upgrade:' + up.id;
      var hovered = u.hoveredButtonId === btnId;
      var lift = hovered ? -8 : 0;

      var accent = up.id === 'heal' ? '#62e0a8' : (up.id === 'atk' ? '#ff8c42' : '#7ad4ff');

      // Card shadow
      roundRect(ctx, cx + 4, cardY + 8 + lift, cardW, cardH, 14);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fill();

      // Card panel
      var cg = ctx.createLinearGradient(cx, cardY + lift, cx, cardY + cardH + lift);
      cg.addColorStop(0, hovered ? '#361c15' : '#261410');
      cg.addColorStop(1, '#170b09');
      roundRect(ctx, cx, cardY + lift, cardW, cardH, 14);
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.strokeStyle = hovered ? '#ffe082' : accent;
      ctx.lineWidth = hovered ? 3 : 1.8;
      ctx.stroke();

      // Hotkey badge top-right
      roundRect(ctx, cx + cardW - 44, cardY + 14 + lift, 30, 24, 6);
      ctx.fillStyle = '#140908';
      ctx.fill();
      ctx.strokeStyle = '#6b3e2d';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = '#e6cfb8';
      ctx.fillText(String(i + 1), cx + cardW - 29, cardY + 26 + lift);

      // Emblem
      drawUpgradeEmblem(ctx, up.id, cx + cardW * 0.5, cardY + 76 + lift);

      // Upgrade Name
      ctx.font = 'bold 24px Georgia, "Times New Roman", serif';
      ctx.fillStyle = '#fff2e0';
      ctx.fillText(up.name, cx + cardW * 0.5, cardY + 144 + lift);

      // Highlighted Effect Pill
      roundRect(ctx, cx + 26, cardY + 166 + lift, cardW - 52, 34, 8);
      ctx.fillStyle = 'rgba(16, 8, 7, 0.85)';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(up.short, cx + cardW * 0.5, cardY + 183 + lift);

      // Wrapped Description
      ctx.font = '16px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#f5e6d6';
      var descLines = wrapLines(ctx, up.desc, cardW - 44, 3);
      for (var dl = 0; dl < descLines.length; dl++) {
        ctx.fillText(descLines[dl], cx + cardW * 0.5, cardY + 226 + dl * 22 + lift);
      }

      // Select CTA inside card
      roundRect(ctx, cx + 32, cardY + cardH - 58 + lift, cardW - 64, 40, 8);
      ctx.fillStyle = hovered ? '#d95d24' : '#3a1d15';
      ctx.fill();
      ctx.strokeStyle = hovered ? '#ffe082' : accent;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.font = 'bold 15px Georgia, serif';
      ctx.fillStyle = '#fff5e6';
      ctx.fillText('SELECT UPGRADE', cx + cardW * 0.5, cardY + cardH - 38 + lift);

      registerButton({
        id: btnId,
        action: 'chooseUpgrade',
        upgradeId: up.id,
        x: cx,
        y: cardY + lift,
        w: cardW,
        h: cardH,
        label: up.name,
        tooltip: up.short
      });
    }

    // Current Party Status Strip below cards so player sees who needs healing
    if (state && state.units) {
      var heroes = state.units.filter(function (unit) { return unit.side === 'player'; });
      var stripW = 900;
      var stripX = Math.round((ET.W - stripW) * 0.5);
      var stripY = 556;
      roundRect(ctx, stripX, stripY, stripW, 114, 12);
      ctx.fillStyle = 'rgba(24, 12, 10, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#5c3121';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = '#f0c49b';
      ctx.fillText('VANGUARD ROSTER STATUS (CARRIES INTO NEXT BATTLE)', stripX + 18, stripY + 18);

      var cellW = Math.floor((stripW - 36) / Math.max(1, heroes.length));
      for (var h = 0; h < heroes.length; h++) {
        var hero = heroes[h];
        var hx = stripX + 18 + h * cellW;
        var hy = stripY + 34;

        if (ET.Render && ET.Render.drawUnitSilhouette) {
          ET.Render.drawUnitSilhouette(ctx, hero.cls, 'player', hx + 28, hy + 36, 0.85, {
            facing: 1,
            color: hero.color,
            accent: hero.accent
          });
        }
        ctx.textAlign = 'left';
        ctx.font = 'bold 16px Georgia, serif';
        ctx.fillStyle = hero.alive ? '#fff5e8' : '#ff967a';
        ctx.fillText(hero.name + (hero.alive ? '' : ' (Fallen)'), hx + 58, hy + 14);

        var hFrac = Math.max(0, Math.min(1, hero.hp / Math.max(1, hero.maxHp)));
        ctx.fillStyle = '#120807';
        ctx.fillRect(hx + 58, hy + 28, 128, 12);
        ctx.fillStyle = hFrac > 0.55 ? ET.PALETTE.hpGood : (hFrac > 0.28 ? ET.PALETTE.hpWarn : ET.PALETTE.hpLow);
        ctx.fillRect(hx + 58, hy + 28, Math.round(128 * hFrac), 12);
        ctx.strokeStyle = '#6e4532';
        ctx.lineWidth = 1;
        ctx.strokeRect(hx + 57.5, hy + 27.5, 129, 13);
        ctx.font = 'bold 12.5px system-ui, sans-serif';
        ctx.fillStyle = '#f5e4d4';
        ctx.fillText('HP ' + hero.hp + '/' + hero.maxHp + ' · ATK ' + hero.atk + ' · MOV ' + hero.move, hx + 58, hy + 55);
      }
    }

    ctx.restore();
  }

  // ---- Overlay 3: Victory / Defeat Panel ----

  function drawResultPanel(ctx, state, ui) {
    clearButtons();
    var u = ui || {};
    var isVictory = (u.screen === 'victory') || (state && state.phase === 'victory');
    var isCampaignWin = isVictory && state && state.campaignComplete;

    drawDimBackdrop(ctx, 0.76);

    var pw = 680;
    var ph = 474;
    var px = Math.round((ET.W - pw) * 0.5);
    var py = Math.round((ET.H - ph) * 0.5);

    ctx.save();
    // Outer shadow & radiant aura
    var aura = ctx.createRadialGradient(ET.W * 0.5, py + 90, 20, ET.W * 0.5, py + 90, 360);
    aura.addColorStop(0, isVictory ? 'rgba(255, 190, 72, 0.26)' : 'rgba(220, 46, 32, 0.28)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, ET.W, ET.H);

    // Panel body
    var pg = ctx.createLinearGradient(px, py, px, py + ph);
    pg.addColorStop(0, isVictory ? '#2b1912' : '#291212');
    pg.addColorStop(1, '#140a09');
    roundRect(ctx, px, py, pw, ph, 16);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = isVictory ? '#f5ba52' : '#d94832';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Top Emblem Crest
    if (ET.Render && ET.Render.drawEmberCrest) {
      ET.Render.drawEmberCrest(ctx, ET.W * 0.5, py + 44, 24);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Georgia, "Times New Roman", serif';
    ctx.fillStyle = isVictory ? '#ffe599' : '#ff8c73';
    var title = isCampaignWin ? 'CAMPAIGN VICTORY!' : (isVictory ? 'VICTORY!' : 'DEFEAT');
    ctx.fillText(title, ET.W * 0.5, py + 96);

    ctx.font = '16px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#e8d2be';
    var subtitle = isCampaignWin
      ? 'The Ember Warden falls — Emberfall Valley is reclaimed!'
      : (isVictory
        ? ((state ? state.mapName : 'Stage') + ' secured! Claim an upgrade for the next march.')
        : ('The Vanguard fell at ' + (state ? state.mapName : 'battle') + '. Regroup and strike again.'));
    ctx.fillText(subtitle, ET.W * 0.5, py + 130);

    // 4 Battle Summary Stat Cards
    var stats = (state && state.stats) ? state.stats : { kills: 0, damageDealt: 0, healsDone: 0, turnsTaken: 0 };
    var boxes = [
      { label: 'ROUNDS', val: String(state ? state.round : 1), col: '#ffe082' },
      { label: 'FOES SLAIN', val: String(stats.kills || 0), col: '#ff8a5b' },
      { label: 'DAMAGE DEALT', val: String(stats.damageDealt || 0), col: '#ffad5c' },
      { label: 'HP RESTORED', val: String(stats.healsDone || 0), col: '#76f0b8' }
    ];
    var bw = 142;
    var bgap = 16;
    var bStartX = px + Math.round((pw - (bw * 4 + bgap * 3)) * 0.5);
    var by = py + 164;
    for (var i = 0; i < boxes.length; i++) {
      var bx = bStartX + i * (bw + bgap);
      roundRect(ctx, bx, by, bw, 76, 10);
      ctx.fillStyle = '#180c0a';
      ctx.fill();
      ctx.strokeStyle = '#5c3122';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillStyle = '#e0c3ac';
      ctx.fillText(boxes[i].label, bx + bw * 0.5, by + 21);
      ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = boxes[i].col;
      ctx.fillText(boxes[i].val, bx + bw * 0.5, by + 52);
    }

    // Hero Party Strip
    if (state && state.units) {
      var heroes = state.units.filter(function (unit) { return unit.side === 'player'; });
      var ry = py + 260;
      roundRect(ctx, px + 32, ry, pw - 64, 106, 10);
      ctx.fillStyle = '#180c0a';
      ctx.fill();
      ctx.strokeStyle = '#4f2a1d';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      var hw = Math.floor((pw - 80) / Math.max(1, heroes.length));
      for (var h = 0; h < heroes.length; h++) {
        var hr = heroes[h];
        var hx = px + 40 + h * hw + hw * 0.5;
        ctx.save();
        if (!hr.alive) ctx.globalAlpha = 0.38;
        if (ET.Render && ET.Render.drawUnitSilhouette) {
          ET.Render.drawUnitSilhouette(ctx, hr.cls, 'player', hx, ry + 42, 0.85, {
            facing: 1,
            color: hr.color,
            accent: hr.accent
          });
        }
        ctx.restore();
        ctx.font = 'bold 14px Georgia, serif';
        ctx.fillStyle = hr.alive ? '#fff4e6' : '#c7a598';
        ctx.fillText(hr.name, hx, ry + 75);
        ctx.font = 'bold 12.5px system-ui, sans-serif';
        ctx.fillStyle = hr.alive ? '#8cf7c5' : '#ff826e';
        ctx.fillText(hr.alive ? (hr.hp + '/' + hr.maxHp + ' HP') : 'FALLEN', hx, ry + 93);
      }
    }

    // Action Buttons
    var btnY = py + ph - 76;
    if (isVictory && !isCampaignWin) {
      drawStyledButton(ctx, {
        id: 'openUpgrade',
        action: 'openUpgrade',
        x: px + 66,
        y: btnY,
        w: 274,
        h: 50,
        label: 'CHOOSE UPGRADE  ->'
      }, u, { variant: 'emerald', font: 'bold 17px Georgia, serif' });

      drawStyledButton(ctx, {
        id: 'openCampaign',
        action: 'openCampaign',
        x: px + 362,
        y: btnY,
        w: 252,
        h: 50,
        label: 'CAMPAIGN MAP'
      }, u, { variant: 'secondary', font: 'bold 16px Georgia, serif' });
    } else if (isCampaignWin) {
      drawStyledButton(ctx, {
        id: 'newCampaign',
        action: 'newCampaign',
        x: px + 66,
        y: btnY,
        w: 274,
        h: 50,
        label: 'NEW CAMPAIGN'
      }, u, { variant: 'primary', font: 'bold 17px Georgia, serif' });

      drawStyledButton(ctx, {
        id: 'openCampaign',
        action: 'openCampaign',
        x: px + 362,
        y: btnY,
        w: 252,
        h: 50,
        label: 'CAMPAIGN MAP'
      }, u, { variant: 'secondary', font: 'bold 16px Georgia, serif' });
    } else {
      drawStyledButton(ctx, {
        id: 'retryMap',
        action: 'retryMap',
        x: px + 66,
        y: btnY,
        w: 274,
        h: 50,
        label: 'RETRY BATTLE'
      }, u, { variant: 'primary', font: 'bold 17px Georgia, serif' });

      drawStyledButton(ctx, {
        id: 'openCampaign',
        action: 'openCampaign',
        x: px + 362,
        y: btnY,
        w: 252,
        h: 50,
        label: 'CAMPAIGN MAP'
      }, u, { variant: 'secondary', font: 'bold 16px Georgia, serif' });
    }

    ctx.restore();
  }

  // ---- Overlay 4: Help Overlay (Controls & Tactical Reference) ----

  function drawKeycap(ctx, x, y, text) {
    ctx.save();
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    var tw = Math.max(36, Math.ceil(ctx.measureText(text).width + 18));
    roundRect(ctx, x, y - 12, tw, 24, 5);
    ctx.fillStyle = '#331c15';
    ctx.fill();
    ctx.strokeStyle = '#a8603a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#ffe5ad';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + tw * 0.5, y);
    ctx.restore();
    return tw;
  }

  function drawHelpOverlay(ctx, state, ui) {
    clearButtons();
    var u = ui || {};
    drawDimBackdrop(ctx, 0.80);

    var mw = 960;
    var mh = 568;
    var mx = Math.round((ET.W - mw) * 0.5);
    var my = Math.round((ET.H - mh) * 0.5);

    ctx.save();
    roundRect(ctx, mx, my, mw, mh, 14);
    var bg = ctx.createLinearGradient(mx, my, mx, my + mh);
    bg.addColorStop(0, '#251410');
    bg.addColorStop(1, '#150b09');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#c4602e';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#fbf0e2';
    ctx.fillText('Tactical Field Guide & Controls', mx + 28, my + 38);

    ctx.strokeStyle = '#5c3122';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(mx + 24, my + 64);
    ctx.lineTo(mx + mw - 24, my + 64);
    ctx.stroke();

    // LEFT COLUMN: Controls
    var lx = mx + 30;
    var ly = my + 90;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffaa54';
    ctx.fillText('CONTROLS', lx, ly);

    var controls = [
      { key: 'Left Click', desc: 'Select hero, move (blue), attack (red), or cast skill' },
      { key: 'Right Click', desc: 'Cancel confirmation, skill targeting, or close overlay' },
      { key: 'A', desc: 'Toggle full attack range for selected hero' },
      { key: 'S / 1-4', desc: 'Toggle hero skill targeting (or jump to slot 1-4)' },
      { key: 'W / Space', desc: 'Wait & hold position (Space ends turn when all done)' },
      { key: 'E', desc: 'End Player Phase and pass turn to Ashen Host' },
      { key: 'Z', desc: 'Undo last movement before attacking or waiting' },
      { key: 'Tab', desc: 'Cycle to next ready Vanguard hero' },
      { key: 'M', desc: 'Toggle synthesized SFX mute' },
      { key: 'H / Esc', desc: 'Toggle this Help overlay / cancel menus' }
    ];

    var cy = ly + 30;
    for (var i = 0; i < controls.length; i++) {
      var capW = drawKeycap(ctx, lx, cy, controls[i].key);
      ctx.font = '14.5px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#f5e6d6';
      ctx.textAlign = 'left';
      ctx.fillText(controls[i].desc, lx + Math.max(98, capW + 12), cy);
      cy += 38;
    }

    // Vertical divider
    var divX = mx + 494;
    ctx.strokeStyle = '#4d2a1e';
    ctx.beginPath();
    ctx.moveTo(divX, my + 78);
    ctx.lineTo(divX, my + mh - 86);
    ctx.stroke();

    // RIGHT COLUMN: Tactical Rules + Class Skills
    var rx = divX + 26;
    var ry = my + 90;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffaa54';
    ctx.fillText('TERRAIN & COMBAT MODIFIERS', rx, ry);

    var rules = [
      { head: 'Basalt Ridge (High Ground)', body: '+2 DMG & +10% Hit vs lower tiles, +1 Ranged Reach, +1 DEF.' },
      { head: 'Charred Thicket (Forest)', body: '+2 DEF and +10% Avoid cover; costs 2 Move to enter.' },
      { head: 'Flanking & Pincer Attacks', body: 'Ally adjacent to foe adds +2 DMG, +10% Hit, +10% Crit (+3 DMG opposite Pincer).' },
      { head: 'Rivers & Obsidian Ruins', body: 'Impassable obstacles; cross Cinder River via bridges (projectiles fly over river).' }
    ];
    var rry = ry + 26;
    for (var r = 0; r < rules.length; r++) {
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = '#ffdf9c';
      ctx.fillText(rules[r].head, rx, rry);
      ctx.font = '13.5px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#eddacc';
      var rLines = wrapLines(ctx, rules[r].body, 405, 2);
      for (var rl = 0; rl < rLines.length; rl++) {
        ctx.fillText(rLines[rl], rx, rry + 17 + rl * 16.5);
      }
      rry += 52;
    }

    // Vanguard Class Quick Reference
    var crY = rry + 6;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffaa54';
    ctx.fillText('VANGUARD HERO CLASSES', rx, crY);

    var clsList = ['blade', 'archer', 'mage', 'cleric'];
    var cRowY = crY + 28;
    for (var ci = 0; ci < clsList.length; ci++) {
      var def = ET.CLASSES[clsList[ci]];
      if (!def) continue;
      if (ET.Render && ET.Render.drawUnitSilhouette) {
        ET.Render.drawUnitSilhouette(ctx, def.id, 'player', rx + 18, cRowY + 4, 0.62, {
          facing: 1,
          color: def.color,
          accent: def.accent
        });
      }
      ctx.font = 'bold 14px Georgia, serif';
      ctx.fillStyle = '#fff5e8';
      ctx.fillText(def.defaultName + ' (' + def.name + ')', rx + 42, cRowY - 5);
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillStyle = def.id === 'cleric' ? '#8ef7cb' : '#ffca85';
      ctx.fillText(def.skill.name + ' (CD ' + def.cooldown + ') — ' + def.role, rx + 42, cRowY + 12);
      cRowY += 36;
    }

    // Close Button
    drawStyledButton(ctx, {
      id: 'closeHelp',
      action: 'closeHelp',
      x: mx + mw - 188,
      y: my + mh - 62,
      w: 160,
      h: 42,
      label: 'CLOSE  [ESC]'
    }, u, { variant: 'primary', font: 'bold 15px Georgia, serif' });

    ctx.restore();
  }

  // ---- Main HUD Draw Entry Point ----

  function syncBaseButtons(state, ui) {
    clearButtons();
    if (ET.Render && ET.Render.getBaseButtons) {
      var base = ET.Render.getBaseButtons(state, ui);
      for (var i = 0; i < base.length; i++) {
        registerButton(base[i]);
      }
    }
  }

  function draw(ctx, state, ui) {
    if (!ctx) return;
    var u = ui || {};

    // Determine active modal overlay
    if (u.showHelp || u.screen === 'help') {
      drawHelpOverlay(ctx, state, u);
    } else if (u.showCampaign || u.screen === 'campaign' || u.screen === 'map' || u.screen === 'title') {
      drawCampaignMap(ctx, state, u);
    } else if (u.showUpgrade || u.screen === 'upgrade') {
      drawUpgradeChoices(ctx, state, u);
    } else if (
      u.screen === 'victory' ||
      u.screen === 'defeat' ||
      (state && (state.phase === 'victory' || state.phase === 'defeat'))
    ) {
      drawResultPanel(ctx, state, u);
    } else {
      // Live battle HUD: register base interactive buttons from ET.Render
      syncBaseButtons(state, u);

      // Render active hover tooltip if provided or hovering a turn-order portrait / tooltipped button
      if (u.tooltip && u.mouse) {
        drawTooltip(ctx, u.mouse.x, u.mouse.y, u.tooltip.title, u.tooltip.lines, u.tooltip.opts);
      } else if (u.mouse && u.hoveredButtonId) {
        var hb = getButton(u.hoveredButtonId);
        if (hb && hb.action === 'selectUnit' && hb.unitId && state && ET.Engine) {
          var hUnit = ET.Engine.getUnit(state, hb.unitId);
          if (hUnit) drawUnitTooltip(ctx, state, hUnit, u.mouse.x, u.mouse.y);
        } else if (hb && hb.tooltip) {
          drawTooltip(ctx, u.mouse.x, u.mouse.y, hb.label || '', [hb.tooltip], { maxWidth: 230 });
        }
      }
    }
  }

  ET.Hud = {
    buttons: buttons,
    clearButtons: clearButtons,
    registerButton: registerButton,
    getButton: getButton,
    hitTest: hitTest,
    syncBaseButtons: syncBaseButtons,
    draw: draw,
    drawCampaignMap: drawCampaignMap,
    drawUpgradeChoices: drawUpgradeChoices,
    drawResultPanel: drawResultPanel,
    drawHelpOverlay: drawHelpOverlay,
    drawTooltip: drawTooltip,
    drawUnitTooltip: drawUnitTooltip,
    drawTerrainTooltip: drawTerrainTooltip
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
