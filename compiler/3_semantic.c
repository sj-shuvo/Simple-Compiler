/*
 * Phase Name: Phase 3 — Semantic Analyzer Implementation
 * Input: AST root from Phase 2 (2_parser.y)
 * Core Logic: Pass 1 registers functions; Pass 2 performs strict type & scope checks
 * Output: Populated Symbol Table + line-by-line Phase 3 errors & fix suggestions
 */
#include "3_semantic.h"
#include "symtab.h"
#include <stdlib.h>
#include <string.h>

static SemanticResult g_sem;
static char g_scope[64] = "global";
static char g_ret_type[32] = "void";

static void add_sem_err(int *flag, int line, int col, const char *msg, const char *sug) {
    *flag = 0;
    if (g_sem.errorCount >= 32) return;
    SemError *e = &g_sem.errors[g_sem.errorCount++];
    e->line = line > 0 ? line : 1;
    e->column = col > 0 ? col : 1;
    snprintf(e->message, sizeof(e->message), "%s", msg);
    snprintf(e->suggestion, sizeof(e->suggestion), "%s", sug ? sug : "");
}

static const char *norm_sem_type(const char *t) {
    if (!t || !*t) return "unknown";
    if (strcmp(t, "double") == 0) return "float";
    if (strcmp(t, "String") == 0) return "string";
    if (strcmp(t, "boolean") == 0) return "bool";
    if (strcmp(t, "integer") == 0 || strcmp(t, "number") == 0 || strcmp(t, "num") == 0) return "int";
    return t;
}

static int is_int_like(const char *t) {
    return t && (strcmp(t, "int") == 0 || strcmp(t, "char") == 0 || strcmp(t, "bool") == 0);
}

static int is_float_like(const char *t) {
    return t && (strcmp(t, "float") == 0 || strcmp(t, "double") == 0);
}

static int is_string_like(const char *t) {
    return t && (strcmp(t, "string") == 0 || strcmp(t, "String") == 0);
}

static int types_compatible(const char *targetRaw, const char *rhsRaw) {
    const char *target = norm_sem_type(targetRaw);
    const char *rhs = norm_sem_type(rhsRaw);
    if (strcmp(rhs, "unknown") == 0 || strcmp(target, "unknown") == 0) return 1;
    if (strcmp(target, rhs) == 0) return 1;
    /* Widening int/char/bool -> float/double is safe */
    if (is_float_like(target) && (is_float_like(rhs) || is_int_like(rhs))) return 1;
    /* char/bool <-> int compatible except float/string */
    if (strcmp(target, "int") == 0 && (strcmp(rhs, "char") == 0 || strcmp(rhs, "bool") == 0)) return 1;
    if (strcmp(target, "bool") == 0 && strcmp(rhs, "int") == 0) return 1;
    return 0;
}

static void emit_type_mismatch(int line, int col, const char *targetName, const char *targetTypeRaw, const char *rhsTypeRaw, int isDecl) {
    const char *target = norm_sem_type(targetTypeRaw);
    const char *rhs = norm_sem_type(rhsTypeRaw);
    char msg[256], sug[256];

    snprintf(msg, sizeof(msg), "Type mismatch: cannot assign %s value to '%s' variable '%s'.", rhs, targetTypeRaw, targetName);

    if (strcmp(target, "int") == 0 && is_float_like(rhs)) {
        if (isDecl) {
            snprintf(sug, sizeof(sug), "Change declaration to 'float %s = ...;' (or 'double'), or assign an integer value without decimals.", targetName);
        } else {
            snprintf(sug, sizeof(sug), "Assign an integer value without decimals to '%s', or redeclare '%s' as 'float' or 'double'.", targetName, targetName);
        }
    } else if (is_string_like(rhs) && !is_string_like(target)) {
        snprintf(sug, sizeof(sug), "Change declaration type of '%s' to 'string' (or 'String'), or provide a %s value.", targetName, targetTypeRaw);
    } else if (is_string_like(target) && !is_string_like(rhs)) {
        snprintf(sug, sizeof(sug), "Wrap the value in double quotes (\"...\") for '%s', or change type to '%s'.", targetName, rhsTypeRaw);
    } else {
        snprintf(sug, sizeof(sug), "Change variable type to '%s' or provide a value of type '%s'.", rhsTypeRaw, targetTypeRaw);
    }

    add_sem_err(&g_sem.typePassed, line, col, msg, sug);
}

static void pass1_register_funcs(AstNode *node) {
    if (!node) return;
    if (strcmp(node->nodeType, "Program") == 0 || strcmp(node->nodeType, "ClassDecl") == 0) {
        for (AstNode *c = node->body; c; c = c->next) pass1_register_funcs(c);
    } else if (strcmp(node->nodeType, "FunctionDecl") == 0) {
        FuncSig *existing = symtab_find_func(node->name);
        if (existing) {
            char msg[128], sug[160];
            snprintf(msg, sizeof(msg), "Duplicate function declaration '%s'.", node->name);
            snprintf(sug, sizeof(sug), "Rename or remove duplicate function '%s'.", node->name);
            add_sem_err(&g_sem.scopePassed, node->line, node->column, msg, sug);
            return;
        }
        int pCount = 0;
        for (AstNode *p = node->left; p; p = p->next) pCount++;
        symtab_add_func(node->name, node->dataType ? node->dataType : "void", pCount);
        symtab_add(node->name, node->dataType ? node->dataType : "void", "function", "global", node->line, 0, 0);
    }
}

static const char *infer_expr_type(AstNode *e) {
    if (!e) return "unknown";
    const char *k = e->nodeType;

    if (strcmp(k, "Literal") == 0) {
        return norm_sem_type(e->dataType);
    }

    if (strcmp(k, "Identifier") == 0) {
        Symbol *sym = symtab_find(e->name, g_scope);
        if (!sym) {
            char msg[128], sug[160];
            snprintf(msg, sizeof(msg), "Undeclared variable '%s'.", e->name);
            snprintf(sug, sizeof(sug), "Declare '%s' before using it, e.g., 'int %s = 0;'.", e->name, e->name);
            add_sem_err(&g_sem.declPassed, e->line, e->column, msg, sug);
            return "unknown";
        }
        return norm_sem_type(sym->type);
    }

    if (strcmp(k, "ArrayAccess") == 0) {
        Symbol *arr = e->left ? symtab_find(e->left->name, g_scope) : NULL;
        if (!arr) {
            if (e->left) infer_expr_type(e->left);
        }
        const char *idxType = infer_expr_type(e->right);
        if (is_float_like(idxType) || is_string_like(idxType)) {
            char msg[128], sug[160];
            snprintf(msg, sizeof(msg), "Invalid array index type '%s'.", idxType);
            snprintf(sug, sizeof(sug), "Use an integer expression for the array index.");
            add_sem_err(&g_sem.typePassed, e->line, e->column, msg, sug);
        }
        if (arr && arr->type) {
            if (strncmp(arr->type, "float", 5) == 0 || strncmp(arr->type, "double", 6) == 0) return "float";
            if (strncmp(arr->type, "char", 4) == 0) return "char";
            if (strncmp(arr->type, "string", 6) == 0 || strncmp(arr->type, "String", 6) == 0) return "string";
            if (strncmp(arr->type, "bool", 4) == 0) return "bool";
            return "int";
        }
        return "unknown";
    }

    if (strcmp(k, "CallExpr") == 0) {
        FuncSig *fn = symtab_find_func(e->name);
        if (!fn) {
            char msg[128], sug[160];
            snprintf(msg, sizeof(msg), "Call to undeclared function '%s'.", e->name);
            snprintf(sug, sizeof(sug), "Define function '%s(...)' or check the function name spelling.", e->name);
            add_sem_err(&g_sem.declPassed, e->line, e->column, msg, sug);
            for (AstNode *a = e->body; a; a = a->next) infer_expr_type(a);
            return "unknown";
        }
        int actual = 0;
        for (AstNode *a = e->body; a; a = a->next) { actual++; infer_expr_type(a); }
        if (actual != fn->paramCount) {
            char msg[128], sug[160];
            snprintf(msg, sizeof(msg), "Function '%s' expects %d argument(s), got %d.", e->name, fn->paramCount, actual);
            snprintf(sug, sizeof(sug), "Pass exactly %d argument(s) to '%s(...)'.", fn->paramCount, e->name);
            add_sem_err(&g_sem.arityPassed, e->line, e->column, msg, sug);
        }
        return norm_sem_type(fn->returnType);
    }

    if (strcmp(k, "MethodCallExpr") == 0) {
        if (e->left) infer_expr_type(e->left);
        for (AstNode *a = e->body; a; a = a->next) infer_expr_type(a);
        if (e->name) {
            if (strcmp(e->name, "nextDouble") == 0 || strcmp(e->name, "nextFloat") == 0) return "float";
            if (strcmp(e->name, "next") == 0 || strcmp(e->name, "nextLine") == 0) return "string";
            if (strcmp(e->name, "nextBoolean") == 0) return "bool";
        }
        return "int";
    }

    if (strcmp(k, "MemberExpr") == 0) {
        if (e->left) infer_expr_type(e->left);
        return "int";
    }

    if (strcmp(k, "UnaryExpr") == 0) {
        const char *t = infer_expr_type(e->left);
        if (e->op && strcmp(e->op, "!") == 0) return "bool";
        if (is_string_like(t)) {
            add_sem_err(&g_sem.typePassed, e->line, e->column,
                        "Cannot apply unary operator '-' to a string.",
                        "Use a numeric variable or literal instead of a string.");
            return "unknown";
        }
        return t;
    }

    if (strcmp(k, "UpdateExpr") == 0) {
        return infer_expr_type(e->left);
    }

    if (strcmp(k, "Assign") == 0) {
        const char *targetType = "unknown";
        const char *targetName = "variable";

        if (e->left && strcmp(e->left->nodeType, "Identifier") == 0) {
            targetName = e->left->name;
            Symbol *sym = symtab_find(targetName, g_scope);
            if (!sym) {
                char msg[128], sug[160];
                snprintf(msg, sizeof(msg), "Undeclared variable '%s'.", targetName);
                snprintf(sug, sizeof(sug), "Declare '%s' first, e.g., 'int %s = 0;'.", targetName, targetName);
                add_sem_err(&g_sem.declPassed, e->left->line, e->left->column, msg, sug);
            } else {
                targetType = sym->type;
            }
        } else if (e->left) {
            targetType = infer_expr_type(e->left);
            if (e->left->left && e->left->left->name) targetName = e->left->left->name;
        }

        const char *rhsType = infer_expr_type(e->right);
        if (strcmp(targetType, "unknown") != 0 && strcmp(rhsType, "unknown") != 0) {
            if (!types_compatible(targetType, rhsType)) {
                emit_type_mismatch(e->line, e->column, targetName, targetType, rhsType, 0);
            }
        }
        return norm_sem_type(targetType);
    }

    if (strcmp(k, "BinaryExpr") == 0) {
        const char *lt = infer_expr_type(e->left);
        const char *rt = infer_expr_type(e->right);
        const char *op = e->op ? e->op : "+";

        if (strcmp(op, "&&") == 0 || strcmp(op, "||") == 0 ||
            strcmp(op, "==") == 0 || strcmp(op, "!=") == 0 ||
            strcmp(op, "<") == 0 || strcmp(op, ">") == 0 ||
            strcmp(op, "<=") == 0 || strcmp(op, ">=") == 0) {
            return "bool";
        }

        if (strcmp(op, "+") == 0 && (is_string_like(lt) || is_string_like(rt))) {
            return "string";
        }

        if (is_string_like(lt) || is_string_like(rt)) {
            char msg[160], sug[160];
            snprintf(msg, sizeof(msg), "Invalid operand type for operator '%s' (cannot operate on string).", op);
            snprintf(sug, sizeof(sug), "Use numeric values with '%s', or use '+' for string concatenation.", op);
            add_sem_err(&g_sem.typePassed, e->line, e->column, msg, sug);
            return "unknown";
        }

        if (strcmp(op, "%") == 0 && (is_float_like(lt) || is_float_like(rt))) {
            add_sem_err(&g_sem.typePassed, e->line, e->column,
                        "Modulo operator '%' requires integer operands, not float.",
                        "Use integer values with '%', or remove decimal points.");
            return "unknown";
        }

        if (is_float_like(lt) || is_float_like(rt)) return "float";
        if (strcmp(lt, "unknown") == 0 || strcmp(rt, "unknown") == 0) return "unknown";
        return "int";
    }

    infer_expr_type(e->left);
    infer_expr_type(e->right);
    for (AstNode *a = e->body; a; a = a->next) infer_expr_type(a);
    return "unknown";
}

static void check_stmt(AstNode *s) {
    if (!s) return;
    const char *k = s->nodeType;
    if (strcmp(k, "ClassDecl") == 0 || strcmp(k, "Block") == 0 || strcmp(k, "DeclList") == 0) {
        for (AstNode *c = s->body; c; c = c->next) check_stmt(c);
    } else if (strcmp(k, "FunctionDecl") == 0) {
        snprintf(g_scope, sizeof(g_scope), "fn:%s", s->name);
        snprintf(g_ret_type, sizeof(g_ret_type), "%s", s->dataType ? s->dataType : "void");
        for (AstNode *p = s->left; p; p = p->next) {
            symtab_add(p->name, p->dataType, "parameter", g_scope, p->line, symtab_sizeBytes_for(p->dataType, p->isArray, 1), p->isArray);
        }
        check_stmt(s->body);
        snprintf(g_scope, sizeof(g_scope), "global");
        snprintf(g_ret_type, sizeof(g_ret_type), "void");
    } else if (strcmp(k, "VarDecl") == 0) {
        const char *rhsType = "unknown";
        if (s->init && strcmp(s->init->nodeType, "ScannerInit") != 0) {
            rhsType = infer_expr_type(s->init);
        }
        Symbol *prev = symtab_find_in_scope(s->name, g_scope);
        if (prev) {
            char msg[128], sug[160];
            snprintf(msg, sizeof(msg), "Redeclaration of '%s' in scope '%s'.", s->name, g_scope);
            snprintf(sug, sizeof(sug), "Rename '%s' or remove the duplicate declaration (already declared on line %d).", s->name, prev->line);
            add_sem_err(&g_sem.scopePassed, s->line, s->column, msg, sug);
        } else {
            if (s->init && strcmp(s->init->nodeType, "ScannerInit") != 0 && strcmp(rhsType, "unknown") != 0) {
                if (!types_compatible(s->dataType, rhsType)) {
                    emit_type_mismatch(s->line, s->column, s->name, s->dataType, rhsType, 1);
                }
            }
            const char *kind = strcmp(s->dataType, "Scanner") == 0 ? "scanner" : "variable";
            symtab_add(s->name, s->dataType, kind, g_scope, s->line, symtab_sizeBytes_for(s->dataType, 0, 1), 0);
        }
    } else if (strcmp(k, "ArrayDecl") == 0) {
        int len = s->left && s->left->val ? atoi(s->left->val) : 0;
        if (s->init) {
            int cnt = 0;
            for (AstNode *el = s->init->body; el; el = el->next) {
                const char *et = infer_expr_type(el);
                if (!types_compatible(s->dataType, et)) {
                    emit_type_mismatch(el->line, el->column, s->name, s->dataType, et, 1);
                }
                cnt++;
            }
            if (cnt > len) len = cnt;
        }
        Symbol *prev = symtab_find_in_scope(s->name, g_scope);
        if (prev) {
            char msg[128], sug[160];
            snprintf(msg, sizeof(msg), "Redeclaration of array '%s' in scope '%s'.", s->name, g_scope);
            snprintf(sug, sizeof(sug), "Rename array '%s' or remove duplicate declaration (line %d).", s->name, prev->line);
            add_sem_err(&g_sem.scopePassed, s->line, s->column, msg, sug);
        } else {
            char tbuf[32];
            snprintf(tbuf, sizeof(tbuf), "%s[]", s->dataType);
            symtab_add(s->name, tbuf, "array", g_scope, s->line, symtab_sizeBytes_for(s->dataType, 1, len), 1);
        }
    } else if (strcmp(k, "IfStmt") == 0) {
        infer_expr_type(s->cond);
        check_stmt(s->body);
        check_stmt(s->right);
    } else if (strcmp(k, "WhileStmt") == 0) {
        infer_expr_type(s->cond);
        check_stmt(s->body);
    } else if (strcmp(k, "ForStmt") == 0) {
        if (s->init) {
            if (strcmp(s->init->nodeType, "VarDecl") == 0) check_stmt(s->init);
            else infer_expr_type(s->init);
        }
        infer_expr_type(s->cond);
        infer_expr_type(s->upd);
        check_stmt(s->body);
    } else if (strcmp(k, "ReturnStmt") == 0) {
        if (s->left) {
            const char *rt = infer_expr_type(s->left);
            if (strcmp(g_ret_type, "void") == 0) {
                add_sem_err(&g_sem.typePassed, s->line, s->column,
                            "Void function cannot return a value.",
                            "Remove the return expression or change the function return type from 'void'.");
            } else if (!types_compatible(g_ret_type, rt)) {
                emit_type_mismatch(s->line, s->column, "return value", g_ret_type, rt, 0);
            }
        }
    } else if (strcmp(k, "ExprStmt") == 0) {
        infer_expr_type(s->left);
    } else if (strcmp(k, "PrintStmt") == 0) {
        for (AstNode *it = s->body; it; it = it->next) infer_expr_type(it);
    } else if (strcmp(k, "ScanStmt") == 0) {
        for (AstNode *t = s->body; t; t = t->next) {
            if (!symtab_lookup(t->name, g_scope)) {
                char msg[128], sug[160];
                snprintf(msg, sizeof(msg), "Undeclared input target '%s'.", t->name);
                snprintf(sug, sizeof(sug), "Declare '%s' before reading input, e.g., 'int %s = 0;'.", t->name, t->name);
                add_sem_err(&g_sem.declPassed, t->line, t->column, msg, sug);
            }
        }
    }
}

static int cmp_sem_err(const void *a, const void *b) {
    const SemError *ea = (const SemError *)a;
    const SemError *eb = (const SemError *)b;
    if (ea->line != eb->line) return ea->line - eb->line;
    return ea->column - eb->column;
}

SemanticResult run_semantic(AstNode *root) {
    symtab_reset();
    memset(&g_sem, 0, sizeof(g_sem));
    g_sem.scopePassed = g_sem.declPassed = g_sem.typePassed = g_sem.arityPassed = 1;
    snprintf(g_scope, sizeof(g_scope), "global");
    snprintf(g_ret_type, sizeof(g_ret_type), "void");

    pass1_register_funcs(root);
    if (root) {
        for (AstNode *c = root->body; c; c = c->next) check_stmt(c);
    }
    if (!symtab_find_func("main")) {
        add_sem_err(&g_sem.declPassed, 1, 1,
                    "Missing entry point 'main' function.",
                    "Add 'int main() { ... }' (C/C++) or 'public static void main(String[] args) { ... }' (Java).");
    }
    if (g_sem.errorCount > 1) {
        qsort(g_sem.errors, (size_t)g_sem.errorCount, sizeof(SemError), cmp_sem_err);
    }
    g_sem.success = (g_sem.errorCount == 0);
    return g_sem;
}

void semantic_print_json(FILE *out, SemanticResult *res, double durationMs) {
    fprintf(out, "{\"success\":%s,\"durationMs\":%.2f,\"data\":{\"symbols\":",
            res->success ? "true" : "false", durationMs);
    symtab_print_json(out);
    fprintf(out, ",\"checks\":{\"scopeCheck\":{\"passed\":%s,\"details\":\"Scope validation\"},\"declarationCheck\":{\"passed\":%s,\"details\":\"Identifier and function lookup\"},\"typeCheck\":{\"passed\":%s,\"details\":\"Strict type compatibility\"},\"arityCheck\":{\"passed\":%s,\"details\":\"Function arity check\"}}",
            res->scopePassed ? "true" : "false",
            res->declPassed ? "true" : "false",
            res->typePassed ? "true" : "false",
            res->arityPassed ? "true" : "false");
    fprintf(out, ",\"warnings\":[],\"functionCount\":%d},\"errors\":[", symtab_func_count());
    for (int i = 0; i < res->errorCount; i++) {
        if (i > 0) fputc(',', out);
        fprintf(out, "{\"phase\":3,\"line\":%d,\"column\":%d,\"message\":", res->errors[i].line, res->errors[i].column);
        print_json_string(out, res->errors[i].message);
        fputs(",\"suggestion\":", out);
        print_json_string(out, res->errors[i].suggestion);
        fputc('}', out);
    }
    fputs("],\"summary\":\"Semantic analysis complete\"}", out);
}
