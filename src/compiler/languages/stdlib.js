// Built-in C, C++, and Java Standard Library Registry for Semantic Analysis

export const C_STDLIB = {
  printf: { returnType: 'int', minArgs: 1, maxArgs: 32 },
  scanf: { returnType: 'int', minArgs: 1, maxArgs: 32 },
  puts: { returnType: 'int', minArgs: 1, maxArgs: 1 },
  putchar: { returnType: 'int', minArgs: 1, maxArgs: 1 },
  getchar: { returnType: 'int', minArgs: 0, maxArgs: 0 },
  strlen: { returnType: 'int', minArgs: 1, maxArgs: 1 },
  strcpy: { returnType: 'string', minArgs: 2, maxArgs: 2 },
  strcat: { returnType: 'string', minArgs: 2, maxArgs: 2 },
  strcmp: { returnType: 'int', minArgs: 2, maxArgs: 2 },
  sqrt: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  pow: { returnType: 'double', minArgs: 2, maxArgs: 2 },
  abs: { returnType: 'int', minArgs: 1, maxArgs: 1 },
  fabs: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  ceil: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  floor: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  round: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  sin: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  cos: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  tan: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  log: { returnType: 'double', minArgs: 1, maxArgs: 1 },
  max: { returnType: 'double', minArgs: 2, maxArgs: 2 },
  min: { returnType: 'double', minArgs: 2, maxArgs: 2 },
  rand: { returnType: 'int', minArgs: 0, maxArgs: 0 },
  isdigit: { returnType: 'int', minArgs: 1, maxArgs: 1 },
  isalpha: { returnType: 'int', minArgs: 1, maxArgs: 1 },
  toupper: { returnType: 'char', minArgs: 1, maxArgs: 1 },
  tolower: { returnType: 'char', minArgs: 1, maxArgs: 1 },
};

export const CPP_STDLIB = {
  ...C_STDLIB,
  swap: { returnType: 'void', minArgs: 2, maxArgs: 2 },
  sort: { returnType: 'void', minArgs: 2, maxArgs: 2 },
  'std::max': { returnType: 'double', minArgs: 2, maxArgs: 2 },
  'std::min': { returnType: 'double', minArgs: 2, maxArgs: 2 },
  'std::swap': { returnType: 'void', minArgs: 2, maxArgs: 2 },
  'std::abs': { returnType: 'double', minArgs: 1, maxArgs: 1 },
  'std::sqrt': { returnType: 'double', minArgs: 1, maxArgs: 1 },
  'std::pow': { returnType: 'double', minArgs: 2, maxArgs: 2 },
  'std::sort': { returnType: 'void', minArgs: 2, maxArgs: 2 },
};

export const JAVA_STATIC_METHODS = {
  Math: {
    sqrt: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    pow: { returnType: 'double', minArgs: 2, maxArgs: 2 },
    abs: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    max: { returnType: 'double', minArgs: 2, maxArgs: 2 },
    min: { returnType: 'double', minArgs: 2, maxArgs: 2 },
    floor: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    ceil: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    round: { returnType: 'int', minArgs: 1, maxArgs: 1 },
    sin: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    cos: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    tan: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    log: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    random: { returnType: 'double', minArgs: 0, maxArgs: 0 },
  },
  Integer: {
    parseInt: { returnType: 'int', minArgs: 1, maxArgs: 1 },
    toString: { returnType: 'string', minArgs: 1, maxArgs: 1 },
  },
  Double: {
    parseDouble: { returnType: 'double', minArgs: 1, maxArgs: 1 },
    toString: { returnType: 'string', minArgs: 1, maxArgs: 1 },
  },
  Arrays: {
    sort: { returnType: 'void', minArgs: 1, maxArgs: 1 },
  },
};

export const BUILTIN_OBJECT_METHODS = {
  Scanner: {
    nextInt: { returnType: 'int', minArgs: 0, maxArgs: 0 },
    nextLong: { returnType: 'int', minArgs: 0, maxArgs: 0 },
    nextDouble: { returnType: 'double', minArgs: 0, maxArgs: 0 },
    nextFloat: { returnType: 'float', minArgs: 0, maxArgs: 0 },
    next: { returnType: 'string', minArgs: 0, maxArgs: 0 },
    nextLine: { returnType: 'string', minArgs: 0, maxArgs: 0 },
    close: { returnType: 'void', minArgs: 0, maxArgs: 0 },
  },
  string: {
    length: { returnType: 'int', minArgs: 0, maxArgs: 0 },
    size: { returnType: 'int', minArgs: 0, maxArgs: 0 },
    charAt: { returnType: 'char', minArgs: 1, maxArgs: 1 },
    substring: { returnType: 'string', minArgs: 1, maxArgs: 2 },
    substr: { returnType: 'string', minArgs: 1, maxArgs: 2 },
    equals: { returnType: 'bool', minArgs: 1, maxArgs: 1 },
    toUpperCase: { returnType: 'string', minArgs: 0, maxArgs: 0 },
    toLowerCase: { returnType: 'string', minArgs: 0, maxArgs: 0 },
  },
  vector: {
    push_back: { returnType: 'void', minArgs: 1, maxArgs: 1 },
    pop_back: { returnType: 'void', minArgs: 0, maxArgs: 0 },
    size: { returnType: 'int', minArgs: 0, maxArgs: 0 },
    empty: { returnType: 'bool', minArgs: 0, maxArgs: 0 },
    clear: { returnType: 'void', minArgs: 0, maxArgs: 0 },
  },
};

export function lookupStdlibFunction(name, dialect = 'c') {
  if (dialect === 'cpp') return CPP_STDLIB[name] || null;
  if (dialect === 'c') return C_STDLIB[name] || null;
  return null;
}

export function lookupJavaStaticMethod(className, methodName) {
  return JAVA_STATIC_METHODS[className]?.[methodName] || null;
}

export function lookupBuiltinMethod(typeName, methodName) {
  if (!typeName) return null;
  const base = typeName.startsWith('vector') ? 'vector' : typeName;
  return BUILTIN_OBJECT_METHODS[base]?.[methodName] || null;
}
