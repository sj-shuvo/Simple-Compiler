import React from 'react';
import { THEMES, resolveThemeId } from '../../styles/themes.js';

function highlightTacText(text, isDark) {
  if (!text) return null;
  const parts = String(text).split(/(\bt\d+\b|\bL_[a-zA-Z0-9_]+\b)/g);
  return parts.map((part, idx) => {
    if (/^t\d+$/.test(part)) {
      return (
        <span key={idx} className={isDark ? 'text-sky-300' : 'text-sky-700'}>
          {part}
        </span>
      );
    }
    if (/^L_[a-zA-Z0-9_]+$/.test(part)) {
      return (
        <span
          key={idx}
          className={
            isDark
              ? 'text-amber-300 font-medium'
              : 'text-amber-700 font-medium'
          }
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function Phase4IrView({ phaseData, theme }) {
  const instructions = phaseData?.instructions || [];
  const isDark = THEMES[resolveThemeId(theme)]?.isDark ?? true;

  return (
    <div className="flex flex-col h-full">
      <div className="shrink-0 pb-4 flex items-center justify-between border-b border-[var(--border-hairline)]">
        <p className="text-xs text-[var(--text-secondary)]">
          Translates the AST into platform-independent Three-Address Code.
        </p>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {instructions.length} instructions
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-auto pt-4 font-mono text-[13.5px] leading-7">
        {instructions.map((ins, idx) => {
          const isLabel = ins.op === 'LABEL' || ins.op === 'FUNC_BEGIN';
          return (
            <div
              key={idx}
              className="flex items-baseline gap-5 px-2 rounded hover:bg-[var(--bg-hover)] transition-colors"
            >
              <span className="w-7 text-right text-[11px] text-[var(--text-muted)] select-none shrink-0">
                {idx + 1}
              </span>
              <span
                className={`flex-1 min-w-0 ${
                  isLabel
                    ? 'text-[var(--text-primary)] font-medium'
                    : 'pl-4 text-[var(--text-secondary)]'
                }`}
              >
                {highlightTacText(ins.text, isDark)}
              </span>
              {ins.meta?.line && (
                <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                  L{ins.meta.line}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
