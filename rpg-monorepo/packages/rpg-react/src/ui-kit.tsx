import type { CSSProperties, ReactNode } from 'react';

import type { Element, ItemKind, NotificationView, Stats } from '@sylvie/types';

import { useRpgAssets } from './assets-context';
import { useTranslate } from './i18n-context';

export const ELEMENT_LABEL: Record<Element, string> = {
  physical: '物理',
  fire: '火',
  ice: '冰',
  thunder: '雷',
  holy: '光',
  dark: '暗',
};

export const STAT_LABEL: Record<keyof Stats, string> = {
  maxHp: '最大 HP',
  maxMp: '最大 MP',
  attack: '攻击力',
  defense: '防御力',
  magic: '魔力',
  spirit: '魔防',
  speed: '速度',
  luck: '幸运',
};

export const KIND_LABEL: Record<ItemKind, string> = {
  consumable: '消耗品',
  weapon: '武器',
  armor: '防具',
  accessory: '饰品',
  key: '关键道具',
  material: '素材',
  fish: '鱼类',
};

export function Icon({
  name,
  size = 28,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const { iconUrl } = useRpgAssets();
  return (
    <img
      className={`rpg-icon ${className ?? ''}`}
      src={iconUrl(name)}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  );
}

export function Portrait({
  name,
  size = 64,
  className,
}: {
  name: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const { portraitUrl } = useRpgAssets();
  return (
    <img
      className={`rpg-portrait ${className ?? ''}`}
      src={portraitUrl(name)}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  );
}

export function Bar({
  value,
  max,
  tone = 'hp',
  label,
  compact = false,
}: {
  value: number;
  max: number;
  tone?: 'hp' | 'mp' | 'exp' | 'quest';
  label?: string;
  compact?: boolean;
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className={`rpg-bar-wrap ${compact ? 'is-compact' : ''}`}>
      {label ? (
        <div className="rpg-bar-label">
          <span>{label}</span>
          <span>
            {Math.max(0, Math.round(value))} / {Math.round(max)}
          </span>
        </div>
      ) : null}
      <div className={`rpg-bar rpg-bar-${tone}`}>
        <span style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}

export function Button({
  children,
  onClick,
  disabled,
  variant = 'default',
  className,
  style,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
  className?: string;
  style?: CSSProperties;
  title?: string;
}) {
  return (
    <button
      type="button"
      className={`rpg-button rpg-button-${variant} ${className ?? ''}`}
      onClick={onClick}
      disabled={disabled}
      style={style}
      title={title}
    >
      {children}
    </button>
  );
}

export function Panel({
  title,
  children,
  className,
  actions,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
}) {
  return (
    <section className={`rpg-panel ${className ?? ''}`}>
      {title || actions ? (
        <header className="rpg-panel-head">
          <h3>{title}</h3>
          {actions ? <div className="rpg-panel-actions">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div className="rpg-modal-backdrop" role="presentation">
      <div className={`rpg-modal ${wide ? 'is-wide' : ''}`}>
        <header className="rpg-modal-head">
          <h2>{title}</h2>
          <button type="button" className="rpg-modal-close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>
        <div className="rpg-modal-body">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  message,
  confirmLabel = '确定',
  cancelLabel = '取消',
  onConfirm,
  onCancel,
}: {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="rpg-modal-backdrop" role="presentation">
      <div className="rpg-modal rpg-confirm">
        <p>{message}</p>
        <div className="rpg-confirm-actions">
          <Button onClick={onCancel} variant="ghost">
            {cancelLabel}
          </Button>
          <Button onClick={onConfirm} variant="primary">
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Toast({ notification }: { notification: NotificationView }) {
  return (
    <div key={notification.id} className={`rpg-toast rpg-toast-${notification.tone}`} role="status">
      <span className="rpg-toast-dot" />
      {notification.text}
    </div>
  );
}

export function formatPlaytime(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const secs = value % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDate(timestamp: number): string {
  if (!timestamp) {
    return '';
  }
  try {
    return new Date(timestamp).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function statBonuses(
  stats: Partial<Stats> | undefined,
  translate: (key: string) => string = (key) => key,
): string {
  if (!stats) {
    return '';
  }
  return (Object.entries(stats) as [keyof Stats, number][])
    .filter(([, value]) => value !== 0)
    .map(
      ([key, value]) =>
        `${translate(STAT_LABEL[key])} ${value > 0 ? '+' : ''}${value}`,
    )
    .join(translate('，'));
}

export function StatRows({ stats }: { stats: Stats }) {
  const t = useTranslate();
  return (
    <div className="rpg-stat-grid">
      {(Object.keys(STAT_LABEL) as (keyof Stats)[]).map((key) => (
        <div className="rpg-stat-row" key={key}>
          <span>{t(STAT_LABEL[key])}</span>
          <strong>{stats[key]}</strong>
        </div>
      ))}
    </div>
  );
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return <div className="rpg-empty">{children}</div>;
}
