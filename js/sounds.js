var Sounds = (function () {
  var audioCtx = null;
  var destination = null; // MediaStreamDestination for recording
  var messageBuffer = null; // Decoded audio buffer of the iMessage sound
  var loadPromise = null;

  function init() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return loadPromise || Promise.resolve();
    }
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    destination = audioCtx.createMediaStreamDestination();

    // Load the MP3 sound file and return a promise so callers can wait
    loadPromise = fetch('audio/son_duquotidient-message-envoye-iphone-apple-391098.mp3')
      .then(function (res) { return res.arrayBuffer(); })
      .then(function (buf) { return audioCtx.decodeAudioData(buf); })
      .then(function (decoded) {
        messageBuffer = decoded;
      })
      .catch(function (err) {
        console.error('Failed to load message sound:', err);
      });

    return loadPromise;
  }

  function getRecordingDestination() {
    return destination;
  }

  // Route a node to both speakers and the recording stream
  function route(node) {
    node.connect(audioCtx.destination);
    if (destination) node.connect(destination);
  }

  // Play the loaded iMessage sound (used for both sent and received)
  function playMessage() {
    if (!audioCtx || !messageBuffer) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();

    var source = audioCtx.createBufferSource();
    source.buffer = messageBuffer;

    var gain = audioCtx.createGain();
    gain.gain.value = 0.7;

    source.connect(gain);
    route(gain);
    source.start(0);
  }

  // Keyboard ticks during typing indicator
  function startTypingTicks() {
    if (!audioCtx) return { stop: function () {} };
    if (audioCtx.state === 'suspended') audioCtx.resume();

    var active = true;
    var timeoutId = null;

    function tick() {
      if (!active) return;
      var now = audioCtx.currentTime;

      var len = Math.floor(audioCtx.sampleRate * 0.012);
      var buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }

      var src = audioCtx.createBufferSource();
      src.buffer = buf;

      var hp = audioCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3000 + Math.random() * 2000;

      var g = audioCtx.createGain();
      g.gain.value = 0.06 + Math.random() * 0.04;

      src.connect(hp);
      hp.connect(g);
      route(g);
      src.start(now);

      var nextDelay = 60 + Math.random() * 80;
      timeoutId = setTimeout(tick, nextDelay);
    }

    tick();

    return {
      stop: function () {
        active = false;
        if (timeoutId) clearTimeout(timeoutId);
      }
    };
  }

  return {
    init: init,
    playMessage: playMessage,
    startTypingTicks: startTypingTicks,
    getRecordingDestination: getRecordingDestination,
    getMessageBuffer: function () { return messageBuffer; },
    getSampleRate: function () { return audioCtx ? audioCtx.sampleRate : 48000; }
  };
})();
