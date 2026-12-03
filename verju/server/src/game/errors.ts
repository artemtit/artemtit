import type { ErrorCode } from '@vnv/shared';

export class GameError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'GameError';
  }
}

export const fail = (code: ErrorCode, message: string): never => {
  throw new GameError(code, message);
};
