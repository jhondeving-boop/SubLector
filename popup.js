(() => {
  'use strict';

  // --- DOM Elements ---
  const enabledEl = document.getElementById('enabled');
  const bilingualEl = document.getElementById('bilingual');
  const speechEnabledEl = document.getElementById('speechEnabled');
  const showOverlayEl = document.getElementById('showOverlay');
  const hideNativeCaptionsEl = document.getElementById('hideNativeCaptions');
  const fontSizeEl = document.getElementById('fontSize');
  const fontSizeValueEl = document.getElementById('fontSizeValue');
  const positionEl = document.getElementById('position');
  const opacityEl = document.getElementById('opacity');
  const opacityValueEl = document.getElementById('opacityValue');
  const voiceNameEl = document.getElementById('voiceName');
  const speechRateEl = document.getElementById('speechRate');
  const speechRateValueEl = document.getElementById('speechRateValue');
  const speechVolumeEl = document.getElementById('speechVolume');
  const speechVolumeValueEl = document.getElementById('speechVolumeValue');
  const speechPitchEl = document.getElementById('speechPitch');
  const speechPitchValueEl = document.getElementById('speechPitchValue');
  
  // Premium Elements
  const themeEl = document.getElementById('theme');
  const verticalOffsetEl = document.getElementById('verticalOffset');
  const verticalOffsetValueEl = document.getElementById('verticalOffsetValue');
  const glossaryExportEl = document.getElementById('glossaryExport');
  const glossaryImportEl = document.getElementById('glossaryImport');
  const glossaryFileInputEl = document.getElementById('glossaryFileInput');
  
  const testOverlayEl = document.getElementById('testOverlay');
  const testVoiceEl = document.getElementById('testVoice');
  const restartDetectorEl = document.getElementById('restartDetector');
  
  const statusDotEl = document.getElementById('statusDot');
  const runtimeStateEl = document.getElementById('runtimeState');
  const statusEl = document.getElementById('status');

  // Tab Elements
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  // Glossary Elements
  const glossaryEnEl = document.getElementById('glossaryEn');
  const glossaryEsEl = document.getElementById('glossaryEs');
  const glossaryAddEl = document.getElementById('glossaryAdd');
  const glossaryListEl = document.getElementById('glossaryList');
  const glossaryCountEl = document.getElementById('glossaryCount');

  const defaults = {
    enabled: true,
    bilingual: false,
    speechEnabled: false,
    showOverlay: true,
    hideNativeCaptions: false,
    fontSize: 20,
    position: 'auto',
    opacity: 92,
    speechRate: 1,
    speechPitch: 1,
    speechVolume: 1,
    voiceName: '',
    customGlossary: [],
    theme: 'glass',
    verticalOffset: 15,
  };

  let customGlossary = [];

  // --- Helper Functions ---
  let lastStatusTimeout = null;
  
  function setStatus(text) {
    statusEl.textContent = text;
    // Clear status text after 3 seconds
    clearTimeout(lastStatusTimeout);
    lastStatusTimeout = setTimeout(() => {
      if (statusEl.textContent === text) {
        statusEl.textContent = '';
      }
    }, 3000);
  }

  function showToast(message, type = 'info', duration = 3000) {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    
    setTimeout(() => {
      toast.classList.add('removing');
      setTimeout(() => {
        toast.remove();
      }, 250);
    }, duration);
  }

  function updateMeters() {
    fontSizeValueEl.textContent = `${fontSizeEl.value}px`;
    opacityValueEl.textContent = `${opacityEl.value}%`;
    speechRateValueEl.textContent = `${Number(speechRateEl.value).toFixed(2)}x`;
    speechVolumeValueEl.textContent = `${Math.round(Number(speechVolumeEl.value) * 100)}%`;
    speechPitchValueEl.textContent = `${Number(speechPitchEl.value).toFixed(2)}x`;
    verticalOffsetValueEl.textContent = `${verticalOffsetEl.value}%`;
  }

  function currentSettings() {
    return {
      enabled: enabledEl.checked,
      bilingual: bilingualEl.checked,
      speechEnabled: speechEnabledEl.checked,
      showOverlay: showOverlayEl.checked,
      hideNativeCaptions: hideNativeCaptionsEl.checked,
      fontSize: Number(fontSizeEl.value),
      position: positionEl.value,
      opacity: Number(opacityEl.value),
      speechRate: Number(speechRateEl.value),
      speechPitch: Number(speechPitchEl.value),
      speechVolume: Number(speechVolumeEl.value),
      voiceName: voiceNameEl.value,
      theme: themeEl.value,
      verticalOffset: Number(verticalOffsetEl.value),
    };
  }

  function sendSettingsChanged(payload) {
    try {
      chrome.runtime.sendMessage({ type: 'SETTINGS_CHANGED', payload }, () => {
        if (chrome.runtime.lastError) {
          setStatus('Configuración guardada. Recarga la pestaña del video.');
        }
      });
    } catch {
      setStatus('Configuración guardada localmente.');
    }
  }

  // --- Tab Switching with lazy-loading ---
  let voicesLoaded = false;
  
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.tab;
      tabButtons.forEach((b) => b.classList.remove('active'));
      tabContents.forEach((c) => c.classList.remove('active'));

      btn.classList.add('active');
      const targetContent = document.getElementById(`tab-${tabId}`);
      if (targetContent) targetContent.classList.add('active');
      
      // Lazy-load voices when voice tab is opened
      if (tabId === 'voice' && !voicesLoaded) {
        voicesLoaded = true;
        setTimeout(() => {
          loadVoices(voiceNameEl.value);
        }, 100);
      }
    });
  });

  // --- Glossary Management with Virtual Scrolling ---
  const GLOSSARY_ITEMS_PER_PAGE = 15;
  let glossaryPage = 0;

  function renderGlossary() {
    glossaryListEl.innerHTML = '';
    glossaryCountEl.textContent = String(customGlossary.length);

    if (!customGlossary.length) {
      glossaryListEl.innerHTML = '<div class="glossary-empty">No hay términos personalizados aún.</div>';
      return;
    }

    // Virtual scrolling: render only visible items
    const startIdx = glossaryPage * GLOSSARY_ITEMS_PER_PAGE;
    const endIdx = startIdx + GLOSSARY_ITEMS_PER_PAGE;
    const visibleItems = customGlossary.slice(startIdx, endIdx);

    visibleItems.forEach((item, index) => {
      const actualIndex = startIdx + index;
      const itemEl = document.createElement('div');
      itemEl.className = 'glossary-item';

      const wordsEl = document.createElement('div');
      wordsEl.className = 'glossary-words';

      const enSpan = document.createElement('span');
      enSpan.className = 'glossary-en';
      enSpan.textContent = item.english || '';
      enSpan.title = item.english || '';

      const arrowSpan = document.createElement('span');
      arrowSpan.className = 'glossary-arrow';
      arrowSpan.textContent = '➔';

      const esSpan = document.createElement('span');
      esSpan.className = 'glossary-es';
      esSpan.textContent = item.spanish || '';
      esSpan.title = item.spanish || '';

      wordsEl.appendChild(enSpan);
      wordsEl.appendChild(arrowSpan);
      wordsEl.appendChild(esSpan);

      const delBtn = document.createElement('button');
      delBtn.className = 'glossary-del';
      delBtn.textContent = '×';
      delBtn.title = 'Eliminar término';
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => deleteGlossaryItem(actualIndex));

      itemEl.appendChild(wordsEl);
      itemEl.appendChild(delBtn);
      glossaryListEl.appendChild(itemEl);
    });

    // Add pagination if needed
    if (customGlossary.length > GLOSSARY_ITEMS_PER_PAGE) {
      const paginationEl = document.createElement('div');
      paginationEl.className = 'glossary-pagination';
      
      const totalPages = Math.ceil(customGlossary.length / GLOSSARY_ITEMS_PER_PAGE);
      
      if (glossaryPage > 0) {
        const prevBtn = document.createElement('button');
        prevBtn.textContent = '← Anterior';
        prevBtn.className = 'glossary-page-btn';
        prevBtn.addEventListener('click', () => {
          glossaryPage--;
          renderGlossary();
        });
        paginationEl.appendChild(prevBtn);
      }
      
      const pageInfo = document.createElement('span');
      pageInfo.className = 'glossary-page-info';
      pageInfo.textContent = `${glossaryPage + 1}/${totalPages}`;
      paginationEl.appendChild(pageInfo);
      
      if (glossaryPage < totalPages - 1) {
        const nextBtn = document.createElement('button');
        nextBtn.textContent = 'Siguiente →';
        nextBtn.className = 'glossary-page-btn';
        nextBtn.addEventListener('click', () => {
          glossaryPage++;
          renderGlossary();
        });
        paginationEl.appendChild(nextBtn);
      }
      
      glossaryListEl.appendChild(paginationEl);
    }
  }

  async function addGlossaryItem() {
    const english = glossaryEnEl.value.trim();
    const spanish = glossaryEsEl.value.trim();

    if (!english || !spanish) {
      showToast('Completa ambos campos (Inglés y Español).', 'warning');
      return;
    }

    const alreadyExists = customGlossary.some(
      (item) => String(item.english).toLowerCase() === english.toLowerCase()
    );

    if (alreadyExists) {
      showToast(`"${english}" ya está en el glosario.`, 'warning');
      return;
    }

    customGlossary.push({ english, spanish });
    await chrome.storage.local.set({ customGlossary });

    glossaryEnEl.value = '';
    glossaryEsEl.value = '';
    renderGlossary();
    showToast('Palabra agregada correctamente.', 'success');
  }

  async function deleteGlossaryItem(index) {
    customGlossary.splice(index, 1);
    await chrome.storage.local.set({ customGlossary });
    renderGlossary();
    showToast('Palabra eliminada.', 'success');
  }

  // --- Glossary Export / Import ---
  function exportGlossary() {
    if (!customGlossary.length) {
      showToast('El glosario está vacío.', 'warning');
      return;
    }
    try {
      const dataStr = JSON.stringify(customGlossary, null, 2);
      const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
      
      const linkElement = document.createElement('a');
      linkElement.setAttribute('href', dataUri);
      linkElement.setAttribute('download', 'glosario_traductor_fm.json');
      linkElement.click();
      showToast('Glosario exportado con éxito.', 'success');
    } catch (err) {
      showToast('Error al exportar glosario.', 'error');
    }
  }

  function triggerImport() {
    glossaryFileInputEl.click();
  }

  function handleImport(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const imported = JSON.parse(e.target.result);
        if (!Array.isArray(imported)) {
          throw new Error('El archivo debe contener un listado válido.');
        }

        let added = 0;
        imported.forEach((item) => {
          if (item.english && item.spanish) {
            const exists = customGlossary.some(
              (x) => String(x.english).toLowerCase() === String(item.english).toLowerCase()
            );
            if (!exists) {
              customGlossary.push({
                english: item.english.trim(),
                spanish: item.spanish.trim(),
              });
              added++;
            }
          }
        });

        await chrome.storage.local.set({ customGlossary });
        renderGlossary();
        showToast(`Glosario importado. +${added} palabras.`, 'success');
        glossaryFileInputEl.value = '';
      } catch (err) {
        showToast('Error al cargar JSON. Valida que el formato sea correcto.', 'error');
      }
    };
    reader.readAsText(file);
  }

  glossaryAddEl.addEventListener('click', addGlossaryItem);
  
  [glossaryEnEl, glossaryEsEl].forEach((input) => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') addGlossaryItem();
    });
  });

  glossaryExportEl.addEventListener('click', exportGlossary);
  glossaryImportEl.addEventListener('click', triggerImport);
  glossaryFileInputEl.addEventListener('change', handleImport);

  // --- Core Action Procedures ---
  async function sendTestOverlay() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    if (!activeTab?.id) {
      showToast('Abre la pestaña del video compatible primero.', 'warning');
      return;
    }

    chrome.tabs.sendMessage(activeTab.id, { type: 'TEST_OVERLAY' }, () => {
      if (chrome.runtime.lastError) {
        showToast('Reproduce un video compatible y vuelve a intentar.', 'warning');
        return;
      }
      showToast('Subtítulo de prueba mostrado.', 'success');
    });
  }

  async function sendTestVoice() {
    const settings = currentSettings();
    chrome.runtime.sendMessage({
      type: 'SPEAK_TEXT',
      payload: {
        text: 'Voz seleccionada correctamente. Todo listo.',
        voiceName: settings.voiceName,
        rate: settings.speechRate,
        pitch: settings.speechPitch,
        volume: settings.speechVolume,
      },
    }, (response) => {
      if (chrome.runtime.lastError) {
        showToast(`Voz no disponible: ${chrome.runtime.lastError.message}`, 'error');
        return;
      }
      if (!response?.ok) {
        showToast(`Error de voz: ${response?.reason || 'desconocido'}`, 'error');
        return;
      }
      showToast('Prueba de voz reproducida.', 'success');
    });
  }

  async function sendRestartDetector() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    if (!activeTab?.id) {
      showToast('Abre la pestaña del video compatible.', 'warning');
      return;
    }

    chrome.tabs.sendMessage(activeTab.id, { type: 'RESTART_DETECTOR' }, () => {
      if (chrome.runtime.lastError) {
        showToast('Reproduce un video compatible primero.', 'warning');
        return;
      }
      showToast('Detector de video reiniciado.', 'success');
    });
  }

  async function loadVoices(selected = '') {
    chrome.runtime.sendMessage({ type: 'GET_TTS_VOICES' }, (response) => {
      const voices = Array.isArray(response?.voices) ? response.voices : [];
      const spanishVoices = voices.filter((v) => String(v.lang || '').toLowerCase().startsWith('es'));
      const list = spanishVoices.length ? spanishVoices : voices;

      voiceNameEl.innerHTML = '';
      const autoOption = document.createElement('option');
      autoOption.value = '';
      autoOption.textContent = 'Auto (Idioma nativo)';
      voiceNameEl.appendChild(autoOption);

      list.slice(0, 80).forEach((voice) => {
        const option = document.createElement('option');
        option.value = voice.voiceName || '';
        option.textContent = `${voice.voiceName || 'Voz'} (${voice.lang || 'es'})`;
        voiceNameEl.appendChild(option);
      });

      // Validate selected voice exists, fallback to auto if not found
      if (selected && voices.some((v) => v.voiceName === selected)) {
        voiceNameEl.value = selected;
      } else {
        voiceNameEl.value = '';
      }
    });
  }

  function renderRuntimeStatus(status) {
    const state = status?.state || 'idle';
    const detail = status?.detail || 'Listo';
    runtimeStateEl.textContent = `Estado: ${detail || state}`;

    // Update pulsing status dot colors
    statusDotEl.className = 'status-dot';
    if (state === 'speaking') {
      statusDotEl.classList.add('speaking');
    } else if (state === 'ready') {
      statusDotEl.classList.add('active');
    } else if (state === 'paused' || state === 'idle') {
      statusDotEl.classList.add('paused');
    } else if (state === 'error') {
      statusDotEl.classList.add('error');
    } else if (state === 'detecting' || state === 'translating') {
      statusDotEl.classList.add('active');
    }
  }

  function readRuntimeStatus() {
    chrome.runtime.sendMessage({ type: 'GET_RUNTIME_STATUS' }, (response) => {
      if (!response?.ok) return;
      renderRuntimeStatus(response.runtimeStatus);
    });
  }

  // --- Initializer ---
  async function init() {
    try {
      const data = await chrome.storage.local.get(Object.keys(defaults));
      const settings = { ...defaults, ...data };

      enabledEl.checked = settings.enabled;
      bilingualEl.checked = settings.bilingual;
      speechEnabledEl.checked = settings.speechEnabled;
      showOverlayEl.checked = settings.showOverlay;
      hideNativeCaptionsEl.checked = settings.hideNativeCaptions;
      fontSizeEl.value = String(settings.fontSize);
      positionEl.value = settings.position;
      opacityEl.value = String(settings.opacity);
      speechRateEl.value = String(settings.speechRate);
      speechPitchEl.value = String(settings.speechPitch);
      speechVolumeEl.value = String(settings.speechVolume);
      voiceNameEl.value = settings.voiceName || '';
      
      themeEl.value = settings.theme || 'glass';
      verticalOffsetEl.value = String(settings.verticalOffset || 15);
      
      customGlossary = settings.customGlossary || [];
      renderGlossary();

      // Voces se cargarán lazy cuando el usuario abra la pestaña de voz
      // await loadVoices(settings.voiceName);
      updateMeters();

      readRuntimeStatus();
    } catch (err) {
      console.warn('[FM Popup] Init failed, loaded defaults:', err);
      enabledEl.checked = defaults.enabled;
      bilingualEl.checked = defaults.bilingual;
      speechEnabledEl.checked = defaults.speechEnabled;
      showOverlayEl.checked = defaults.showOverlay;
      hideNativeCaptionsEl.checked = defaults.hideNativeCaptions;
      fontSizeEl.value = String(defaults.fontSize);
      positionEl.value = defaults.position;
      opacityEl.value = String(defaults.opacity);
      speechRateEl.value = String(defaults.speechRate);
      speechPitchEl.value = String(defaults.speechPitch);
      speechVolumeEl.value = String(defaults.speechVolume);
      voiceNameEl.value = defaults.voiceName || '';
      
      themeEl.value = defaults.theme;
      verticalOffsetEl.value = String(defaults.verticalOffset);
      
      customGlossary = [];
      renderGlossary();

      // Voces se cargarán lazy cuando el usuario abra la pestaña de voz
      // loadVoices(defaults.voiceName).catch(() => {});
      updateMeters();
    }
  }

  async function persistAndBroadcast() {
    const settings = currentSettings();
    await chrome.storage.local.set(settings);
    sendSettingsChanged(settings);
  }

  // --- Event Listeners ---
  enabledEl.addEventListener('change', persistAndBroadcast);
  bilingualEl.addEventListener('change', persistAndBroadcast);
  speechEnabledEl.addEventListener('change', persistAndBroadcast);
  showOverlayEl.addEventListener('change', persistAndBroadcast);
  hideNativeCaptionsEl.addEventListener('change', persistAndBroadcast);
  positionEl.addEventListener('change', persistAndBroadcast);
  
  themeEl.addEventListener('change', persistAndBroadcast);

  fontSizeEl.addEventListener('input', updateMeters);
  opacityEl.addEventListener('input', updateMeters);
  speechRateEl.addEventListener('input', updateMeters);
  speechVolumeEl.addEventListener('input', updateMeters);
  speechPitchEl.addEventListener('input', updateMeters);
  verticalOffsetEl.addEventListener('input', updateMeters);

  fontSizeEl.addEventListener('change', persistAndBroadcast);
  opacityEl.addEventListener('change', persistAndBroadcast);
  speechRateEl.addEventListener('change', persistAndBroadcast);
  speechVolumeEl.addEventListener('change', persistAndBroadcast);
  speechPitchEl.addEventListener('change', persistAndBroadcast);
  verticalOffsetEl.addEventListener('change', persistAndBroadcast);

  // Auto preview on voice selection
  voiceNameEl.addEventListener('change', async () => {
    await persistAndBroadcast();
    setTimeout(() => {
      sendTestVoice();
    }, 150);
  });

  testOverlayEl.addEventListener('click', () => {
    sendTestOverlay().catch(() => setStatus('Fallo al enviar subtítulo de prueba.'));
  });
  testVoiceEl.addEventListener('click', () => {
    sendTestVoice().catch(() => setStatus('Fallo al enviar prueba de voz.'));
  });
  restartDetectorEl.addEventListener('click', () => {
    sendRestartDetector().catch(() => setStatus('Fallo al reiniciar detector.'));
  });

  // Storage listener to receive runtime status updates in real-time
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes.runtimeStatus?.newValue) {
      renderRuntimeStatus(changes.runtimeStatus.newValue);
    }
  });

  init();
})();
