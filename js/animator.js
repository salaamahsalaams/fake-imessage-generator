var Animator = (function () {
  var C = Renderer.C;

  var TIMING = {
    INITIAL_HOLD: 1000,
    TYPING_DURATION: 1800,
    ENTRY_DURATION: 400,
    HOLD_DURATION: 1000,
    FINAL_HOLD: 1500,
  };

  function springEase(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var s = 1.7;
    var t1 = t - 1;
    return t1 * t1 * ((s + 1) * t1 + s) + 1;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function buildTimeline(messages, speed) {
    var events = [];
    var time = 0;
    var scale = 1 / speed;

    events.push({
      type: 'hold',
      start: time,
      end: time += TIMING.INITIAL_HOLD * scale,
      visibleCount: 0
    });

    for (var i = 0; i < messages.length; i++) {
      var msg = messages[i];

      if (msg.type === 'received') {
        events.push({
          type: 'typing',
          start: time,
          end: time += TIMING.TYPING_DURATION * scale,
          visibleCount: i,
          msgIndex: i
        });
      }

      events.push({
        type: 'enter',
        start: time,
        end: time += TIMING.ENTRY_DURATION * scale,
        visibleCount: i + 1,
        msgIndex: i,
        soundType: msg.type
      });

      events.push({
        type: 'hold',
        start: time,
        end: time += TIMING.HOLD_DURATION * scale,
        visibleCount: i + 1
      });
    }

    events.push({
      type: 'final',
      start: time,
      end: time += TIMING.FINAL_HOLD * scale,
      visibleCount: messages.length
    });

    return { events: events, totalDuration: time };
  }

  function start(config) {
    var messages = config.messages;
    var ctx = config.ctx;
    var contactName = config.contactName;
    var time = config.time;
    var speed = config.speed || 1;
    var isDark = config.isDark || false;
    var sentColor = config.sentColor || C.BLUE;
    var recording = config.recording || false;
    var onSound = config.onSound;
    var onTypingStart = config.onTypingStart;
    var onTypingEnd = config.onTypingEnd;
    var onComplete = config.onComplete;

    var timeline = buildTimeline(messages, speed);
    var rafHandle = null;
    var soundTriggered = {};
    var stopped = false;
    var typingActive = false;

    var areaH = C.INPUT_TOP - C.MSG_AREA_TOP;
    var currentScroll = 0;
    // At 30fps each frame covers ~2x the time of a 60fps frame,
    // so use a stronger lerp factor to match visual scroll speed.
    var scrollLerp = recording ? 0.28 : 0.15;

    function getTargetScroll(visibleCount, extraH) {
      if (visibleCount <= 0 && !extraH) return 0;
      var visibleMsgs = messages.slice(0, visibleCount);
      var layout = Renderer.calculateLayout(ctx, visibleMsgs);
      var contentH = layout.totalH + (extraH || 0) - C.MSG_AREA_TOP;
      return Math.max(0, contentH - areaH + 45);
    }

    function handleTypingTransition(typingEvent) {
      var shouldBeTyping = !!typingEvent;
      if (shouldBeTyping && !typingActive) {
        typingActive = true;
        if (onTypingStart) onTypingStart();
      } else if (!shouldBeTyping && typingActive) {
        typingActive = false;
        if (onTypingEnd) onTypingEnd();
      }
    }

    // Core per-frame logic. Returns true when animation is complete.
    function processFrame(elapsed) {
      if (stopped) return true;

      try {
        var currentEvent = null;
        for (var i = 0; i < timeline.events.length; i++) {
          var ev = timeline.events[i];
          if (elapsed >= ev.start && elapsed < ev.end) {
            currentEvent = ev;
            break;
          }
        }

        if (!currentEvent && elapsed >= timeline.totalDuration) {
          handleTypingTransition(null);
          try {
            renderFrame(ctx, messages, messages.length, getTargetScroll(messages.length, 0),
              null, false, 0, contactName, time, isDark, sentColor, undefined, elapsed);
          } catch (e) { console.error('Final render:', e); }
          if (onComplete) onComplete();
          return true;
        }

        if (!currentEvent) return false;

        handleTypingTransition(currentEvent.type === 'typing' ? currentEvent : null);

        var progress = (elapsed - currentEvent.start) / (currentEvent.end - currentEvent.start);
        progress = Math.min(1, Math.max(0, progress));

        var visibleCount = currentEvent.visibleCount;
        var targetScroll = getTargetScroll(visibleCount, 0);
        var animMsg = null;
        var typingVisible = false;
        var dotPhase = 0;
        var typingY = 0;

        if (currentEvent.type === 'typing') {
          typingVisible = true;
          dotPhase = (elapsed % 1200) / 1200;

          var prevMsgs = messages.slice(0, visibleCount);
          var prevLayout = Renderer.calculateLayout(ctx, prevMsgs);
          typingY = prevLayout.totalH + C.MSG_GROUP_SPACING;
          targetScroll = getTargetScroll(visibleCount, C.MSG_GROUP_SPACING + 72);
        }

        if (currentEvent.type === 'enter') {
          var eased = springEase(progress);
          animMsg = {
            index: currentEvent.msgIndex,
            opacity: easeOutCubic(Math.min(1, progress * 3)),
            translateY: 80 * (1 - eased),
            scale: 0.9 + 0.1 * eased
          };

          if (!soundTriggered[currentEvent.msgIndex] && onSound) {
            soundTriggered[currentEvent.msgIndex] = true;
            onSound(currentEvent.soundType);
          }
        }

        var scrollDiff = targetScroll - currentScroll;
        if (Math.abs(scrollDiff) > 0.5) {
          currentScroll += scrollDiff * scrollLerp;
        } else {
          currentScroll = targetScroll;
        }

        renderFrame(ctx, messages, visibleCount, currentScroll, animMsg,
          typingVisible, dotPhase, contactName, time, isDark, sentColor, typingY, elapsed);

      } catch (e) {
        console.error('Animation tick error:', e);
      }

      return false;
    }

    function stopAll() {
      stopped = true;
      if (rafHandle) cancelAnimationFrame(rafHandle);
      handleTypingTransition(null);
    }

    if (recording) {
      // ── Recording mode ──
      // Don't start any loop. Return a tick() the caller drives.
      return {
        tick: processFrame,
        stop: stopAll,
        duration: timeline.totalDuration,
        timeline: timeline.events
      };
    }

    // ── Preview mode ──
    var startTime = null;
    function tick(timestamp) {
      if (stopped) return;
      if (!startTime) startTime = timestamp;
      if (!processFrame(timestamp - startTime)) {
        rafHandle = requestAnimationFrame(tick);
      }
    }
    rafHandle = requestAnimationFrame(tick);

    return {
      stop: stopAll,
      duration: timeline.totalDuration
    };
  }

  function renderFrame(ctx, allMessages, visibleCount, scrollY, animMsg,
    typingVisible, dotPhase, contactName, time, isDark, sentColor, typingY, clock) {
    var visibleMsgs = allMessages.slice(0, visibleCount);
    var layout = Renderer.calculateLayout(ctx, visibleMsgs);

    Renderer.render({
      ctx: ctx,
      contactName: contactName,
      time: time,
      isDark: isDark,
      sentColor: sentColor,
      positions: layout.positions,
      scrollY: scrollY,
      typingVisible: typingVisible,
      dotPhase: dotPhase,
      typingY: typingY || layout.totalH + C.MSG_GROUP_SPACING,
      animatingMessage: animMsg,
      clock: clock
    });
  }

  function renderStatic(config) {
    var ctx = config.ctx;
    var messages = config.messages;
    var layout = Renderer.calculateLayout(ctx, messages);
    var areaH = C.INPUT_TOP - C.MSG_AREA_TOP;
    var contentH = layout.totalH - C.MSG_AREA_TOP;
    var scrollY = Math.max(0, contentH - areaH + 45);

    Renderer.render({
      ctx: ctx,
      contactName: config.contactName,
      time: config.time,
      isDark: config.isDark || false,
      sentColor: config.sentColor || C.BLUE,
      positions: layout.positions,
      scrollY: scrollY,
      typingVisible: false,
      dotPhase: 0,
      animatingMessage: null,
      clock: config.clock || 0
    });
  }

  return {
    start: start,
    renderStatic: renderStatic
  };
})();
