import { useGame } from '../store/game';

const LABEL = { online: 'Онлайн', connecting: 'Подключение…', offline: 'Нет связи' } as const;

export function ConnectionIndicator({ compact = false }: { compact?: boolean }) {
  const state = useGame((s) => s.connection);
  return (
    <div className={`conn conn--${state}`} title={LABEL[state]} role="status">
      <span className="conn__dot" />
      {!compact && <span className="conn__label">{LABEL[state]}</span>}
    </div>
  );
}
