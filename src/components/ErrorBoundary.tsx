import React from 'react';
import {
  clearSessionStorageEntries,
  getActiveOrbitSession,
} from '../utils/orbitSession';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function scrubMessage(input: unknown): string {
  return String(input ?? 'Unexpected runtime error')
    .replace(/AIza[0-9A-Za-z\-_]{15,}/g, '[REDACTED]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .slice(0, 240);
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: scrubMessage(error?.message || error),
    };
  }

  componentDidCatch(error: Error) {
    console.error('[ORBIT ErrorBoundary]', scrubMessage(error?.message || error));
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAndReload = () => {
    try {
      clearSessionStorageEntries(getActiveOrbitSession());
    } catch {
      // Ignore storage access errors in private browsing
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isAr =
      typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

    return (
      <div
        role="alert"
        className="min-h-screen bg-[var(--orbit-bg)] text-[var(--orbit-text)] flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] p-6 space-y-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-semibold text-[var(--orbit-text)]">
              {isAr ? 'تعذّر عرض ORBIT' : 'ORBIT encountered a display error'}
            </h1>
            <p className="text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
              {isAr
                ? 'حدث خطأ غير متوقع أثناء تشغيل الواجهة. يمكنك إعادة التحميل أو إعادة تعيين البيانات المؤقتة.'
                : 'Something went wrong while rendering the interface. You can reload the page or reset cached workspace data.'}
            </p>
          </div>

          {this.state.message && (
            <p
              dir="ltr"
              className="rounded-xl bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] px-3.5 py-2.5 text-xs font-mono text-[var(--orbit-danger-text)] break-words"
            >
              {this.state.message}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[42px] px-4 rounded-xl orbit-btn-primary text-sm font-medium cursor-pointer"
            >
              {isAr ? 'إعادة التحميل' : 'Reload App'}
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="min-h-[42px] px-4 rounded-xl orbit-btn-secondary text-sm font-medium cursor-pointer"
            >
              {isAr ? 'إعادة تعيين البيانات المحلية' : 'Reset Cached Data'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
