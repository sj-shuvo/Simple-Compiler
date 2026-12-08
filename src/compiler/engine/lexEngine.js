/*
 * Browser Flex / Lex Runner
 * Dynamically compiles src/compiler/phases/1_lexer.l into a longest-match scanner.
 */

import initialLexerSpec from '../phases/1_lexer.l?raw';

let activeSpec = initialLexerSpec;
let cachedCompiled = null;
const hmrListeners = new Set();

export function onLexerSpecUpdate(cb) {
  hmrListeners.add(cb);
  return () => hmrListeners.delete(cb);
}

if (import.meta.hot) {
  import.meta.hot.accept('../phases/1_lexer.l?raw', (mod) => {
    if (mod && typeof mod.default === 'string') {
      activeSpec = mod.default;
      cachedCompiled = null;
      hmrListeners.forEach((cb) => cb(activeSpec));
    }
  });
}

function escapeRegexLiteral(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripBlockCommentsOutsideRegex(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      out += text.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '"') {
      out += ch;
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\') {
          out += text.slice(i, i + 2);
          i += 2;
        } else {
          out += text[i];
          i++;
        }
      }
      if (i < text.length) {
        out += text[i];
        i++;
      }
      continue;
    }
    // Check for unescaped /* ... */ comment
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) break;
      const chunk = text.slice(i, end + 2);
      out += chunk.replace(/[^\n]/g, ' ');
      i = end + 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function expandMacros(pattern, macros, depth = 0) {
  if (depth > 12) {
    throw new Error('Recursive macro expansion limit exceeded in 1_lexer.l.');
  }
  return pattern.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (full, name) => {
    if (!(name in macros)) return full;
    const expanded = expandMacros(macros[name], macros, depth + 1);
    return `(?:${expanded})`;
  });
}

function parseRuleLine(rawLine) {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.startsWith('//')) return null;

  let idx = 0;
  let dialects = null;

  if (trimmed[0] === '<') {
    const closeIdx = trimmed.indexOf('>');
    if (closeIdx === -1) {
      throw new Error(`Malformed start condition in rule: ${trimmed}`);
    }
    dialects = trimmed
      .slice(1, closeIdx)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    idx = closeIdx + 1;
  }

  let pattern = '';
  let isQuoted = false;

  if (trimmed[idx] === '"') {
    isQuoted = true;
    idx++;
    while (idx < trimmed.length) {
      if (trimmed[idx] === '\\' && idx + 1 < trimmed.length) {
        pattern += trimmed[idx] + trimmed[idx + 1];
        idx += 2;
        continue;
      }
      if (trimmed[idx] === '"') {
        idx++;
        break;
      }
      pattern += trimmed[idx];
      idx++;
    }
  } else {
    // Unquoted Flex regex: whitespace inside [...] does NOT terminate the pattern
    let inCharClass = false;
    while (idx < trimmed.length) {
      const ch = trimmed[idx];
      if (ch === '\\' && idx + 1 < trimmed.length) {
        pattern += trimmed[idx] + trimmed[idx + 1];
        idx += 2;
        continue;
      }
      if (ch === '[') inCharClass = true;
      else if (ch === ']') inCharClass = false;
      else if (!inCharClass && /\s/.test(ch)) break;
      pattern += ch;
      idx++;
    }
  }

  const action = trimmed.slice(idx).trim();
  if (!pattern || !action) return null;
  return { dialects, pattern, isQuoted, action };
}

function unescapeQuotedLiteral(pat) {
  let out = '';
  for (let i = 0; i < pat.length; i++) {
    if (pat[i] === '\\' && i + 1 < pat.length) {
      out += pat[i + 1];
      i++;
    } else {
      out += pat[i];
    }
  }
  return out;
}

export function compileLexerSpec(specText = activeSpec) {
  if (typeof specText !== 'string' || !specText.trim()) {
    throw new Error('1_lexer.l specification is empty.');
  }

  const sections = specText.split(/^%%\s*$/m);
  if (sections.length < 3) {
    throw new Error('Invalid Flex specification in 1_lexer.l: expected two %% delimiters.');
  }

  const defsRaw = sections[0]
    .replace(/%\{[\s\S]*?%\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const rulesRaw = stripBlockCommentsOutsideRegex(sections[1]);

  const macros = {};
  for (const line of defsRaw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('//')) continue;
    const match = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+(.+)$/);
    if (match) {
      macros[match[1]] = match[2].trim();
    }
  }

  const compiledRules = [];
  for (const line of rulesRaw.split(/\r?\n/)) {
    const parsed = parseRuleLine(line);
    if (!parsed) continue;

    const regexSource = parsed.isQuoted
      ? escapeRegexLiteral(unescapeQuotedLiteral(parsed.pattern))
      : expandMacros(parsed.pattern, macros);

    let regex;
    try {
      const flags = regexSource.startsWith('^') ? 'ym' : 'y';
      regex = new RegExp(regexSource, flags);
    } catch (err) {
      throw new Error(`Invalid regex in 1_lexer.l rule "${parsed.pattern}": ${err.message}`);
    }

    let actionType = 'TOKEN';
    let tokenType = 'IDENTIFIER';
    let tokenCategory = 'IDENTIFIER';

    if (/\bSKIP_COMMENT\b/.test(parsed.action)) {
      actionType = 'SKIP_COMMENT';
    } else if (/\bSKIP\b/.test(parsed.action)) {
      actionType = 'SKIP';
    } else {
      const tokMatch = parsed.action.match(/TOKEN\(\s*([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)\s*\)/);
      if (tokMatch) {
        tokenType = tokMatch[1];
        tokenCategory = tokMatch[2];
      }
    }

    compiledRules.push({
      dialects: parsed.dialects,
      regex,
      actionType,
      tokenType,
      tokenCategory,
      pattern: parsed.pattern,
    });
  }

  if (compiledRules.length === 0) {
    throw new Error('No active tokenization rules found in 1_lexer.l.');
  }

  return { rules: compiledRules };
}

function getCompiledLexer(overrideSpec) {
  if (overrideSpec !== undefined) {
    return compileLexerSpec(overrideSpec);
  }
  if (!cachedCompiled) {
    cachedCompiled = compileLexerSpec(activeSpec);
  }
  return cachedCompiled;
}

function decodeStringContent(raw) {
  let out = '';
  for (let i = 1; i < raw.length - 1; i++) {
    if (raw[i] === '\\' && i + 1 < raw.length - 1) {
      const esc = raw[i + 1];
      if (esc === 'n') out += '\n';
      else if (esc === 't') out += '\t';
      else if (esc === 'r') out += '\r';
      else if (esc === '0') out += '\0';
      else out += esc;
      i++;
    } else {
      out += raw[i];
    }
  }
  return out;
}

export function tokenize(source, dialect = 'c', overrideSpec) {
  const start = performance.now();
  const tokens = [];
  const errors = [];
  let commentCount = 0;
  let tokenId = 1;

  try {
    if (typeof source !== 'string') {
      throw new Error('Source code must be a string.');
    }

    const { rules } = getCompiledLexer(overrideSpec);
    const activeRules = rules.filter(
      (r) => !r.dialects || r.dialects.includes(dialect)
    );

    const len = source.length;
    let i = 0;
    let line = 1;
    let column = 1;

    const advanceText = (matchedText) => {
      for (let k = 0; k < matchedText.length; k++) {
        if (matchedText[k] === '\n') {
          line++;
          column = 1;
        } else {
          column++;
        }
      }
      i += matchedText.length;
    };

    while (i < len) {
      let bestRule = null;
      let bestMatch = '';

      // Standard Lex longest-match priority (ties broken by first rule)
      for (let rIdx = 0; rIdx < activeRules.length; rIdx++) {
        const rule = activeRules[rIdx];
        rule.regex.lastIndex = i;
        const m = rule.regex.exec(source);
        if (m && m[0].length > bestMatch.length) {
          bestMatch = m[0];
          bestRule = rule;
        }
      }

      if (!bestRule || bestMatch.length === 0) {
        if (source[i] === '/' && source[i + 1] === '*') {
          errors.push({
            phase: 1,
            line,
            column,
            message: 'Unterminated multi-line comment (expected "*/").',
          });
          break;
        }
        if (source[i] === '"') {
          errors.push({
            phase: 1,
            line,
            column,
            message: 'Unterminated string literal.',
          });
          while (i < len && source[i] !== '\n') advanceText(source[i]);
          continue;
        }
        if (source[i] === "'") {
          errors.push({
            phase: 1,
            line,
            column,
            message: 'Malformed or unterminated character literal.',
          });
          while (i < len && source[i] !== '\n') advanceText(source[i]);
          continue;
        }

        const badChar = source[i];
        errors.push({
          phase: 1,
          line,
          column,
          message: `Unexpected character '${badChar}' (char code ${badChar.charCodeAt(0)}).`,
        });
        advanceText(badChar);
        continue;
      }

      const startLine = line;
      const startCol = column;
      advanceText(bestMatch);

      if (bestRule.actionType === 'SKIP') continue;
      if (bestRule.actionType === 'SKIP_COMMENT') {
        commentCount++;
        continue;
      }

      let value = bestMatch;
      if (bestRule.tokenType === 'PREPROCESSOR') {
        value = bestMatch.trim();
      } else if (bestRule.tokenType === 'STRING' || bestRule.tokenType === 'CHAR') {
        value = decodeStringContent(bestMatch);
      } else if (
        (bestRule.tokenType === 'INT' || bestRule.tokenType === 'FLOAT') &&
        /[fFlL]$/.test(bestMatch)
      ) {
        value = bestMatch.slice(0, -1);
      }

      tokens.push({
        id: tokenId++,
        type: bestRule.tokenType,
        category: bestRule.tokenCategory,
        value,
        line: startLine,
        column: startCol,
        endColumn: column,
      });
    }

    const durationMs = Number((performance.now() - start).toFixed(2));
    const categoryCounts = tokens.reduce((acc, tok) => {
      acc[tok.category] = (acc[tok.category] || 0) + 1;
      return acc;
    }, {});

    return {
      success: errors.length === 0,
      durationMs,
      data: {
        tokens,
        categoryCounts,
        commentCount,
        lineCount: line,
      },
      errors,
      summary:
        errors.length === 0
          ? `${tokens.length} tokens scanned across ${line} lines (${commentCount} comments skipped)`
          : `Lexical analysis failed with ${errors.length} error(s)`,
    };
  } catch (err) {
    return {
      success: false,
      durationMs: Number((performance.now() - start).toFixed(2)),
      data: { tokens: [], categoryCounts: {}, commentCount: 0, lineCount: 1 },
      errors: [
        {
          phase: 1,
          line: 1,
          column: 1,
          message: err?.message || 'Unexpected lexer specification failure.',
        },
      ],
      summary: 'Lexical specification error.',
    };
  }
}
