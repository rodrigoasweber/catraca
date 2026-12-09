/** Processos em segundo plano (ex.: worker do gateway). Cada feature acrescenta o seu. */
const starters = [];
const stoppers = [];

export function registerBackground(start) {
  starters.push(start);
}

export function startBackground() {
  for (const start of starters) {
    const stop = start();
    if (typeof stop === 'function') stoppers.push(stop);
  }
}

export function stopBackground() {
  while (stoppers.length) stoppers.pop()();
}
