const scope = new URL('./', import.meta.url).href;
const scriptURL = new URL('sw.js', scope).href;
const monitored = new WeakMap();
let workers, registration, check, state, notify, lastCheck = 0;

try {
  if (window.isSecureContext) workers = navigator.serviceWorker;
} catch {
  // A browser privacy setting may deny access to the serviceWorker getter.
}

function report(next) {
  if (state !== next) {
    state = next;
    notify?.(next);
  }
  return state;
}

function monitor(worker) {
  if (monitored.has(worker)) return monitored.get(worker);
  const result = new Promise(resolve => {
    function changed() {
      if (worker.state === 'installed' && registration.active) {
        resolve(report('available'));
      } else if (worker.state === 'activated') {
        resolve(report('ready'));
      } else if (worker.state === 'redundant') {
        resolve(report(navigator.onLine ? 'error' : 'offline'));
      } else {
        report('installing');
        return;
      }
      worker.removeEventListener('statechange', changed);
    }
    worker.addEventListener('statechange', changed);
    changed();
  });
  monitored.set(worker, result);
  // A waiting worker may later activate because another window applied it.
  result.then(() => monitored.delete(worker));
  return result;
}

function progress() {
  if (registration.installing) return monitor(registration.installing);
  if (registration.waiting) return monitor(registration.waiting);
  if (registration.active?.state === 'activating') return monitor(registration.active);
  return report(registration.active ? 'ready' : 'error');
}

async function inspect(automatic) {
  if (!workers) return report('unsupported');
  lastCheck = Date.now();
  try {
    // Existing offline installations can start without fetching sw.js.
    const existing = await workers.getRegistration(scope);
    const worker = existing?.active || existing?.waiting || existing?.installing;
    const reuse = existing?.scope === scope && worker?.scriptURL === scriptURL;
    if (!reuse) report('installing');
    const next = reuse ? existing : await workers.register(scriptURL, {
      scope, updateViaCache: 'none',
    });
    if (registration !== next) {
      registration = next;
      registration.addEventListener('updatefound', progress);
    }
    if (!reuse || registration.installing || registration.waiting || !registration.active) {
      return progress();
    }
    if (!navigator.onLine) return report(automatic ? 'ready' : 'offline');
    report(automatic ? 'ready' : 'checking');
    await registration.update();
    return progress();
  } catch {
    if (registration?.waiting || registration?.installing) return progress();
    if (automatic && registration?.active) return report('ready');
    return report(navigator.onLine ? 'error' : 'offline');
  }
}

function runCheck(automatic) {
  if (state === 'applying') return Promise.resolve(state);
  check ??= inspect(automatic).finally(() => { check = undefined; });
  return check;
}

export function startUpdates(callback) {
  notify = callback;
  if (!workers) return Promise.resolve(report('unsupported'));
  workers.addEventListener('controllerchange', () => {
    // Only the window that explicitly requested activation may reload.
    if (state === 'applying') location.reload();
    else if (registration) progress();
  });
  window.addEventListener('online', () => runCheck(true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastCheck > 30 * 60 * 1000) runCheck(true);
  });
  return runCheck(true);
}

export function checkForUpdate() {
  return runCheck(false);
}

// Called by the UI after any pending edits have been saved.
export function applyUpdate() {
  const waiting = registration?.waiting;
  if (!waiting || state === 'applying') return false;
  report('applying');
  try {
    waiting.postMessage('APPLY_UPDATE');
    return true;
  } catch {
    report('error');
    return false;
  }
}
