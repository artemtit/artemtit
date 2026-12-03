import { NAME_MAX_LENGTH, NAME_MIN_LENGTH, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './constants';

/** Убирает управляющие символы, схлопывает пробелы. */
export function sanitizeName(raw: string): string {
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX_LENGTH);
}

export function isValidName(raw: string): boolean {
  const name = sanitizeName(raw);
  return name.length >= NAME_MIN_LENGTH && name.length <= NAME_MAX_LENGTH;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  return true;
}
