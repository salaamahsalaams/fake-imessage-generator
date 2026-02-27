var Renderer = (function () {
  // All measurements at 3x scale for 1080x1920 canvas
  var C = {
    W: 1080,
    H: 1920,

    // Status bar
    STATUS_H: 150,
    STATUS_FONT: 45,
    STATUS_FONT_WEIGHT: '600',

    // Header (avatar + name)
    HEADER_H: 270,
    HEADER_NAME_FONT: 51,
    HEADER_SUB_FONT: 36,
    AVATAR_R: 54,

    // Messages
    MSG_AREA_TOP: 420,   // STATUS_H + HEADER_H
    MSG_PAD_H: 48,       // horizontal padding from edges
    MSG_BUBBLE_R: 54,
    MSG_FONT: 48,
    MSG_LINE_H: 63,
    MSG_PAD_X: 36,       // bubble internal padding horizontal
    MSG_PAD_Y: 21,       // bubble internal padding vertical
    MSG_MAX_W: 0.72,     // max bubble width ratio
    MSG_SPACING: 9,      // same sender consecutive
    MSG_GROUP_SPACING: 30, // different sender
    TAIL_SIZE: 30,

    // Typing indicator
    DOT_R: 12,
    DOT_GAP: 12,
    TYPING_PAD: 24,

    // Input bar
    INPUT_H: 180,
    INPUT_TOP: 1740,     // H - INPUT_H

    // Colors (light)
    LIGHT: {
      bg: '#FFFFFF',
      headerBg: 'rgba(249,249,249,0.94)',
      text: '#000000',
      secondaryText: '#8E8E93',
      separator: 'rgba(60,60,67,0.29)',
      receivedBubble: '#E9E9EB',
      receivedText: '#000000',
      inputBg: '#F2F2F7',
      inputBorder: '#C7C7CC',
    },
    DARK: {
      bg: '#000000',
      headerBg: 'rgba(30,30,30,0.94)',
      text: '#FFFFFF',
      secondaryText: '#8E8E93',
      separator: 'rgba(84,84,88,0.65)',
      receivedBubble: '#3A3A3C',
      receivedText: '#FFFFFF',
      inputBg: '#1C1C1E',
      inputBorder: '#3A3A3C',
    },
    BLUE: '#007AFF',
    GREEN: '#34C759',
  };

  var FONT = "'Inter', -apple-system, 'Helvetica Neue', sans-serif";

  // ── Utility: round rect path ──
  function rrect(ctx, x, y, w, h, r) {
    if (typeof r === 'number') r = [r, r, r, r];
    ctx.moveTo(x + r[0], y);
    ctx.lineTo(x + w - r[1], y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r[1]);
    ctx.lineTo(x + w, y + h - r[2]);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r[2], y + h);
    ctx.lineTo(x + r[3], y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r[3]);
    ctx.lineTo(x, y + r[0]);
    ctx.quadraticCurveTo(x, y, x + r[0], y);
    ctx.closePath();
  }

  // ── Text wrapping ──
  function wrapText(ctx, text, maxW) {
    var paragraphs = text.split('\n');
    var lines = [];
    paragraphs.forEach(function (para) {
      if (para.trim() === '') { lines.push(''); return; }
      var words = para.split(' ');
      var line = '';
      words.forEach(function (word) {
        // Handle very long words
        if (ctx.measureText(word).width > maxW) {
          if (line) { lines.push(line); line = ''; }
          var chars = '';
          for (var ci = 0; ci < word.length; ci++) {
            var test = chars + word[ci];
            if (ctx.measureText(test).width > maxW && chars) {
              lines.push(chars);
              chars = word[ci];
            } else {
              chars = test;
            }
          }
          line = chars;
          return;
        }
        var test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > maxW && line) {
          lines.push(line);
          line = word;
        } else {
          line = test;
        }
      });
      if (line) lines.push(line);
    });

    var maxLineW = 0;
    lines.forEach(function (l) {
      var w = ctx.measureText(l).width;
      if (w > maxLineW) maxLineW = w;
    });

    return {
      lines: lines,
      contentW: maxLineW,
      contentH: lines.length * C.MSG_LINE_H
    };
  }

  // ── GIF Frame Selection ──
  function getGifFrameIndex(gif, clock) {
    var t = clock % gif.totalDuration;
    var accum = 0;
    for (var i = 0; i < gif.delays.length; i++) {
      accum += gif.delays[i];
      if (t < accum) return i;
    }
    return gif.frames.length - 1;
  }

  // ── Draw Status Bar ──
  function drawStatusBar(ctx, time, isDark) {
    var theme = isDark ? C.DARK : C.LIGHT;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, C.W, C.STATUS_H);

    ctx.fillStyle = theme.text;
    ctx.font = C.STATUS_FONT_WEIGHT + ' ' + C.STATUS_FONT + 'px ' + FONT;
    ctx.textBaseline = 'middle';

    // Time - left side (modern iPhone with Dynamic Island)
    ctx.textAlign = 'left';
    ctx.fillText(time, 90, C.STATUS_H / 2 + 6);

    // Right side icons - spread out with proper spacing
    var batteryX = C.W - 48 - 78;
    var wifiX = batteryX - 105;
    var signalX = wifiX - 100;

    drawBattery(ctx, batteryX, C.STATUS_H / 2 - 15, 75, 30, 85, theme.text);
    drawWifi(ctx, wifiX, C.STATUS_H / 2 + 3, theme.text);
    drawSignal(ctx, signalX, C.STATUS_H / 2, 4, theme.text);
  }

  function drawBattery(ctx, x, y, w, h, pct, color) {
    var nub = 6;
    var bw = w - nub;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    rrect(ctx, x, y, bw, h, 6);
    ctx.stroke();

    // Nub
    ctx.fillStyle = color;
    ctx.beginPath();
    rrect(ctx, x + bw + 1.5, y + h * 0.25, nub - 1.5, h * 0.5, 2);
    ctx.fill();

    // Fill
    var fillW = (bw - 9) * (pct / 100);
    ctx.fillStyle = pct <= 20 ? '#FF3B30' : color;
    ctx.beginPath();
    rrect(ctx, x + 4.5, y + 4.5, fillW, h - 9, 3);
    ctx.fill();
  }

  function drawWifi(ctx, cx, cy, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    var radii = [12, 22, 32];
    radii.forEach(function (r) {
      ctx.beginPath();
      ctx.arc(cx, cy + 9, r, -Math.PI * 0.72, -Math.PI * 0.28);
      ctx.stroke();
    });
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy + 14, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSignal(ctx, x, cy, bars, color) {
    var barW = 9;
    var gap = 6;
    var maxH = 33;
    for (var i = 0; i < 4; i++) {
      var barH = maxH * (0.3 + 0.233 * i);
      var bx = x + i * (barW + gap);
      var by = cy + maxH / 2 - barH + 6;
      ctx.fillStyle = color;
      ctx.globalAlpha = i < bars ? 1 : 0.3;
      ctx.beginPath();
      rrect(ctx, bx, by, barW, barH, 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ── Draw Header ──
  function drawHeader(ctx, name, isDark) {
    var theme = isDark ? C.DARK : C.LIGHT;
    var y = C.STATUS_H;

    // Background
    ctx.fillStyle = theme.headerBg;
    ctx.fillRect(0, y, C.W, C.HEADER_H);

    // Separator
    ctx.strokeStyle = theme.separator;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y + C.HEADER_H);
    ctx.lineTo(C.W, y + C.HEADER_H);
    ctx.stroke();

    // Back chevron
    var chevX = 48;
    var chevY = y + 54;
    ctx.strokeStyle = C.BLUE;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(chevX + 27, chevY - 24);
    ctx.lineTo(chevX, chevY);
    ctx.lineTo(chevX + 27, chevY + 24);
    ctx.stroke();

    // Avatar
    var acx = C.W / 2;
    var acy = y + 90;
    ctx.fillStyle = '#8E8E93';
    ctx.beginPath();
    ctx.arc(acx, acy, C.AVATAR_R, 0, Math.PI * 2);
    ctx.fill();

    // Initials
    var initials = name.split(' ').map(function (w) { return w[0] || ''; }).join('').toUpperCase().slice(0, 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 ' + (C.AVATAR_R * 0.85) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, acx, acy + 2);

    // Name
    ctx.fillStyle = theme.text;
    ctx.font = '600 ' + C.HEADER_NAME_FONT + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(name, acx, acy + C.AVATAR_R + 15);

    // Video call icon (right side of header)
    var iconX = C.W - 78;
    var iconY = y + 54;
    ctx.strokeStyle = C.BLUE;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Camera body (rounded rect)
    ctx.beginPath();
    rrect(ctx, iconX - 42, iconY - 15, 36, 27, 6);
    ctx.stroke();
    // Camera lens triangle
    ctx.beginPath();
    ctx.moveTo(iconX - 3, iconY - 9);
    ctx.lineTo(iconX + 12, iconY - 15);
    ctx.lineTo(iconX + 12, iconY + 12);
    ctx.lineTo(iconX - 3, iconY + 6);
    ctx.closePath();
    ctx.stroke();
  }

  // ── Draw bubble with tail ──
  function drawBubbleShape(ctx, bx, by, bw, bh, isSent, showTail, bgColor) {
    var r = Math.min(C.MSG_BUBBLE_R, bh / 2);

    ctx.fillStyle = bgColor;
    ctx.beginPath();

    if (!showTail) {
      rrect(ctx, bx, by, bw, bh, r);
      ctx.fill();
      return;
    }

    // Draw main bubble with one flattened corner
    if (isSent) {
      // Flatten bottom-right
      ctx.beginPath();
      rrect(ctx, bx, by, bw, bh, [r, r, 12, r]);
      ctx.fill();

      // Tail on bottom-right
      ctx.beginPath();
      ctx.moveTo(bx + bw - 6, by + bh - 24);
      ctx.quadraticCurveTo(bx + bw + 3, by + bh + 3, bx + bw + C.TAIL_SIZE - 6, by + bh + 6);
      ctx.quadraticCurveTo(bx + bw - 3, by + bh + 3, bx + bw - 12, by + bh);
      ctx.closePath();
      ctx.fill();
    } else {
      // Flatten bottom-left
      ctx.beginPath();
      rrect(ctx, bx, by, bw, bh, [r, r, r, 12]);
      ctx.fill();

      // Tail on bottom-left
      ctx.beginPath();
      ctx.moveTo(bx + 6, by + bh - 24);
      ctx.quadraticCurveTo(bx - 3, by + bh + 3, bx - C.TAIL_SIZE + 6, by + bh + 6);
      ctx.quadraticCurveTo(bx + 3, by + bh + 3, bx + 12, by + bh);
      ctx.closePath();
      ctx.fill();
    }
  }

  // ── Calculate Layout ──
  function calculateLayout(ctx, messages) {
    ctx.font = C.MSG_FONT + 'px ' + FONT;
    var maxBubbleW = C.W * C.MSG_MAX_W;
    var maxTextW = maxBubbleW - C.MSG_PAD_X * 2;
    var positions = [];
    var y = C.MSG_AREA_TOP + 30;

    for (var i = 0; i < messages.length; i++) {
      var msg = messages[i];
      var prev = i > 0 ? messages[i - 1] : null;
      var next = i < messages.length - 1 ? messages[i + 1] : null;
      var isGroupChange = !prev || prev.type !== msg.type;
      var isLastInGroup = !next || next.type !== msg.type;

      if (isGroupChange && i > 0) y += C.MSG_GROUP_SPACING;
      else if (i > 0) y += C.MSG_SPACING;

      var pos;
      if (msg.image) {
        // Image message — GIFs get more space and can scale up
        var imgW = msg.image.width;
        var imgH = msg.image.height;
        var isGif = !!msg.gif;
        var maxImgW = isGif ? C.W * 0.85 : maxBubbleW;
        var maxImgH = isGif ? 900 : 600;
        var scale = isGif
          ? Math.min(maxImgW / imgW, maxImgH / imgH)
          : Math.min(maxImgW / imgW, maxImgH / imgH, 1);
        var dw = Math.round(imgW * scale);
        var dh = Math.round(imgH * scale);
        var bx = msg.type === 'sent' ? C.W - C.MSG_PAD_H - dw : C.MSG_PAD_H;
        pos = {
          msg: msg, x: bx, y: y, bubbleW: dw, bubbleH: dh,
          isImage: true, imgW: dw, imgH: dh,
          tailVisible: isLastInGroup, isSent: msg.type === 'sent'
        };
        y += dh;
      } else {
        // Text message
        var wrap = wrapText(ctx, msg.text, maxTextW);
        var bubbleW = Math.max(wrap.contentW + C.MSG_PAD_X * 2, 72);
        bubbleW = Math.min(bubbleW, maxBubbleW);
        var bubbleH = wrap.contentH + C.MSG_PAD_Y * 2;
        var bx = msg.type === 'sent' ? C.W - C.MSG_PAD_H - bubbleW : C.MSG_PAD_H;
        pos = {
          msg: msg, x: bx, y: y, bubbleW: bubbleW, bubbleH: bubbleH,
          isImage: false, lines: wrap.lines,
          tailVisible: isLastInGroup, isSent: msg.type === 'sent'
        };
        y += bubbleH;
      }
      positions.push(pos);
    }

    return { positions: positions, totalH: y };
  }

  // ── Draw Messages ──
  function drawMessages(ctx, positions, scrollY, animMsg, sentColor, isDark, clock) {
    var theme = isDark ? C.DARK : C.LIGHT;

    for (var i = 0; i < positions.length; i++) {
      var p = positions[i];
      var drawY = p.y - scrollY;

      // Skip if outside visible area
      if (drawY + p.bubbleH < C.MSG_AREA_TOP - 30 || drawY > C.INPUT_TOP + 30) continue;

      // Apply animation transform if this is the animating message
      var alpha = 1;
      var extraY = 0;
      var scaleF = 1;
      if (animMsg && animMsg.index === i) {
        alpha = animMsg.opacity;
        extraY = animMsg.translateY;
        scaleF = animMsg.scale;
      }

      ctx.save();
      ctx.globalAlpha = alpha;

      var finalY = drawY + extraY;

      if (p.isImage) {
        // Draw image with rounded corners
        var r = Math.min(C.MSG_BUBBLE_R, p.bubbleH / 2);
        ctx.save();
        ctx.beginPath();
        rrect(ctx, p.x, finalY, p.imgW, p.imgH, r);
        ctx.clip();

        var drawSrc = p.msg.image;
        if (p.msg.gif && clock !== undefined) {
          var fi = getGifFrameIndex(p.msg.gif, clock);
          drawSrc = p.msg.gif.frames[fi];
        }
        ctx.drawImage(drawSrc, p.x, finalY, p.imgW, p.imgH);
        ctx.restore();
      } else {
        // Draw text bubble
        var bgColor = p.isSent ? sentColor : theme.receivedBubble;
        drawBubbleShape(ctx, p.x, finalY, p.bubbleW, p.bubbleH, p.isSent, p.tailVisible, bgColor);

        // Text
        ctx.fillStyle = p.isSent ? '#FFFFFF' : theme.receivedText;
        ctx.font = C.MSG_FONT + 'px ' + FONT;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        for (var li = 0; li < p.lines.length; li++) {
          ctx.fillText(p.lines[li], p.x + C.MSG_PAD_X, finalY + C.MSG_PAD_Y + li * C.MSG_LINE_H);
        }
      }
      ctx.restore();
    }
  }

  // ── Draw Typing Indicator ──
  function drawTypingIndicator(ctx, y, scrollY, dotPhase, isDark) {
    var theme = isDark ? C.DARK : C.LIGHT;
    var x = C.MSG_PAD_H;
    var drawY = y - scrollY;

    var dotCount = 3;
    var totalW = dotCount * C.DOT_R * 2 + (dotCount - 1) * C.DOT_GAP + C.TYPING_PAD * 2;
    var totalH = C.DOT_R * 2 + C.TYPING_PAD * 2;

    // Bubble
    ctx.fillStyle = theme.receivedBubble;
    ctx.beginPath();
    rrect(ctx, x, drawY, totalW, totalH, totalH / 2);
    ctx.fill();

    // Dots
    for (var i = 0; i < dotCount; i++) {
      var offset = i / dotCount;
      var phase = ((dotPhase - offset + 1) % 1);
      var bounce = Math.sin(phase * Math.PI);

      var dx = x + C.TYPING_PAD + C.DOT_R + i * (C.DOT_R * 2 + C.DOT_GAP);
      var dy = drawY + totalH / 2 - bounce * (C.DOT_R * 0.8);

      ctx.globalAlpha = 0.35 + 0.65 * bounce;
      ctx.fillStyle = theme.secondaryText;
      ctx.beginPath();
      ctx.arc(dx, dy, C.DOT_R, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    return { w: totalW, h: totalH };
  }

  // ── Draw Input Bar ──
  function drawInputBar(ctx, isDark) {
    var theme = isDark ? C.DARK : C.LIGHT;
    var y = C.INPUT_TOP;

    ctx.fillStyle = theme.headerBg;
    ctx.fillRect(0, y, C.W, C.INPUT_H);

    // Separator
    ctx.strokeStyle = theme.separator;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(C.W, y);
    ctx.stroke();

    // + button
    var btnR = 36;
    var btnCX = 66;
    var btnCY = y + 66;
    ctx.strokeStyle = theme.secondaryText;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(btnCX, btnCY, btnR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(btnCX, btnCY - 18);
    ctx.lineTo(btnCX, btnCY + 18);
    ctx.moveTo(btnCX - 18, btnCY);
    ctx.lineTo(btnCX + 18, btnCY);
    ctx.stroke();

    // Text field
    var fieldX = btnCX + btnR + 18;
    var fieldW = C.W - fieldX - 48;
    var fieldH = 99;
    var fieldY = y + 18;
    ctx.strokeStyle = theme.inputBorder;
    ctx.lineWidth = 3;
    ctx.beginPath();
    rrect(ctx, fieldX, fieldY, fieldW, fieldH, fieldH / 2);
    ctx.stroke();

    // Placeholder text "iMessage"
    ctx.fillStyle = theme.secondaryText;
    ctx.globalAlpha = 0.5;
    ctx.font = '400 ' + 42 + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('iMessage', fieldX + fieldW / 2, fieldY + fieldH / 2);
    ctx.globalAlpha = 1;

    // Home indicator
    ctx.fillStyle = theme.text;
    ctx.globalAlpha = isDark ? 0.6 : 0.25;
    var indW = 405;
    ctx.beginPath();
    rrect(ctx, (C.W - indW) / 2, C.H - 27, indW, 15, 7.5);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ── Main render ──
  function render(state) {
    var ctx = state.ctx;
    var isDark = state.isDark;
    var theme = isDark ? C.DARK : C.LIGHT;
    var sentColor = state.sentColor || C.BLUE;

    // Background
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, C.W, C.H);

    // Input bar first (behind clip)
    drawInputBar(ctx, isDark);

    // Status bar
    drawStatusBar(ctx, state.time, isDark);

    // Header
    drawHeader(ctx, state.contactName, isDark);

    // Clip region for messages
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, C.MSG_AREA_TOP, C.W, C.INPUT_TOP - C.MSG_AREA_TOP);
    ctx.clip();

    // Messages
    if (state.positions && state.positions.length > 0) {
      drawMessages(ctx, state.positions, state.scrollY, state.animatingMessage, sentColor, isDark, state.clock);
    }

    // Typing indicator
    if (state.typingVisible && state.typingY !== undefined) {
      drawTypingIndicator(ctx, state.typingY, state.scrollY, state.dotPhase, isDark);
    }

    ctx.restore();
  }

  return {
    C: C,
    render: render,
    calculateLayout: calculateLayout,
    wrapText: wrapText,
    FONT: FONT
  };
})();
