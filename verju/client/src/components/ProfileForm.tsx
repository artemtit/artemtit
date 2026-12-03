import { AVATARS, NAME_MAX_LENGTH, type AvatarId } from '@vnv/shared';
import { Avatar } from './Avatar';

interface ProfileFormProps {
  name: string;
  avatar: AvatarId;
  onName: (v: string) => void;
  onAvatar: (v: AvatarId) => void;
  autoFocus?: boolean;
}

export function ProfileForm({ name, avatar, onName, onAvatar, autoFocus = false }: ProfileFormProps) {
  return (
    <div className="profile-form">
      <label className="field">
        <span className="field__label">Ваше имя за столом</span>
        <input
          className="input"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          placeholder="Например, Ваня"
          autoFocus={autoFocus}
          autoComplete="nickname"
          enterKeyHint="done"
          onChange={(e) => onName(e.target.value)}
        />
      </label>
      <div className="field">
        <span className="field__label">Аватар</span>
        <div className="avatar-grid" role="radiogroup" aria-label="Аватар">
          {AVATARS.map((a) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={avatar === a.id}
              className={`avatar-choice ${avatar === a.id ? 'avatar-choice--on' : ''}`}
              onClick={() => onAvatar(a.id)}
            >
              <Avatar avatar={a.id} size={46} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
