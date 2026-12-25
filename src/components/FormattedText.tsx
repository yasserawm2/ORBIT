import React from 'react';

interface FormattedTextProps {
  text: string;
  className?: string;
}

function renderInline(line: string): React.ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#F4F7FC]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          dir="ltr"
          className="font-mono text-[0.88em] px-1.5 py-0.5 rounded bg-[#1A2542] text-[#C4B5FD] inline-block"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

export function FormattedText({ text, className = '' }: FormattedTextProps) {
  const blocks = text.split(/\n\n+/);

  return (
    <div className={`space-y-3 leading-[1.68] text-[15px] text-[#DCE4F4] ${className}`}>
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').filter((l) => l.trim().length > 0);
        if (lines.length === 0) return null;

        const isBulletList = lines.every((l) => /^\s*[-*•]\s+/.test(l));
        const isNumberedList = lines.every((l) => /^\s*\d+\.\s+/.test(l));

        if (isBulletList) {
          return (
            <ul key={bIdx} className="space-y-1.5 ps-5 list-disc marker:text-[#60A5FA]/80">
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
            <ol key={bIdx} className="space-y-2 ps-5 list-decimal marker:text-[#A78BFA] marker:font-medium">
              {lines.map((line, i) => (
                <li key={i} className="ps-1">
                  {renderInline(line.replace(/^\s*\d+\.\s+/, ''))}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <div key={bIdx} className="space-y-1.5">
            {lines.map((line, i) => {
              const trimmed = line.trim();
              if (/^\s*[-*•]\s+/.test(line)) {
                return (
                  <div key={i} className="flex items-start gap-2.5 ps-2">
                    <span className="mt-2.5 h-1 w-1 rounded-full bg-[#60A5FA] shrink-0" aria-hidden="true" />
                    <span>{renderInline(trimmed.replace(/^[-*•]\s+/, ''))}</span>
                  </div>
                );
              }
              return <p key={i}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}
