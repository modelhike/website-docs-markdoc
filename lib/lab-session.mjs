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
  return {
    async check(modelBytes, optionsText) {
      await ready;
      const { result: parse } = await request('parse', { modelBytes });
      if (parse.error) throw new Error(parse.error);
      if (parse.diagnostics.some(({ severity }) => severity === 'error' || severity === 'warning')) {
        return { parse, verification: null };
      }
      const { result: verification } = await request('verify', { modelBytes, optionsText });
      if (verification.error) throw new Error(verification.error);
      return { parse, verification };
    },
    close() {
      worker.terminate();
      rejectAll(new Error('The model check was closed.'));
    },
  };
}
