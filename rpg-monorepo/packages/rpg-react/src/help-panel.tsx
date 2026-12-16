import type { ReactNode } from 'react';

import { useTranslate } from './i18n-context';
import { Button, Panel } from './ui-kit';

export interface HelpSection {
  id?: string;
  title: string;
  items: string[];
}

export interface HelpPanelProps {
  title: string;
  subtitle?: string;
  sections: HelpSection[];
  footer?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
}

/** 通用帮助/手册面板：分节展示操作说明，可嵌入菜单、弹窗或自定义界面 */
export function HelpPanel({
  title,
  subtitle,
  sections,
  footer,
  onClose,
  closeLabel,
  className,
}: HelpPanelProps) {
  const t = useTranslate();
  return (
    <Panel className={`rpg-help-panel${className ? ` ${className}` : ''}`}>
      <header className="rpg-help-head">
        <div>
          <p className="rpg-menu-kicker">GUIDE</p>
          <h2>{t(title)}</h2>
          {subtitle ? <p className="rpg-help-subtitle">{t(subtitle)}</p> : null}
        </div>
        {onClose ? (
          <Button variant="ghost" onClick={onClose}>
            {t(closeLabel ?? '关闭')} <kbd>Esc</kbd>
          </Button>
        ) : null}
      </header>
      <div className="rpg-help-sections">
        {sections.map((section, index) => (
          <section
            key={section.id ?? section.title}
            className="rpg-help-section"
            aria-labelledby={`rpg-help-${index}`}
          >
            <h3 id={`rpg-help-${index}`}>{t(section.title)}</h3>
            <ul>
              {section.items.map((item) => (
                <li key={item}>{t(item)}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {footer ? <footer className="rpg-help-footer">{footer}</footer> : null}
    </Panel>
  );
}
