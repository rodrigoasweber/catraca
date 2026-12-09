/** "100", "100,00", "1.234,56", "150.5" → centavos (inteiro) ou null. */
export function parseReais(input) {
  if (input === undefined || input === null) return null;
  let s = String(input).trim().replace(/^R\$\s*/i, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** 35000 → "R$ 350,00" */
export function formatCents(cents) {
  const n = Number(cents) || 0;
  const reais = Math.floor(Math.abs(n) / 100);
  const c = String(Math.abs(n) % 100).padStart(2, '0');
  const withDots = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${n < 0 ? '-' : ''}R$ ${withDots},${c}`;
}

/** 35000 → "350,00" (para inputs de formulário) */
export function centsToInput(cents) {
  return formatCents(cents).replace('R$ ', '').replace(/\./g, '');
}
