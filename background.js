// Service worker — relay settings changes to content scripts

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get([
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
    'customGlossary',
    'theme',
    'verticalOffset',
  ], (stored) => {
    chrome.storage.local.set({
      enabled: stored.enabled ?? true,
      fontSize: stored.fontSize ?? 20,
      bilingual: stored.bilingual ?? false,
      position: stored.position ?? 'auto',
      opacity: stored.opacity ?? 92,
      speechEnabled: stored.speechEnabled ?? false,
      showOverlay: stored.showOverlay ?? true,
      hideNativeCaptions: stored.hideNativeCaptions ?? false,
      speechRate: stored.speechRate ?? 1,
      speechPitch: stored.speechPitch ?? 1,
      speechVolume: stored.speechVolume ?? 1,
      voiceName: stored.voiceName ?? '',
      customGlossary: stored.customGlossary ?? [],
      theme: stored.theme ?? 'glass',
      verticalOffset: stored.verticalOffset ?? 15,
      runtimeStatus: { state: 'idle', detail: 'Listo' },
    });
  });
});

let speakingNow = false;
let pendingSpeechText = '';
let pendingSpeechOptions = null;
let lastSpeechText = '';
let runtimeStatus = { state: 'idle', detail: 'Listo' };
let customGlossary = [];

// Load custom glossary on startup
chrome.storage.local.get(['customGlossary'], (stored) => {
  customGlossary = stored.customGlossary || [];
});

// Update custom glossary when storage changes
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.customGlossary) {
    customGlossary = changes.customGlossary.newValue || [];
  }
});

function setRuntimeStatus(state, detail) {
  runtimeStatus = { state, detail };
  chrome.storage.local.set({ runtimeStatus }).catch(() => {});
}

function cleanCodeForSpeech(text) {
  let cleaned = String(text || '');

  // 0. If the line is mostly code (high symbol density), skip it entirely
  const symbolCount = (cleaned.match(/[{}();=<>!&|\[\]\\`~^%$#@]/g) || []).length;
  const wordCount = cleaned.split(/\s+/).length;
  if (wordCount > 0 && symbolCount / wordCount > 1.2) {
    return '';
  }

  // 1. Remove full code blocks and inline code patterns
  cleaned = cleaned.replace(/```[\s\S]*?```/g, ' ');
  cleaned = cleaned.replace(/`[^`]{0,120}`/g, ' ');

  // 2. Replace common programming expressions with natural speech
  cleaned = cleaned.replace(/console\.log\([^)]*\)/gi, 'imprimir en consola');
  cleaned = cleaned.replace(/console\.(warn|error|info|debug)\([^)]*\)/gi, 'mensaje de consola');
  cleaned = cleaned.replace(/console\.\w+/gi, 'consola');
  cleaned = cleaned.replace(/document\.getElementById\([^)]*\)/gi, 'obtener elemento');
  cleaned = cleaned.replace(/document\.querySelector(All)?\([^)]*\)/gi, 'buscar elemento');
  cleaned = cleaned.replace(/addEventListener\([^)]*\)/gi, 'escuchar evento');
  cleaned = cleaned.replace(/\.forEach\s*\(/gi, ' para cada ');
  cleaned = cleaned.replace(/\.map\s*\(/gi, ' mapear ');
  cleaned = cleaned.replace(/\.filter\s*\(/gi, ' filtrar ');
  cleaned = cleaned.replace(/\.reduce\s*\(/gi, ' reducir ');
  cleaned = cleaned.replace(/\.then\s*\(/gi, ' luego ');
  cleaned = cleaned.replace(/\.catch\s*\(/gi, ' capturar error ');
  cleaned = cleaned.replace(/\bawait\b/gi, 'esperar');
  cleaned = cleaned.replace(/\basync\b/gi, 'asíncrono');

  // 3. Multi-character operators (ORDER MATTERS — longest first)
  cleaned = cleaned.replace(/>>>=/g, ' ');
  cleaned = cleaned.replace(/>>>/g, ' ');
  cleaned = cleaned.replace(/>>=|<<=|\*\*=/g, ' ');
  cleaned = cleaned.replace(/>>|<</g, ' ');
  cleaned = cleaned.replace(/=>/g, ' entonces ');
  cleaned = cleaned.replace(/===/g, ' es estrictamente igual a ');
  cleaned = cleaned.replace(/!==/g, ' no es estrictamente igual a ');
  cleaned = cleaned.replace(/==/g, ' es igual a ');
  cleaned = cleaned.replace(/!=/g, ' no es igual a ');
  cleaned = cleaned.replace(/>=/g, ' mayor o igual a ');
  cleaned = cleaned.replace(/<=/g, ' menor o igual a ');
  cleaned = cleaned.replace(/&&/g, ' y ');
  cleaned = cleaned.replace(/\|\|/g, ' o ');
  cleaned = cleaned.replace(/\?\?/g, ' o por defecto ');
  cleaned = cleaned.replace(/\?\.\s*/g, ' ');
  cleaned = cleaned.replace(/\.\.\.(?=\w)/g, ' expandir ');
  cleaned = cleaned.replace(/\.\.\./g, ' ');
  cleaned = cleaned.replace(/\+\+/g, ' incrementar ');
  cleaned = cleaned.replace(/--(?!\w)/g, ' decrementar ');
  cleaned = cleaned.replace(/\*\*/g, ' elevado a ');
  cleaned = cleaned.replace(/\/\/.*/g, ' ');
  cleaned = cleaned.replace(/\/\*[\s\S]*?\*\//g, ' ');
  cleaned = cleaned.replace(/::/g, ' ');
  cleaned = cleaned.replace(/#(?=\w)/g, ' ');

  // 4. Variable declaration keywords
  cleaned = cleaned.replace(/\bconst\b/gi, 'constante');
  cleaned = cleaned.replace(/\blet\b/gi, 'variable');
  cleaned = cleaned.replace(/\bvar\b/gi, 'variable');
  cleaned = cleaned.replace(/\bfunction\b/gi, 'función');
  cleaned = cleaned.replace(/\breturn\b/gi, 'retorna');
  cleaned = cleaned.replace(/\btypeof\b/gi, 'tipo de');
  cleaned = cleaned.replace(/\binstanceof\b/gi, 'instancia de');
  cleaned = cleaned.replace(/\bnew\b/gi, 'nuevo');
  cleaned = cleaned.replace(/\bthis\b/gi, 'esto');
  cleaned = cleaned.replace(/\bnull\b/gi, 'nulo');
  cleaned = cleaned.replace(/\bundefined\b/gi, 'indefinido');
  cleaned = cleaned.replace(/\btrue\b/gi, 'verdadero');
  cleaned = cleaned.replace(/\bfalse\b/gi, 'falso');
  cleaned = cleaned.replace(/\bimport\b/gi, 'importar');
  cleaned = cleaned.replace(/\bexport\b/gi, 'exportar');
  cleaned = cleaned.replace(/\bdefault\b/gi, 'por defecto');

  // 5. Remove remaining single-character code noise
  cleaned = cleaned.replace(/[;{}()\[\]`~^\\|@$]/g, ' ');

  // 6. Remove lone symbols that add no value (solo < or > after operator cleanup)
  cleaned = cleaned.replace(/(?<![a-zA-ZáéíóúñÁÉÍÓÚÑ])[<>](?![a-zA-ZáéíóúñÁÉÍÓÚÑ])/g, ' ');

  // 7. Clean camelCase/PascalCase to add spaces for readability
  cleaned = cleaned.replace(/([a-z])([A-Z])/g, '$1 $2');

  // 8. Final cleanup — collapse whitespace
  return cleaned.replace(/\s+/g, ' ').trim();
}

function normalizeSpeechText(text) {
  const basic = String(text || '').replace(/\s+/g, ' ').trim();
  return cleanCodeForSpeech(basic);
}

function getVoices() {
  return new Promise((resolve) => {
    try {
      chrome.tts.getVoices((voices) => resolve(Array.isArray(voices) ? voices : []));
    } catch {
      resolve([]);
    }
  });
}

async function pickSpanishVoiceName(preferredVoiceName = '') {
  const voices = await getVoices();
  if (!voices.length) return undefined;

  if (preferredVoiceName) {
    const chosen = voices.find((v) => v.voiceName === preferredVoiceName);
    if (chosen?.voiceName) return chosen.voiceName;
  }

  const byLang = voices.find((v) => String(v.lang || '').toLowerCase().startsWith('es'));
  if (byLang?.voiceName) return byLang.voiceName;

  const remoteEs = voices.find((v) => v.remote && String(v.lang || '').toLowerCase().includes('es'));
  if (remoteEs?.voiceName) return remoteEs.voiceName;

  return voices[0]?.voiceName;
}

async function speakOnce(text, options = {}) {
  const normalized = normalizeSpeechText(text);
  if (!normalized) return { ok: false, reason: 'empty' };

  const voiceName = await pickSpanishVoiceName(options.voiceName || '');
  const rate = Math.max(0.5, Math.min(2, Number(options.rate ?? 1)));
  const pitch = Math.max(0, Math.min(2, Number(options.pitch ?? 1)));
  const volume = Math.max(0, Math.min(1, Number(options.volume ?? 1)));

  return new Promise((resolve) => {
    try {
      chrome.tts.speak(normalized, {
        lang: 'es-ES',
        voiceName,
        rate,
        pitch,
        volume,
        enqueue: false,
        onEvent: (event) => {
          if (event.type === 'start') {
            speakingNow = true;
            setRuntimeStatus('speaking', 'Leyendo traducción');
            resolve({ ok: true, state: 'started' });
          }

          if (event.type === 'error') {
            speakingNow = false;
            setRuntimeStatus('error', event.errorMessage || 'Error de voz');
            resolve({ ok: false, reason: event.errorMessage || 'tts_error' });
            queueNextSpeech();
          }

          if (event.type === 'end' || event.type === 'cancelled' || event.type === 'interrupted') {
            speakingNow = false;
            setRuntimeStatus('ready', 'Traduccion activa');
            queueNextSpeech();
          }
        },
      }, () => {
        if (chrome.runtime.lastError) {
          speakingNow = false;
          setRuntimeStatus('error', chrome.runtime.lastError.message);
          resolve({ ok: false, reason: chrome.runtime.lastError.message });
        }
      });
    } catch (err) {
      speakingNow = false;
      setRuntimeStatus('error', err?.message || 'Fallo de voz');
      resolve({ ok: false, reason: err?.message || 'tts_failed' });
    }
  });
}

function queueNextSpeech() {
  if (!pendingSpeechText) return;
  const next = pendingSpeechText;
  const nextOptions = pendingSpeechOptions || {};
  pendingSpeechText = '';
  pendingSpeechOptions = null;

  if (next === lastSpeechText) return;

  lastSpeechText = next;
  void speakOnce(next, nextOptions);
}

async function requestSpeech(text, options = {}) {
  const normalized = normalizeSpeechText(text);
  if (!normalized) return { ok: false, reason: 'empty' };

  if (normalized === lastSpeechText || normalized === pendingSpeechText) {
    return { ok: true, state: 'duplicate' };
  }

  if (speakingNow) {
    pendingSpeechText = normalized;
    pendingSpeechOptions = options;
    return { ok: true, state: 'queued' };
  }

  lastSpeechText = normalized;
  return speakOnce(normalized, options);
}

const translationCache = new Map();
const CACHE_TTL_MS = 1000 * 60 * 30;

const glossary = [
  [/\blayout\b/gi, 'diseño'],
  [/\bgrid\b/gi, 'grid'],
  [/\bflexbox\b/gi, 'flexbox'],
  [/\bspecificity\b/gi, 'especificidad'],
  [/\bviewport\b/gi, 'viewport'],
  [/\bpadding\b/gi, 'relleno'],
  [/\bmargin\b/gi, 'margen'],
  [/\bdebug\b/gi, 'depurar'],
  [/\bbrowser\b/gi, 'navegador'],
  [/\bresponsive\b/gi, 'adaptativo'],
];

function applyGlossary(text) {
  let output = text;

  // Apply custom glossary first (higher priority for user-defined terms)
  if (Array.isArray(customGlossary)) {
    for (const item of customGlossary) {
      if (item.english && item.spanish) {
        try {
          const escaped = item.english.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          const pattern = new RegExp(`\\b${escaped}\\b`, 'gi');
          output = output.replace(pattern, item.spanish);
        } catch (e) {
          console.error('[FM Background] Error processing glossary item:', item, e);
        }
      }
    }
  }

  // Apply global technical glossary
  for (const [pattern, replacement] of glossary) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

function pruneCache() {
  const now = Date.now();
  for (const [key, value] of translationCache.entries()) {
    if (now - value.ts > CACHE_TTL_MS) translationCache.delete(key);
  }
}

async function fetchWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { method: 'GET', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function translateText(text, source = 'en', target = 'es') {
  if (!text || !text.trim()) return '';

  pruneCache();
  const key = `${source}:${target}:${text}`;
  const cached = translationCache.get(key);
  if (cached) return cached.value;

  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', source);
  url.searchParams.set('tl', target);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text);

  let translated = '';
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetchWithTimeout(url.toString(), 9000);
      if (!res.ok) {
        throw new Error(`translation_http_${res.status}`);
      }

      const data = await res.json();
      const chunks = Array.isArray(data?.[0]) ? data[0] : [];
      translated = chunks
        .map((part) => (Array.isArray(part) ? part[0] : ''))
        .join('')
        .trim();

      if (translated) break;
      throw new Error('translation_empty');
    } catch (err) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }

  if (!translated) {
    throw lastError || new Error('translation_empty');
  }

  translated = applyGlossary(translated);
  translationCache.set(key, { value: translated, ts: Date.now() });
  return translated;
}

// Forward settings updates to the active FM tab
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'SETTINGS_CHANGED') {
    chrome.tabs.query({ url: ['https://frontendmasters.com/*', 'https://*.frontendmasters.com/*', 'https://scrimba.com/*', 'https://*.scrimba.com/*'] }, (tabs) => {
      for (const tab of tabs) {
        chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
      }
    });
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === 'TRANSLATE_TEXT') {
    const text = msg?.payload?.text || '';
    const source = msg?.payload?.source || 'en';
    const target = msg?.payload?.target || 'es';

    translateText(text, source, target)
      .then((translated) => sendResponse({ ok: true, translated }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));

    return true;
  }

  if (msg.type === 'STATUS_UPDATE') {
    setRuntimeStatus(msg?.payload?.state || 'idle', msg?.payload?.detail || '');
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === 'GET_RUNTIME_STATUS') {
    sendResponse({ ok: true, runtimeStatus });
    return;
  }

  if (msg.type === 'GET_TTS_VOICES') {
    getVoices()
      .then((voices) => sendResponse({
        ok: true,
        voices: voices.map((v) => ({
          voiceName: v.voiceName || '',
          lang: v.lang || '',
          remote: !!v.remote,
        })),
      }))
      .catch((err) => sendResponse({ ok: false, reason: err?.message || 'voices_failed' }));
    return true;
  }

  if (msg.type === 'SPEAK_TEXT') {
    const text = msg?.payload?.text || '';
    const options = {
      voiceName: msg?.payload?.voiceName || '',
      rate: msg?.payload?.rate,
      pitch: msg?.payload?.pitch,
      volume: msg?.payload?.volume,
    };
    requestSpeech(text, options)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, reason: err?.message || 'tts_failed' }));
    return true;
  }

  if (msg.type === 'STOP_SPEECH') {
    pendingSpeechText = '';
    pendingSpeechOptions = null;
    speakingNow = false;
    chrome.tts.stop();
    setRuntimeStatus('ready', 'Voz detenida');
    sendResponse({ ok: true });
    return;
  }
});

// Keyboard shortcuts handler
chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-translation') {
    chrome.storage.local.get(['enabled'], (stored) => {
      const newState = !(stored.enabled ?? true);
      chrome.storage.local.set({ enabled: newState }, () => {
        const message = newState ? 'Traducción activada' : 'Traducción desactivada';
        chrome.tabs.query({}, (tabs) => {
          for (const tab of tabs) {
            chrome.tabs.sendMessage(tab.id, {
              type: 'SETTINGS_CHANGED',
              payload: { enabled: newState }
            }).catch(() => {});
          }
        });
      });
    });
  }
  
  if (command === 'toggle-voice') {
    chrome.storage.local.get(['speechEnabled'], (stored) => {
      const newState = !(stored.speechEnabled ?? false);
      chrome.storage.local.set({ speechEnabled: newState }, () => {
        if (!newState) {
          chrome.tts.stop();
        }
        chrome.tabs.query({}, (tabs) => {
          for (const tab of tabs) {
            chrome.tabs.sendMessage(tab.id, {
              type: 'SETTINGS_CHANGED',
              payload: { speechEnabled: newState }
            }).catch(() => {});
          }
        });
      });
    });
  }
  
  if (command === 'open-popup') {
    chrome.action.openPopup().catch(() => {});
  }
});
