/**
 * translator.js — Translation module.
 * Uses background service worker to call translation API.
 */

// eslint-disable-next-line no-unused-vars
const Translator = (() => {
  function sendMessage(message) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(response);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async function apiTranslate(text) {
    const response = await sendMessage({
      type: 'TRANSLATE_TEXT',
      payload: { text, source: 'en', target: 'es' },
    });

    if (!response?.ok || !response.translated) {
      throw new Error(response?.error || 'translation_failed');
    }

    return response.translated;
  }

  const activeTranslate = apiTranslate;

  // Translation queue: max 2 concurrent, cancel stale requests
  let currentId = 0;
  let running = 0;
  const MAX_CONCURRENT = 2;
  const queue = [];

  function enqueue(text) {
    const id = ++currentId;
    return new Promise((resolve, reject) => {
      queue.push({ id, text, resolve, reject });
      flush();
    });
  }

  function flush() {
    while (running < MAX_CONCURRENT && queue.length > 0) {
      const job = queue.shift();
      // If a newer job exists, skip stale ones
      if (job.id < currentId && queue.length > 0) {
        job.reject(new Error('stale'));
        continue;
      }
      running++;
      activeTranslate(job.text)
        .then((result) => {
          // Only resolve if this job is still current
          if (job.id < currentId && queue.length > 0) {
            job.reject(new Error('stale'));
          } else {
            job.resolve(result);
          }
        })
        .catch(job.reject)
        .finally(() => {
          running--;
          flush();
        });
    }
  }

  /** Cancel all pending jobs and reset */
  function cancelAll() {
    currentId++;
    while (queue.length) {
      queue.shift().reject(new Error('cancelled'));
    }
  }

  return { translate: enqueue, cancelAll };
})();
