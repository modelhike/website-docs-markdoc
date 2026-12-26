export function createLabSession() {
  const worker = new Worker('/lab-assets/worker.js');
  const pending = new Map();
  let lastId = 0;

  function rejectAll(error) {
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    pending.clear();
  }

  worker.addEventListener('message', ({ data }) => {
    const request = pending.get(data.requestId);
    if (!request) return;
    clearTimeout(request.timer);
    pending.delete(data.requestId);
    if (data.status === 'ok') {
      request.resolve(data);
    } else {
      request.reject(new Error(data.error || (data.status === 'timeout' ? 'Verification exceeded the time budget. Try smaller bounds.' : 'The check was interrupted.')));
    }
  });

  worker.addEventListener('error', () => rejectAll(new Error('The ModelHike worker could not load. Reload or run the check again.')));

  function request(method, payload) {
    const requestId = ++lastId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error('ModelHike did not respond in time. Try again with smaller bounds.'));
      }, 20000);
      pending.set(requestId, { resolve, reject, timer });
      worker.postMessage({ protocolVersion: 1, requestId, method, budgetMs: 9000, ...payload });
    });
  }

  const ready = request('init');

  async function call(method, payload) {
    await ready;
    const { result } = await request(method, payload);
    if (result?.error) throw new Error(result.error);
    return result;
  }

  function blueprintOptions(requested, path) {
    let options = requested ? `blueprint=${requested}\n` : '';
    if (path) options += `file=${path}\n`;
    return options;
  }

  return {
    async check(modelBytes, optionsText) {
      const parse = await call('parse', { modelBytes });
      if ((parse.diagnostics || []).some(({ severity }) => ['error', 'warning'].includes(String(severity).toLowerCase()))) {
        return { parse, blueprint: null, blueprintError: null, verification: null, explain: null, simulation: null };
      }
      let blueprint = null;
      let blueprintError = null;
      try {
        blueprint = await call('blueprint', { modelBytes });
      } catch (failure) {
        blueprintError = failure.message;
      }
      const verification = await call('verify', { modelBytes, optionsText });
      const explain = await call('explain', { modelBytes });
      const simulation = await call('step', { modelBytes, eventsText: '' });
      return { parse, blueprint, blueprintError, verification, explain, simulation };
    },
    blueprint(modelBytes, requested) {
      return call('blueprint', { modelBytes, optionsText: blueprintOptions(requested) });
    },
    blueprintFile(modelBytes, requested, path) {
      return call('blueprint-file', { modelBytes, optionsText: blueprintOptions(requested, path) });
    },
    step(modelBytes, eventsText) {
      return call('step', { modelBytes, eventsText });
    },
    api(modelBytes, apiRequest, reset, blueprintName) {
      return call('api', { modelBytes, optionsText: `blueprint=${blueprintName || 'playground-mock-backend-js'}\n`, apiRequest, reset: Boolean(reset) });
    },
    async ui(modelBytes, blueprintName) {
      const name = blueprintName || 'playground-mock-ui-js';
      const optionsText = `blueprint=${name}\n`;
      const metadata = await call('blueprint', { modelBytes, optionsText });
      const files = {};
      for (const name of ['index.html', 'ui.js', 'styles.css']) {
        const match = (metadata.files || []).find((file) => file.path.endsWith('/' + name));
        const path = match ? match.path : name;
        const file = await call('blueprint-file', { modelBytes, optionsText: `${optionsText}file=${path}\n` });
        files[name] = file.content;
      }
      return { metadata, files };
    },
    close() {
      worker.terminate();
      rejectAll(new Error('The model check was closed.'));
    },
  };
}
