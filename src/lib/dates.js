// O produto usa horário de Brasília fixo (-03:00). Fora de escopo: fuso configurável.
const OFFSET = '-03:00';
const OFFSET_MS = -3 * 60 * 60 * 1000;

/** "2027-01-10T21:00" (datetime-local, horário de Brasília) ou ISO com offset → Date | null */
export function parseLocalDateTime(input) {
  if (!input) return null;
  const s = String(input).trim();
  let iso = s;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) iso = s + OFFSET;
  else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(s)) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  // Rejeita datas inexistentes (ex.: 30/02) que o Date "rolaria" para o mês seguinte.
  const [y, m, day] = s.slice(0, 10).split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, day));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== day) return null;
  const [hh, mm] = s.slice(11, 16).split(':').map(Number);
  if (hh > 23 || mm > 59) return null;
  return d;
}

function shifted(date) {
  return new Date(new Date(date).getTime() + OFFSET_MS);
}

/** Date → "2026-12-05T21:00:00-03:00" */
export function toIsoBrt(date) {
  return shifted(date).toISOString().slice(0, 19) + OFFSET;
}

/** Date → "2026-12-05T21:00" (valor de input datetime-local) */
export function toInputValue(date) {
  return shifted(date).toISOString().slice(0, 16);
}

/** Date → "05/12/2026 21:00" */
export function formatDateTime(date) {
  const s = shifted(date).toISOString();
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`;
}
