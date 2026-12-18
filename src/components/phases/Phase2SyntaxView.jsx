import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Copy,
  Check,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import { THEMES, resolveThemeId } from '../../styles/themes.js';

const NODE_W = 152;
const NODE_H = 48;
const H_GAP = 28;
const V_GAP = 84;

const CATEGORY_DOTS = {
  program: '#8B95A9',
  decl: '#60A5FA',
  control: '#FBBF24',
  io: '#2EA07B',
  expr: '#94A3B8',
  leaf: '#F472B6',
};

function getNodeMeta(node) {
  if (!node) return { title: 'Unknown', subtitle: '', category: 'leaf' };

  switch (node.nodeType) {
    case 'Program':
      return { title: 'Program', subtitle: node.dialect?.toUpperCase(), category: 'program' };
    case 'ClassDecl':
      return {
        title: `${node.kind === 'struct' ? 'Struct' : 'Class'} ${node.name}`,
        subtitle: `${node.members?.length || 0} member(s)`,
        category: 'program',
      };
    case 'Directive':
      return { title: 'Directive', subtitle: node.value, category: 'program' };
    case 'UsingDirective':
      return { title: 'Using', subtitle: `ns ${node.namespace}`, category: 'program' };
    case 'FunctionProto':
      return { title: `Proto ${node.name}()`, subtitle: `-> ${node.returnType}`, category: 'decl' };
    case 'FunctionDecl':
      return {
        title: `${node.isConstructor ? 'Ctor' : 'Fn'} ${node.name}()`,
        subtitle: `-> ${node.returnType}`,
        category: 'decl',
      };
    case 'Param':
      return {
        title: `Param ${node.name}`,
        subtitle: node.isArray ? `${node.dataType}[]` : node.dataType,
        category: 'decl',
      };
    case 'Block':
      return { title: 'Block', subtitle: `${node.statements?.length || 0} stmt(s)`, category: 'program' };
    case 'VarDecl':
      return { title: `Var ${node.name}`, subtitle: node.dataType, category: 'decl' };
    case 'ArrayDecl':
      return {
        title: `${node.isVector ? 'Vec' : 'Array'} ${node.name}`,
        subtitle: node.dataType,
        category: 'decl',
      };
    case 'DeclList':
      return { title: 'DeclList', subtitle: `${node.declarations?.length || 0} decls`, category: 'decl' };
    case 'IfStmt':
      return { title: 'If', subtitle: 'branch', category: 'control' };
    case 'WhileStmt':
      return { title: 'While', subtitle: 'loop', category: 'control' };
    case 'DoWhileStmt':
      return { title: 'DoWhile', subtitle: 'loop', category: 'control' };
    case 'ForStmt':
      return { title: 'For', subtitle: 'loop', category: 'control' };
    case 'SwitchStmt':
      return { title: 'Switch', subtitle: `${node.cases?.length || 0} case(s)`, category: 'control' };
    case 'ReturnStmt':
      return { title: 'Return', subtitle: node.value ? 'expr' : 'void', category: 'control' };
    case 'BreakStmt':
      return { title: 'Break', subtitle: 'jump', category: 'control' };
    case 'ContinueStmt':
      return { title: 'Continue', subtitle: 'jump', category: 'control' };
    case 'PrintStmt':
      return { title: 'Print', subtitle: node.mode, category: 'io' };
    case 'ScanStmt':
      return { title: 'Scan', subtitle: node.mode, category: 'io' };
    case 'ScanTarget':
      return { title: `Target ${node.name}`, subtitle: 'stdin', category: 'io' };
    case 'MethodCallExpr':
      return { title: `.${node.method}()`, subtitle: node.object?.name || 'obj', category: 'io' };
    case 'NewExpr':
      return { title: `new ${node.className}()`, subtitle: 'alloc', category: 'decl' };
    case 'TernaryExpr':
      return { title: 'Ternary ?:', subtitle: 'branch', category: 'control' };
    case 'Assign':
      return { title: `Assign (${node.operator})`, subtitle: 'store', category: 'expr' };
    case 'BinaryExpr':
      return { title: `Op ${node.operator}`, subtitle: 'binary', category: 'expr' };
    case 'UnaryExpr':
      return { title: `Unary ${node.operator}`, subtitle: 'expr', category: 'expr' };
    case 'UpdateExpr':
      return {
        title: `Update ${node.operator}`,
        subtitle: node.prefix ? 'prefix' : 'postfix',
        category: 'expr',
      };
    case 'CallExpr':
      return { title: `Call ${node.callee}()`, subtitle: `${node.args?.length || 0} arg(s)`, category: 'expr' };
    case 'ArrayAccess':
      return { title: 'Index []', subtitle: node.array?.name || 'arr', category: 'expr' };
    case 'ArrayLiteral':
      return { title: 'ArrayInit', subtitle: `${node.elements?.length || 0} item(s)`, category: 'decl' };
    case 'MemberExpr':
      return { title: `.${node.property}`, subtitle: 'member', category: 'expr' };
    case 'CastExpr':
      return { title: `Cast (${node.targetType})`, subtitle: 'cast', category: 'expr' };
    case 'Identifier':
      return { title: node.name, subtitle: 'identifier', category: 'leaf' };
    case 'Literal': {
      const valStr =
        typeof node.value === 'string' ? JSON.stringify(node.value) : String(node.value);
      return { title: valStr, subtitle: node.dataType, category: 'leaf' };
    }
    case 'ExprStmt':
      return { title: 'ExprStmt', subtitle: 'eval', category: 'expr' };
    default:
      return { title: node.nodeType, subtitle: '', category: 'program' };
  }
}

function extractChildren(node) {
  if (!node || typeof node !== 'object') return [];
  const children = [];
  const add = (child, edgeLabel = '') => {
    if (child && typeof child === 'object' && child.nodeType) {
      children.push({ node: child, edgeLabel });
    }
  };
  const addList = (list, edgeLabel = '') => {
    if (Array.isArray(list)) list.forEach((item) => add(item, edgeLabel));
  };

  switch (node.nodeType) {
    case 'Program':
      addList(node.body);
      break;
    case 'ClassDecl':
      addList(node.members);
      break;
    case 'FunctionDecl':
      addList(node.params, 'param');
      add(node.body, 'body');
      break;
    case 'Block':
      addList(node.statements);
      break;
    case 'DeclList':
      addList(node.declarations);
      break;
    case 'VarDecl':
      if (node.init && node.init.nodeType !== 'ScannerInit') add(node.init, 'init');
      break;
    case 'ArrayDecl':
      if (node.sizeExpr) add(node.sizeExpr, 'size');
      if (node.init) add(node.init, 'init');
      break;
    case 'ArrayLiteral':
      addList(node.elements, 'el');
      break;
    case 'IfStmt':
    case 'TernaryExpr':
      add(node.condition, 'cond');
      add(node.consequent, 'then');
      if (node.alternate) add(node.alternate, 'else');
      break;
    case 'WhileStmt':
      add(node.condition, 'cond');
      add(node.body, 'body');
      break;
    case 'DoWhileStmt':
      add(node.body, 'body');
      add(node.condition, 'cond');
      break;
    case 'ForStmt':
      if (node.init) add(node.init, 'init');
      if (node.condition) add(node.condition, 'cond');
      if (node.update) add(node.update, 'upd');
      add(node.body, 'body');
      break;
    case 'SwitchStmt':
      add(node.discriminant, 'expr');
      for (const c of node.cases || []) {
        if (c.test) add(c.test, 'case');
        addList(c.statements, c.test ? 'do' : 'default');
      }
      break;
    case 'ReturnStmt':
      if (node.value) add(node.value, 'val');
      break;
    case 'ExprStmt':
      add(node.expression);
      break;
    case 'PrintStmt':
      if (node.formatExpr) add(node.formatExpr, 'fmt');
      addList(node.items, 'arg');
      break;
    case 'ScanStmt':
      addList(node.targets, 'target');
      break;
    case 'ScanTarget':
      if (node.indexExpr) add(node.indexExpr, 'idx');
      break;
    case 'Assign':
      add(node.target, 'lhs');
      add(node.value, 'rhs');
      break;
    case 'BinaryExpr':
      add(node.left, 'left');
      add(node.right, 'right');
      break;
    case 'UnaryExpr':
    case 'CastExpr':
      add(node.operand, 'op');
      break;
    case 'UpdateExpr':
      add(node.argument, 'var');
      break;
    case 'CallExpr':
    case 'NewExpr':
      addList(node.args, 'arg');
      break;
    case 'ArrayAccess':
      add(node.array, 'arr');
      add(node.index, 'idx');
      break;
    case 'MemberExpr':
    case 'MethodCallExpr':
      add(node.object, 'obj');
      addList(node.args, 'arg');
      break;
    default:
      break;
  }
  return children;
}

function buildLayoutTree(ast) {
  if (!ast) return null;

  const measure = (astNode, edgeLabel = '', depth = 0) => {
    const meta = getNodeMeta(astNode);
    const rawChildren = extractChildren(astNode);
    const children = rawChildren.map((c) => measure(c.node, c.edgeLabel, depth + 1));

    const childrenWidth =
      children.length > 0
        ? children.reduce((sum, c) => sum + c.subtreeWidth, 0) +
          H_GAP * (children.length - 1)
        : 0;

    const subtreeWidth = Math.max(NODE_W, childrenWidth);

    return {
      id: astNode.id,
      raw: astNode,
      meta,
      edgeLabel,
      depth,
      subtreeWidth,
      children,
      x: 0,
      y: depth * (NODE_H + V_GAP) + 24,
    };
  };

  const root = measure(ast);
  const nodes = [];
  const edges = [];

  const assignCoords = (treeNode, leftX) => {
    const childrenTotalW =
      treeNode.children.length > 0
        ? treeNode.children.reduce((sum, c) => sum + c.subtreeWidth, 0) +
          H_GAP * (treeNode.children.length - 1)
        : 0;

    let childCursor = leftX + (treeNode.subtreeWidth - childrenTotalW) / 2;
    treeNode.x = leftX + (treeNode.subtreeWidth - NODE_W) / 2;

    nodes.push(treeNode);

    for (const child of treeNode.children) {
      assignCoords(child, childCursor);
      edges.push({
        id: `${treeNode.id}->${child.id}`,
        fromX: treeNode.x + NODE_W / 2,
        fromY: treeNode.y + NODE_H,
        toX: child.x + NODE_W / 2,
        toY: child.y,
        label: child.edgeLabel,
      });
      childCursor += child.subtreeWidth + H_GAP;
    }
  };

  assignCoords(root, 24);

  const maxX = nodes.reduce((m, n) => Math.max(m, n.x + NODE_W + 24), 400);
  const maxY = nodes.reduce((m, n) => Math.max(m, n.y + NODE_H + 24), 280);

  return { nodes, edges, width: maxX, height: maxY };
}

function CollapsibleNode({ node, depth = 0, onSelectLine }) {
  const [open, setOpen] = useState(depth < 3);
  const meta = getNodeMeta(node);
  const children = extractChildren(node);
  const dotColor = CATEGORY_DOTS[meta.category] || CATEGORY_DOTS.program;

  return (
    <div className="select-none">
      <div
        onClick={() => {
          if (children.length > 0) setOpen((o) => !o);
          if (onSelectLine && node.line) onSelectLine(node.line, node.column);
        }}
        className="flex items-center gap-2 py-1.5 px-2 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer text-xs font-mono transition-colors"
        style={{ paddingLeft: `${depth * 18 + 8}px` }}
      >
        {children.length > 0 ? (
          open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          )
        ) : (
          <span className="w-3.5 h-3.5 inline-block shrink-0" />
        )}

        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: dotColor }}
        />
        <span className="font-medium text-[var(--text-primary)]">{meta.title}</span>
        {meta.subtitle && (
          <span className="text-[11px] text-[var(--text-muted)]">{meta.subtitle}</span>
        )}
        <span className="ml-auto text-[11px] text-[var(--text-muted)]">L{node.line}</span>
      </div>

      {open &&
        children.map(({ node: ch, edgeLabel }, idx) => (
          <div key={`${ch.id}_${idx}`}>
            {edgeLabel && (
              <span
                className="text-[10px] font-mono text-[var(--text-muted)] block pt-0.5"
                style={{ paddingLeft: `${(depth + 1) * 18 + 26}px` }}
              >
                {edgeLabel}
              </span>
            )}
            <CollapsibleNode node={ch} depth={depth + 1} onSelectLine={onSelectLine} />
          </div>
        ))}
    </div>
  );
}

export default function Phase2SyntaxView({ ast, onSelectLine, theme }) {
  const [viewMode, setViewMode] = useState('tree'); // 'tree' | 'outline' | 'json'
  const [zoom, setZoom] = useState(0.8);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });
  const [copied, setCopied] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState(null);

  const viewportRef = useRef(null);
  const layout = useMemo(() => buildLayoutTree(ast), [ast]);
  const palette = THEMES[resolveThemeId(theme)]?.ast || THEMES.slate.ast;

  // Compute optimal zoom & centered pan so root node and branches are never clipped
  const fitAndCenterTree = useCallback(() => {
    const el = viewportRef.current;
    if (!el || !layout) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const padX = 32;
    const padY = 32;
    const fitScale = Math.min(
      1,
      Math.max(
        0.04,
        Math.min((rect.width - padX) / layout.width, (rect.height - padY) / layout.height)
      )
    );
    const scaledW = layout.width * fitScale;
    const scaledH = layout.height * fitScale;
    const centerX = (rect.width - scaledW) / 2;
    const centerY = Math.max(16, (rect.height - scaledH) / 2);

    setZoom(Number(fitScale.toFixed(3)));
    setPan({ x: centerX, y: centerY });
  }, [layout]);

  // Auto-center on mount, AST change, and container resize
  useEffect(() => {
    if (viewMode !== 'tree') return;
    fitAndCenterTree();
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      fitAndCenterTree();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode, fitAndCenterTree]);

  if (!ast || !layout) {
    return (
      <div className="py-12 text-center text-xs text-[var(--text-muted)]">
        No syntax tree available. Fix errors to inspect the AST.
      </div>
    );
  }

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(ast, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleMouseDown = (e) => {
    if (e.target.closest('[data-ast-node="true"]')) return;
    setDragging(true);
    setDragOrigin({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e) => {
    if (!dragging) return;
    setPan({ x: e.clientX - dragOrigin.x, y: e.clientY - dragOrigin.y });
  };

  const handleMouseUp = () => setDragging(false);

  return (
    <div className="flex flex-col h-full">
      {/* Top Bar */}
      <div className="shrink-0 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
        <p className="text-xs text-[var(--text-secondary)]">
          Builds the hierarchical grammar tree from tokens.
        </p>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            {[
              { id: 'tree', label: 'Visual Tree' },
              { id: 'outline', label: 'Outline' },
              { id: 'json', label: 'JSON' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === tab.id
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {viewMode === 'tree' && (
            <div className="inline-flex items-center gap-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1 py-0.5">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.04, Number((z - 0.1).toFixed(2))))
                }
                title="Zoom Out"
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono text-[var(--text-secondary)] w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(1.8, Number((z + 0.12).toFixed(2))))
                }
                title="Zoom In"
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={fitAndCenterTree}
                title="Fit & Center Tree"
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {viewMode === 'json' && (
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
      </div>

      {/* Viewport */}
      {viewMode === 'tree' ? (
        <div
          ref={viewportRef}
          className={`flex-1 min-h-0 overflow-hidden relative select-none mt-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-chrome)]/40 ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          <svg width="100%" height="100%" className="block overflow-visible">
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {layout.edges.map((edge) => {
                const midY = (edge.fromY + edge.toY) / 2;
                const pathD = `M ${edge.fromX} ${edge.fromY} C ${edge.fromX} ${midY}, ${edge.toX} ${midY}, ${edge.toX} ${edge.toY}`;
                return (
                  <g key={edge.id}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={palette.edgeStroke}
                      strokeWidth={1.5}
                    />
                    {edge.label && (
                      <text
                        x={(edge.fromX + edge.toX) / 2}
                        y={midY - 3}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                        fill={palette.edgeLabelColor}
                      >
                        {edge.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {layout.nodes.map((n) => {
                const dotColor =
                  CATEGORY_DOTS[n.meta.category] || CATEGORY_DOTS.program;
                const isSel = selectedNodeId === n.id;
                const titleText =
                  n.meta.title.length > 16
                    ? n.meta.title.slice(0, 15) + '…'
                    : n.meta.title;
                const subText =
                  n.meta.subtitle && n.meta.subtitle.length > 18
                    ? n.meta.subtitle.slice(0, 17) + '…'
                    : n.meta.subtitle;

                return (
                  <g
                    key={n.id}
                    data-ast-node="true"
                    transform={`translate(${n.x}, ${n.y})`}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelectedNodeId(n.id);
                      if (onSelectLine && n.raw.line) {
                        onSelectLine(n.raw.line, n.raw.column);
                      }
                    }}
                  >
                    <rect
                      width={NODE_W}
                      height={NODE_H}
                      rx={8}
                      fill={palette.nodeFill}
                      stroke={isSel ? palette.nodeSelectedBorder : palette.nodeBorder}
                      strokeWidth={isSel ? 1.8 : 1.1}
                    />
                    <circle cx={14} cy={17} r={3} fill={dotColor} />
                    <text
                      x={24}
                      y={21}
                      fontSize="11.5"
                      fontWeight="500"
                      fontFamily="JetBrains Mono, monospace"
                      fill={palette.titleColor}
                    >
                      {titleText}
                    </text>
                    <text
                      x={24}
                      y={37}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      fill={palette.subtitleColor}
                    >
                      {subText || `L${n.raw.line}`}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      ) : viewMode === 'outline' ? (
        <div className="flex-1 min-h-0 overflow-auto pt-3">
          <CollapsibleNode node={ast} onSelectLine={onSelectLine} />
        </div>
      ) : (
        <pre className="flex-1 min-h-0 overflow-auto mt-4 p-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
          {JSON.stringify(ast, null, 2)}
        </pre>
      )}
    </div>
  );
}
