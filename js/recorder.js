var Recorder = (function () {
  var FPS = 30;
  var FRAME_DURATION_US = 1000000 / FPS;
  var FRAME_DURATION_MS = 1000 / FPS;
  var MAX_QUEUE = 10;

  var muxer = null;
  var videoEncoder = null;
  var audioEncoder = null;
  var intervalHandle = null;
  var frameIndex = 0;
  var simTime = 0;
  var totalDuration = 0;
  var animSession = null;
  var canvasRef = null;
  var onDone = null;
  var onProgress = null;
  var recording = false;
  var paused = false;
  var encodedVideoChunks = 0;

  function isSupported() {
    return typeof VideoEncoder === 'function' &&
           typeof VideoFrame === 'function' &&
           typeof WebMMuxer !== 'undefined';
  }

  // Probe for a video encoder configuration that actually works
  function probeVideoConfig() {
    var candidates = [
      { enc: { codec: 'vp8', width: 1080, height: 1920, bitrate: 8000000, framerate: FPS }, mux: 'V_VP8' },
      { enc: { codec: 'vp8', width: 1080, height: 1920, bitrate: 4000000 }, mux: 'V_VP8' },
      { enc: { codec: 'vp09.00.10.08', width: 1080, height: 1920, bitrate: 4000000, framerate: FPS }, mux: 'V_VP9' },
      { enc: { codec: 'vp09.00.10.08', width: 1080, height: 1920, bitrate: 4000000 }, mux: 'V_VP9' }
    ];

    function tryNext(i) {
      if (i >= candidates.length) return Promise.resolve(null);
      return VideoEncoder.isConfigSupported(candidates[i].enc).then(function (result) {
        if (result.supported) {
          return { config: result.config, muxCodec: candidates[i].mux };
        }
        return tryNext(i + 1);
      }).catch(function () {
        return tryNext(i + 1);
      });
    }

    return tryNext(0);
  }

  // ── Offline audio rendering ──
  // Pre-renders the entire audio track using OfflineAudioContext so that
  // audio timestamps are perfectly aligned with video timestamps.

  function renderAudioOffline(timelineEvents, durationMs) {
    var messageBuffer = Sounds.getMessageBuffer();
    var sampleRate = Sounds.getSampleRate();
    var durationSec = durationMs / 1000;
    var totalSamples = Math.ceil(durationSec * sampleRate);

    if (totalSamples <= 0) return Promise.resolve(null);

    var offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);

    // Schedule message sounds at each 'enter' event
    for (var i = 0; i < timelineEvents.length; i++) {
      var ev = timelineEvents[i];
      if (ev.type === 'enter' && messageBuffer) {
        var src = offlineCtx.createBufferSource();
        src.buffer = messageBuffer;
        var gain = offlineCtx.createGain();
        gain.gain.value = 0.7;
        src.connect(gain);
        gain.connect(offlineCtx.destination);
        src.start(ev.start / 1000); // ms → seconds
      }
    }

    // Schedule typing ticks during each 'typing' event
    for (var j = 0; j < timelineEvents.length; j++) {
      var tev = timelineEvents[j];
      if (tev.type === 'typing') {
        scheduleTypingTicks(offlineCtx, tev.start / 1000, tev.end / 1000, sampleRate);
      }
    }

    return offlineCtx.startRendering();
  }

  function scheduleTypingTicks(ctx, startSec, endSec, sampleRate) {
    var time = startSec;
    while (time < endSec) {
      var len = Math.floor(sampleRate * 0.012);
      var buf = ctx.createBuffer(1, len, sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }

      var src = ctx.createBufferSource();
      src.buffer = buf;

      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3000 + Math.random() * 2000;

      var g = ctx.createGain();
      g.gain.value = 0.06 + Math.random() * 0.04;

      src.connect(hp);
      hp.connect(g);
      g.connect(ctx.destination);
      src.start(time);

      time += (60 + Math.random() * 80) / 1000;
    }
  }

  // Encode the pre-rendered AudioBuffer into chunks for the muxer
  function encodeAudioBuffer(renderedBuffer) {
    if (!renderedBuffer || !audioEncoder || audioEncoder.state !== 'configured') return;

    var sampleRate = renderedBuffer.sampleRate;
    var numChannels = renderedBuffer.numberOfChannels;
    var totalFrames = renderedBuffer.length;
    var chunkFrames = Math.floor(sampleRate * 0.02); // 20ms chunks

    for (var offset = 0; offset < totalFrames; offset += chunkFrames) {
      var frames = Math.min(chunkFrames, totalFrames - offset);

      // Build planar Float32 data (ch0 samples, then ch1 samples, ...)
      var data = new Float32Array(frames * numChannels);
      for (var ch = 0; ch < numChannels; ch++) {
        var channelData = renderedBuffer.getChannelData(ch);
        for (var s = 0; s < frames; s++) {
          data[ch * frames + s] = channelData[offset + s];
        }
      }

      try {
        var audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: sampleRate,
          numberOfFrames: frames,
          numberOfChannels: numChannels,
          timestamp: Math.round((offset / sampleRate) * 1000000), // microseconds
          data: data.buffer
        });
        audioEncoder.encode(audioData);
        audioData.close();
      } catch (e) {
        console.error('AudioData encode error at offset ' + offset + ':', e);
      }
    }
  }

  // ── Main entry point ──

  function start(canvas, audioDestination, session, opts) {
    if (!isSupported()) {
      alert('Your browser does not support WebCodecs. Please use Chrome 94+ to download videos.');
      if (opts.onComplete) opts.onComplete(null);
      return;
    }

    cleanup();
    recording = true;
    paused = false;
    animSession = session;
    canvasRef = canvas;
    onDone = opts.onComplete;
    onProgress = opts.onProgress || null;
    totalDuration = session.duration;
    frameIndex = 0;
    simTime = 0;
    encodedVideoChunks = 0;

    reportProgress(0);

    // Step 1: probe for a working video encoder config
    probeVideoConfig().then(function (probed) {
      if (!probed) {
        alert('No supported video encoder found. Please use a recent version of Chrome.');
        recording = false;
        if (onDone) onDone(null);
        return;
      }

      console.log('Using video codec:', probed.muxCodec, probed.config);

      // Step 2: pre-render audio offline
      var timeline = session.timeline || [];
      return renderAudioOffline(timeline, totalDuration).then(function (renderedAudio) {
        if (!recording) return; // cancelled while rendering audio

        var hasAudio = !!renderedAudio;

        // ── Muxer ──
        var muxerOpts = {
          target: new WebMMuxer.ArrayBufferTarget(),
          video: {
            codec: probed.muxCodec,
            width: 1080,
            height: 1920,
            frameRate: FPS
          },
          firstTimestampBehavior: 'offset'
        };

        if (hasAudio) {
          muxerOpts.audio = {
            codec: 'A_OPUS',
            numberOfChannels: 2,
            sampleRate: renderedAudio.sampleRate
          };
        }

        try {
          muxer = new WebMMuxer.Muxer(muxerOpts);
        } catch (e) {
          console.error('Muxer creation failed:', e);
          alert('Failed to create video muxer: ' + e.message);
          recording = false;
          if (onDone) onDone(null);
          return;
        }

        // ── Video encoder ──
        try {
          videoEncoder = new VideoEncoder({
            output: function (chunk, meta) {
              try {
                muxer.addVideoChunk(chunk, meta);
                encodedVideoChunks++;
              } catch (e) {
                console.error('addVideoChunk error:', e);
              }
            },
            error: function (e) {
              console.error('VideoEncoder error:', e);
            }
          });
          videoEncoder.configure(probed.config);
        } catch (e) {
          console.error('VideoEncoder setup failed:', e);
          alert('Failed to initialize video encoder: ' + e.message);
          recording = false;
          if (onDone) onDone(null);
          return;
        }

        // ── Audio encoder + encode pre-rendered audio ──
        if (hasAudio) {
          try {
            audioEncoder = new AudioEncoder({
              output: function (chunk, meta) {
                try {
                  muxer.addAudioChunk(chunk, meta);
                } catch (e) {
                  console.error('addAudioChunk error:', e);
                }
              },
              error: function (e) {
                console.error('AudioEncoder error:', e);
              }
            });

            audioEncoder.configure({
              codec: 'opus',
              numberOfChannels: 2,
              sampleRate: renderedAudio.sampleRate,
              bitrate: 128000
            });

            // Encode entire pre-rendered audio now
            encodeAudioBuffer(renderedAudio);
          } catch (e) {
            console.warn('Audio encoding failed, continuing without audio:', e);
            audioEncoder = null;
          }
        }

        // ── Start video frame loop ──
        processOneFrame();
        intervalHandle = setInterval(function () {
          if (paused) return;
          processOneFrame();
        }, FRAME_DURATION_MS);
      });
    }).catch(function (err) {
      console.error('Recording setup error:', err);
      alert('Recording setup failed: ' + err.message);
      recording = false;
      if (onDone) onDone(null);
    });
  }

  function processOneFrame() {
    if (!recording) return;

    simTime += FRAME_DURATION_MS;

    if (onProgress && totalDuration > 0) {
      reportProgress(Math.min(99, Math.round((simTime / totalDuration) * 100)));
    }

    var done = animSession.tick(simTime);

    try {
      if (videoEncoder && videoEncoder.state === 'configured') {
        var frame = new VideoFrame(canvasRef, {
          timestamp: frameIndex * FRAME_DURATION_US
        });
        videoEncoder.encode(frame, { keyFrame: frameIndex % (FPS * 2) === 0 });
        frame.close();
      }
    } catch (e) {
      console.error('VideoFrame encode error:', e);
    }

    frameIndex++;

    try {
      if (videoEncoder && videoEncoder.state === 'configured' &&
          videoEncoder.encodeQueueSize > MAX_QUEUE) {
        paused = true;
        videoEncoder.addEventListener('dequeue', onDequeue);
      }
    } catch (e) {
      // encoder might be in error state
    }

    if (done) {
      clearInterval(intervalHandle);
      intervalHandle = null;
      reportProgress(100);
      finishRecording();
    }
  }

  function onDequeue() {
    if (!videoEncoder) return;
    try {
      if (videoEncoder.encodeQueueSize <= MAX_QUEUE / 2) {
        paused = false;
        videoEncoder.removeEventListener('dequeue', onDequeue);
      }
    } catch (e) {
      paused = false;
    }
  }

  function reportProgress(pct) {
    if (onProgress) onProgress(pct);
  }

  function finishRecording() {
    recording = false;

    var vFlush, aFlush;
    try {
      vFlush = (videoEncoder && videoEncoder.state === 'configured')
        ? videoEncoder.flush() : Promise.resolve();
    } catch (e) {
      console.warn('Video flush error:', e);
      vFlush = Promise.resolve();
    }

    try {
      aFlush = (audioEncoder && audioEncoder.state === 'configured')
        ? audioEncoder.flush() : Promise.resolve();
    } catch (e) {
      console.warn('Audio flush error:', e);
      aFlush = Promise.resolve();
    }

    Promise.all([vFlush, aFlush]).then(function () {
      if (encodedVideoChunks === 0) {
        console.error('No video frames were encoded');
        alert('Recording failed: no video frames were encoded.');
        var cb = onDone;
        cleanup();
        if (cb) cb(null);
        return;
      }

      try {
        muxer.finalize();
      } catch (e) {
        console.error('Muxer finalize error:', e);
        alert('Recording failed during finalize: ' + e.message);
        var cb = onDone;
        cleanup();
        if (cb) cb(null);
        return;
      }

      var buffer = muxer.target.buffer;
      var blob = new Blob([buffer], { type: 'video/webm' });
      console.log('Recording complete: ' + encodedVideoChunks + ' video frames, blob size: ' + blob.size + ' bytes');

      var cb = onDone;
      cleanup();
      if (cb) cb(blob);
    }).catch(function (err) {
      console.error('Recording finalize error:', err);
      alert('Recording failed: ' + err.message);
      var cb = onDone;
      cleanup();
      if (cb) cb(null);
    });
  }

  function stop() {
    if (intervalHandle) {
      clearInterval(intervalHandle);
      intervalHandle = null;
    }
    if (animSession) {
      animSession.stop();
    }
    finishRecording();
  }

  function cleanup() {
    if (intervalHandle) {
      clearInterval(intervalHandle);
      intervalHandle = null;
    }
    try { if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close(); } catch (e) {}
    try { if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close(); } catch (e) {}
    videoEncoder = null;
    audioEncoder = null;
    muxer = null;
    animSession = null;
    canvasRef = null;
    onDone = null;
    onProgress = null;
    frameIndex = 0;
    simTime = 0;
    totalDuration = 0;
    paused = false;
    encodedVideoChunks = 0;
  }

  function download(blob, filename) {
    if (!blob || blob.size === 0) return;
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename || 'imessage-story.webm';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  return {
    isSupported: isSupported,
    start: start,
    stop: stop,
    download: download
  };
})();
