import React from 'react';
import { Play, Sun, Moon, ChevronDown, Loader2, RotateCcw } from 'lucide-react';
import { DIALECTS, PRESETS } from '../../compiler/languages/dialects.js';

export default function Navbar({
  dialect,
  onDialectChange,
  presetId,
  onPresetChange,
  onResetPreset,
  theme,
  onToggleTheme,
  onRun,
  isRunning,
}) {
  const presets = PRESETS[dialect] || [];
  const activePreset = presets.find((p) => p.id === presetId) || presets[0];

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);

  return (
    <header className="h-[52px] shrink-0 px-4 flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)] select-none z-20">
      {/* Left: Minimal geometric mark + Chronos */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-md flex items-center justify-center bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] shrink-0">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M5.5 3.5L2 8l3.5 4.5M10.5 3.5L14 8l-3.5 4.5M9 2.5L7 13.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <span className="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
          Chronos
        </span>
      </div>

      {/* Center: Segmented Language Switcher + Preset Selector */}
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
          role="group"
          aria-label="Language dialect"
        >
          {Object.values(DIALECTS).map((d) => {
            const active = dialect === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onDialectChange(d.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {d.name}
              </button>
            );
          })}
        </div>

        <div className="hidden sm:block h-4 w-px bg-[var(--border-hairline)]" />

        <div className="relative hidden sm:flex items-center">
          <select
            value={activePreset?.id || ''}
            onChange={(e) => onPresetChange(e.target.value)}
            title={activePreset?.description || 'Select starter preset'}
            aria-label="Starter preset"
            className="appearance-none pl-2.5 pr-7 py-1.5 rounded-md text-xs font-medium bg-transparent hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none transition-colors cursor-pointer"
          >
            {presets.map((p) => (
              <option
                key={p.id}
                value={p.id}
                className="bg-[var(--bg-surface-solid)] text-[var(--text-primary)]"
              >
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none absolute right-1.5" />
        </div>
      </div>

      {/* Right: Theme Toggle, Reset, Calm Run Button */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onResetPreset}
          title="Reset code & input"
          aria-label="Reset code"
          className="hidden md:inline-flex items-center justify-center w-8 h-8 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Soft Alabaster (Light)' : 'Switch to Dimmed Slate (Dark)'}
          aria-label="Toggle color theme"
          className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onRun}
          disabled={isRunning}
          className="ml-1 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium bg-[var(--cta-bg)] text-[var(--cta-text)] hover:opacity-90 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer"
        >
          {isRunning ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3 h-3 fill-current" />
          )}
          <span>{isRunning ? 'Running' : 'Run'}</span>
          <span className="hidden lg:inline text-[11px] opacity-75 font-mono">
            {isMac ? '⌘↵' : 'Ctrl↵'}
          </span>
        </button>
      </div>
    </header>
  );
}
