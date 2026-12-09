/** Processos em segundo plano (ex.: worker do gateway). Cada feature registra o seu em register(app). */
const starters = new Map();
const stoppers = [];

export function registerBackground(id, start) {
  starters.set(id, start);
}

export function startBackground() {
  stopBackground();
  for (const start of starters.values()) {
    const stop = start();
    if (typeof stop === 'function') stoppers.push(stop);
  }
}

export function stopBackground() {
  while (stoppers.length) stoppers.pop()();
}
