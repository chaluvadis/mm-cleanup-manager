import { useEffect } from 'react';
import { FormattedMessage } from 'react-intl';
import { Button } from '@mattermost/compass-ui';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  warning: string;
  itemName: string;
  confirmText: string;
  setConfirmText: (text: string) => void;
  confirmDisabled: boolean;
  confirmLabel: string;
  cancelLabel: string;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  warning,
  itemName,
  confirmText,
  setConfirmText,
  confirmDisabled,
  confirmLabel,
  cancelLabel,
}: ConfirmDialogProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <>
      <div className="CleanupManager-ConfirmDialog__backdrop" onClick={onClose} />
      <div className="CleanupManager-ConfirmDialog__container">
        <div className="CleanupManager-ConfirmDialog__content">
          <h3 className="CleanupManager-ConfirmDialog__title">{title}</h3>
          <p className="CleanupManager-ConfirmDialog__warning">{warning}</p>
          <div className="CleanupManager-ConfirmDialog__item">
            <strong>{itemName}</strong>
          </div>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="Type DELETE to confirm"
            className="CleanupManager-ConfirmDialog__input"
          />
          <div className="CleanupManager-ConfirmDialog__actions">
            <Button emphasis="Secondary" onClick={onClose}>
              <FormattedMessage id="cleanup_manager.common.cancel" defaultMessage="Cancel" />
            </Button>
            <Button destructive disabled={confirmDisabled} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

export default ConfirmDialog;
