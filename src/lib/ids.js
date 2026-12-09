import { randomBytes, randomInt } from 'node:crypto';

const B32 = 'abcdefghijkmnpqrstuvwxyz23456789';

/** ID com prefixo, ex.: evt_k3m9p2xq7a */
export function newId(prefix, len = 10) {
  let s = '';
  for (let i = 0; i < len; i++) s += B32[randomInt(B32.length)];
  return `${prefix}_${s}`;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Código de ingresso: 8 caracteres maiúsculos sem ambíguos (0/O, 1/I). */
export function newTicketCode() {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function newToken() {
  return randomBytes(32).toString('base64url');
}
