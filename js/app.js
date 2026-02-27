var App = (function () {
  var state = {
    contactName: 'John Appleseed',
    time: '9:41',
    messages: [],
    nextId: 0,
    speed: 1.0,
    isDark: false,
    sentColor: Renderer.C.BLUE,
    isPlaying: false,
    isRecording: false,
    currentAnim: null
  };

  var canvas, ctx;
  var dragSrcIndex = null;
  var gifLoopHandle = null;

  function init() {
    canvas = document.getElementById('phone-canvas');
    ctx = canvas.getContext('2d');

    scaleCanvas();
    window.addEventListener('resize', scaleCanvas);

    bindEvents();
    renderStaticPreview();
  }

  function scaleCanvas() {
    var panel = document.getElementById('preview-panel');
    var availH = panel.clientHeight - 40;
    var availW = panel.clientWidth - 40;
    var scaleH = availH / 1920;
    var scaleW = availW / 1080;
    var s = Math.min(scaleH, scaleW, 1);

    canvas.style.transform = 'scale(' + s + ')';
    canvas.style.transformOrigin = 'top left';

    var container = document.getElementById('canvas-container');
    container.style.width = (1080 * s) + 'px';
    container.style.height = (1920 * s) + 'px';
  }

  function bindEvents() {
    document.getElementById('contact-name').addEventListener('input', function (e) {
      state.contactName = e.target.value || 'Contact';
      renderStaticPreview();
    });

    document.getElementById('status-time').addEventListener('input', function (e) {
      state.time = e.target.value || '9:41';
      renderStaticPreview();
    });

    document.querySelectorAll('[data-theme]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('[data-theme]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        state.isDark = btn.dataset.theme === 'dark';
        renderStaticPreview();
      });
    });

    document.querySelectorAll('[data-color]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('[data-color]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        state.sentColor = btn.dataset.color === 'green' ? Renderer.C.GREEN : Renderer.C.BLUE;
        renderStaticPreview();
      });
    });

    document.querySelectorAll('[data-sender]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('[data-sender]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
      });
    });

    document.getElementById('add-msg-btn').addEventListener('click', addTextMessage);
    document.getElementById('add-img-input').addEventListener('change', addImageMessage);

    document.getElementById('speed-slider').addEventListener('input', function (e) {
      state.speed = parseFloat(e.target.value);
      document.getElementById('speed-value').textContent = state.speed.toFixed(1) + 'x';
    });

    document.getElementById('play-btn').addEventListener('click', function () {
      if (state.isPlaying || state.messages.length === 0) return;
      playAnimation(false);
    });

    document.getElementById('download-btn').addEventListener('click', function () {
      if (state.isPlaying || state.messages.length === 0) return;
      playAnimation(true);
    });

    document.getElementById('msg-text').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        addTextMessage();
      }
    });
  }

  function getSelectedSender() {
    var active = document.querySelector('[data-sender].active');
    return active ? active.dataset.sender : 'sent';
  }

  function addTextMessage() {
    var textarea = document.getElementById('msg-text');
    var text = textarea.value.trim();
    if (!text) return;

    state.messages.push({
      id: state.nextId++,
      text: text,
      type: getSelectedSender(),
      image: null
    });

    textarea.value = '';
    textarea.focus();
    renderMessageList();
    renderStaticPreview();
  }

  function addImageMessage(e) {
    var file = e.target.files[0];
    if (!file) return;

    var isGif = file.type === 'image/gif';
    var img = new Image();
    img.onload = function () {
      var msg = {
        id: state.nextId++,
        text: '',
        type: getSelectedSender(),
        image: img,
        gif: null
      };
      state.messages.push(msg);
      renderMessageList();
      renderStaticPreview();

      if (isGif && typeof ImageDecoder === 'function') {
        decodeGif(file, msg);
      }
    };
    img.src = URL.createObjectURL(file);
    e.target.value = '';
  }

  function decodeGif(file, msg) {
    var decoder;
    try {
      decoder = new ImageDecoder({ data: file.stream(), type: 'image/gif' });
    } catch (e) {
      console.warn('ImageDecoder creation failed:', e);
      return;
    }

    decoder.completed.then(function () {
      var track = decoder.tracks.selectedTrack;
      var frameCount = track.frameCount;

      if (frameCount <= 1) {
        decoder.close();
        return;
      }

      var frames = [];
      var delays = [];

      function decodeFrame(i) {
        return decoder.decode({ frameIndex: i }).then(function (result) {
          var videoFrame = result.image;
          var duration = videoFrame.duration ? videoFrame.duration / 1000 : 100;
          if (duration < 20) duration = 100;

          return createImageBitmap(videoFrame).then(function (bitmap) {
            videoFrame.close();
            frames[i] = bitmap;
            delays[i] = duration;
          });
        });
      }

      var chain = Promise.resolve();
      for (var i = 0; i < frameCount; i++) {
        (function (idx) {
          chain = chain.then(function () { return decodeFrame(idx); });
        })(i);
      }

      chain.then(function () {
        decoder.close();

        var totalDuration = 0;
        for (var j = 0; j < delays.length; j++) totalDuration += delays[j];

        msg.gif = {
          frames: frames,
          delays: delays,
          totalDuration: totalDuration
        };

        renderMessageList();
        ensureGifLoop();
      }).catch(function (err) {
        console.warn('GIF decode failed, falling back to static:', err);
        try { decoder.close(); } catch (e) {}
      });
    }).catch(function (err) {
      console.warn('ImageDecoder.completed failed:', err);
    });
  }

  function renderMessageList() {
    var list = document.getElementById('message-list');
    document.getElementById('msg-count').textContent = state.messages.length;

    if (state.messages.length === 0) {
      list.innerHTML = '<p class="empty-state">No messages yet. Add one above.</p>';
      return;
    }

    list.innerHTML = '';
    state.messages.forEach(function (msg, i) {
      var item = document.createElement('div');
      item.className = 'message-item';
      item.draggable = true;
      item.dataset.index = i;

      var preview = msg.image ? (msg.gif ? '[GIF]' : '[Image]') : msg.text;
      if (preview.length > 50) preview = preview.slice(0, 50) + '...';

      var badgeText = msg.type === 'sent' ? '\u2192' : '\u2190';

      item.innerHTML =
        '<span class="drag-handle">\u2807</span>' +
        '<span class="msg-type-badge ' + msg.type + '">' + badgeText + '</span>' +
        '<span class="msg-preview">' + escapeHtml(preview) + '</span>' +
        '<button class="delete-btn" data-id="' + msg.id + '">\u2715</button>';

      item.addEventListener('dragstart', function (e) {
        dragSrcIndex = parseInt(item.dataset.index);
        item.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });

      item.addEventListener('dragover', function (e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        item.classList.add('drag-over');
      });

      item.addEventListener('dragleave', function () {
        item.classList.remove('drag-over');
      });

      item.addEventListener('drop', function (e) {
        e.preventDefault();
        item.classList.remove('drag-over');
        var dropIndex = parseInt(item.dataset.index);
        if (dragSrcIndex !== null && dragSrcIndex !== dropIndex) {
          var moved = state.messages.splice(dragSrcIndex, 1)[0];
          state.messages.splice(dropIndex, 0, moved);
          renderMessageList();
          renderStaticPreview();
        }
      });

      item.addEventListener('dragend', function () {
        item.classList.remove('dragging');
        dragSrcIndex = null;
      });

      item.querySelector('.delete-btn').addEventListener('click', function () {
        var id = parseInt(this.dataset.id);
        var removed = state.messages.find(function (m) { return m.id === id; });
        if (removed && removed.gif) {
          for (var fi = 0; fi < removed.gif.frames.length; fi++) {
            removed.gif.frames[fi].close();
          }
        }
        state.messages = state.messages.filter(function (m) { return m.id !== id; });
        renderMessageList();
        renderStaticPreview();
      });

      list.appendChild(item);
    });
  }

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function renderStaticPreview() {
    Animator.renderStatic({
      ctx: ctx,
      messages: state.messages,
      contactName: state.contactName,
      time: state.time,
      isDark: state.isDark,
      sentColor: state.sentColor,
      clock: performance.now()
    });
    ensureGifLoop();
  }

  function ensureGifLoop() {
    if (gifLoopHandle) return;
    if (state.isPlaying) return;

    var hasGif = state.messages.some(function (m) { return m.gif; });
    if (!hasGif) return;

    function loop(timestamp) {
      if (state.isPlaying) {
        gifLoopHandle = null;
        return;
      }
      var hasGif = state.messages.some(function (m) { return m.gif; });
      if (!hasGif) {
        gifLoopHandle = null;
        return;
      }
      Animator.renderStatic({
        ctx: ctx,
        messages: state.messages,
        contactName: state.contactName,
        time: state.time,
        isDark: state.isDark,
        sentColor: state.sentColor,
        clock: timestamp
      });
      gifLoopHandle = requestAnimationFrame(loop);
    }

    gifLoopHandle = requestAnimationFrame(loop);
  }

  function stopGifLoop() {
    if (gifLoopHandle) {
      cancelAnimationFrame(gifLoopHandle);
      gifLoopHandle = null;
    }
  }

  // ── Animation + Recording ──

  function showRecordingStatus(show) {
    var el = document.getElementById('recording-status');
    if (show) {
      el.classList.add('visible');
      updateRecordingProgress(0);
    } else {
      el.classList.remove('visible');
    }
  }

  function updateRecordingProgress(pct) {
    var el = document.getElementById('recording-progress');
    if (el) el.textContent = pct + '%';
  }

  function animConfig() {
    return {
      messages: state.messages,
      ctx: ctx,
      contactName: state.contactName,
      time: state.time,
      speed: state.speed,
      isDark: state.isDark,
      sentColor: state.sentColor
    };
  }

  function playAnimation(record) {
    if (state.messages.length === 0) return;

    if (state.currentAnim) {
      state.currentAnim.stop();
      state.currentAnim = null;
    }

    state.isPlaying = true;
    stopGifLoop();
    setButtonStates(true);

    Sounds.init().then(function () {
      var typingTickHandle = null;

      var callbacks = {
        onSound: function () {
          Sounds.playMessage();
        },
        onTypingStart: function () {
          typingTickHandle = Sounds.startTypingTicks();
        },
        onTypingEnd: function () {
          if (typingTickHandle) {
            typingTickHandle.stop();
            typingTickHandle = null;
          }
        },
        onComplete: function () {
          if (typingTickHandle) {
            typingTickHandle.stop();
            typingTickHandle = null;
          }
        }
      };

      if (record) {
        startRecording(callbacks);
      } else {
        startPreview(callbacks);
      }
    });
  }

  function startPreview(callbacks) {
    var cfg = animConfig();
    cfg.onSound = callbacks.onSound;
    cfg.onTypingStart = callbacks.onTypingStart;
    cfg.onTypingEnd = callbacks.onTypingEnd;
    cfg.onComplete = function () {
      callbacks.onComplete();
      state.isPlaying = false;
      state.currentAnim = null;
      setButtonStates(false);
      ensureGifLoop();
    };

    state.currentAnim = Animator.start(cfg);
  }

  function startRecording(callbacks) {
    showRecordingStatus(true);
    state.isRecording = true;

    // Create an animator session in manual (recording) mode
    var cfg = animConfig();
    cfg.recording = true;
    cfg.onSound = callbacks.onSound;
    cfg.onTypingStart = callbacks.onTypingStart;
    cfg.onTypingEnd = callbacks.onTypingEnd;
    cfg.onComplete = callbacks.onComplete;

    var session = Animator.start(cfg);
    state.currentAnim = session;

    var audioDest = Sounds.getRecordingDestination();

    // The recorder drives the animation loop via session.tick()
    Recorder.start(canvas, audioDest, session, {
      onProgress: function (pct) {
        updateRecordingProgress(pct);
      },
      onComplete: function (blob) {
        state.isPlaying = false;
        state.isRecording = false;
        state.currentAnim = null;
        setButtonStates(false);
        showRecordingStatus(false);
        ensureGifLoop();

        if (blob && blob.size > 0) {
          Recorder.download(blob, 'imessage-story-' + Date.now() + '.webm');
        }
      }
    });
  }

  function setButtonStates(playing) {
    document.getElementById('play-btn').disabled = playing;
    document.getElementById('download-btn').disabled = playing;
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(init);
  } else {
    window.addEventListener('DOMContentLoaded', init);
  }

  return { state: state };
})();
