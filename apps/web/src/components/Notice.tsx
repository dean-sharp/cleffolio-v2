import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';

interface NoticeProps {
  /** `attention` is for something the user should act on. */
  tone?: 'info' | 'attention';
  title: string;
  children?: ReactNode;
  onDismiss?: () => void;
}

export function Notice({ tone = 'info', title, children, onDismiss }: NoticeProps) {
  const { t } = useTranslation();
  return (
    <div className={`notice notice-${tone}`} role={tone === 'attention' ? 'alert' : 'status'}>
      {tone === 'attention' && <Icon name="attention" />}
      <div className="notice-text">
        <strong>{title}</strong>
        {children && <div>{children}</div>}
      </div>
      {onDismiss && (
        <IconButton
          icon="close"
          label={t('common.dismissNoticeButtonLabel', { noticeTitle: title })}
          onClick={onDismiss}
        />
      )}
    </div>
  );
}
