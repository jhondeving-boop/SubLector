/**
 * overlay.js — Manages the subtitle overlay UI.
 */

// eslint-disable-next-line no-unused-vars
const Overlay = (() => {
  let container = null;
  let originalLine = null;
  let translatedLine = null;
  let settings = {
    enabled: true,
    fontSize: 20,
    bilingual: false,
    position: 'auto',
    opacity: 92,
    theme: 'glass',
    verticalOffset: 15,
  };
  let listenersAttached = false;

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function inferAutoPosition() {
    const cues = document.querySelectorAll('.vjs-text-track-display, .vjs-text-track-cue, [class*="caption"], [class*="subtitle"]');
    for (const cue of cues) {
      if (!(cue instanceof HTMLElement)) continue;
      if (cue.getClientRects().length === 0) continue;
      const rect = cue.getBoundingClientRect();
      if (rect.height < 8 || rect.width < 16) continue;
      if (rect.top > window.innerHeight * 0.55) return 'top';
    }
    return 'bottom';
  }

  function mountContainer() {
    if (!container) return;
    const root = getFullscreenElement() || document.body;
    if (root && container.parentElement !== root) {
      root.appendChild(container);
    }
  }

  function attachLifecycleListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    document.addEventListener('fullscreenchange', mountContainer, true);
    document.addEventListener('webkitfullscreenchange', mountContainer, true);
    window.addEventListener('resize', applyStyles);
  }

  function getOrCreate() {
    if (container && document.body.contains(container)) return container;

    container = document.createElement('div');
    container.id = 'fm-translator-overlay';

    originalLine = document.createElement('div');
    originalLine.className = 'fm-translator-original';

    translatedLine = document.createElement('div');
    translatedLine.className = 'fm-translator-translated';

    container.appendChild(originalLine);
    container.appendChild(translatedLine);
    document.body.appendChild(container);
    attachLifecycleListeners();
    mountContainer();
    applyStyles();
    return container;
  }

  function applyStyles() {
    if (!container) return;
    mountContainer();
    container.style.fontSize = `${settings.fontSize}px`;
    container.style.display = settings.enabled ? '' : 'none';
    container.style.opacity = String(Math.max(0.45, Math.min(1, (settings.opacity || 92) / 100)));
    const position = settings.position === 'auto' ? inferAutoPosition() : settings.position;
    
    container.classList.toggle('fm-position-top', position === 'top');
    container.classList.toggle('fm-position-bottom', position !== 'top');

    // Remove previous themes and add current theme class
    container.classList.remove('theme-glass', 'theme-netflix', 'theme-contrast', 'theme-cyberpunk');
    container.classList.add(`theme-${settings.theme || 'glass'}`);

    // Apply accurate percentage-based vertical offset
    const offset = settings.verticalOffset !== undefined ? settings.verticalOffset : 15;
    if (position === 'top') {
      container.style.top = `${offset}%`;
      container.style.bottom = 'auto';
    } else {
      container.style.bottom = `${offset}%`;
      container.style.top = 'auto';
    }

    originalLine.style.display = settings.bilingual ? '' : 'none';
  }

  function show(original, translated) {
    getOrCreate();
    container.classList.add('fm-visible');
    originalLine.textContent = original;
    translatedLine.textContent = translated;
    applyStyles();
  }

  function clear() {
    if (originalLine) originalLine.textContent = '';
    if (translatedLine) translatedLine.textContent = '';
    if (container) container.classList.remove('fm-visible');
  }

  function updateSettings(newSettings) {
    Object.assign(settings, newSettings);
    applyStyles();
  }

  function destroy() {
    container?.remove();
    container = null;
    originalLine = null;
    translatedLine = null;
  }

  return { show, clear, updateSettings, destroy, getOrCreate };
})();
