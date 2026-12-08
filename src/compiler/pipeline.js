// Master controller orchestrating Phases 1 -> 6 sequentially with per-phase timing

import { onLexerSpecUpdate, tokenize } from './engine/lexEngine.js';
import { onParserSpecUpdate, parse } from './engine/yaccEngine.js';
import { analyzeSemantics } from './phases/3_semanticAnalyzer.js';
import { generateIR } from './phases/4_intermediateCodeGen.js';
import { optimizeIR } from './phases/5_codeOptimizer.js';
import { generateAssembly } from './phases/6_targetCodeGen.js';

export const PHASE_META = [
  { id: 1, key: 'lexical', shortLabel: '1. Lexical', name: 'Lexical Analysis' },
  { id: 2, key: 'syntax', shortLabel: '2. Syntax', name: 'Syntax Analysis (AST)' },
  { id: 3, key: 'semantic', shortLabel: '3. Semantic', name: 'Semantic & Symbol Table' },
  { id: 4, key: 'ir', shortLabel: '4. IR', name: 'Intermediate Code (TAC)' },
  { id: 5, key: 'optimizer', shortLabel: '5. Optimizer', name: 'Code Optimizer' },
  { id: 6, key: 'codegen', shortLabel: '6. Assembly', name: 'Target Assembly (x86-64)' },
];

export function subscribePipelineUpdates(cb) {
  const unsubLex = onLexerSpecUpdate(cb);
  const unsubYacc = onParserSpecUpdate(cb);
  return () => {
    unsubLex();
    unsubYacc();
  };
}

export function runCompilerPipeline(source, dialect = 'c') {
  const totalStart = performance.now();
  const phases = {};
  let failedPhase = null;
  let allErrors = [];

  // Phase 1: Lexical Analysis (driven by 1_lexer.l via lexEngine.js)
  const p1 = tokenize(source, dialect);
  phases[1] = p1;
  if (!p1.success) {
    failedPhase = 1;
    allErrors = p1.errors;
    return buildResult(false, phases, failedPhase, allErrors, totalStart);
  }

  // Phase 2: Syntax Analysis (driven by 2_parser.y via yaccEngine.js)
  const p2 = parse(p1.data.tokens, dialect);
  phases[2] = p2;
  if (!p2.success) {
    failedPhase = 2;
    allErrors = p2.errors;
    return buildResult(false, phases, failedPhase, allErrors, totalStart);
  }

  // Phase 3: Semantic Analysis
  const p3 = analyzeSemantics(p2.data.ast, dialect);
  phases[3] = p3;
  if (!p3.success) {
    failedPhase = 3;
    allErrors = p3.errors;
    return buildResult(false, phases, failedPhase, allErrors, totalStart);
  }

  // Phase 4: Intermediate Code Generation
  const p4 = generateIR(p2.data.ast);
  phases[4] = p4;
  if (!p4.success) {
    failedPhase = 4;
    allErrors = p4.errors;
    return buildResult(false, phases, failedPhase, allErrors, totalStart);
  }

  // Phase 5: Code Optimization
  const p5 = optimizeIR(p4.data);
  phases[5] = p5;
  if (!p5.success) {
    failedPhase = 5;
    allErrors = p5.errors;
    return buildResult(false, phases, failedPhase, allErrors, totalStart);
  }

  // Phase 6: Target Assembly Generation
  const p6 = generateAssembly(p5.data);
  phases[6] = p6;
  if (!p6.success) {
    failedPhase = 6;
    allErrors = p6.errors;
    return buildResult(false, phases, failedPhase, allErrors, totalStart);
  }

  return buildResult(true, phases, null, [], totalStart);
}

function buildResult(success, phases, failedPhase, errors, totalStart) {
  return {
    success,
    failedPhase,
    errors,
    phases,
    totalDurationMs: Number((performance.now() - totalStart).toFixed(2)),
    timestamp: new Date().toISOString(),
  };
}
