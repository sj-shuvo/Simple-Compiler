# Chronos — Client-Side 6-Phase Compiler Architecture

Chronos is a 100% browser-based C, C++, and Java compiler and virtual machine. **Phase 1** and **Phase 2** are driven directly by authentic **`1_lexer.l`** (Flex/Lex) and **`2_parser.y`** (Bison/Yacc) specifications loaded via Vite `?raw` imports, and compiled intermediate code executes inside a sandboxed Web Worker.

## Directory Structure (`src/compiler/`)

```text
src/compiler/
├── phases/
│   ├── 1_lexer.l                   # Phase 1: Authentic Flex/Lex token & regex rules
│   ├── 2_parser.y                  # Phase 2: Authentic Bison/Yacc tokens, precedence & CFG rules
│   ├── 3_semanticAnalyzer.js       # Phase 3: Two-pass scope, type checks & Symbol Table
│   ├── 4_intermediateCodeGen.js    # Phase 4: AST -> Three-Address Code (TAC)
│   ├── 5_codeOptimizer.js          # Phase 5: Constant folding, copy propagation, dead-code elimination
│   └── 6_targetCodeGen.js          # Phase 6: Optimized TAC -> Pseudo x86-64 Assembly
├── engine/
│   ├── lexEngine.js                # Browser Flex runner (imports ../phases/1_lexer.l?raw)
│   └── yaccEngine.js               # Browser Bison runner (imports ../phases/2_parser.y?raw)
├── languages/
│   ├── dialects.js                 # C, C++, Java configs & starter presets
│   └── stdlib.js                   # Standard library definitions
├── runtime/
│   └── virtualMachine.worker.js    # Sandboxed Web Worker TAC virtual machine
└── pipeline.js                     # Orchestrates Phases 1 -> 6 sequentially
```

## Pipeline Data Flow

```text
Source Code (C / C++ / Java)
  │
  ▼  [1_lexer.l ──► engine/lexEngine.js]
Token Stream [{ id, type, category, value, line, column }]
  │
  ▼  [2_parser.y ──► engine/yaccEngine.js]
Abstract Syntax Tree (JSON AST)
  │
  ▼  [3_semanticAnalyzer.js]  ◄── [languages/stdlib.js]
Validated Symbol Table + Type/Scope Checks + Warnings
  │
  ▼  [4_intermediateCodeGen.js]
Unoptimized Three-Address Code (TAC)
  │
  ▼  [5_codeOptimizer.js]
Optimized TAC (Constant Folding, Copy Prop, Dead-Code Removal) + Diff Log
  │
  ├──► [6_targetCodeGen.js] ──► Pseudo x86-64 Assembly (.data / .text)
  │
  └──► [runtime/virtualMachine.worker.js] (+ stdin) ──► Program Output (stdout)
```

---

## How Browser Flex & Bison Runners Work

### Phase 1: `1_lexer.l` + `engine/lexEngine.js`
- **`src/compiler/phases/1_lexer.l`** defines Flex macro definitions (`DIGIT`, `LETTER`, `ID`, `INT`, `FLOAT`, `WS`) in the definitions section and ordered pattern-to-token rules inside `%% ... %%` (including `<c,cpp>` / `<java>` start conditions, comments, strings, types, keywords, operators, and punctuation).
- **`src/compiler/engine/lexEngine.js`** imports `1_lexer.l?raw`, expands `{MACRO}` placeholders, compiles active rules into sticky JavaScript `RegExp` matchers, and runs standard Lex longest-match tokenization (breaking ties by rule order).

### Phase 2: `2_parser.y` + `engine/yaccEngine.js`
- **`src/compiler/phases/2_parser.y`** declares `%token` symbols, `%left` / `%right` operator precedence and associativity (lowest to highest), and readable BNF Context-Free Grammar productions inside `%% ... %%`.
- **`src/compiler/engine/yaccEngine.js`** imports `2_parser.y?raw`, validates `%token` declarations, builds a live operator-precedence table directly from `%left` / `%right` order, extracts active productions and statement terminators (`;` or edited symbol), and constructs the JSON AST.

### Live IDE Editing & Cascading Hot-Reload Flow
1. Editing and saving (`Ctrl+S`) `src/compiler/phases/1_lexer.l` or `src/compiler/phases/2_parser.y` in your IDE triggers Vite HMR (`import.meta.hot.accept`) inside `lexEngine.js` / `yaccEngine.js`.
2. The updated specification is immediately re-parsed and cached without a page reload, and `pipeline.js` notifies `App.jsx` via `subscribePipelineUpdates`.
3. `App.jsx` automatically re-runs all 6 phases and re-executes the active program in the Web Worker:
   - Changing a regex or keyword in `1_lexer.l` alters the Phase 1 token stream and cascades to Phases 2–6.
   - Swapping `%left '+' '-'` and `%left '*' '/'` or commenting out a rule in `2_parser.y` immediately reshapes the Phase 2 AST, Phase 4/5 TAC, Phase 6 Assembly, and Console output.
4. In production (`npm run build`), Vite statically bundles the `?raw` `.l` and `.y` files directly into the JavaScript output so Vercel deployments work 100% client-side with zero network fetches.

---

## Phases 3–6 & Runtime Files

- **`src/compiler/phases/3_semanticAnalyzer.js`** — Two-pass semantic analyzer registering `struct`/`class` definitions and function signatures before validating scopes, implicit type coercions, stdlib calls, and arity.
- **`src/compiler/phases/4_intermediateCodeGen.js`** — Lowers the validated AST into linear Three-Address Code (TAC) using virtual registers (`t0`, `t1`) and branch labels (`L_...`).
- **`src/compiler/phases/5_codeOptimizer.js`** — Multi-pass Constant Folding, Copy Propagation, and Dead-Code Elimination producing Before/After diff rows and a transformation log.
- **`src/compiler/phases/6_targetCodeGen.js`** — Emits commented pseudo-x86-64 assembly divided into `.data` and `.text` sections.
- **`src/compiler/runtime/virtualMachine.worker.js`** — Sandboxed ES module Web Worker executing optimized TAC with an isolated call stack (supporting recursion, pointers, C++ references, 2D arrays, objects, `stdin`, and stdlib functions) capped at 200,000 steps.
