/*
 * Phase Name: Phase 3 — Semantic Analyzer
 * Input: Abstract Syntax Tree (AST) from Phase 2 + language dialect
 * Core Algorithm: Two-pass scoped Symbol Table resolution, stdlib lookup, and type coercion
 * Output: Uniform phase contract with validated Symbol Table, check flags, warnings & errors
 */

import {
  lookupBuiltinMethod,
  lookupJavaStaticMethod,
  lookupStdlibFunction,
} from '../languages/stdlib.js';

const TYPE_SIZES = {
  int: 4,
  float: 4,
  double: 8,
  char: 1,
  bool: 1,
  string: 24,
  Scanner: 32,
  void: 0,
};

function isNumericType(t) {
  return (
    t === 'int' ||
    t === 'float' ||
    t === 'double' ||
    t === 'char' ||
    t === 'bool' ||
    t === 'long' ||
    t === 'short' ||
    t === 'unsigned'
  );
}

function widenNumeric(a, b) {
  if (a === 'double' || b === 'double') return 'double';
  if (a === 'float' || b === 'float') return 'float';
  return 'int';
}

function isAssignable(targetType, sourceType) {
  if (!targetType || !sourceType) return true;
  if (targetType === sourceType) return true;
  if (isNumericType(targetType) && isNumericType(sourceType)) return true;
  if (targetType.endsWith('*') && isNumericType(sourceType)) return true;
  return false;
}

function unwrapArrayBase(typeStr) {
  let base = typeStr || 'int';
  while (base.endsWith('[]')) {
    base = base.slice(0, -2);
  }
  return base;
}

export function analyzeSemantics(ast, dialect = 'c') {
  const start = performance.now();
  const errors = [];
  const warnings = [];
  const symbols = [];

  const checkStatus = {
    scopeCheck: { passed: true, details: 'All scopes properly nested without redeclaration' },
    declarationCheck: { passed: true, details: 'All identifiers, classes, and functions declared' },
    typeCheck: { passed: true, details: 'Expressions, assignments, and returns type-safe' },
    arityCheck: { passed: true, details: 'All function calls match declared arity' },
  };

  const failCheck = (key, line, column, message) => {
    checkStatus[key].passed = false;
    checkStatus[key].details = message;
    errors.push({ phase: 3, line: line || 1, column: column || 1, message });
  };

  const warn = (line, column, message) => {
    warnings.push({ phase: 3, line: line || 1, column: column || 1, message });
  };

  try {
    if (!ast || ast.nodeType !== 'Program') {
      throw new Error('Invalid AST passed to semantic analyzer.');
    }

    const scopes = [];
    const functions = new Map();
    const classes = new Map();
    let currentReturnType = null;
    let currentClassInfo = null;
    let loopDepth = 0;
    let switchDepth = 0;
    let scopeCounter = 0;

    const pushScope = (label) => {
      scopes.push({ label, id: scopeCounter++, map: new Map() });
    };

    const popScope = () => {
      scopes.pop();
    };

    const currentScope = () => scopes[scopes.length - 1];

    const declareSymbol = (name, info, node) => {
      const top = currentScope();
      if (top.map.has(name)) {
        failCheck(
          'scopeCheck',
          node.line,
          node.column,
          `Redeclaration of '${name}' in scope '${top.label}'.`
        );
        return;
      }
      top.map.set(name, info);
      const dimSuffix = info.isArray
        ? '[]'.repeat(Math.max(1, info.dimensions || 1))
        : '';
      symbols.push({
        name,
        type: info.isVector ? `vector<${info.type}>` : `${info.type}${dimSuffix}`,
        kind: info.kind,
        scope: top.label,
        line: node.line || 1,
        sizeBytes: info.sizeBytes,
      });
    };

    const lookupSymbol = (name) => {
      for (let i = scopes.length - 1; i >= 0; i--) {
        if (scopes[i].map.has(name)) {
          return scopes[i].map.get(name);
        }
      }
      return null;
    };

    // PASS 1: Register all structs, classes, global variables, and function signatures
    const registerGlobalsAndSignatures = (nodes, enclosingClass = null) => {
      for (const item of nodes || []) {
        if (!item) continue;
        if (item.nodeType === 'ClassDecl') {
          const clsInfo = {
            name: item.name,
            kind: item.kind || 'class',
            fields: new Map(),
            methods: new Map(),
          };
          classes.set(item.name, clsInfo);
          symbols.push({
            name: item.name,
            type: item.kind || 'class',
            kind: item.kind || 'class',
            scope: 'global',
            line: item.line || 1,
            sizeBytes: 0,
          });
          registerGlobalsAndSignatures(item.members || [], clsInfo);
        } else if (item.nodeType === 'FunctionDecl' || item.nodeType === 'FunctionProto') {
          const paramTypes = (item.params || []).map((p) =>
            p.isArray ? `${p.dataType}[]` : p.dataType
          );
          const sig = `${item.returnType}(${paramTypes.join(', ')})`;

          if (enclosingClass && !item.modifiers?.includes('static') && item.name !== 'main') {
            enclosingClass.methods.set(item.name, item);
          }

          const existing = functions.get(item.name);
          if (existing && existing.nodeType === 'FunctionDecl' && item.nodeType === 'FunctionDecl') {
            if (!enclosingClass) {
              failCheck(
                'scopeCheck',
                item.line,
                item.column,
                `Duplicate function declaration '${item.name}'.`
              );
            }
          } else {
            functions.set(item.name, item);
            if (!existing) {
              symbols.push({
                name: item.name,
                type: sig,
                kind: item.isConstructor ? 'constructor' : 'function',
                scope: enclosingClass ? `class:${enclosingClass.name}` : 'global',
                line: item.line || 1,
                sizeBytes: 0,
              });
            }
          }
        } else if (enclosingClass && item.nodeType === 'VarDecl') {
          enclosingClass.fields.set(item.name, item.dataType);
          symbols.push({
            name: item.name,
            type: item.dataType,
            kind: 'field',
            scope: `class:${enclosingClass.name}`,
            line: item.line || 1,
            sizeBytes: TYPE_SIZES[item.dataType] ?? 4,
          });
        } else if (enclosingClass && item.nodeType === 'DeclList') {
          for (const d of item.declarations || []) {
            if (d.nodeType === 'VarDecl') {
              enclosingClass.fields.set(d.name, d.dataType);
            }
          }
        }
      }
    };

    const getArrayRootName = (expr) => {
      if (!expr) return null;
      if (expr.nodeType === 'Identifier') return expr.name;
      if (expr.nodeType === 'ArrayAccess') return getArrayRootName(expr.array);
      return null;
    };

    const analyzeExpr = (expr) => {
      if (!expr) return 'void';

      switch (expr.nodeType) {
        case 'Literal':
          return expr.dataType;

        case 'Identifier': {
          if (expr.name === 'this' && currentClassInfo) {
            return currentClassInfo.name;
          }
          const sym = lookupSymbol(expr.name);
          if (!sym) {
            // Check class field fallback
            if (currentClassInfo && currentClassInfo.fields.has(expr.name)) {
              return currentClassInfo.fields.get(expr.name);
            }
            failCheck(
              'declarationCheck',
              expr.line,
              expr.column,
              `Undeclared identifier '${expr.name}'.`
            );
            return 'int';
          }
          if (sym.isVector) return `vector<${sym.type}>`;
          if (sym.isArray) return `${sym.type}${'[]'.repeat(Math.max(1, sym.dimensions || 1))}`;
          return sym.type;
        }

        case 'NewExpr': {
          if (!classes.has(expr.className) && expr.className !== 'Scanner') {
            failCheck(
              'declarationCheck',
              expr.line,
              expr.column,
              `Unknown class '${expr.className}'.`
            );
          }
          for (const arg of expr.args || []) {
            analyzeExpr(arg);
          }
          return expr.className;
        }

        case 'ArrayAccess': {
          const arrType = analyzeExpr(expr.array);
          const idxType = analyzeExpr(expr.index);
          if (!isNumericType(idxType)) {
            failCheck(
              'typeCheck',
              expr.index?.line || expr.line,
              expr.index?.column || expr.column,
              `Array index must be an integer type, got '${idxType}'.`
            );
          }
          if (arrType.startsWith('vector<')) {
            return arrType.slice(7, -1);
          }
          if (arrType.endsWith('[]')) {
            return arrType.slice(0, -2);
          }
          const rootName = getArrayRootName(expr.array);
          const sym = rootName ? lookupSymbol(rootName) : null;
          if (sym && !sym.isArray && !sym.isPointer) {
            failCheck(
              'typeCheck',
              expr.line,
              expr.column,
              `'${rootName}' is not an array and cannot be indexed.`
            );
          }
          return unwrapArrayBase(arrType);
        }

        case 'MemberExpr': {
          const objType = analyzeExpr(expr.object);
          if (expr.property === 'length' && objType.endsWith('[]')) {
            return 'int';
          }
          const cls = classes.get(objType);
          if (cls && cls.fields.has(expr.property)) {
            return cls.fields.get(expr.property);
          }
          // Allow unknown struct/class member cleanly if class registered without field typing
          if (cls) {
            failCheck(
              'declarationCheck',
              expr.line,
              expr.column,
              `Member '${expr.property}' does not exist on '${objType}'.`
            );
            return 'int';
          }
          failCheck(
            'typeCheck',
            expr.line,
            expr.column,
            `Unknown member '.${expr.property}' on type '${objType}'.`
          );
          return 'int';
        }

        case 'MethodCallExpr': {
          const objName = expr.object?.name;

          // Java static calls: Math.sqrt, Integer.parseInt, Arrays.sort
          if (objName && ['Math', 'Integer', 'Double', 'Arrays'].includes(objName)) {
            const staticSpec = lookupJavaStaticMethod(objName, expr.method);
            if (!staticSpec) {
              failCheck(
                'declarationCheck',
                expr.line,
                expr.column,
                `Unknown static method '${objName}.${expr.method}()'.`
              );
              return 'double';
            }
            const actual = expr.args?.length || 0;
            if (actual < staticSpec.minArgs || actual > staticSpec.maxArgs) {
              failCheck(
                'arityCheck',
                expr.line,
                expr.column,
                `'${objName}.${expr.method}' expects ${staticSpec.minArgs} argument(s), got ${actual}.`
              );
            }
            for (const a of expr.args || []) analyzeExpr(a);
            return staticSpec.returnType;
          }

          const objType = analyzeExpr(expr.object);
          for (const a of expr.args || []) analyzeExpr(a);

          // Built-in object methods (Scanner, String/string, vector)
          const builtin = lookupBuiltinMethod(objType, expr.method);
          if (builtin) {
            const actual = expr.args?.length || 0;
            if (actual < builtin.minArgs || actual > builtin.maxArgs) {
              failCheck(
                'arityCheck',
                expr.line,
                expr.column,
                `Method '.${expr.method}' expects ${builtin.minArgs}..${builtin.maxArgs} argument(s), got ${actual}.`
              );
            }
            return builtin.returnType;
          }

          // User class methods
          const cls = classes.get(objType);
          if (cls && cls.methods.has(expr.method)) {
            const m = cls.methods.get(expr.method);
            const expected = m.params?.length || 0;
            const actual = expr.args?.length || 0;
            if (expected !== actual) {
              failCheck(
                'arityCheck',
                expr.line,
                expr.column,
                `Method '${objType}.${expr.method}' expects ${expected} argument(s), got ${actual}.`
              );
            }
            return m.returnType;
          }

          failCheck(
            'typeCheck',
            expr.line,
            expr.column,
            `Method '${expr.method}()' is not defined on type '${objType}'.`
          );
          return 'int';
        }

        case 'CallExpr': {
          // 1. User-defined function
          const fn = functions.get(expr.callee);
          if (fn) {
            const expected = fn.params ? fn.params.length : 0;
            const actual = expr.args ? expr.args.length : 0;
            if (expected !== actual) {
              failCheck(
                'arityCheck',
                expr.line,
                expr.column,
                `Function '${expr.callee}' expects ${expected} argument(s), got ${actual}.`
              );
            }
            (expr.args || []).forEach((arg, idx) => {
              const argType = analyzeExpr(arg);
              const param = fn.params?.[idx];
              if (param && !param.isPointer && !isAssignable(param.dataType, argType)) {
                failCheck(
                  'typeCheck',
                  arg.line,
                  arg.column,
                  `Argument ${idx + 1} of '${expr.callee}' expects '${param.dataType}', got '${argType}'.`
                );
              }
            });
            return fn.returnType;
          }

          // 2. Built-in C/C++ stdlib function
          const stdFn = lookupStdlibFunction(expr.callee, dialect);
          if (stdFn) {
            const actual = expr.args ? expr.args.length : 0;
            if (actual < stdFn.minArgs || actual > stdFn.maxArgs) {
              failCheck(
                'arityCheck',
                expr.line,
                expr.column,
                `Standard library function '${expr.callee}' expects ${stdFn.minArgs}..${stdFn.maxArgs} argument(s), got ${actual}.`
              );
            }
            for (const arg of expr.args || []) analyzeExpr(arg);
            return stdFn.returnType;
          }

          failCheck(
            'declarationCheck',
            expr.line,
            expr.column,
            `Call to undeclared function '${expr.callee}'.`
          );
          return 'int';
        }

        case 'CastExpr': {
          analyzeExpr(expr.operand);
          return expr.targetType;
        }

        case 'UnaryExpr': {
          const t = analyzeExpr(expr.operand);
          if (expr.operator === '!') return 'bool';
          if (expr.operator === '&') return `${t}*`;
          if (expr.operator === '*') {
            return t.endsWith('*') ? t.slice(0, -1) : t;
          }
          if (!isNumericType(t)) {
            failCheck(
              'typeCheck',
              expr.line,
              expr.column,
              `Unary '${expr.operator}' requires a numeric operand, got '${t}'.`
            );
          }
          return t;
        }

        case 'UpdateExpr': {
          if (
            expr.argument?.nodeType !== 'Identifier' &&
            expr.argument?.nodeType !== 'ArrayAccess' &&
            expr.argument?.nodeType !== 'MemberExpr'
          ) {
            failCheck(
              'typeCheck',
              expr.line,
              expr.column,
              `Operator '${expr.operator}' requires a mutable variable or element.`
            );
            return 'int';
          }
          const t = analyzeExpr(expr.argument);
          if (!isNumericType(t)) {
            failCheck(
              'typeCheck',
              expr.line,
              expr.column,
              `Operator '${expr.operator}' requires numeric operand, got '${t}'.`
            );
          }
          return t;
        }

        case 'TernaryExpr': {
          analyzeExpr(expr.condition);
          const ct = analyzeExpr(expr.consequent);
          const at = analyzeExpr(expr.alternate);
          if (ct === 'string' || at === 'string') return 'string';
          if (isNumericType(ct) && isNumericType(at)) return widenNumeric(ct, at);
          return ct;
        }

        case 'BinaryExpr': {
          const lt = analyzeExpr(expr.left);
          const rt = analyzeExpr(expr.right);
          const op = expr.operator;

          if (op === '&&' || op === '||') return 'bool';
          if (op === '==' || op === '!=') {
            if (lt !== rt && !(isNumericType(lt) && isNumericType(rt))) {
              failCheck(
                'typeCheck',
                expr.line,
                expr.column,
                `Cannot compare '${lt}' and '${rt}' with '${op}'.`
              );
            }
            return 'bool';
          }
          if (op === '<' || op === '<=' || op === '>' || op === '>=') {
            if (!isNumericType(lt) || !isNumericType(rt)) {
              failCheck(
                'typeCheck',
                expr.line,
                expr.column,
                `Relational operator '${op}' requires numeric operands, got '${lt}' and '${rt}'.`
              );
            }
            return 'bool';
          }
          if (op === '+' && (lt === 'string' || rt === 'string')) {
            return 'string';
          }
          if (!isNumericType(lt) || !isNumericType(rt)) {
            failCheck(
              'typeCheck',
              expr.line,
              expr.column,
              `Arithmetic/bitwise operator '${op}' incompatible with '${lt}' and '${rt}'.`
            );
            return 'int';
          }
          return widenNumeric(lt, rt);
        }

        case 'Assign': {
          const targetType = analyzeExpr(expr.target);
          const valType = analyzeExpr(expr.value);
          if (expr.operator !== '=' && (!isNumericType(targetType) || !isNumericType(valType))) {
            if (!(expr.operator === '+=' && targetType === 'string')) {
              failCheck(
                'typeCheck',
                expr.line,
                expr.column,
                `Compound operator '${expr.operator}' invalid for '${targetType}' and '${valType}'.`
              );
            }
          } else if (!isAssignable(targetType, valType)) {
            failCheck(
              'typeCheck',
              expr.line,
              expr.column,
              `Cannot assign '${valType}' to '${targetType}'.`
            );
          } else if (targetType === 'int' && (valType === 'double' || valType === 'float')) {
            warn(expr.line, expr.column, `Implicit narrowing from '${valType}' to 'int'.`);
          }
          return targetType;
        }

        default:
          return 'void';
      }
    };

    const analyzeVarDecl = (stmt) => {
      let initType = null;
      if (stmt.init && stmt.init.nodeType !== 'ScannerInit') {
        if (stmt.init.nodeType === 'ArrayLiteral' && stmt.isStructInstance) {
          for (const el of stmt.init.elements || []) analyzeExpr(el);
          initType = stmt.dataType;
        } else {
          initType = analyzeExpr(stmt.init);
        }
      }
      const declaredType = stmt.isPointer ? `${stmt.dataType}*` : stmt.dataType;
      if (initType && !isAssignable(declaredType, initType)) {
        failCheck(
          'typeCheck',
          stmt.line,
          stmt.column,
          `Cannot initialize '${declaredType}' variable '${stmt.name}' with '${initType}'.`
        );
      }
      declareSymbol(
        stmt.name,
        {
          type: declaredType,
          kind:
            stmt.dataType === 'Scanner'
              ? 'scanner'
              : stmt.isPointer
                ? 'pointer'
                : stmt.isStructInstance
                  ? 'object'
                  : 'variable',
          isArray: false,
          isPointer: Boolean(stmt.isPointer),
          isReference: Boolean(stmt.isReference),
          sizeBytes: stmt.isPointer ? 8 : TYPE_SIZES[stmt.dataType] ?? 8,
        },
        stmt
      );
    };

    const validateArrayLiteral = (lit, baseType) => {
      for (const el of lit.elements || []) {
        if (el.nodeType === 'ArrayLiteral') {
          validateArrayLiteral(el, baseType);
        } else {
          const elType = analyzeExpr(el);
          if (!isAssignable(baseType, elType)) {
            failCheck(
              'typeCheck',
              el.line,
              el.column,
              `Array element of type '${elType}' incompatible with '${baseType}'.`
            );
          }
        }
      }
    };

    const analyzeArrayDecl = (stmt) => {
      let totalLen = 1;
      for (const se of stmt.sizeExprs || []) {
        if (!se) continue;
        const sizeT = analyzeExpr(se);
        if (!isNumericType(sizeT)) {
          failCheck(
            'typeCheck',
            se.line || stmt.line,
            se.column || stmt.column,
            `Array size must be an integer, got '${sizeT}'.`
          );
        }
        if (se.nodeType === 'Literal' && typeof se.value === 'number') {
          totalLen *= Math.max(1, se.value);
        }
      }
      if (stmt.init && stmt.init.nodeType === 'ArrayLiteral') {
        totalLen = Math.max(totalLen, stmt.init.elements.length);
        validateArrayLiteral(stmt.init, stmt.dataType);
      }
      const baseSize = TYPE_SIZES[stmt.dataType] ?? 4;
      declareSymbol(
        stmt.name,
        {
          type: stmt.dataType,
          kind: stmt.isVector ? 'vector' : 'array',
          isArray: true,
          isVector: Boolean(stmt.isVector),
          dimensions: stmt.dimensions || 1,
          sizeBytes: stmt.isVector ? 24 : baseSize * totalLen,
        },
        stmt
      );
    };

    const analyzeStmt = (stmt) => {
      if (!stmt) return;

      switch (stmt.nodeType) {
        case 'EmptyStmt':
        case 'Directive':
        case 'UsingDirective':
        case 'FunctionProto':
          break;

        case 'Block':
          pushScope(`block:${stmt.line}`);
          for (const s of stmt.statements || []) analyzeStmt(s);
          popScope();
          break;

        case 'DeclList':
          for (const d of stmt.declarations || []) analyzeStmt(d);
          break;

        case 'VarDecl':
          analyzeVarDecl(stmt);
          break;

        case 'ArrayDecl':
          analyzeArrayDecl(stmt);
          break;

        case 'ExprStmt':
          analyzeExpr(stmt.expression);
          break;

        case 'IfStmt':
          analyzeExpr(stmt.condition);
          analyzeStmt(stmt.consequent);
          if (stmt.alternate) analyzeStmt(stmt.alternate);
          break;

        case 'WhileStmt':
          analyzeExpr(stmt.condition);
          loopDepth++;
          analyzeStmt(stmt.body);
          loopDepth--;
          break;

        case 'DoWhileStmt':
          loopDepth++;
          analyzeStmt(stmt.body);
          loopDepth--;
          analyzeExpr(stmt.condition);
          break;

        case 'ForStmt':
          pushScope(`for:${stmt.line}`);
          if (stmt.init) {
            if (
              stmt.init.nodeType === 'VarDecl' ||
              stmt.init.nodeType === 'ArrayDecl' ||
              stmt.init.nodeType === 'DeclList'
            ) {
              analyzeStmt(stmt.init);
            } else {
              analyzeExpr(stmt.init);
            }
          }
          if (stmt.condition) analyzeExpr(stmt.condition);
          if (stmt.update) analyzeExpr(stmt.update);
          loopDepth++;
          analyzeStmt(stmt.body);
          loopDepth--;
          popScope();
          break;

        case 'SwitchStmt':
          analyzeExpr(stmt.discriminant);
          switchDepth++;
          pushScope(`switch:${stmt.line}`);
          for (const c of stmt.cases || []) {
            if (c.test) analyzeExpr(c.test);
            for (const s of c.statements || []) analyzeStmt(s);
          }
          popScope();
          switchDepth--;
          break;

        case 'BreakStmt':
          if (loopDepth === 0 && switchDepth === 0) {
            failCheck(
              'scopeCheck',
              stmt.line,
              stmt.column,
              `'break' statement not within a loop or switch.`
            );
          }
          break;

        case 'ContinueStmt':
          if (loopDepth === 0) {
            failCheck(
              'scopeCheck',
              stmt.line,
              stmt.column,
              `'continue' statement not within a loop.`
            );
          }
          break;

        case 'ReturnStmt':
          if (currentReturnType === 'void' && stmt.value) {
            failCheck('typeCheck', stmt.line, stmt.column, `Void function cannot return a value.`);
          } else if (stmt.value) {
            const retT = analyzeExpr(stmt.value);
            if (currentReturnType && !isAssignable(currentReturnType, retT)) {
              failCheck(
                'typeCheck',
                stmt.line,
                stmt.column,
                `Return type '${retT}' incompatible with function return type '${currentReturnType}'.`
              );
            }
          }
          break;

        case 'PrintStmt':
          if (stmt.formatExpr) analyzeExpr(stmt.formatExpr);
          for (const item of stmt.items || []) analyzeExpr(item);
          break;

        case 'ScanStmt':
          for (const tgt of stmt.targets || []) {
            const sym = lookupSymbol(tgt.name);
            if (!sym) {
              failCheck(
                'declarationCheck',
                tgt.line,
                tgt.column,
                `Undeclared input target '${tgt.name}'.`
              );
            } else if (tgt.indexExpr) {
              const idxT = analyzeExpr(tgt.indexExpr);
              if (!isNumericType(idxT)) {
                failCheck(
                  'typeCheck',
                  tgt.line,
                  tgt.column,
                  `Array index in input statement must be numeric.`
                );
              }
            }
          }
          break;

        case 'FunctionDecl': {
          const prevRet = currentReturnType;
          currentReturnType = stmt.isConstructor ? 'void' : stmt.returnType;
          pushScope(`fn:${stmt.name}`);
          for (const p of stmt.params || []) {
            const pType = p.isPointer ? `${p.dataType}*` : p.dataType;
            declareSymbol(
              p.name,
              {
                type: pType,
                kind: 'parameter',
                isArray: Boolean(p.isArray),
                dimensions: p.dimensions || 1,
                isPointer: Boolean(p.isPointer),
                isReference: Boolean(p.isReference),
                sizeBytes: p.isArray || p.isPointer ? 8 : TYPE_SIZES[p.dataType] ?? 4,
              },
              p
            );
          }
          for (const s of stmt.body?.statements || []) {
            analyzeStmt(s);
          }
          popScope();
          currentReturnType = prevRet;
          break;
        }

        case 'ClassDecl': {
          const prevClass = currentClassInfo;
          currentClassInfo = classes.get(stmt.name) || null;
          pushScope(`class:${stmt.name}`);
          for (const m of stmt.members || []) {
            if (m.nodeType === 'FunctionDecl') {
              analyzeStmt(m);
            }
          }
          popScope();
          currentClassInfo = prevClass;
          break;
        }

        default:
          break;
      }
    };

    pushScope('global');
    registerGlobalsAndSignatures(ast.body || []);

    // PASS 2: Declare top-level globals (outside classes) and validate all bodies
    for (const top of ast.body || []) {
      analyzeStmt(top);
    }

    if (!functions.has('main')) {
      failCheck('declarationCheck', 1, 1, `Missing entry point 'main' function.`);
    }

    popScope();

    const durationMs = Number((performance.now() - start).toFixed(2));
    return {
      success: errors.length === 0,
      durationMs,
      data: {
        symbols,
        checks: checkStatus,
        warnings,
        functionCount: functions.size,
      },
      errors,
      warnings,
      summary:
        errors.length === 0
          ? `Validated ${symbols.length} symbols across ${functions.size} function(s)`
          : `Semantic check failed with ${errors.length} error(s)`,
    };
  } catch (err) {
    return {
      success: false,
      durationMs: Number((performance.now() - start).toFixed(2)),
      data: { symbols, checks: checkStatus, warnings, functionCount: 0 },
      errors: [
        {
          phase: 3,
          line: 1,
          column: 1,
          message: err?.message || 'Unexpected semantic analyzer error.',
        },
      ],
      warnings,
      summary: 'Semantic analysis crashed safely.',
    };
  }
}
