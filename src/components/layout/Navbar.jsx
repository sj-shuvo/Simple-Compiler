import React, { useEffect, useRef, useState } from 'react';
import { Play, ChevronDown, Loader2, RotateCcw, Check, Palette } from 'lucide-react';
import { DIALECTS, PRESETS } from '../../data/presets.js';
import { THEME_LIST, THEMES, resolveThemeId } from '../../styles/themes.js';

export default function Navbar({
  dialect,
  onDialectChange,
  presetId,
  onPresetChange,
  onResetPreset,
  themeId,
  onSelectTheme,
  onRun,
  isRunning,
}) {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef(null);

  const presets = PRESETS[dialect] || [];
  const activePreset = presets.find((p) => p.id === presetId) || presets[0];
  const activeTheme = THEMES[resolveThemeId(themeId)] || THEME_LIST[0];

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);

  useEffect(() => {
    if (!themeMenuOpen) return;

    const handleOutsideClick = (e) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target)) {
        setThemeMenuOpen(false);
      }
    };

    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setThemeMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [themeMenuOpen]);

  return (
    <header className="chronos-navbar h-[52px] shrink-0 px-4 flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)] select-none z-30">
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
        <span className="chronos-brand text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
          Chronos
        </span>
      </div>

      {/* Center: Segmented Language Switcher + Preset Selector */}
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="chronos-dialect-group inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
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

      {/* Right: Reset, Theme Picker Dropdown, Run Button */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onResetPreset}
          title="Reset code"
          aria-label="Reset code"
          className="hidden md:inline-flex items-center justify-center w-8 h-8 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        {/* Compact Theme Picker + Dropdown */}
        <div className="relative" ref={themeMenuRef}>
          <button
            type="button"
            onClick={() => setThemeMenuOpen((o) => !o)}
            aria-haspopup="listbox"
            aria-expanded={themeMenuOpen}
            aria-label="Select color theme"
            title={`Theme: ${activeTheme.name}`}
            className="chronos-theme-btn inline-flex items-center gap-2 h-8 px-2.5 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              {activeTheme.swatch.map((hex, i) => (
                <span
                  key={i}
                  className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/20"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
            <span className="hidden md:inline text-[var(--text-primary)]">
              {activeTheme.name}
            </span>
            <Palette className="w-3.5 h-3.5 md:hidden" />
            <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
          </button>

          {themeMenuOpen && (
            <div
              role="listbox"
              aria-label="Color themes"
              className="chronos-theme-menu absolute right-0 mt-1.5 w-60 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-solid)] shadow-xl p-1.5 z-50"
            >
              <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Workbench Theme
              </div>
              <div className="space-y-0.5">
                {THEME_LIST.map((t) => {
                  const selected = t.id === activeTheme.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onSelectTheme(t.id);
                        setThemeMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-md text-left text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex items-center gap-1 shrink-0">
                          {t.swatch.map((hex, idx) => (
                            <span
                              key={idx}
                              className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/25"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] truncate">
                            {t.name}
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                            {t.subtitle}
                          </div>
                        </div>
                      </div>
                      {selected && (
                        <Check className="w-3.5 h-3.5 shrink-0 text-[var(--accent-primary)]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onRun}
          disabled={isRunning}
          className="chronos-run-btn ml-1 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-medium bg-[var(--cta-bg)] text-[var(--cta-text)] hover:opacity-90 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer"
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
