import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

export default function Phase6AssemblyView({
  phaseData,
  compileResult,
  dialect,
}) {
  const [asmCopied, setAsmCopied] = useState(false);

  const handleCopyAsm = async () => {
    const fullText = phaseData?.fullText;
    if (!fullText) return;
    try {
      await navigator.clipboard.writeText(fullText);
      setAsmCopied(true);
      setTimeout(() => setAsmCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleExportReport = () => {
    if (!compileResult) return;
    const report = {
      studio: 'Chronos',
      dialect,
      timestamp: compileResult.timestamp,
      totalDurationMs: compileResult.totalDurationMs,
      success: compileResult.success,
      phases: compileResult.phases,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chronos-report-${dialect}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const dataSection = phaseData?.dataSection || [];
  const textSection = phaseData?.textSection || [];

  return (
    <div className="flex flex-col h-full">
      <div className="shrink-0 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
        <p className="text-xs text-[var(--text-secondary)]">
          Generates target pseudo-x86-64 assembly instructions.
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyAsm}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] cursor-pointer transition-colors"
          >
            {asmCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {asmCopied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto pt-4 space-y-6 font-mono text-[13px] leading-6">
        {/* .data section */}
        <div>
          <div className="text-[11px] font-medium text-[var(--text-muted)] mb-2">
            section .data
          </div>
          <div className="space-y-0.5">
            {dataSection.map((row) => (
              <div
                key={row.lineNo}
                className="flex items-baseline gap-4 px-2 rounded hover:bg-[var(--bg-hover)]"
              >
                <span className="w-6 text-right text-[11px] text-[var(--text-muted)] select-none shrink-0">
                  {row.lineNo}
                </span>
                <span className="text-sky-600 dark:text-sky-300 shrink-0">
                  {row.label}:
                </span>
                <span className="text-emerald-700 dark:text-emerald-300">{row.instr}</span>
                {row.comment && (
                  <span className="ml-auto text-[11px] text-[var(--text-muted)]">
                    ; {row.comment}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* .text section */}
        <div>
          <div className="text-[11px] font-medium text-[var(--text-muted)] mb-2">
            section .text
          </div>
          <div className="space-y-0.5">
            {textSection.map((row) => (
              <div
                key={row.lineNo}
                className="flex items-baseline gap-4 px-2 rounded hover:bg-[var(--bg-hover)]"
              >
                <span className="w-6 text-right text-[11px] text-[var(--text-muted)] select-none shrink-0">
                  {row.lineNo}
                </span>
                {row.label ? (
                  <span className="text-[var(--text-primary)] font-semibold">
                    {row.label}:
                  </span>
                ) : (
                  <span className="pl-5 text-[var(--text-secondary)]">{row.instr}</span>
                )}
                {row.comment && (
                  <span className="ml-auto text-[11px] text-[var(--text-muted)] truncate max-w-[44%]">
                    ; {row.comment}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
