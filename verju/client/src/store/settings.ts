import { create } from 'zustand';
import { AVATARS, isAvatarId, sanitizeName, type AvatarId } from '@vnv/shared';

const KEY = 'vnv.settings.v1';

export interface Settings {
  sound: boolean;
  volume: number;
  animations: boolean;
  name: string;
  avatar: AvatarId;
}

interface SettingsStore extends Settings {
  update(patch: Partial<Settings>): void;
}

function load(): Settings {
  const randomAvatar = AVATARS[Math.floor(Math.random() * AVATARS.length)]?.id ?? 'fox';
  const defaults: Settings = { sound: true, volume: 0.7, animations: true, name: '', avatar: randomAvatar };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults;
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      sound: typeof s.sound === 'boolean' ? s.sound : defaults.sound,
      volume: typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1 ? s.volume : defaults.volume,
      animations: typeof s.animations === 'boolean' ? s.animations : defaults.animations,
      name: typeof s.name === 'string' ? sanitizeName(s.name) : '',
      avatar: isAvatarId(s.avatar) ? s.avatar : defaults.avatar,
    };
  } catch {
    return defaults;
  }
}

export const useSettings = create<SettingsStore>((set, get) => ({
  ...load(),
  update(patch) {
    set(patch);
    const { sound, volume, animations, name, avatar } = get();
    localStorage.setItem(KEY, JSON.stringify({ sound, volume, animations, name, avatar }));
  },
}));
