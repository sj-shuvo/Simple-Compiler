import React from 'react';
import { Check } from 'lucide-react';

export default function Phase3SemanticView({ phaseData, onJumpToLine }) {
  const checks = phaseData?.checks || {};
  const warnings = phaseData?.warnings || [];
  const symbols = phaseData?.symbols || [];

  const checkItems = [
    { key: 'scopeCheck', label: 'Scopes' },
    { key: 'typeCheck', label: 'Types' },
    { key: 'declarationCheck', label: 'Declarations' },
    { key: 'arityCheck', label: 'Arity' },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Top bar */}
      <div className="shrink-0 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
        <p className="text-xs text-[var(--text-secondary)]">
          Verifies types, scopes, and declarations.
        </p>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {checkItems.map((item) => {
            const passed = checks[item.key]?.passed;
            return (
              <span
                key={item.key}
                className={`inline-flex items-center gap-1 ${
                  passed
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-500 dark:text-rose-400'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                {item.label}
              </span>
            );
          })}
        </div>
      </div>

      {/* Optional Non-Fatal Warnings */}
      {warnings.length > 0 && (
        <div className="shrink-0 mt-3 px-3 py-2 rounded-md border border-amber-500/25 bg-amber-500/5 text-xs font-mono text-amber-600 dark:text-amber-300">
          {warnings.length} warning(s): L{warnings[0].line} — {warnings[0].message}
        </div>
      )}

      {/* Airy Symbol Table */}
      <div className="flex-1 min-h-0 overflow-auto pt-2">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 bg-[var(--bg-canvas)] border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
            <tr className="h-[38px]">
              <th className="px-2 font-medium">Identifier</th>
              <th className="px-2 font-medium">Type</th>
              <th className="px-2 font-medium">Kind</th>
              <th className="px-2 font-medium">Scope</th>
              <th className="px-2 font-medium">Size</th>
              <th className="px-2 font-medium text-right">Declared Line</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)] font-mono">
            {symbols.map((sym, idx) => (
              <tr
                key={`${sym.name}_${idx}`}
                onClick={() => onJumpToLine(sym.line, 1)}
                className="h-[40px] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              >
                <td className="px-2 font-medium text-[var(--text-primary)]">{sym.name}</td>
                <td className="px-2 text-[var(--text-secondary)]">{sym.type}</td>
                <td className="px-2 text-[var(--text-muted)]">{sym.kind}</td>
                <td className="px-2 text-[var(--text-muted)]">{sym.scope}</td>
                <td className="px-2 text-[var(--text-muted)]">{sym.sizeBytes} B</td>
                <td className="px-2 text-right text-[var(--text-muted)]">L{sym.line}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
