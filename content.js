/**
 * content.js — Main orchestrator.
 *
 * Pipeline: Capture → Normalize → Deduplicate → Debounce → Translate → Render
 * Detects subtitles via textTracks (priority) or DOM MutationObserver (fallback).
 * Handles SPA navigation by watching for video element changes.
 */

(() => {
  'use strict';

  // --- Constants ---
  const SETTING_KEYS = [
    'enabled',
    'fontSize',
    'bilingual',
    'position',
    'opacity',
    'speechEnabled',
    'showOverlay',
    'hideNativeCaptions',
    'speechRate',
    'speechPitch',
    'speechVolume',
    'voiceName',
  ];

  // --- State ---
  let settings = {
    enabled: true,
    fontSize: 20,
    bilingual: false,
    position: 'auto',
    opacity: 92,
    speechEnabled: false,
    showOverlay: true,
    hideNativeCaptions: false,
    speechRate: 1,
    speechPitch: 1,
    speechVolume: 1,
    voiceName: '',
  };
  let lastText = '';
  let lastSpokenText = '';
  let debounceTimer = null;
  let videoObserver = null;
  let domSubObserver = null;
  let domPollTimer = null;
  let currentVideo = null;
  let trackListenerAttached = false;
  let scanAttempts = 0;
  const MAX_SCAN_ATTEMPTS = 60; // Increased from 30 to 2 minutes
  const SCAN_INTERVAL_MS = 2000;
  const DEBOUNCE_MS = 300;
  
  // Performance optimization: DOM polling and observer throttling
  let lastDomPollTime = 0;
  let lastMutationTime = 0;
  const DOM_POLL_MIN_INTERVAL_MS = 500; // Throttle to 500ms min
  const MUTATION_DEBOUNCE_MS = 100; // Debounce rapid mutations

  // --- Init ---
  loadSettings().then(start);

  // --- Settings persistence ---
  async function loadSettings() {
    try {
      const stored = await chrome.storage.local.get(SETTING_KEYS);
      Object.assign(settings, stored);
      Overlay.updateSettings(settings);
      pushStatus(settings.enabled ? 'ready' : 'paused', settings.enabled ? 'Traduccion activa' : 'Extension desactivada');
    } catch { /* use defaults */ }
  }

  function pushStatus(state, detail) {
    chrome.runtime.sendMessage({ type: 'STATUS_UPDATE', payload: { state, detail } }, () => {
      void chrome.runtime.lastError;
    });
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'SETTINGS_CHANGED') {
      Object.assign(settings, msg.payload);
      Overlay.updateSettings(settings);
      applyTrackModes();
      if (!settings.enabled) {
        Overlay.clear();
        pushStatus('paused', 'Extension desactivada');
      } else {
        pushStatus('ready', 'Traduccion activa');
      }
    }

    if (msg.type === 'TEST_OVERLAY') {
      Overlay.show('This is a subtitle sample', 'Esta es una muestra de subtítulo');
      pushStatus('ready', 'Overlay de prueba mostrado');
    }

    if (msg.type === 'RESTART_DETECTOR') {
      cleanup();
      start();
      pushStatus('detecting', 'Reiniciando detector de subtítulos');
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    const updated = {};
    for (const key of SETTING_KEYS) {
      if (changes[key]) updated[key] = changes[key].newValue;
    }
    if (Object.keys(updated).length === 0) return;
    Object.assign(settings, updated);
    Overlay.updateSettings(settings);
    applyTrackModes();
    if (!settings.enabled || settings.showOverlay === false) Overlay.clear();
  });

  // --- SPA-safe entry point ---
  function start() {
    pushStatus('detecting', 'Buscando reproductor');
    observeVideoAppearance();
    tryAttachToVideo();
  }

  /** Watch for DOM changes that may add/replace the video element (SPA nav). */
  function observeVideoAppearance() {
    videoObserver?.disconnect();
    videoObserver = new MutationObserver(() => {
      const video = findBestVideoElement();
      if (video && video !== currentVideo) {
        cleanup();
        tryAttachToVideo();
      }
    });
    videoObserver.observe(document.body, { childList: true, subtree: true });
  }

  let activeVideoListeners = null;

  function attachVideoEvents(video) {
    removeVideoEvents();

    const onPause = () => {
      if (!settings.enabled || !settings.speechEnabled) return;
      chrome.runtime.sendMessage({ type: 'STOP_SPEECH' }, () => {
        void chrome.runtime.lastError;
      });
      pushStatus('ready', 'Video pausado, voz silenciada');
    };

    const onSeeking = () => {
      if (!settings.enabled) return;
      Translator.cancelAll();
      lastText = '';
      lastSpokenText = '';
      chrome.runtime.sendMessage({ type: 'STOP_SPEECH' }, () => {
        void chrome.runtime.lastError;
      });
      pushStatus('ready', 'Buscando en video, voz limpiada');
    };

    const onRateChange = () => {
      if (!settings.enabled) return;
      pushStatus('ready', `Velocidad sincronizada: ${video.playbackRate}x`);
    };

    video.addEventListener('pause', onPause);
    video.addEventListener('seeking', onSeeking);
    video.addEventListener('ratechange', onRateChange);

    activeVideoListeners = { video, onPause, onSeeking, onRateChange };
  }

  function removeVideoEvents() {
    if (activeVideoListeners) {
      const { video, onPause, onSeeking, onRateChange } = activeVideoListeners;
      try {
        video.removeEventListener('pause', onPause);
        video.removeEventListener('seeking', onSeeking);
        video.removeEventListener('ratechange', onRateChange);
      } catch (err) { /* ignore */ }
      activeVideoListeners = null;
    }
  }

  /** Attempt to find a video and attach subtitle detection. Retries with backoff. */
  function tryAttachToVideo() {
    const video = findBestVideoElement();
    if (video) {
      currentVideo = video;
      scanAttempts = 0;
      attachSubtitleDetection(video);
      attachVideoEvents(video);
      pushStatus('detecting', 'Reproductor detectado, esperando subtítulos');
      return;
    }
    if (scanAttempts < MAX_SCAN_ATTEMPTS) {
      scanAttempts++;
      setTimeout(tryAttachToVideo, SCAN_INTERVAL_MS);
    }
  }

  /** Choose the best subtitle detection strategy for the given video. */
  function attachSubtitleDetection(video) {
    // Prefer native textTracks, but keep DOM fallback active for custom players.
    if (video.textTracks && video.textTracks.length > 0) {
      attachTextTrackListener(video);
    } else {
      // textTracks may load asynchronously — wait for them
      const onTrackAdded = () => {
        if (video.textTracks.length > 0) {
          video.textTracks.removeEventListener('addtrack', onTrackAdded);
          attachTextTrackListener(video);
        }
      };
      video.textTracks.addEventListener('addtrack', onTrackAdded);
    }

    // Fallback: DOM-based subtitle detection (always enabled as safety net)
    attachDomFallback();
  }

  // --- Strategy 1: textTracks ---
  function attachTextTrackListener(video) {
    if (trackListenerAttached) return;
    trackListenerAttached = true;

    const tracks = video.textTracks;
    for (const track of tracks) {
      if (track.kind === 'captions' || track.kind === 'subtitles') {
        setTrackMode(track);
        track.addEventListener('cuechange', () => onCueChange(track));
      }
    }
    // Also listen for tracks added later
    tracks.addEventListener('addtrack', (e) => {
      const t = e.track;
      if (t.kind === 'captions' || t.kind === 'subtitles') {
        setTrackMode(t);
        t.addEventListener('cuechange', () => onCueChange(t));
      }
    });
  }

  function setTrackMode(track) {
    try {
      track.mode = settings.hideNativeCaptions ? 'hidden' : 'showing';
    } catch {
      track.mode = 'showing';
    }
  }

  function applyTrackModes() {
    if (!currentVideo?.textTracks) return;
    for (const track of currentVideo.textTracks) {
      if (track.kind === 'captions' || track.kind === 'subtitles') {
        setTrackMode(track);
      }
    }
  }

  let lastCueChangeTime = 0;

  function onCueChange(track) {
    lastCueChangeTime = Date.now();
    const cues = track.activeCues;
    if (!cues || cues.length === 0) {
      Overlay.clear();
      pushStatus('detecting', 'Sin subtítulos activos (CC)');
      return;
    }
    const text = Array.from(cues).map((c) => c.text).join(' ');
    handleNewText(text);
  }

  let cachedSubtitleContainer = null;

  function findSubtitleContainer() {
    // Validate cached container exists and is still in DOM
    if (cachedSubtitleContainer && document.body.contains(cachedSubtitleContainer)) {
      return cachedSubtitleContainer;
    }

    // Reset cache if it's stale
    cachedSubtitleContainer = null;

    const containerSelectors = [
      '.vjs-text-track-display',
      '.vjs-text-track-cue',
      '[data-testid*="caption"]',
      '[class*="subtitle-container"]',
      '[class*="caption-container"]',
      '[class*="captions-display"]',
    ];

    const playerContainer = currentVideo?.parentElement || document;

    for (const selector of containerSelectors) {
      const node = playerContainer.querySelector(selector);
      if (node && node instanceof HTMLElement && node.getClientRects().length > 0) {
        cachedSubtitleContainer = node;
        return node;
      }
    }

    const deepNodes = queryAllDeep('.vjs-text-track-display, [class*="caption"], [class*="subtitle"]', playerContainer);
    for (const node of deepNodes) {
      if (node instanceof HTMLElement && node.getClientRects().length > 0 && !isInsidePlayerControls(node)) {
        const container = node.closest('.vjs-text-track-display, [class*="caption"], [class*="subtitle"]') || node;
        cachedSubtitleContainer = container;
        return container;
      }
    }

    return null;
  }

  // --- Strategy 2: DOM MutationObserver fallback (with throttling) ---
  function attachDomFallback() {
    domSubObserver?.disconnect();
    clearInterval(domPollTimer);
    cachedSubtitleContainer = null;
    lastDomPollTime = 0;
    lastMutationTime = 0;

    let activeObserverTarget = null;
    let mutationDebounceTimer = null;

    function setupObserverForTarget(target) {
      if (activeObserverTarget === target) return;
      domSubObserver?.disconnect();
      activeObserverTarget = target;

      domSubObserver = new MutationObserver(() => {
        // Skip if TextTrack events actively firing (native captions working)
        if (Date.now() - lastCueChangeTime < 5000) return;

        // Debounce rapid mutations to prevent excessive processing
        clearTimeout(mutationDebounceTimer);
        mutationDebounceTimer = setTimeout(() => {
          const text = extractVisibleSubtitleText();
          if (text) {
            handleNewText(text);
          }
        }, MUTATION_DEBOUNCE_MS);
      });

      domSubObserver.observe(target, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    domPollTimer = setInterval(() => {
      // Throttle polling to prevent excessive CPU usage
      const now = Date.now();
      if (now - lastDomPollTime < DOM_POLL_MIN_INTERVAL_MS) return;
      lastDomPollTime = now;

      // 1. If native textTrack is working, deactivate DOM observer to save CPU
      if (Date.now() - lastCueChangeTime < 5000) {
        if (domSubObserver) {
          domSubObserver.disconnect();
          activeObserverTarget = null;
        }
        return;
      }

      // 2. Try fast textTrack cue extraction
      const cueText = extractTextTracksNow();
      if (cueText) {
        handleNewText(cueText);
        return;
      }

      // 3. Fallback: query specific subtitle container
      const container = findSubtitleContainer();
      if (container) {
        setupObserverForTarget(container);
        const text = extractVisibleSubtitleText();
        if (text) handleNewText(text);
      } else {
        const target = currentVideo?.parentElement || document.body;
        setupObserverForTarget(target);
      }
    }, 800);
  }

  function extractTextTracksNow() {
    if (!currentVideo?.textTracks) return '';
    const chunks = [];
    for (const track of currentVideo.textTracks) {
      if (track.kind !== 'captions' && track.kind !== 'subtitles') continue;
      const active = track.activeCues;
      if (!active || active.length === 0) continue;
      for (const cue of Array.from(active)) {
        const t = String(cue?.text || '').replace(/\s+/g, ' ').trim();
        if (t) chunks.push(t);
      }
    }
    return chunks.join(' ').trim();
  }

  function extractVisibleSubtitleText() {
    if (cachedSubtitleContainer && document.body.contains(cachedSubtitleContainer)) {
      const text = cachedSubtitleContainer.innerText?.replace(/\s+/g, ' ').trim();
      const cleaned = cleanCandidateText(text);
      if (cleaned && cleaned.length > 1 && cleaned.length < 240 && !isLikelyPlayerUiNoise(cleaned)) {
        return cleaned;
      }
    }

    const playerContainer = currentVideo?.parentElement || document;
    const selectors = [
      '.vjs-text-track-display div',
      '.vjs-text-track-cue div',
      '[data-testid*="caption"]',
      '[class*="subtitle"] span',
      '[class*="caption"] span',
      '[class*="subtitle"]',
      '[class*="caption"]',
    ];

    for (const sel of selectors) {
      const nodes = playerContainer.querySelectorAll ? playerContainer.querySelectorAll(sel) : [];
      for (const node of nodes) {
        if (!(node instanceof HTMLElement)) continue;
        const style = window.getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        if (node.getClientRects().length === 0) continue;
        if (isInsidePlayerControls(node)) continue;

        const text = node.innerText?.replace(/\s+/g, ' ').trim();
        const cleaned = cleanCandidateText(text);
        if (cleaned && cleaned.length > 1 && cleaned.length < 240 && !isLikelyPlayerUiNoise(cleaned)) {
          return cleaned;
        }
      }
    }

    return '';
  }

  function cleanCandidateText(text) {
    if (!text) return '';
    return String(text)
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\([^\)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isLikelyPlayerUiNoise(text) {
    const t = text.toLowerCase().trim();
    if (!t) return true;

    const uiWords = new Set([
      'play',
      'pause',
      'pausa',
      'reproducir',
      'captions',
      'subtitles',
      'cc',
      'mute',
      'unmute',
      'volumen',
      'volume',
      'fullscreen',
      'pantalla completa',
      'settings',
      'configuración',
      'scrimba',
      'saltar hacia atras',
      'saltar hacia adelante',
      'skip back',
      'skip forward',
    ]);

    if (uiWords.has(t)) return true;
    if (/^(saltar|skip).*(segundos|seconds)$/.test(t)) return true;
    if (/^(retroceder|adelantar).*(segundos|seconds)$/.test(t)) return true;
    if (/^\d{1,2}:\d{2}(?:\s*\/\s*\d{1,2}:\d{2})?$/.test(t)) return true;
    if (/^[\W_]+$/.test(t)) return true;
    return false;
  }

  function isInsidePlayerControls(node) {
    return !!node.closest(
      'button, [role="button"], a, input, .vjs-control, .vjs-control-bar, .vjs-button, .ytp-chrome-controls, .ytp-button, [class*="toolbar"], [class*="seek"], [class*="volume"], [aria-label*="skip" i], [aria-label*="saltar" i]'
    );
  }

  function queryAllDeep(selector, root = document) {
    const found = [];
    const seen = new Set();
    const MAX_SHADOW_DEPTH = 3; // Limit shadow DOM traversal depth

    function walk(node, depth = 0) {
      // Stop traversal if max depth exceeded
      if (depth > MAX_SHADOW_DEPTH) return;
      
      if (!(node instanceof Element || node instanceof Document || node instanceof ShadowRoot)) return;

      if ('querySelectorAll' in node) {
        const matches = node.querySelectorAll(selector);
        for (const m of matches) {
          if (!seen.has(m)) {
            seen.add(m);
            found.push(m);
          }
        }
      }

      const children = node instanceof Document || node instanceof ShadowRoot
        ? node.children
        : node.children;

      for (const child of children) {
        if (child.shadowRoot) walk(child.shadowRoot, depth + 1);
        walk(child, depth + 1);
      }
    }

    walk(root);
    return found;
  }

  function findBestVideoElement() {
    const videos = queryAllDeep('video');
    let best = null;
    let bestScore = -1;

    for (const video of videos) {
      if (!(video instanceof HTMLVideoElement)) continue;
      const rect = video.getBoundingClientRect();
      const area = Math.max(0, rect.width) * Math.max(0, rect.height);
      const visibleBoost = rect.width > 120 && rect.height > 80 ? 1 : 0;
      const score = area + visibleBoost * 1000000;
      if (score > bestScore) {
        best = video;
        bestScore = score;
      }
    }

    return best;
  }

  // --- Pipeline: Normalize → Deduplicate → Debounce → Translate → Render ---
  function handleNewText(raw) {
    if (!settings.enabled) return;
    const normalized = normalize(cleanCandidateText(raw));
    if (isLikelyPlayerUiNoise(normalized)) return;
    if (!normalized || normalized === lastText) return; // deduplicate
    lastText = normalized;
    debounce(normalized);
  }

  function normalize(text) {
    return text.replace(/\s+/g, ' ').trim();
  }

  function debounce(text) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => translateAndRender(text), DEBOUNCE_MS);
  }

  async function translateAndRender(text) {
    try {
      pushStatus('translating', 'Traduciendo subtitulo');
      const translated = await Translator.translate(text);
      // Only render if this text is still the most recent
      if (text !== lastText) return;
      if (settings.showOverlay !== false) {
        Overlay.show(text, translated);
        pushStatus('ready', 'Traduccion mostrada');
      } else {
        Overlay.clear();
        pushStatus('ready', 'Solo voz activa (subtitulo oculto)');
      }

      if (settings.speechEnabled && translated && translated !== lastSpokenText) {
        const videoSpeed = currentVideo ? currentVideo.playbackRate : 1;
        const adjustedRate = Math.max(0.5, Math.min(2.5, settings.speechRate * videoSpeed));

        chrome.runtime.sendMessage({
          type: 'SPEAK_TEXT',
          payload: {
            text: translated,
            voiceName: settings.voiceName,
            rate: adjustedRate,
            pitch: settings.speechPitch,
            volume: settings.speechVolume,
          },
        }, (response) => {
          if (chrome.runtime.lastError) {
            console.warn('[FM Translator] Voice error:', chrome.runtime.lastError.message);
            pushStatus('error', 'Error de voz de Chrome');
            return;
          }

          if (response?.ok) {
            lastSpokenText = translated;
            if (response.state === 'queued') {
              pushStatus('speaking', 'Voz en cola');
            } else {
              pushStatus('speaking', 'Leyendo traducción');
            }
          } else {
            console.warn('[FM Translator] Voice rejected:', response?.reason || 'unknown');
            pushStatus('error', response?.reason || 'Voz no disponible');
          }
        });
      }
    } catch (err) {
      const errMsg = (err && typeof err === 'object' && 'message' in err)
        ? err.message
        : String(err || 'unknown_error');
      if (errMsg !== 'stale' && errMsg !== 'cancelled') {
        console.warn('[FM Translator] Translation error:', err);
        // Keep subtitles visible even if translation API fails.
        if (settings.showOverlay !== false) {
          Overlay.show(text, text);
        } else {
          Overlay.clear();
        }
        pushStatus('error', 'Fallo de traducción, mostrando original');
      }
    }
  }

  // --- Cleanup for SPA transitions ---
  function cleanup() {
    clearTimeout(debounceTimer);
    domSubObserver?.disconnect();
    clearInterval(domPollTimer);
    removeVideoEvents();
    trackListenerAttached = false;
    currentVideo = null;
    cachedSubtitleContainer = null;
    lastCueChangeTime = 0;
    lastText = '';
    lastSpokenText = '';
    Translator.cancelAll();
    Overlay.clear();
  }
})();
