/*
 * Phase Name: Phase 4 — Intermediate Code Generator
 * Input: Validated Abstract Syntax Tree (AST) from Phases 2 & 3
 * Core Algorithm: Post-order AST traversal lowering expressions & control flow to TAC
 * Output: Uniform phase contract containing Three-Address Code (TAC) instruction sequence
 */

function formatVal(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'object' && v.kind === 'const') {
    if (typeof v.value === 'string') return JSON.stringify(v.value);
    return String(v.value);
  }
  return String(v);
}

export function generateIR(ast) {
  const start = performance.now();
  const instructions = [];
  let tempCounter = 0;
  let labelCounter = 0;

  try {
    if (!ast || ast.nodeType !== 'Program') {
      throw new Error('Invalid AST passed to IR generator.');
    }

    const newTemp = () => `t${tempCounter++}`;
    const newLabel = (hint = 'L_') => `${hint}${labelCounter++}`;

    const emit = (op, fields = {}) => {
      const instr = {
        id: instructions.length,
        op,
        dest: fields.dest ?? null,
        arg1: fields.arg1 ?? null,
        arg2: fields.arg2 ?? null,
        operator: fields.operator ?? null,
        args: fields.args ?? null,
        meta: fields.meta ?? {},
        text: '',
      };
      instr.text = formatInstruction(instr);
      instructions.push(instr);
      return instr;
    };

    const scopeStack = [];
    const usedNamesInFn = new Set();
    const classFieldSet = new Map(); // className -> Set(fieldNames)
    const fnParamMeta = new Map(); // fnName -> params[]
    let currentClassName = null;

    // Pre-index class fields and function param metadata (for pass-by-reference & method dispatch)
    const indexMetadata = (nodes) => {
      for (const n of nodes || []) {
        if (!n) continue;
        if (n.nodeType === 'ClassDecl') {
          const fSet = new Set();
          for (const m of n.members || []) {
            if (m.nodeType === 'VarDecl') fSet.add(m.name);
            if (m.nodeType === 'DeclList') {
              for (const d of m.declarations || []) fSet.add(d.name);
            }
          }
          classFieldSet.set(n.name, fSet);
          indexMetadata(n.members || []);
        } else if (n.nodeType === 'FunctionDecl') {
          fnParamMeta.set(n.name, n.params || []);
        }
      }
    };
    indexMetadata(ast.body || []);

    const pushScope = () => scopeStack.push(new Map());
    const popScope = () => scopeStack.pop();

    const allocVarName = (rawName) => {
      let irName = rawName;
      if (usedNamesInFn.has(irName)) {
        let suffix = 2;
        while (usedNamesInFn.has(`${rawName}_${suffix}`)) suffix++;
        irName = `${rawName}_${suffix}`;
      }
      usedNamesInFn.add(irName);
      scopeStack[scopeStack.length - 1].set(rawName, irName);
      return irName;
    };

    const resolveVarName = (rawName) => {
      for (let i = scopeStack.length - 1; i >= 0; i--) {
        if (scopeStack[i].has(rawName)) {
          return scopeStack[i].get(rawName);
        }
      }
      return rawName;
    };

    const loopStack = [];
    const constVal = (value, dataType) => ({ kind: 'const', value, dataType });

    const genExpr = (expr) => {
      if (!expr) return constVal(0, 'int');

      switch (expr.nodeType) {
        case 'Literal':
          return constVal(expr.value, expr.dataType);

        case 'Identifier': {
          if (
            currentClassName &&
            expr.name !== 'this' &&
            classFieldSet.get(currentClassName)?.has(expr.name) &&
            !scopeStack.some((s) => s.has(expr.name))
          ) {
            const t = newTemp();
            emit('FIELD_LOAD', {
              dest: t,
              arg1: 'this',
              arg2: expr.name,
              meta: { line: expr.line },
            });
            return t;
          }
          return resolveVarName(expr.name);
        }

        case 'NewExpr': {
          const t = newTemp();
          emit('OBJ_ALLOC', {
            dest: t,
            arg1: expr.className,
            args: (expr.args || []).map((a) => genExpr(a)),
            meta: { line: expr.line },
          });
          return t;
        }

        case 'CastExpr': {
          const val = genExpr(expr.operand);
          const t = newTemp();
          emit('UNOP', {
            dest: t,
            operator: `(${expr.targetType})`,
            arg1: val,
            meta: { line: expr.line, castType: expr.targetType },
          });
          return t;
        }

        case 'UnaryExpr': {
          if (expr.operator === '&') {
            const t = newTemp();
            if (expr.operand?.nodeType === 'Identifier') {
              emit('ADDR_OF', {
                dest: t,
                arg1: resolveVarName(expr.operand.name),
                meta: { line: expr.line },
              });
            } else if (expr.operand?.nodeType === 'ArrayAccess') {
              const arr = genExpr(expr.operand.array);
              const idx = genExpr(expr.operand.index);
              emit('ADDR_OF', {
                dest: t,
                arg1: arr,
                arg2: idx,
                meta: { line: expr.line },
              });
            }
            return t;
          }
          if (expr.operator === '*') {
            const ptr = genExpr(expr.operand);
            const t = newTemp();
            emit('DEREF_LOAD', {
              dest: t,
              arg1: ptr,
              meta: { line: expr.line },
            });
            return t;
          }
          const val = genExpr(expr.operand);
          if (expr.operator === '+') return val;
          const t = newTemp();
          emit('UNOP', {
            dest: t,
            operator: expr.operator,
            arg1: val,
            meta: { line: expr.line },
          });
          return t;
        }

        case 'TernaryExpr': {
          const cond = genExpr(expr.condition);
          const elseLbl = newLabel('L_tern_else_');
          const endLbl = newLabel('L_tern_end_');
          const res = newTemp();

          emit('JMP_FALSE', { arg1: cond, dest: elseLbl, meta: { line: expr.line } });
          const thenVal = genExpr(expr.consequent);
          emit('ASSIGN', { dest: res, arg1: thenVal, meta: { line: expr.line } });
          emit('JMP', { dest: endLbl, meta: { line: expr.line } });
          emit('LABEL', { dest: elseLbl, meta: { line: expr.line } });
          const elseVal = genExpr(expr.alternate);
          emit('ASSIGN', { dest: res, arg1: elseVal, meta: { line: expr.line } });
          emit('LABEL', { dest: endLbl, meta: { line: expr.line } });
          return res;
        }

        case 'BinaryExpr': {
          const left = genExpr(expr.left);
          const right = genExpr(expr.right);
          const t = newTemp();
          emit('BINOP', {
            dest: t,
            operator: expr.operator,
            arg1: left,
            arg2: right,
            meta: { line: expr.line },
          });
          return t;
        }

        case 'Assign': {
          const rhs = genExpr(expr.value);
          const baseOp = expr.operator === '=' ? null : expr.operator.slice(0, -1);

          // *p = rhs
          if (expr.target.nodeType === 'UnaryExpr' && expr.target.operator === '*') {
            const ptr = genExpr(expr.target.operand);
            if (!baseOp) {
              emit('DEREF_STORE', { dest: ptr, arg1: rhs, meta: { line: expr.line } });
              return rhs;
            }
            const cur = newTemp();
            emit('DEREF_LOAD', { dest: cur, arg1: ptr, meta: { line: expr.line } });
            const upd = newTemp();
            emit('BINOP', {
              dest: upd,
              operator: baseOp,
              arg1: cur,
              arg2: rhs,
              meta: { line: expr.line },
            });
            emit('DEREF_STORE', { dest: ptr, arg1: upd, meta: { line: expr.line } });
            return upd;
          }

          // obj.field = rhs (or this.field = rhs)
          if (expr.target.nodeType === 'MemberExpr') {
            const objRef = genExpr(expr.target.object);
            const fieldName = expr.target.property;
            if (!baseOp) {
              emit('FIELD_STORE', {
                dest: objRef,
                arg1: fieldName,
                arg2: rhs,
                meta: { line: expr.line },
              });
              return rhs;
            }
            const cur = newTemp();
            emit('FIELD_LOAD', {
              dest: cur,
              arg1: objRef,
              arg2: fieldName,
              meta: { line: expr.line },
            });
            const upd = newTemp();
            emit('BINOP', {
              dest: upd,
              operator: baseOp,
              arg1: cur,
              arg2: rhs,
              meta: { line: expr.line },
            });
            emit('FIELD_STORE', {
              dest: objRef,
              arg1: fieldName,
              arg2: upd,
              meta: { line: expr.line },
            });
            return upd;
          }

          if (expr.target.nodeType === 'Identifier') {
            const targetName = resolveVarName(expr.target.name);
            if (!baseOp) {
              emit('ASSIGN', { dest: targetName, arg1: rhs, meta: { line: expr.line } });
            } else {
              const t = newTemp();
              emit('BINOP', {
                dest: t,
                operator: baseOp,
                arg1: targetName,
                arg2: rhs,
                meta: { line: expr.line },
              });
              emit('ASSIGN', { dest: targetName, arg1: t, meta: { line: expr.line } });
            }
            return targetName;
          }

          // 1D or 2D ArrayAccess target: arr[i] or grid[i][j]
          if (expr.target.nodeType === 'ArrayAccess') {
            const arrRef = genExpr(expr.target.array);
            const idx = genExpr(expr.target.index);
            if (!baseOp) {
              emit('ARR_STORE', {
                dest: arrRef,
                arg1: idx,
                arg2: rhs,
                meta: { line: expr.line },
              });
              return rhs;
            }
            const cur = newTemp();
            emit('ARR_LOAD', {
              dest: cur,
              arg1: arrRef,
              arg2: idx,
              meta: { line: expr.line },
            });
            const updated = newTemp();
            emit('BINOP', {
              dest: updated,
              operator: baseOp,
              arg1: cur,
              arg2: rhs,
              meta: { line: expr.line },
            });
            emit('ARR_STORE', {
              dest: arrRef,
              arg1: idx,
              arg2: updated,
              meta: { line: expr.line },
            });
            return updated;
          }
          return rhs;
        }

        case 'UpdateExpr': {
          const mathOp = expr.operator === '++' ? '+' : '-';
          if (expr.argument.nodeType === 'Identifier') {
            const varName = resolveVarName(expr.argument.name);
            if (expr.prefix) {
              const t = newTemp();
              emit('BINOP', {
                dest: t,
                operator: mathOp,
                arg1: varName,
                arg2: constVal(1, 'int'),
                meta: { line: expr.line },
              });
              emit('ASSIGN', { dest: varName, arg1: t, meta: { line: expr.line } });
              return varName;
            }
            const old = newTemp();
            emit('ASSIGN', { dest: old, arg1: varName, meta: { line: expr.line } });
            const t = newTemp();
            emit('BINOP', {
              dest: t,
              operator: mathOp,
              arg1: varName,
              arg2: constVal(1, 'int'),
              meta: { line: expr.line },
            });
            emit('ASSIGN', { dest: varName, arg1: t, meta: { line: expr.line } });
            return old;
          }
          if (expr.argument.nodeType === 'ArrayAccess') {
            const arrRef = genExpr(expr.argument.array);
            const idx = genExpr(expr.argument.index);
            const old = newTemp();
            emit('ARR_LOAD', { dest: old, arg1: arrRef, arg2: idx, meta: { line: expr.line } });
            const nextVal = newTemp();
            emit('BINOP', {
              dest: nextVal,
              operator: mathOp,
              arg1: old,
              arg2: constVal(1, 'int'),
              meta: { line: expr.line },
            });
            emit('ARR_STORE', {
              dest: arrRef,
              arg1: idx,
              arg2: nextVal,
              meta: { line: expr.line },
            });
            return expr.prefix ? nextVal : old;
          }
          return constVal(0, 'int');
        }

        case 'ArrayAccess': {
          const arrRef = genExpr(expr.array);
          const idx = genExpr(expr.index);
          const t = newTemp();
          emit('ARR_LOAD', {
            dest: t,
            arg1: arrRef,
            arg2: idx,
            meta: { line: expr.line },
          });
          return t;
        }

        case 'MemberExpr': {
          const objRef = genExpr(expr.object);
          const t = newTemp();
          if (expr.property === 'length') {
            emit('ARR_LEN', { dest: t, arg1: objRef, meta: { line: expr.line } });
            return t;
          }
          emit('FIELD_LOAD', {
            dest: t,
            arg1: objRef,
            arg2: expr.property,
            meta: { line: expr.line },
          });
          return t;
        }

        case 'MethodCallExpr': {
          const objName = expr.object?.name;
          const argRefs = (expr.args || []).map((a) => genExpr(a));

          // Scanner methods
          if (
            ['nextInt', 'nextLong', 'nextDouble', 'nextFloat', 'next', 'nextLine'].includes(
              expr.method
            )
          ) {
            const t = newTemp();
            emit('SCAN_CALL', {
              dest: t,
              arg1: expr.method,
              meta: { line: expr.line, object: objName },
            });
            return t;
          }

          // Java static methods (Math.*, Integer.*, Double.*, Arrays.*)
          if (objName && ['Math', 'Integer', 'Double', 'Arrays'].includes(objName)) {
            const t = newTemp();
            emit('METHOD_CALL', {
              dest: t,
              arg1: objName,
              arg2: expr.method,
              args: argRefs,
              meta: { line: expr.line, isStatic: true },
            });
            return t;
          }

          const objRef = genExpr(expr.object);
          const t = newTemp();
          emit('METHOD_CALL', {
            dest: t,
            arg1: objRef,
            arg2: expr.method,
            args: argRefs,
            meta: { line: expr.line },
          });
          return t;
        }

        case 'CallExpr': {
          const paramsMeta = fnParamMeta.get(expr.callee) || [];
          const argRefs = (expr.args || []).map((a, idx) => {
            // If callee parameter is a C++ reference (`int &a`), emit ADDR_OF automatically
            if (paramsMeta[idx]?.isReference && a.nodeType === 'Identifier') {
              const ptrTemp = newTemp();
              emit('ADDR_OF', {
                dest: ptrTemp,
                arg1: resolveVarName(a.name),
                meta: { line: expr.line, isRefArg: true },
              });
              return ptrTemp;
            }
            return genExpr(a);
          });
          for (const ref of argRefs) {
            emit('PARAM', { arg1: ref, meta: { line: expr.line } });
          }
          const t = newTemp();
          emit('CALL', {
            dest: t,
            arg1: expr.callee,
            arg2: argRefs.length,
            args: argRefs,
            meta: { line: expr.line },
          });
          return t;
        }

        default:
          return constVal(0, 'int');
      }
    };

    const emitArrayLiteralInit = (targetRef, litNode, line) => {
      const elements = litNode.elements || [];
      emit('ARR_ALLOC', {
        dest: targetRef,
        arg1: constVal(elements.length, 'int'),
        meta: { line },
      });
      elements.forEach((el, idx) => {
        if (el.nodeType === 'ArrayLiteral') {
          const rowTemp = newTemp();
          emitArrayLiteralInit(rowTemp, el, line);
          emit('ARR_STORE', {
            dest: targetRef,
            arg1: constVal(idx, 'int'),
            arg2: rowTemp,
            meta: { line },
          });
        } else {
          const valRef = genExpr(el);
          emit('ARR_STORE', {
            dest: targetRef,
            arg1: constVal(idx, 'int'),
            arg2: valRef,
            meta: { line },
          });
        }
      });
    };

    const genStmt = (stmt) => {
      if (!stmt) return;

      switch (stmt.nodeType) {
        case 'EmptyStmt':
        case 'Directive':
        case 'UsingDirective':
        case 'FunctionProto':
          break;

        case 'Block':
          pushScope();
          for (const s of stmt.statements || []) genStmt(s);
          popScope();
          break;

        case 'DeclList':
          for (const d of stmt.declarations || []) genStmt(d);
          break;

        case 'VarDecl': {
          const irName = allocVarName(stmt.name);
          if (stmt.dataType === 'Scanner') break;
          if (stmt.isStructInstance && !stmt.init) {
            emit('OBJ_ALLOC', {
              dest: irName,
              arg1: stmt.dataType,
              args: [],
              meta: { line: stmt.line },
            });
            break;
          }
          if (stmt.init) {
            const rhs = genExpr(stmt.init);
            emit('ASSIGN', {
              dest: irName,
              arg1: rhs,
              meta: { line: stmt.line, varType: stmt.dataType },
            });
          } else {
            const defaultVal =
              stmt.dataType === 'double' || stmt.dataType === 'float'
                ? 0.0
                : stmt.dataType === 'string'
                  ? ''
                  : stmt.dataType === 'bool'
                    ? false
                    : 0;
            emit('ASSIGN', {
              dest: irName,
              arg1: constVal(defaultVal, stmt.dataType),
              meta: { line: stmt.line, varType: stmt.dataType },
            });
          }
          break;
        }

        case 'ArrayDecl': {
          const irName = allocVarName(stmt.name);
          if (stmt.init && stmt.init.nodeType === 'ArrayLiteral') {
            emitArrayLiteralInit(irName, stmt.init, stmt.line);
          } else if (stmt.sizeExprs && stmt.sizeExprs.length > 1) {
            const dimRefs = stmt.sizeExprs.map((s) => (s ? genExpr(s) : constVal(0, 'int')));
            emit('ARR_ALLOC', {
              dest: irName,
              arg1: dimRefs[0],
              args: dimRefs,
              meta: { line: stmt.line, varType: stmt.dataType, dims: dimRefs.length },
            });
          } else {
            const lenRef = stmt.sizeExpr ? genExpr(stmt.sizeExpr) : constVal(0, 'int');
            emit('ARR_ALLOC', {
              dest: irName,
              arg1: lenRef,
              meta: { line: stmt.line, varType: stmt.dataType },
            });
          }
          break;
        }

        case 'ExprStmt':
          genExpr(stmt.expression);
          break;

        case 'IfStmt': {
          const cond = genExpr(stmt.condition);
          const elseLabel = newLabel('L_else_');
          const endLabel = newLabel('L_end_');

          emit('JMP_FALSE', {
            arg1: cond,
            dest: stmt.alternate ? elseLabel : endLabel,
            meta: { line: stmt.line },
          });

          genStmt(stmt.consequent);

          if (stmt.alternate) {
            emit('JMP', { dest: endLabel, meta: { line: stmt.line } });
            emit('LABEL', { dest: elseLabel, meta: { line: stmt.line } });
            genStmt(stmt.alternate);
          }

          emit('LABEL', { dest: endLabel, meta: { line: stmt.line } });
          break;
        }

        case 'WhileStmt': {
          const condLabel = newLabel('L_while_');
          const endLabel = newLabel('L_endwhile_');

          emit('LABEL', { dest: condLabel, meta: { line: stmt.line } });
          const cond = genExpr(stmt.condition);
          emit('JMP_FALSE', { arg1: cond, dest: endLabel, meta: { line: stmt.line } });

          loopStack.push({ continueLabel: condLabel, breakLabel: endLabel });
          genStmt(stmt.body);
          loopStack.pop();

          emit('JMP', { dest: condLabel, meta: { line: stmt.line } });
          emit('LABEL', { dest: endLabel, meta: { line: stmt.line } });
          break;
        }

        case 'DoWhileStmt': {
          const bodyLabel = newLabel('L_dowhile_');
          const condLabel = newLabel('L_dowhile_cond_');
          const endLabel = newLabel('L_enddowhile_');

          emit('LABEL', { dest: bodyLabel, meta: { line: stmt.line } });
          loopStack.push({ continueLabel: condLabel, breakLabel: endLabel });
          genStmt(stmt.body);
          loopStack.pop();

          emit('LABEL', { dest: condLabel, meta: { line: stmt.line } });
          const cond = genExpr(stmt.condition);
          emit('JMP_TRUE', { arg1: cond, dest: bodyLabel, meta: { line: stmt.line } });
          emit('LABEL', { dest: endLabel, meta: { line: stmt.line } });
          break;
        }

        case 'ForStmt': {
          pushScope();
          if (stmt.init) {
            if (
              stmt.init.nodeType === 'VarDecl' ||
              stmt.init.nodeType === 'ArrayDecl' ||
              stmt.init.nodeType === 'DeclList'
            ) {
              genStmt(stmt.init);
            } else {
              genExpr(stmt.init);
            }
          }

          const condLabel = newLabel('L_for_cond_');
          const updateLabel = newLabel('L_for_upd_');
          const endLabel = newLabel('L_endfor_');

          emit('LABEL', { dest: condLabel, meta: { line: stmt.line } });
          if (stmt.condition) {
            const cond = genExpr(stmt.condition);
            emit('JMP_FALSE', { arg1: cond, dest: endLabel, meta: { line: stmt.line } });
          }

          loopStack.push({ continueLabel: updateLabel, breakLabel: endLabel });
          genStmt(stmt.body);
          loopStack.pop();

          emit('LABEL', { dest: updateLabel, meta: { line: stmt.line } });
          if (stmt.update) genExpr(stmt.update);
          emit('JMP', { dest: condLabel, meta: { line: stmt.line } });
          emit('LABEL', { dest: endLabel, meta: { line: stmt.line } });
          popScope();
          break;
        }

        case 'SwitchStmt': {
          const disc = genExpr(stmt.discriminant);
          const endLabel = newLabel('L_endswitch_');
          const caseLabels = (stmt.cases || []).map((c) =>
            c.test ? newLabel('L_case_') : newLabel('L_default_')
          );
          let defaultLabel = endLabel;

          (stmt.cases || []).forEach((c, idx) => {
            if (c.test) {
              const testVal = genExpr(c.test);
              const cmp = newTemp();
              emit('BINOP', {
                dest: cmp,
                operator: '==',
                arg1: disc,
                arg2: testVal,
                meta: { line: stmt.line },
              });
              emit('JMP_TRUE', { arg1: cmp, dest: caseLabels[idx], meta: { line: stmt.line } });
            } else {
              defaultLabel = caseLabels[idx];
            }
          });
          emit('JMP', { dest: defaultLabel, meta: { line: stmt.line } });

          const prevBreakTop = loopStack[loopStack.length - 1];
          loopStack.push({
            continueLabel: prevBreakTop?.continueLabel || endLabel,
            breakLabel: endLabel,
          });
          pushScope();
          (stmt.cases || []).forEach((c, idx) => {
            emit('LABEL', { dest: caseLabels[idx], meta: { line: stmt.line } });
            for (const s of c.statements || []) genStmt(s);
          });
          popScope();
          loopStack.pop();
          emit('LABEL', { dest: endLabel, meta: { line: stmt.line } });
          break;
        }

        case 'BreakStmt': {
          const top = loopStack[loopStack.length - 1];
          if (top) emit('JMP', { dest: top.breakLabel, meta: { line: stmt.line } });
          break;
        }

        case 'ContinueStmt': {
          const top = loopStack[loopStack.length - 1];
          if (top) emit('JMP', { dest: top.continueLabel, meta: { line: stmt.line } });
          break;
        }

        case 'ReturnStmt': {
          const val = stmt.value ? genExpr(stmt.value) : null;
          emit('RET', { arg1: val, meta: { line: stmt.line } });
          break;
        }

        case 'PrintStmt': {
          if (stmt.mode === 'printf') {
            const fmt = genExpr(stmt.formatExpr);
            const itemRefs = (stmt.items || []).map((item) => genExpr(item));
            emit('PRINTF', { arg1: fmt, args: itemRefs, meta: { line: stmt.line } });
          } else {
            const itemRefs = (stmt.items || []).map((item) => genExpr(item));
            emit('PRINT', {
              args: itemRefs,
              arg1: stmt.newline ? 1 : 0,
              meta: { line: stmt.line, mode: stmt.mode },
            });
          }
          break;
        }

        case 'ScanStmt': {
          for (const tgt of stmt.targets || []) {
            const varName = resolveVarName(tgt.name);
            if (tgt.indexExpr) {
              const idx = genExpr(tgt.indexExpr);
              const tmp = newTemp();
              emit('SCAN', {
                dest: tmp,
                arg1: stmt.mode,
                arg2: stmt.format || null,
                meta: { line: stmt.line },
              });
              emit('ARR_STORE', {
                dest: varName,
                arg1: idx,
                arg2: tmp,
                meta: { line: stmt.line },
              });
            } else {
              emit('SCAN', {
                dest: varName,
                arg1: stmt.mode,
                arg2: stmt.format || null,
                meta: { line: stmt.line },
              });
            }
          }
          break;
        }

        case 'FunctionDecl': {
          usedNamesInFn.clear();
          pushScope();
          const paramNames = (stmt.params || []).map((p) => allocVarName(p.name));
          const refParamIndices = (stmt.params || [])
            .map((p, idx) => (p.isReference ? idx : -1))
            .filter((idx) => idx >= 0);

          const irFnName =
            currentClassName &&
            !stmt.modifiers?.includes('static') &&
            stmt.name !== 'main'
              ? `${currentClassName}.${stmt.name}`
              : stmt.name;

          emit('FUNC_BEGIN', {
            dest: irFnName,
            args: paramNames,
            meta: {
              line: stmt.line,
              returnType: stmt.returnType,
              refParamIndices,
              isConstructor: Boolean(stmt.isConstructor),
            },
          });
          for (const s of stmt.body?.statements || []) {
            genStmt(s);
          }
          const last = instructions[instructions.length - 1];
          if (!last || last.op !== 'RET') {
            emit('RET', { arg1: null, meta: { line: stmt.line } });
          }
          emit('FUNC_END', { dest: irFnName, meta: { line: stmt.line } });
          popScope();
          break;
        }

        case 'ClassDecl': {
          const prevClass = currentClassName;
          currentClassName = stmt.name;
          pushScope();
          for (const m of stmt.members || []) {
            if (m.nodeType === 'FunctionDecl') {
              genStmt(m);
            }
          }
          popScope();
          currentClassName = prevClass;
          break;
        }

        default:
          break;
      }
    };

    pushScope();
    for (const top of ast.body || []) {
      genStmt(top);
    }
    popScope();

    const durationMs = Number((performance.now() - start).toFixed(2));
    return {
      success: true,
      durationMs,
      data: {
        instructions,
        tempCount: tempCounter,
        labelCount: labelCounter,
      },
      errors: [],
      summary: `Generated ${instructions.length} TAC instructions (${tempCounter} virtual registers)`,
    };
  } catch (err) {
    return {
      success: false,
      durationMs: Number((performance.now() - start).toFixed(2)),
      data: { instructions: [], tempCount: 0, labelCount: 0 },
      errors: [
        {
          phase: 4,
          line: 1,
          column: 1,
          message: err?.message || 'IR generation failed.',
        },
      ],
      summary: 'IR generation crashed safely.',
    };
  }
}

export function formatInstruction(instr) {
  switch (instr.op) {
    case 'FUNC_BEGIN':
      return `FUNC_BEGIN ${instr.dest}(${(instr.args || []).join(', ')})`;
    case 'FUNC_END':
      return `FUNC_END ${instr.dest}`;
    case 'LABEL':
      return `${instr.dest}:`;
    case 'ASSIGN':
      return `${instr.dest} = ${formatVal(instr.arg1)}`;
    case 'BINOP':
      return `${instr.dest} = ${formatVal(instr.arg1)} ${instr.operator} ${formatVal(instr.arg2)}`;
    case 'UNOP':
      return `${instr.dest} = ${instr.operator}${formatVal(instr.arg1)}`;
    case 'ADDR_OF':
      return `${instr.dest} = &${instr.arg1}${instr.arg2 !== null ? `[${formatVal(instr.arg2)}]` : ''}`;
    case 'DEREF_LOAD':
      return `${instr.dest} = *${instr.arg1}`;
    case 'DEREF_STORE':
      return `*${instr.dest} = ${formatVal(instr.arg1)}`;
    case 'OBJ_ALLOC':
      return `${instr.dest} = NEW ${instr.arg1}(${(instr.args || []).map(formatVal).join(', ')})`;
    case 'FIELD_LOAD':
      return `${instr.dest} = ${instr.arg1}.${instr.arg2}`;
    case 'FIELD_STORE':
      return `${instr.dest}.${instr.arg1} = ${formatVal(instr.arg2)}`;
    case 'METHOD_CALL':
      return `${instr.dest} = ${instr.arg1}.${instr.arg2}(${(instr.args || []).map(formatVal).join(', ')})`;
    case 'JMP':
      return `GOTO ${instr.dest}`;
    case 'JMP_FALSE':
      return `IF_FALSE ${formatVal(instr.arg1)} GOTO ${instr.dest}`;
    case 'JMP_TRUE':
      return `IF_TRUE ${formatVal(instr.arg1)} GOTO ${instr.dest}`;
    case 'PARAM':
      return `PARAM ${formatVal(instr.arg1)}`;
    case 'CALL':
      return `${instr.dest} = CALL ${instr.arg1}(${(instr.args || []).map(formatVal).join(', ')})`;
    case 'RET':
      return instr.arg1 !== null && instr.arg1 !== undefined
        ? `RETURN ${formatVal(instr.arg1)}`
        : 'RETURN';
    case 'ARR_ALLOC':
      return `${instr.dest} = ALLOC_ARRAY[${
        instr.args ? instr.args.map(formatVal).join(', ') : formatVal(instr.arg1)
      }]`;
    case 'ARR_LOAD':
      return `${instr.dest} = ${instr.arg1}[${formatVal(instr.arg2)}]`;
    case 'ARR_STORE':
      return `${instr.dest}[${formatVal(instr.arg1)}] = ${formatVal(instr.arg2)}`;
    case 'ARR_LEN':
      return `${instr.dest} = LEN(${instr.arg1})`;
    case 'PRINT':
      return `PRINT${instr.arg1 ? 'LN' : ''} ${(instr.args || []).map(formatVal).join(', ')}`.trim();
    case 'PRINTF':
      return `PRINTF ${formatVal(instr.arg1)}${
        instr.args?.length ? ', ' + instr.args.map(formatVal).join(', ') : ''
      }`;
    case 'SCAN':
      return `${instr.dest} = READ(${instr.arg1})`;
    case 'SCAN_CALL':
      return `${instr.dest} = SCANNER.${instr.arg1}()`;
    case 'NOP':
      return 'NOP';
    default:
      return instr.op;
  }
}
