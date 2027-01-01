import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface FormattedTextProps {
  text: string;
  className?: string;
  codeLabel?: string;
  copyLabel?: string;
  copiedLabel?: string;
}

function CodeBlock({
  code,
  lang,
  codeLabel = 'code',
  copyLabel = 'Copy',
  copiedLabel = 'Copied',
}: {
  code: string;
  lang: string;
  codeLabel?: string;
  copyLabel?: string;
  copiedLabel?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      dir="ltr"
      className="my-3 rounded-xl overflow-hidden border border-[var(--orbit-border-strong)] bg-[var(--orbit-bg)]"
    >
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-[var(--orbit-border)] bg-[var(--orbit-surface-subtle)]">
        <span className="font-mono text-[11px] font-medium text-[var(--orbit-text-muted)]">
          {lang || codeLabel}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[32px] px-2 -me-2 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] cursor-pointer transition-colors orbit-focus-ring"
          aria-label={copied ? copiedLabel : copyLabel}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)]" />
              <span>{copiedLabel}</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>{copyLabel}</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto orbit-scrollbar font-mono text-[12.5px] leading-[1.6] text-[var(--orbit-text)] whitespace-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(line: string): React.ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--orbit-text)]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          dir="ltr"
          className="font-mono text-[0.87em] px-1.5 py-0.5 rounded-md bg-[var(--orbit-elevated)] border border-[var(--orbit-border)] text-[var(--orbit-accent-soft)] inline-block"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function renderProseSegment(segment: string, keyPrefix: string) {
  const blocks = segment.split(/\n\n+/);

  return blocks.map((block, bIdx) => {
    const lines = block.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length === 0) return null;

    const key = `${keyPrefix}-${bIdx}`;
    const isBulletList = lines.every((l) => /^\s*[-*•]\s+/.test(l));
    const isNumberedList = lines.every((l) => /^\s*\d+\.\s+/.test(l));

    if (isBulletList) {
      return (
        <ul key={key} className="space-y-1.5 ps-5 list-disc marker:text-[var(--orbit-accent-soft)]">
          {lines.map((line, i) => (
            <li key={i} className="ps-1">
              {renderInline(line.replace(/^\s*[-*•]\s+/, ''))}
            </li>
          ))}
        </ul>
      );
    }

    if (isNumberedList) {
      return (
        <ol
          key={key}
          className="space-y-2 ps-5 list-decimal marker:text-[var(--orbit-accent-soft)] marker:font-medium"
        >
          {lines.map((line, i) => (
            <li key={i} className="ps-1">
              {renderInline(line.replace(/^\s*\d+\.\s+/, ''))}
            </li>
          ))}
        </ol>
      );
    }

    return (
      <div key={key} className="space-y-1.5">
        {lines.map((line, i) => {
          const trimmed = line.trim();
          const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
          if (headingMatch) {
            return (
              <h4 key={i} className="font-display font-semibold text-[var(--orbit-text)] pt-1">
                {renderInline(headingMatch[1])}
              </h4>
            );
          }
          if (/^\s*[-*•]\s+/.test(line)) {
            return (
              <div key={i} className="flex items-start gap-2.5 ps-1">
                <span
                  className="mt-2.5 h-1.5 w-1.5 rounded-full bg-[var(--orbit-accent-soft)] shrink-0"
                  aria-hidden="true"
                />
                <span>{renderInline(trimmed.replace(/^[-*•]\s+/, ''))}</span>
              </div>
            );
          }
          return <p key={i}>{renderInline(line)}</p>;
        })}
      </div>
    );
  });
}

export function FormattedText({
  text,
  className = '',
  codeLabel = 'code',
  copyLabel = 'Copy',
  copiedLabel = 'Copied',
}: FormattedTextProps) {
  const parts: Array<{ type: 'text' | 'code'; content: string; lang?: string }> = [];
  const fenceRegex = /```([\w-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: text.slice(lastIndex, match.index) });
    }
    parts.push({
      type: 'code',
      lang: match[1] || '',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push({ type: 'text', content: text.slice(lastIndex) });
  }

  return (
    <div
      className={`space-y-3 leading-[1.7] text-[15px] text-[var(--orbit-text-secondary)] ${className}`}
    >
      {parts.map((part, idx) =>
        part.type === 'code' ? (
          <CodeBlock
            key={`code-${idx}`}
            lang={part.lang || ''}
            code={part.content}
            codeLabel={codeLabel}
            copyLabel={copyLabel}
            copiedLabel={copiedLabel}
          />
        ) : (
          <React.Fragment key={`txt-${idx}`}>
            {renderProseSegment(part.content, `seg-${idx}`)}
          </React.Fragment>
        )
      )}
    </div>
  );
}
