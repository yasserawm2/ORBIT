import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface OrbitDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  closeLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'modal' | 'sheet';
  disableClose?: boolean;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
};

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function OrbitDialog({
  open,
  onClose,
  title,
  description,
  closeLabel = 'Close',
  size = 'md',
  variant = 'modal',
  disableClose = false,
  footer,
  children,
}: OrbitDialogProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const panel = panelRef.current;
    const rafId = window.requestAnimationFrame(() => {
      if (!panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        panel.focus();
      }
    });

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!disableClose) {
          e.stopPropagation();
          onClose();
        }
        return;
      }

      if (e.key !== 'Tab' || !panel) return;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);

      if (focusables.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || active === first || !panel.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !panel.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current && previousFocusRef.current.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [open, onClose, disableClose]);

  if (!open) return null;

  const isSheet = variant === 'sheet';

  return (
    <div
      className={`fixed inset-0 z-50 bg-[var(--orbit-scrim)] backdrop-blur-sm flex ${
        isSheet ? 'items-end justify-center p-0 lg:items-center lg:p-4' : 'items-center justify-center p-4'
      }`}
      onClick={() => {
        if (!disableClose) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] shadow-[var(--orbit-shadow-md)] focus:outline-none flex flex-col animate-fade-up ${
          isSheet
            ? 'max-h-[80dvh] rounded-t-3xl border-b-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] lg:rounded-2xl lg:border-b lg:max-w-md lg:p-6'
            : `${SIZE_CLASSES[size]} max-h-[88dvh] rounded-2xl p-5 sm:p-6`
        }`}
      >
        {isSheet && (
          <div
            className="w-10 h-1 rounded-full bg-[var(--orbit-border-strong)] mx-auto mb-3 shrink-0 lg:hidden"
            aria-hidden="true"
          />
        )}

        <div className="flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3
              id={titleId}
              className="font-display text-lg font-semibold text-[var(--orbit-text)] leading-snug"
            >
              {title}
            </h3>
            {description && (
              <p
                id={descId}
                className="mt-1.5 text-sm text-[var(--orbit-text-secondary)] leading-relaxed"
              >
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={disableClose}
            onClick={onClose}
            aria-label={closeLabel}
            className="min-h-[40px] min-w-[40px] -m-1.5 rounded-xl flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] transition-colors cursor-pointer shrink-0 disabled:opacity-40 orbit-focus-ring"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {children && (
          <div className="mt-4 flex-1 min-h-0 overflow-y-auto orbit-scrollbar">{children}</div>
        )}

        {footer && (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
