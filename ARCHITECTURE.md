# Chronos Compiler Studio — Architecture & Viva Guide

Chronos pairs a minimalist **React + Vite** workbench with a genuine, textbook **Flex + Bison + C99** 6-phase compiler (`compiler/`) and a lightweight **Node.js + Express** bridge (`server/index.js`) that auto-rebuilds on `.l`/`.y`/`.c` edits and runs compiled C, C++, and Java natively with real `stdin`.

---

## 1. End-to-End Data Flow

```text
  [React + Monaco UI]  ──POST /api/compile──▶  [Node.js Express Bridge (port 3001)]
         ▲                                          │
         │                                          ├──▶ 1. compiler/build/minicc(.exe)
         │                                          │       ├─ Phase 1: Flex (1_lexer.l)      -> Tokens
         │                                          │       ├─ Phase 2: Bison (2_parser.y)    -> AST
         │                                          │       ├─ Phase 3: 3_semantic.c + symtab -> Symbol Table
         │                                          │       ├─ Phase 4: 4_tac.c               -> Unoptimized TAC
         │                                          │       ├─ Phase 5: 5_optimizer.c         -> Folded/Pruned TAC
         │                                          │       └─ Phase 6: 6_codegen.c           -> Pseudo x86-64
         │                                          │       └─ stdout: 1 structured JSON report
         │                                          │
         │                                          └──▶ 2. Native Runner (if Phases 1–3 succeed)
         │                                                  ├─ C:    gcc  main.c   -> prog (with stdin)
         │                                                  ├─ C++:  g++  main.cpp -> prog (with stdin)
         │                                                  └─ Java: javac / java  -> stdout/stderr
         │
         └────── GET /api/events (SSE) ◀──── File Watcher on compiler/*.l, *.y, *.c (250ms debounce)
```

---

## 2. File-by-File Guide (`compiler/`)

Every file in `compiler/` is short, single-purpose C99 / Flex / Bison so you can explain any phase directly during a viva:

- **`compiler/1_lexer.l`** — Phase 1 (Lexical Analysis): Defines Flex regex macros (`DIGIT`, `LETTER`, `ID`, `INT`, `FLOAT`), strips whitespace/comments/directives, records tokens (`{ id, type, category, value, line, column }`) + lexical errors, and returns Bison token IDs.
- **`compiler/2_parser.y`** — Phase 2 (Syntax Analysis): Declares `%token` terminals, explicit `%left`/`%right` operator precedence, and Context-Free Grammar productions (`program`, `func_decl`, `var_decl`, `if_stmt`, `while_stmt`, `for_stmt`, `io_stmt`, `expr`) that build the AST.
- **`compiler/ast.h` & `compiler/ast.c`** — Unified `AstNode` struct (`nodeType`, `name`, `op`, `value`, `dataType`, `left`, `right`, `cond`, `init`, `step`, `body`, `next`) with a recursive JSON serializer and safe string escaping (`print_json_string`).
- **`compiler/symtab.h` & `compiler/symtab.c`** — Array-based scoped Symbol Table recording identifier `name`, `type`, `kind`, `scope`, `line`, and `sizeBytes`.
- **`compiler/3_semantic.h` & `compiler/3_semantic.c`** — Phase 3 (Semantic Analysis): Two-pass AST walker (Pass 1 registers functions; Pass 2 verifies variable declarations, scope depth, and duplicate declarations) and emits Semantic Check badges + Symbol Table JSON.
- **`compiler/4_tac.h` & `compiler/4_tac.c`** — Phase 4 (Intermediate Code Generation): Walks the AST to generate flat Three-Address Code (`{ op, arg1, arg2, result }`) using virtual temporaries (`t0`, `t1`, ...) and branch labels (`L0`, `L1`, ...).
- **`compiler/5_optimizer.h` & `compiler/5_optimizer.c`** — Phase 5 (Code Optimization): Performs Constant Folding (`10 + 20 * 2 -> 50`), Constant/Copy Propagation, and Dead-Code Elimination, outputting side-by-side `diffRows` and plain-English optimization logs.
- **`compiler/6_codegen.h` & `compiler/6_codegen.c`** — Phase 6 (Target Code Generation): Lowers optimized TAC into commented pseudo-x86-64 `.data` and `.text` assembly instructions.
- **`compiler/main.c` & `compiler/Makefile`** — Master C99 driver running Phases 1–6 sequentially into one valid JSON object; `Makefile` compiles `compiler/build/minicc(.exe)`.

---

## 3. Bridge & Frontend Files

- **`server/index.js`** — Express server on port `3001` that auto-detects `flex`/`bison`/`gcc`/`g++`/`javac`/`java`, compiles `minicc` on startup and whenever `.l`/`.y`/`.c` files change, pushes `/api/events` SSE notifications, and runs `/api/compile` + `/api/run-native` safely with piped `stdin` and a 5s timeout.
- **`src/services/compilerApi.js`** — Frontend API client (`compileAndRun`, `runNative`, `subscribeServerEvents`, `PHASE_META`).
- **`src/data/presets.js`** — `DIALECTS` metadata and 3 starter presets each for C, C++, and Java (`Optimization Showcase`, `Loops & Conditionals`, and `User Input (stdin) Demo`).
- **`src/App.jsx`** & **`src/components/`** — Minimalist split-pane Monaco editor, `Output` + Phase `1–6` underline tabs, SVG AST tree visualizer, side-by-side TAC optimizer diff, and SSE live-reload hook.

---

## 4. 30-Second Live Viva Demo Script

Run `npm run dev` (starts both the Node bridge and Vite UI together), open the browser on `Hello / Optimization Showcase`, and show these 3 live edits in VS Code (`Ctrl+S` triggers auto-rebuild + instant browser re-run):

1. **Phase 1 Lexer Rule Edit (`compiler/1_lexer.l`):**
   - Change `"int"` to `"integer"` on the type rule and press `Ctrl+S`.
   - Browser updates automatically: `int base = ...;` fails cleanly at Phase 1/2 because `int` is now tokenized as `IDENTIFIER` instead of `TYPE`. Restore `"int"` and save.
2. **Phase 2 Operator Precedence Swap (`compiler/2_parser.y`):**
   - Swap the order of `%left '+' '-'` and `%left '*' '/' '%'` (putting `* / %` *above* `+ -` so `+` gets higher precedence than `*`) and press `Ctrl+S`.
   - Inspect **Phase 2 (AST)** and **Phase 5 (Optimizer)**: `10 + 20 * 2` immediately reshapes into `(10 + 20) * 2` and folds to `60` instead of `50`! Restore precedence and save.
3. **Phase 2 Grammar Rule / Terminator Edit (`compiler/2_parser.y`):**
   - Comment out the `while_stmt` rule (or change `';'` to `'#'` in `var_decl`) and press `Ctrl+S`.
   - Running a `while` loop immediately halts at Phase 2 with a structured Bison syntax error highlighting the exact line in Monaco—proving Phases 1 and 2 are genuinely powered by Flex & Bison. Restore and save.
