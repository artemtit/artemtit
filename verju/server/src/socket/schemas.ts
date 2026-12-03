import { z } from 'zod';
import {
  MAX_CARDS_PER_MOVE,
  NAME_MAX_LENGTH,
  RANKS,
  isAvatarId,
  isValidName,
  isValidRoomCode,
  normalizeRoomCode,
  type AvatarId,
} from '@vnv/shared';

export const roomCode = z
  .string()
  .max(32)
  .transform(normalizeRoomCode)
  .refine(isValidRoomCode, { message: 'Некорректный код комнаты' });

const name = z
  .string()
  .max(NAME_MAX_LENGTH * 4)
  .refine(isValidName, { message: 'Имя должно содержать от 1 до 16 символов' });

const avatar = z.custom<AvatarId>(isAvatarId, { message: 'Неизвестный аватар' });
const token = z.string().min(20).max(128);

export const profileSchema = z.object({ name, avatar });
export const joinSchema = z.object({ code: roomCode, name, avatar, token: token.optional() });
export const resumeSchema = z.object({ code: roomCode, token });
export const checkSchema = z.object({ code: roomCode });
export const readySchema = z.object({ ready: z.boolean() });
export const kickSchema = z.object({ playerId: z.string().min(1).max(64) });
export const emptySchema = z.object({}).optional();

const actionBase = {
  actionId: z.string().min(8).max(64),
  turnSeq: z.number().int().nonnegative(),
};
export const gameActionSchema = z.object(actionBase);
export const playSchema = z.object({
  ...actionBase,
  cardIds: z.array(z.string().min(1).max(16)).min(1).max(MAX_CARDS_PER_MOVE),
  rank: z.enum(RANKS),
});
