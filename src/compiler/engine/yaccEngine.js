/*
 * Browser Bison / Yacc Runner
 * Dynamically compiles src/compiler/phases/2_parser.y into a live CFG + precedence-climbing parser.
 */

import initialParserSpec from '../phases/2_parser.y?raw';

let activeSpec = initialParserSpec;
let cachedGrammar = null;
const hmrListeners = new Set();

export function onParserSpecUpdate(cb) {
  hmrListeners.add(cb);
  return () => hmrListeners.delete(cb);
}

if (import.meta.hot) {
  import.meta.hot.accept('../phases/2_parser.y?raw', (mod) => {
    if (mod && typeof mod.default === 'string') {
      activeSpec = mod.default;
      cachedGrammar = null;
      hmrListeners.forEach((cb) => cb(activeSpec));
    }
  });
}

class ParseError extends Error {
  constructor(message, token) {
    super(message);
    this.token = token || { line: 1, column: 1 };
  }
}

function stripComments(text) {
  return text
    .replace(/%\{[\s\S]*?%\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

function tokenizeSpecLine(line) {
  const parts = [];
  const regex = /'([^']*)'|([A-Za-z_][A-Za-z0-9_]*)/g;
  let m;
  while ((m = regex.exec(line)) !== null) {
    parts.push({
      quoted: m[1] !== undefined,
      value: m[1] !== undefined ? m[1] : m[2],
    });
  }
  return parts;
}

function splitOutsideQuotes(text, delimiter) {
  const parts = [];
  let current = '';
  let inSingleQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && inSingleQuote && i + 1 < text.length) {
      current += ch + text[i + 1];
      i++;
      continue;
    }
    if (ch === "'") {
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }
    if (!inSingleQuote && ch === delimiter) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

export function compileParserSpec(specText = activeSpec) {
  if (typeof specText !== 'string' || !specText.trim()) {
    throw new Error('2_parser.y specification is empty.');
  }

  const sections = specText.split(/^%%\s*$/m);
  if (sections.length < 3) {
    throw new Error('Invalid Bison specification in 2_parser.y: expected two %% delimiters.');
  }

  const declsRaw = stripComments(sections[0]);
  const rulesRaw = stripComments(sections[1]);

  const declaredTokens = new Set();
  const precedenceTable = new Map();
  let precLevel = 1;

  for (const rawLine of declsRaw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('%token')) {
      const items = tokenizeSpecLine(line.slice(6));
      for (const item of items) {
        declaredTokens.add(item.value);
      }
    } else if (
      line.startsWith('%left') ||
      line.startsWith('%right') ||
      line.startsWith('%nonassoc')
    ) {
      const assoc = line.startsWith('%right')
        ? 'right'
        : line.startsWith('%nonassoc')
          ? 'nonassoc'
          : 'left';
      const rest = line.replace(/^%(?:left|right|nonassoc)\s*/, '');
      const items = tokenizeSpecLine(rest);
      for (const item of items) {
        precedenceTable.set(item.value, { prec: precLevel, assoc });
      }
      precLevel++;
    }
  }

  // Parse BNF productions in %% ... %%
  const grammarRules = new Map();
  const ruleChunks = splitOutsideQuotes(rulesRaw, ';');
  for (const chunk of ruleChunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) {
      throw new Error(`Malformed grammar production in 2_parser.y: "${trimmed.slice(0, 40)}"`);
    }
    const lhs = trimmed.slice(0, colonIdx).trim();
    const rhsRaw = trimmed.slice(colonIdx + 1).trim();
    const alternatives = splitOutsideQuotes(rhsRaw, '|').map((alt) => {
      const symbols = [];
      const tokRe = /'([^']*)'|([A-Za-z_][A-Za-z0-9_]*)/g;
      let m;
      while ((m = tokRe.exec(alt)) !== null) {
        symbols.push({
          isTerminal: m[1] !== undefined || /^[A-Z][A-Z0-9_]*$/.test(m[2]),
          isLiteral: m[1] !== undefined,
          value: m[1] !== undefined ? m[1] : m[2],
        });
      }
      return symbols;
    });
    grammarRules.set(lhs, alternatives);
  }

  if (!grammarRules.has('program')) {
    throw new Error("Missing root 'program' production in 2_parser.y.");
  }

  // Verify uppercase token symbols referenced in active grammar rules exist in %token declarations
  for (const [lhs, alts] of grammarRules.entries()) {
    for (const alt of alts) {
      for (const sym of alt) {
        if (!sym.isLiteral && /^[A-Z][A-Z0-9_]*$/.test(sym.value)) {
          if (!declaredTokens.has(sym.value)) {
            throw new Error(
              `Undeclared %token '${sym.value}' referenced in grammar rule '${lhs}' (2_parser.y).`
            );
          }
        }
      }
    }
  }

  // Determine which statement/top-level rules are both defined and reachable in `statement` / `top_level_item`
  const activeStatementRules = new Set();
  const stmtAlts = grammarRules.get('statement') || [];
  for (const alt of stmtAlts) {
    for (const sym of alt) {
      if (!sym.isTerminal && grammarRules.has(sym.value)) {
        activeStatementRules.add(sym.value);
      }
    }
  }

  const activeTopLevelRules = new Set();
  const topAlts = grammarRules.get('top_level_item') || [];
  for (const alt of topAlts) {
    for (const sym of alt) {
      if (grammarRules.has(sym.value)) {
        activeTopLevelRules.add(sym.value);
      }
    }
  }

  // Extract dynamic terminators and delimiters from grammar productions
  const getTerminator = (ruleName, fallback = ';') => {
    const alts = grammarRules.get(ruleName);
    if (!alts || alts.length === 0) return fallback;
    for (const alt of alts) {
      const last = alt[alt.length - 1];
      if (last && last.isLiteral && last.value.length === 1) {
        return last.value;
      }
    }
    return fallback;
  };

  const terminators = {
    varDecl: getTerminator('var_decl', ';'),
    exprStmt: getTerminator('expr_stmt', ';'),
    returnStmt: getTerminator('return_stmt', ';'),
    breakStmt: getTerminator('break_stmt', ';'),
    continueStmt: getTerminator('continue_stmt', ';'),
    doWhileStmt: getTerminator('do_while_stmt', ';'),
    usingDirective: getTerminator('using_directive', ';'),
    importDirective: getTerminator('import_directive', ';'),
  };

  return {
    declaredTokens,
    precedenceTable,
    grammarRules,
    activeStatementRules,
    activeTopLevelRules,
    terminators,
  };
}

function getCompiledGrammar(overrideSpec) {
  if (overrideSpec !== undefined) {
    return compileParserSpec(overrideSpec);
  }
  if (!cachedGrammar) {
    cachedGrammar = compileParserSpec(activeSpec);
  }
  return cachedGrammar;
}

function normalizeType(rawType) {
  if (!rawType) return 'void';
  if (rawType === 'boolean') return 'bool';
  if (rawType === 'String') return 'string';
  if (rawType === 'integer') return 'int';
  if (rawType === 'long' || rawType === 'short' || rawType === 'unsigned') return 'int';
  return rawType;
}

const MODIFIER_KEYWORDS = new Set([
  'public',
  'private',
  'protected',
  'static',
  'final',
  'const',
]);

const INT_QUALIFIERS = new Set(['unsigned', 'long', 'short']);

export function parse(tokens, dialect = 'c', overrideSpec) {
  const start = performance.now();
  let nodeCounter = 1;

  const nextId = () => `ast_${nodeCounter++}`;

  const node = (nodeType, tok, props = {}) => ({
    id: nextId(),
    nodeType,
    line: tok?.line || 1,
    column: tok?.column || 1,
    ...props,
  });

  try {
    const grammar = getCompiledGrammar(overrideSpec);
    const {
      declaredTokens,
      precedenceTable,
      grammarRules,
      activeStatementRules,
      activeTopLevelRules,
      terminators,
    } = grammar;

    if (!Array.isArray(tokens)) {
      throw new ParseError('Invalid token stream.', { line: 1, column: 1 });
    }

    const requireRule = (ruleName, keywordLabel, tok) => {
      if (!grammarRules.has(ruleName) || !activeStatementRules.has(ruleName)) {
        throw new ParseError(
          `'${keywordLabel}' statement is disabled (missing or commented-out '${ruleName}' rule in 2_parser.y).`,
          tok
        );
      }
    };

    const requireTopRule = (ruleName, label, tok) => {
      if (!grammarRules.has(ruleName) || !activeTopLevelRules.has(ruleName)) {
        throw new ParseError(
          `'${label}' declaration is disabled (missing or commented-out '${ruleName}' rule in 2_parser.y).`,
          tok
        );
      }
    };

    let pos = 0;
    const userTypes = new Set();
    let currentClassName = null;

    const peek = (offset = 0) => tokens[pos + offset] || null;
    const prev = () => tokens[pos - 1] || tokens[0] || { line: 1, column: 1 };
    const isAtEnd = () => pos >= tokens.length;

    const matchValue = (...vals) => {
      const tok = peek();
      if (tok && vals.includes(tok.value)) {
        pos++;
        return tok;
      }
      return null;
    };

    const checkValue = (val, offset = 0) => {
      const tok = peek(offset);
      return Boolean(tok && tok.value === val);
    };

    const expectValue = (val, msg) => {
      const tok = peek();
      if (!tok || tok.value !== val) {
        const ref = tok || prev();
        throw new ParseError(
          msg || `Expected '${val}'${tok ? `, got '${tok.value}'` : ' at end of file'}.`,
          ref
        );
      }
      pos++;
      return tok;
    };

    const expectIdentifier = (msg) => {
      const tok = peek();
      if (!tok || tok.type !== 'IDENTIFIER') {
        const ref = tok || prev();
        throw new ParseError(
          msg || `Expected identifier${tok ? `, got '${tok.value}'` : ''}.`,
          ref
        );
      }
      pos++;
      return tok;
    };

    const isTypeStart = (offset = 0) => {
      const tok = peek(offset);
      if (!tok) return false;
      if (tok.type === 'TYPE') return true;
      if (tok.value === 'Scanner' || tok.value === 'vector') return true;
      if (tok.value === 'struct' && peek(offset + 1)?.type === 'IDENTIFIER') return true;
      if (userTypes.has(tok.value)) {
        const next = peek(offset + 1);
        if (next && next.value === '(') return false;
        return true;
      }
      if (tok.value === 'std' && checkValue('::', offset + 1)) {
        const inner = peek(offset + 2);
        return Boolean(
          inner && (inner.type === 'TYPE' || inner.value === 'vector' || inner.value === 'string')
        );
      }
      return false;
    };

    const consumeType = () => {
      const tok = peek();
      if (!tok) throw new ParseError('Expected type specifier.', prev());

      if (tok.value === 'struct') {
        pos++;
        const sName = expectIdentifier('Expected struct name.');
        userTypes.add(sName.value);
        return { raw: sName.value, normalized: sName.value, tok: sName, isStruct: true };
      }

      if (tok.value === 'std' && checkValue('::', 1)) {
        pos += 2;
        return consumeType();
      }

      if (tok.value === 'vector') {
        pos++;
        expectValue('<', "Expected '<' after vector.");
        const inner = consumeType();
        expectValue('>', "Expected '>' after vector element type.");
        return {
          raw: `vector<${inner.normalized}>`,
          normalized: inner.normalized,
          isVector: true,
          tok,
        };
      }

      if (INT_QUALIFIERS.has(tok.value)) {
        let lastTok = tok;
        while (peek() && INT_QUALIFIERS.has(peek().value)) {
          lastTok = peek();
          pos++;
        }
        if (
          peek() &&
          (peek().value === 'int' || peek().value === 'char' || peek().value === 'double')
        ) {
          const base = peek();
          pos++;
          return { raw: base.value, normalized: normalizeType(base.value), tok: base };
        }
        return { raw: lastTok.value, normalized: 'int', tok: lastTok };
      }

      if (tok.type === 'TYPE') {
        if (!declaredTokens.has('TYPE')) {
          throw new ParseError("Missing %token TYPE declaration in 2_parser.y.", tok);
        }
        pos++;
        return { raw: tok.value, normalized: normalizeType(tok.value), tok };
      }

      if (tok.value === 'Scanner' || userTypes.has(tok.value)) {
        pos++;
        return { raw: tok.value, normalized: tok.value, tok };
      }

      throw new ParseError(`Expected type name, got '${tok.value}'.`, tok);
    };

    const consumeArrayDimensionsAfterType = () => {
      let dims = 0;
      while (checkValue('[') && checkValue(']', 1)) {
        pos += 2;
        dims++;
      }
      return dims;
    };

    const parseProgram = () => {
      const firstTok = peek() || { line: 1, column: 1 };
      const body = [];

      while (!isAtEnd()) {
        const tok = peek();

        if (tok.type === 'PREPROCESSOR') {
          pos++;
          body.push(node('Directive', tok, { value: tok.value }));
          continue;
        }

        if (dialect === 'cpp' && tok.value === 'using') {
          requireTopRule('using_directive', 'using', tok);
          pos++;
          expectValue('namespace', "Expected 'namespace' after 'using'.");
          const nsTok = peek();
          if (!nsTok || (nsTok.type !== 'IDENTIFIER' && nsTok.value !== 'std')) {
            throw new ParseError('Expected namespace identifier.', nsTok || prev());
          }
          pos++;
          expectValue(
            terminators.usingDirective,
            `Expected '${terminators.usingDirective}' after using namespace directive.`
          );
          body.push(node('UsingDirective', tok, { namespace: nsTok.value }));
          continue;
        }

        if (dialect === 'java' && (tok.value === 'import' || tok.value === 'package')) {
          requireTopRule('import_directive', tok.value, tok);
          const kind = tok.value;
          pos++;
          let target = '';
          while (!isAtEnd() && !checkValue(terminators.importDirective)) {
            target += peek().value;
            pos++;
          }
          expectValue(
            terminators.importDirective,
            `Expected '${terminators.importDirective}' after ${kind} statement.`
          );
          body.push(node('Directive', tok, { value: `${kind} ${target}` }));
          continue;
        }

        if (
          tok.value === 'struct' &&
          peek(1)?.type === 'IDENTIFIER' &&
          checkValue('{', 2)
        ) {
          requireTopRule('struct_decl', 'struct', tok);
          body.push(parseStructOrClassDecl('struct'));
          continue;
        }

        if (
          tok.value === 'class' ||
          ((tok.value === 'public' || tok.value === 'private' || tok.value === 'protected') &&
            checkValue('class', 1))
        ) {
          requireTopRule('class_decl', 'class', tok);
          body.push(parseStructOrClassDecl('class'));
          continue;
        }

        body.push(parseTopLevelDecl());
      }

      return node('Program', firstTok, { dialect, body });
    };

    const parseStructOrClassDecl = (defaultKind = 'class') => {
      const startTok = peek();
      matchValue('public', 'private', 'protected');
      const kindTok = matchValue('class', 'struct');
      const kind = kindTok?.value || defaultKind;
      const nameTok = expectIdentifier(`Expected ${kind} name.`);
      userTypes.add(nameTok.value);

      expectValue('{', `Expected '{' to open ${kind} body.`);
      const prevClass = currentClassName;
      currentClassName = nameTok.value;
      const members = [];

      while (!isAtEnd() && !checkValue('}')) {
        if (
          (checkValue('public') || checkValue('private') || checkValue('protected')) &&
          checkValue(':', 1)
        ) {
          pos += 2;
          continue;
        }

        const mods = [];
        while (peek() && MODIFIER_KEYWORDS.has(peek().value)) {
          mods.push(peek().value);
          pos++;
        }

        if (checkValue(currentClassName) && checkValue('(', 1)) {
          const ctorTok = peek();
          pos += 2;
          const params = parseParamList();
          expectValue(')', "Expected ')' after constructor parameters.");
          const body = parseBlock();
          members.push(
            node('FunctionDecl', ctorTok, {
              name: currentClassName,
              returnType: currentClassName,
              isConstructor: true,
              modifiers: mods,
              params,
              body,
            })
          );
          continue;
        }

        members.push(parseTopLevelDecl(mods));
      }

      expectValue('}', `Expected '}' to close ${kind} body.`);
      matchValue(';');
      currentClassName = prevClass;

      return node('ClassDecl', startTok, {
        kind,
        name: nameTok.value,
        members,
      });
    };

    const parseParamList = () => {
      const params = [];
      if (!checkValue(')')) {
        do {
          const pTok = peek();
          matchValue('const', 'final');
          const pType = consumeType();
          let pDims = consumeArrayDimensionsAfterType();
          const isPointer = Boolean(matchValue('*'));
          const isReference = Boolean(matchValue('&'));
          const pName = expectIdentifier('Expected parameter name.');
          while (checkValue('[') && checkValue(']', 1)) {
            pos += 2;
            pDims++;
          }
          params.push(
            node('Param', pTok, {
              name: pName.value,
              dataType: pType.normalized,
              isArray: pDims > 0 || Boolean(pType.isVector),
              dimensions: pDims,
              isPointer,
              isReference,
            })
          );
        } while (matchValue(','));
      }
      return params;
    };

    const parseTopLevelDecl = (modifiers = []) => {
      const startTok = peek();
      while (peek() && MODIFIER_KEYWORDS.has(peek().value)) {
        modifiers.push(peek().value);
        pos++;
      }

      const typeInfo = consumeType();
      const bracketDimsAfterType = consumeArrayDimensionsAfterType();
      const isPointer = Boolean(matchValue('*'));
      const nameTok = expectIdentifier('Expected declaration identifier.');

      if (checkValue('(')) {
        requireTopRule('function_decl', 'function', startTok);
        pos++;
        const params = parseParamList();
        expectValue(')', "Expected ')' after parameter list.");
        if (matchValue(';')) {
          return node('FunctionProto', startTok, {
            name: nameTok.value,
            returnType: typeInfo.normalized,
            modifiers,
            params,
          });
        }
        const body = parseBlock();
        return node('FunctionDecl', startTok, {
          name: nameTok.value,
          returnType: typeInfo.normalized,
          modifiers,
          params,
          body,
        });
      }

      return parseVarOrArrayDeclRest(
        startTok,
        typeInfo,
        nameTok,
        bracketDimsAfterType,
        isPointer,
        false,
        true
      );
    };

    const parseBlock = () => {
      const openTok = expectValue('{', "Expected '{'.");
      const statements = [];
      while (!isAtEnd() && !checkValue('}')) {
        statements.push(parseStatement());
      }
      expectValue('}', "Expected '}'.");
      return node('Block', openTok, { statements });
    };

    const parseStatement = () => {
      const tok = peek();
      if (!tok) {
        throw new ParseError('Unexpected end of input inside block.', prev());
      }

      if (tok.value === terminators.exprStmt && !checkValue('{')) {
        // Standalone empty statement `;` (or `#`)
        if (tok.value === ';') {
          pos++;
          return node('EmptyStmt', tok);
        }
      }

      if (tok.value === '{') {
        return parseBlock();
      }

      if (tok.value === 'if') {
        requireRule('if_stmt', 'if', tok);
        return parseIfStmt();
      }
      if (tok.value === 'while') {
        requireRule('while_stmt', 'while', tok);
        return parseWhileStmt();
      }
      if (tok.value === 'do') {
        requireRule('do_while_stmt', 'do-while', tok);
        return parseDoWhileStmt();
      }
      if (tok.value === 'for') {
        requireRule('for_stmt', 'for', tok);
        return parseForStmt();
      }
      if (tok.value === 'switch') {
        requireRule('switch_stmt', 'switch', tok);
        return parseSwitchStmt();
      }

      if (tok.value === 'return') {
        requireRule('return_stmt', 'return', tok);
        pos++;
        let value = null;
        if (!checkValue(terminators.returnStmt)) {
          value = parseExpression();
        }
        expectValue(
          terminators.returnStmt,
          `Expected '${terminators.returnStmt}' after return statement.`
        );
        return node('ReturnStmt', tok, { value });
      }

      if (tok.value === 'break') {
        requireRule('break_stmt', 'break', tok);
        pos++;
        expectValue(
          terminators.breakStmt,
          `Expected '${terminators.breakStmt}' after break.`
        );
        return node('BreakStmt', tok);
      }

      if (tok.value === 'continue') {
        requireRule('continue_stmt', 'continue', tok);
        pos++;
        expectValue(
          terminators.continueStmt,
          `Expected '${terminators.continueStmt}' after continue.`
        );
        return node('ContinueStmt', tok);
      }

      if (tok.value === 'const' || tok.value === 'final' || isTypeStart()) {
        requireRule('var_decl', 'variable declaration', tok);
        return parseLocalVarDecl(true);
      }

      if (tok.value === 'printf' && checkValue('(', 1)) {
        return parsePrintfStmt(true);
      }

      if (tok.value === 'scanf' && checkValue('(', 1)) {
        return parseScanfStmt();
      }

      if (
        (tok.value === 'cout' && checkValue('<<', 1)) ||
        (tok.value === 'std' && checkValue('::', 1) && checkValue('cout', 2))
      ) {
        return parseCoutStmt();
      }

      if (
        (tok.value === 'cin' && checkValue('>>', 1)) ||
        (tok.value === 'std' && checkValue('::', 1) && checkValue('cin', 2))
      ) {
        return parseCinStmt();
      }

      if (
        tok.value === 'System' &&
        checkValue('.', 1) &&
        checkValue('out', 2) &&
        checkValue('.', 3)
      ) {
        return parseJavaSystemOut();
      }

      requireRule('expr_stmt', 'expression', tok);
      const expr = parseExpression();
      expectValue(
        terminators.exprStmt,
        `Expected '${terminators.exprStmt}' after expression.`
      );
      return node('ExprStmt', tok, { expression: expr });
    };

    const parseArrayLiteral = () => {
      const tok = expectValue('{', "Expected '{'.");
      const elements = [];
      if (!checkValue('}')) {
        do {
          if (checkValue('{')) {
            elements.push(parseArrayLiteral());
          } else {
            elements.push(parseExpression());
          }
        } while (matchValue(','));
      }
      expectValue('}', "Expected '}' after array initializer.");
      return node('ArrayLiteral', tok, { elements });
    };

    const parseVarOrArrayDeclRest = (
      startTok,
      typeInfo,
      firstNameTok,
      bracketDimsAfterType,
      firstIsPointer,
      firstIsRef,
      consumeSemicolon
    ) => {
      const dataType = typeInfo.normalized;
      const isVector = Boolean(typeInfo.isVector);
      const declarations = [];
      let currentNameTok = firstNameTok;
      let curPointer = firstIsPointer;
      let curRef = firstIsRef;
      let isFirst = true;

      while (true) {
        if (!isFirst) {
          curPointer = Boolean(matchValue('*'));
          curRef = Boolean(matchValue('&'));
          currentNameTok = expectIdentifier('Expected variable name after comma.');
        }
        isFirst = false;

        let dims = bracketDimsAfterType;
        const sizeExprs = [];

        while (checkValue('[')) {
          dims++;
          pos++;
          if (!checkValue(']')) {
            sizeExprs.push(parseExpression());
          } else {
            sizeExprs.push(null);
          }
          expectValue(']', "Expected ']' after array size.");
        }

        let isArray = dims > 0 || isVector;
        let init = null;

        if (matchValue('=')) {
          if (dataType === 'Scanner' && checkValue('new')) {
            pos++;
            expectValue('Scanner', "Expected 'Scanner' after 'new'.");
            expectValue('(', "Expected '(' after 'new Scanner'.");
            while (!isAtEnd() && !checkValue(')')) pos++;
            expectValue(')', "Expected ')' after Scanner argument.");
            init = node('ScannerInit', currentNameTok);
          } else if (checkValue('new')) {
            const newTok = peek();
            pos++;
            const newType = consumeType();
            if (checkValue('[')) {
              isArray = true;
              while (checkValue('[')) {
                pos++;
                sizeExprs.push(checkValue(']') ? null : parseExpression());
                expectValue(']', "Expected ']' in array allocation.");
              }
            } else if (matchValue('(')) {
              const args = [];
              if (!checkValue(')')) {
                do {
                  args.push(parseExpression());
                } while (matchValue(','));
              }
              expectValue(')', "Expected ')' after constructor arguments.");
              init = node('NewExpr', newTok, {
                className: newType.normalized,
                args,
              });
            }
          } else if (checkValue('{')) {
            if (userTypes.has(dataType) && !isArray) {
              init = parseArrayLiteral();
            } else {
              isArray = true;
              init = parseArrayLiteral();
              if (sizeExprs.length === 0) {
                sizeExprs.push(
                  node('Literal', init, {
                    dataType: 'int',
                    value: init.elements.length,
                  })
                );
              }
            }
          } else {
            init = parseExpression();
          }
        }

        if (isArray) {
          declarations.push(
            node('ArrayDecl', currentNameTok, {
              name: currentNameTok.value,
              dataType,
              isVector,
              dimensions: Math.max(1, dims, sizeExprs.length),
              sizeExpr: sizeExprs[0] || null,
              sizeExprs,
              init,
            })
          );
        } else {
          declarations.push(
            node('VarDecl', currentNameTok, {
              name: currentNameTok.value,
              dataType,
              isPointer: curPointer,
              isReference: curRef,
              isStructInstance: userTypes.has(dataType),
              init,
            })
          );
        }

        if (!matchValue(',')) break;
      }

      if (consumeSemicolon) {
        expectValue(
          terminators.varDecl,
          `Expected '${terminators.varDecl}' after variable declaration.`
        );
      }

      return declarations.length === 1
        ? declarations[0]
        : node('DeclList', startTok, { declarations });
    };

    const parseLocalVarDecl = (consumeSemicolon = true) => {
      const startTok = peek();
      matchValue('const', 'final');
      const typeInfo = consumeType();
      const bracketDims = consumeArrayDimensionsAfterType();
      const isPointer = Boolean(matchValue('*'));
      const isRef = Boolean(matchValue('&'));
      const nameTok = expectIdentifier('Expected variable name.');
      return parseVarOrArrayDeclRest(
        startTok,
        typeInfo,
        nameTok,
        bracketDims,
        isPointer,
        isRef,
        consumeSemicolon
      );
    };

    const parseIfStmt = () => {
      const tok = expectValue('if');
      expectValue('(', "Expected '(' after 'if'.");
      const condition = parseExpression();
      expectValue(')', "Expected ')' after if condition.");
      const consequent = parseStatement();
      let alternate = null;
      if (matchValue('else')) alternate = parseStatement();
      return node('IfStmt', tok, { condition, consequent, alternate });
    };

    const parseWhileStmt = () => {
      const tok = expectValue('while');
      expectValue('(', "Expected '(' after 'while'.");
      const condition = parseExpression();
      expectValue(')', "Expected ')' after while condition.");
      const body = parseStatement();
      return node('WhileStmt', tok, { condition, body });
    };

    const parseDoWhileStmt = () => {
      const tok = expectValue('do');
      const body = parseStatement();
      expectValue('while', "Expected 'while' after do-body.");
      expectValue('(', "Expected '(' after 'while'.");
      const condition = parseExpression();
      expectValue(')', "Expected ')' after do-while condition.");
      expectValue(
        terminators.doWhileStmt,
        `Expected '${terminators.doWhileStmt}' after do-while statement.`
      );
      return node('DoWhileStmt', tok, { body, condition });
    };

    const parseForStmt = () => {
      const tok = expectValue('for');
      expectValue('(', "Expected '(' after 'for'.");

      let init = null;
      if (!checkValue(';')) {
        if (checkValue('const') || isTypeStart()) {
          init = parseLocalVarDecl(false);
        } else {
          init = parseExpression();
        }
      }
      expectValue(';', "Expected ';' after for-loop initializer.");

      let condition = null;
      if (!checkValue(';')) condition = parseExpression();
      expectValue(';', "Expected ';' after for-loop condition.");

      let update = null;
      if (!checkValue(')')) update = parseExpression();
      expectValue(')', "Expected ')' after for-loop clauses.");

      const body = parseStatement();
      return node('ForStmt', tok, { init, condition, update, body });
    };

    const parseSwitchStmt = () => {
      const tok = expectValue('switch');
      expectValue('(', "Expected '(' after 'switch'.");
      const discriminant = parseExpression();
      expectValue(')', "Expected ')' after switch expression.");
      expectValue('{', "Expected '{' after switch header.");

      const cases = [];
      while (!isAtEnd() && !checkValue('}')) {
        if (matchValue('case')) {
          const test = parseExpression();
          expectValue(':', "Expected ':' after case value.");
          const statements = [];
          while (
            !isAtEnd() &&
            !checkValue('case') &&
            !checkValue('default') &&
            !checkValue('}')
          ) {
            statements.push(parseStatement());
          }
          cases.push({ test, statements });
        } else if (matchValue('default')) {
          expectValue(':', "Expected ':' after default.");
          const statements = [];
          while (
            !isAtEnd() &&
            !checkValue('case') &&
            !checkValue('default') &&
            !checkValue('}')
          ) {
            statements.push(parseStatement());
          }
          cases.push({ test: null, statements });
        } else {
          throw new ParseError("Expected 'case' or 'default' inside switch.", peek());
        }
      }

      expectValue('}', "Expected '}' to close switch.");
      return node('SwitchStmt', tok, { discriminant, cases });
    };

    const parsePrintfStmt = (consumeSemi = true) => {
      const tok = peek();
      pos++;
      expectValue('(', "Expected '(' after printf.");
      const formatExpr = parseExpression();
      const args = [];
      while (matchValue(',')) args.push(parseExpression());
      expectValue(')', "Expected ')' after printf arguments.");
      if (consumeSemi) {
        expectValue(terminators.exprStmt, `Expected '${terminators.exprStmt}' after printf.`);
      }
      return node('PrintStmt', tok, {
        mode: 'printf',
        formatExpr,
        items: args,
        newline: false,
      });
    };

    const parseScanfStmt = () => {
      const tok = expectValue('scanf');
      expectValue('(', "Expected '(' after scanf.");
      const formatTok = peek();
      if (!formatTok || formatTok.type !== 'STRING') {
        throw new ParseError(
          'First argument to scanf must be a format string literal.',
          formatTok || tok
        );
      }
      pos++;
      const targets = [];
      while (matchValue(',')) {
        const hasAmp = Boolean(matchValue('&'));
        const varTok = expectIdentifier('Expected target variable in scanf.');
        let indexExpr = null;
        if (matchValue('[')) {
          indexExpr = parseExpression();
          expectValue(']', "Expected ']' after array index.");
        }
        targets.push(
          node('ScanTarget', varTok, {
            name: varTok.value,
            indexExpr,
            byAddress: hasAmp,
          })
        );
      }
      expectValue(')', "Expected ')' after scanf arguments.");
      expectValue(terminators.exprStmt, `Expected '${terminators.exprStmt}' after scanf.`);
      return node('ScanStmt', tok, { mode: 'scanf', format: formatTok.value, targets });
    };

    const parseCoutStmt = () => {
      const tok = peek();
      if (tok.value === 'std') pos += 2;
      expectValue('cout');
      const items = [];
      while (matchValue('<<')) {
        const nextTok = peek();
        if (
          nextTok &&
          (nextTok.value === 'endl' ||
            (nextTok.value === 'std' && checkValue('::', 1) && checkValue('endl', 2)))
        ) {
          if (nextTok.value === 'std') pos += 2;
          const endlTok = peek();
          pos++;
          items.push(node('Literal', endlTok, { dataType: 'string', value: '\n' }));
        } else {
          // Use binary precedence above '<<' so stream `<<` separates items cleanly
          const shiftPrec = precedenceTable.get('<<')?.prec ?? 7;
          items.push(parseBinaryExpr(shiftPrec + 1));
        }
      }
      expectValue(
        terminators.exprStmt,
        `Expected '${terminators.exprStmt}' after cout statement.`
      );
      return node('PrintStmt', tok, { mode: 'stream', items, newline: false });
    };

    const parseCinStmt = () => {
      const tok = peek();
      if (tok.value === 'std') pos += 2;
      expectValue('cin');
      const targets = [];
      while (matchValue('>>')) {
        const varTok = expectIdentifier('Expected variable after >>.');
        let indexExpr = null;
        if (matchValue('[')) {
          indexExpr = parseExpression();
          expectValue(']', "Expected ']' after array index.");
        }
        targets.push(node('ScanTarget', varTok, { name: varTok.value, indexExpr }));
      }
      expectValue(
        terminators.exprStmt,
        `Expected '${terminators.exprStmt}' after cin statement.`
      );
      return node('ScanStmt', tok, { mode: 'cin', targets });
    };

    const parseJavaSystemOut = () => {
      const tok = expectValue('System');
      expectValue('.');
      expectValue('out');
      expectValue('.');
      const methodTok = expectIdentifier('Expected print, println, or printf after System.out.');
      if (!['print', 'println', 'printf'].includes(methodTok.value)) {
        throw new ParseError(`Unsupported System.out method '${methodTok.value}'.`, methodTok);
      }
      if (methodTok.value === 'printf') {
        pos--;
        return parsePrintfStmt(true);
      }
      expectValue('(', `Expected '(' after System.out.${methodTok.value}.`);
      const items = [];
      if (!checkValue(')')) items.push(parseExpression());
      expectValue(')', "Expected ')' after print argument.");
      expectValue(
        terminators.exprStmt,
        `Expected '${terminators.exprStmt}' after System.out statement.`
      );
      return node('PrintStmt', tok, {
        mode: methodTok.value,
        items,
        newline: methodTok.value === 'println',
      });
    };

    // Dynamic Precedence-Climbing Expression Parser driven by %left / %right in 2_parser.y
    const parseExpression = () => parseAssignment();

    const parseAssignment = () => {
      const ternaryPrec = precedenceTable.get('?')?.prec ?? 2;
      const expr = parseTernary(ternaryPrec + 1);
      const tok = peek();
      const opInfo = tok ? precedenceTable.get(tok.value) : null;
      const assignOps = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
      if (tok && assignOps.has(tok.value) && opInfo) {
        pos++;
        const value = parseAssignment();
        const isDeref = expr.nodeType === 'UnaryExpr' && expr.operator === '*';
        if (
          expr.nodeType !== 'Identifier' &&
          expr.nodeType !== 'ArrayAccess' &&
          expr.nodeType !== 'MemberExpr' &&
          !isDeref
        ) {
          throw new ParseError('Invalid assignment target.', tok);
        }
        return node('Assign', tok, { operator: tok.value, target: expr, value });
      }
      return expr;
    };

    const parseTernary = (binaryMinPrec) => {
      const cond = parseBinaryExpr(binaryMinPrec);
      if (precedenceTable.has('?') && matchValue('?')) {
        const consequent = parseExpression();
        expectValue(':', "Expected ':' in ternary expression.");
        const alternate = parseTernary(binaryMinPrec);
        return node('TernaryExpr', cond, { condition: cond, consequent, alternate });
      }
      return cond;
    };

    const BINARY_OPS = new Set([
      '||',
      '&&',
      '|',
      '^',
      '&',
      '==',
      '!=',
      '<',
      '<=',
      '>',
      '>=',
      '<<',
      '>>',
      '+',
      '-',
      '*',
      '/',
      '%',
    ]);

    const parseBinaryExpr = (minPrec = 1) => {
      let left = parseUnary();

      while (true) {
        const tok = peek();
        if (!tok || !BINARY_OPS.has(tok.value)) break;
        const opInfo = precedenceTable.get(tok.value);
        if (!opInfo || opInfo.prec < minPrec) break;

        pos++;
        const nextMinPrec = opInfo.assoc === 'right' ? opInfo.prec : opInfo.prec + 1;
        const right = parseBinaryExpr(nextMinPrec);
        left = node('BinaryExpr', tok, { operator: tok.value, left, right });
      }

      return left;
    };

    const parseUnary = () => {
      const opTok = matchValue('!', '~', '-', '+', '*', '&', '++', '--');
      if (opTok) {
        const operand = parseUnary();
        if (opTok.value === '++' || opTok.value === '--') {
          return node('UpdateExpr', opTok, {
            operator: opTok.value,
            argument: operand,
            prefix: true,
          });
        }
        return node('UnaryExpr', opTok, { operator: opTok.value, operand });
      }
      return parsePostfix();
    };

    const parsePostfix = () => {
      let expr = parsePrimary();

      while (true) {
        if (matchValue('(')) {
          if (expr.nodeType !== 'Identifier') {
            throw new ParseError('Expression is not callable.', expr);
          }
          const args = [];
          if (!checkValue(')')) {
            do {
              args.push(parseExpression());
            } while (matchValue(','));
          }
          expectValue(')', "Expected ')' after function arguments.");
          expr = node('CallExpr', expr, { callee: expr.name, args });
        } else if (matchValue('[')) {
          const index = parseExpression();
          expectValue(']', "Expected ']' after array index.");
          expr = node('ArrayAccess', expr, { array: expr, index });
        } else if (checkValue('.') || checkValue('->')) {
          const dotTok = peek();
          const viaPointer = dotTok.value === '->';
          pos++;
          const propTok = expectIdentifier('Expected member name.');
          if (matchValue('(')) {
            const args = [];
            if (!checkValue(')')) {
              do {
                args.push(parseExpression());
              } while (matchValue(','));
            }
            expectValue(')', "Expected ')' after method arguments.");
            expr = node('MethodCallExpr', dotTok, {
              object: expr,
              method: propTok.value,
              args,
              viaPointer,
            });
          } else {
            expr = node('MemberExpr', dotTok, {
              object: expr,
              property: propTok.value,
              viaPointer,
            });
          }
        } else if (checkValue('++') || checkValue('--')) {
          const opTok = peek();
          pos++;
          expr = node('UpdateExpr', opTok, {
            operator: opTok.value,
            argument: expr,
            prefix: false,
          });
        } else {
          break;
        }
      }

      return expr;
    };

    const parsePrimary = () => {
      const tok = peek();
      if (!tok) {
        throw new ParseError('Unexpected end of expression.', prev());
      }

      if (tok.type === 'INT') {
        pos++;
        return node('Literal', tok, { dataType: 'int', value: parseInt(tok.value, 10) });
      }
      if (tok.type === 'FLOAT') {
        pos++;
        return node('Literal', tok, { dataType: 'double', value: parseFloat(tok.value) });
      }
      if (tok.type === 'STRING') {
        pos++;
        return node('Literal', tok, { dataType: 'string', value: tok.value });
      }
      if (tok.type === 'CHAR') {
        pos++;
        return node('Literal', tok, { dataType: 'char', value: tok.value });
      }
      if (tok.type === 'BOOLEAN') {
        pos++;
        return node('Literal', tok, { dataType: 'bool', value: tok.value === 'true' });
      }
      if (tok.value === 'null' || tok.value === 'nullptr') {
        pos++;
        return node('Literal', tok, { dataType: 'int', value: 0 });
      }
      if (tok.value === 'this') {
        pos++;
        return node('Identifier', tok, { name: 'this' });
      }
      if (tok.value === 'sizeof') {
        pos++;
        expectValue('(', "Expected '(' after sizeof.");
        while (!isAtEnd() && !checkValue(')')) pos++;
        expectValue(')', "Expected ')' after sizeof.");
        return node('Literal', tok, { dataType: 'int', value: 4 });
      }
      if (tok.value === 'std' && checkValue('::', 1)) {
        pos += 2;
        const inner = expectIdentifier('Expected identifier after std::.');
        return node('Identifier', tok, { name: `std::${inner.value}` });
      }
      if (tok.type === 'IDENTIFIER') {
        pos++;
        return node('Identifier', tok, { name: tok.value });
      }
      if (tok.value === '(') {
        pos++;
        if (isTypeStart() && checkValue(')', 1)) {
          const castType = consumeType();
          expectValue(')');
          const target = parseUnary();
          return node('CastExpr', tok, {
            targetType: castType.normalized,
            operand: target,
          });
        }
        const expr = parseExpression();
        expectValue(')', "Expected ')' after parenthesized expression.");
        return expr;
      }

      throw new ParseError(`Unexpected token '${tok.value}' in expression.`, tok);
    };

    const ast = parseProgram();
    const durationMs = Number((performance.now() - start).toFixed(2));
    const nodeCount = nodeCounter - 1;

    return {
      success: true,
      durationMs,
      data: { ast, nodeCount },
      errors: [],
      summary: `Parsed AST with ${nodeCount} nodes cleanly`,
    };
  } catch (err) {
    const durationMs = Number((performance.now() - start).toFixed(2));
    const tok = err?.token || { line: 1, column: 1 };
    return {
      success: false,
      durationMs,
      data: { ast: null, nodeCount: 0 },
      errors: [
        {
          phase: 2,
          line: tok.line || 1,
          column: tok.column || 1,
          message: err?.message || 'Syntax error.',
        },
      ],
      summary: `Syntax error at line ${tok.line || 1}:${tok.column || 1}`,
    };
  }
}
