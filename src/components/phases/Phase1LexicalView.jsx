import React, { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { THEMES, resolveThemeId } from '../../styles/themes.js';

const TOKEN_CHIP_TINTS = {
  KEYWORD: 'bg-violet-500/12 text-violet-300',
  TYPE: 'bg-sky-500/12 text-sky-300',
  IDENTIFIER: 'bg-[var(--bg-surface)] text-[var(--text-primary)]',
  NUMBER: 'bg-amber-500/12 text-amber-300',
  STRING: 'bg-emerald-500/12 text-emerald-300',
  CHAR: 'bg-emerald-500/12 text-emerald-300',
  BOOLEAN: 'bg-amber-500/12 text-amber-300',
  OPERATOR: 'bg-[var(--bg-surface)] text-[var(--text-secondary)]',
  PUNCTUATION: 'bg-transparent text-[var(--text-muted)]',
  DIRECTIVE: 'bg-sky-500/12 text-sky-300',
};

const LIGHT_TOKEN_CHIP_TINTS = {
  KEYWORD: 'bg-violet-100/70 text-violet-800',
  TYPE: 'bg-sky-100/70 text-sky-800',
  IDENTIFIER: 'bg-[var(--bg-surface)] text-[var(--text-primary)]',
  NUMBER: 'bg-amber-100/70 text-amber-800',
  STRING: 'bg-emerald-100/70 text-emerald-800',
  CHAR: 'bg-emerald-100/70 text-emerald-800',
  BOOLEAN: 'bg-amber-100/70 text-amber-800',
  OPERATOR: 'bg-[var(--bg-surface)] text-[var(--text-secondary)]',
  PUNCTUATION: 'bg-transparent text-[var(--text-muted)]',
  DIRECTIVE: 'bg-sky-100/70 text-sky-800',
};

export default function Phase1LexicalView({ phaseData, onTokenClick, theme }) {
  const [tokenView, setTokenView] = useState('stream'); // 'stream' | 'table'
  const [tokenFilter, setTokenFilter] = useState('ALL');
  const [tokenQuery, setTokenQuery] = useState('');

  const tokens = useMemo(() => phaseData?.tokens || [], [phaseData]);

  const categories = useMemo(() => {
    const counts = phaseData?.categoryCounts || {};
    return ['ALL', ...Object.keys(counts)];
  }, [phaseData]);

  const filteredTokens = useMemo(() => {
    return tokens.filter((t) => {
      const matchCat = tokenFilter === 'ALL' || t.category === tokenFilter;
      const matchQ =
        !tokenQuery ||
        t.value.toLowerCase().includes(tokenQuery.toLowerCase()) ||
        t.type.toLowerCase().includes(tokenQuery.toLowerCase());
      return matchCat && matchQ;
    });
  }, [tokens, tokenFilter, tokenQuery]);

  const tokensByLine = useMemo(() => {
    const map = new Map();
    for (const t of filteredTokens) {
      if (!map.has(t.line)) map.set(t.line, []);
      map.get(t.line).push(t);
    }
    return Array.from(map.entries());
  }, [filteredTokens]);

  const isDark = THEMES[resolveThemeId(theme)]?.isDark ?? true;
  const chipTints = isDark ? TOKEN_CHIP_TINTS : LIGHT_TOKEN_CHIP_TINTS;

  return (
    <div className="flex flex-col h-full">
      {/* Top bar */}
      <div className="shrink-0 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
        <p className="text-xs text-[var(--text-secondary)]">
          Breaks source code into individual tokens.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setTokenView('stream')}
              className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                tokenView === 'stream'
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              Stream
            </button>
            <button
              type="button"
              onClick={() => setTokenView('table')}
              className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                tokenView === 'table'
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              Table
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tokenQuery}
              onChange={(e) => setTokenQuery(e.target.value)}
              placeholder="Search..."
              className="w-36 pl-7 pr-2.5 py-1 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="relative flex items-center">
            <select
              value={tokenFilter}
              onChange={(e) => setTokenFilter(e.target.value)}
              aria-label="Filter token type"
              className="appearance-none pl-2.5 pr-7 py-1 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] focus:outline-none cursor-pointer"
            >
              {categories.map((cat) => (
                <option
                  key={cat}
                  value={cat}
                  className="bg-[var(--bg-surface-solid)] text-[var(--text-primary)]"
                >
                  {cat === 'ALL' ? 'All Types' : cat}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-[var(--text-muted)] pointer-events-none absolute right-2" />
          </div>
        </div>
      </div>

      {/* Stream or Table */}
      <div className="flex-1 min-h-0 overflow-auto pt-2">
        {tokenView === 'stream' ? (
          <div className="divide-y divide-[var(--border-hairline)]">
            {tokensByLine.map(([lineNum, lineTokens]) => (
              <div key={lineNum} className="flex items-start gap-4 py-3">
                <span className="font-mono text-[11px] text-[var(--text-muted)] w-8 shrink-0 pt-1.5 text-right select-none">
                  L{lineNum}
                </span>
                <div className="flex flex-wrap gap-2">
                  {lineTokens.map((tok) => (
                    <button
                      key={tok.id}
                      type="button"
                      onClick={() => onTokenClick(tok)}
                      title={`${tok.type} · Line ${tok.line}:${tok.column}`}
                      className="group flex flex-col items-center cursor-pointer"
                    >
                      <span
                        className={`px-2 py-0.5 rounded-md font-mono text-[12.5px] transition-opacity group-hover:opacity-80 ${
                          chipTints[tok.category] || chipTints.IDENTIFIER
                        }`}
                      >
                        {tok.type === 'STRING' ? JSON.stringify(tok.value) : tok.value}
                      </span>
                      <span className="mt-0.5 text-[9px] font-mono text-[var(--text-muted)] opacity-75 group-hover:opacity-100">
                        {tok.type.toLowerCase()}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[var(--bg-canvas)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-medium">
              <tr className="h-[38px]">
                <th className="px-2 font-medium">Line</th>
                <th className="px-2 font-medium">Lexeme</th>
                <th className="px-2 font-medium">Category</th>
                <th className="px-2 font-medium text-right">Column</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] font-mono">
              {filteredTokens.map((tok) => (
                <tr
                  key={tok.id}
                  onClick={() => onTokenClick(tok)}
                  className="h-[38px] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                >
                  <td className="px-2 text-[var(--text-muted)]">L{tok.line}</td>
                  <td className="px-2 text-[var(--text-primary)] font-medium">
                    {tok.type === 'STRING' ? JSON.stringify(tok.value) : tok.value}
                  </td>
                  <td className="px-2 text-[var(--text-secondary)]">{tok.type}</td>
                  <td className="px-2 text-right text-[var(--text-muted)]">{tok.column}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
