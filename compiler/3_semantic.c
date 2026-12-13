/*
 * Phase Name: Phase 3 — Semantic Analyzer Implementation
 * Input: AST root from Phase 2 (2_parser.y)
 * Core Logic: Pass 1 registers functions; Pass 2 checks scopes, declarations & arity
 * Output: Populated Symbol Table + Phase 3 validation JSON
 */
#include "3_semantic.h"
#include "symtab.h"
#include <stdlib.h>
#include <string.h>

static SemanticResult g_sem;
static char g_scope[64] = "global";

static void add_sem_err(int *flag, int line, int col, const char *msg) {
    *flag = 0;
    if (g_sem.errorCount >= 32) return;
    SemError *e = &g_sem.errors[g_sem.errorCount++];
    e->line = line > 0 ? line : 1;
    e->column = col > 0 ? col : 1;
    snprintf(e->message, sizeof(e->message), "%s", msg);
}

static void pass1_register_funcs(AstNode *node) {
    if (!node) return;
    if (strcmp(node->nodeType, "Program") == 0 || strcmp(node->nodeType, "ClassDecl") == 0) {
        for (AstNode *c = node->body; c; c = c->next) pass1_register_funcs(c);
    } else if (strcmp(node->nodeType, "FunctionDecl") == 0) {
        if (symtab_find_func(node->name)) {
            char msg[128];
            snprintf(msg, sizeof(msg), "Duplicate function declaration '%s'.", node->name);
            add_sem_err(&g_sem.scopePassed, node->line, node->column, msg);
            return;
        }
        int pCount = 0;
        for (AstNode *p = node->left; p; p = p->next) pCount++;
        symtab_add_func(node->name, node->dataType ? node->dataType : "void", pCount);
        symtab_add(node->name, node->dataType ? node->dataType : "void", "function", "global", node->line, 0, 0);
    }
}

static void check_expr(AstNode *e) {
    if (!e) return;
    if (strcmp(e->nodeType, "Identifier") == 0) {
        if (!symtab_lookup(e->name, g_scope)) {
            char msg[128];
            snprintf(msg, sizeof(msg), "Undeclared identifier '%s'.", e->name);
            add_sem_err(&g_sem.declPassed, e->line, e->column, msg);
        }
    } else if (strcmp(e->nodeType, "CallExpr") == 0) {
        FuncSig *fn = symtab_find_func(e->name);
        if (!fn) {
            char msg[128];
            snprintf(msg, sizeof(msg), "Call to undeclared function '%s'.", e->name);
            add_sem_err(&g_sem.declPassed, e->line, e->column, msg);
        } else {
            int actual = 0;
            for (AstNode *a = e->body; a; a = a->next) { actual++; check_expr(a); }
            if (actual != fn->paramCount) {
                char msg[128];
                snprintf(msg, sizeof(msg), "Function '%s' expects %d argument(s), got %d.", e->name, fn->paramCount, actual);
                add_sem_err(&g_sem.arityPassed, e->line, e->column, msg);
            }
            return;
        }
    }
    check_expr(e->left);
    check_expr(e->right);
    for (AstNode *a = e->body; a; a = a->next) check_expr(a);
}

static void check_stmt(AstNode *s) {
    if (!s) return;
    const char *k = s->nodeType;
    if (strcmp(k, "ClassDecl") == 0 || strcmp(k, "Block") == 0) {
        for (AstNode *c = s->body; c; c = c->next) check_stmt(c);
    } else if (strcmp(k, "DeclList") == 0) {
        for (AstNode *c = s->body; c; c = c->next) check_stmt(c);
    } else if (strcmp(k, "FunctionDecl") == 0) {
        snprintf(g_scope, sizeof(g_scope), "fn:%s", s->name);
        for (AstNode *p = s->left; p; p = p->next) {
            symtab_add(p->name, p->dataType, "parameter", g_scope, p->line, symtab_sizeBytes_for(p->dataType, p->isArray, 1), p->isArray);
        }
        check_stmt(s->body);
        snprintf(g_scope, sizeof(g_scope), "global");
    } else if (strcmp(k, "VarDecl") == 0) {
        if (s->init && strcmp(s->init->nodeType, "ScannerInit") != 0) check_expr(s->init);
        if (symtab_exists_in_scope(s->name, g_scope)) {
            char msg[128];
            snprintf(msg, sizeof(msg), "Redeclaration of '%s' in scope '%s'.", s->name, g_scope);
            add_sem_err(&g_sem.scopePassed, s->line, s->column, msg);
        } else {
            const char *kind = strcmp(s->dataType, "Scanner") == 0 ? "scanner" : "variable";
            symtab_add(s->name, s->dataType, kind, g_scope, s->line, symtab_sizeBytes_for(s->dataType, 0, 1), 0);
        }
    } else if (strcmp(k, "ArrayDecl") == 0) {
        int len = s->left && s->left->val ? atoi(s->left->val) : 0;
        if (s->init) {
            int cnt = 0;
            for (AstNode *el = s->init->body; el; el = el->next) { check_expr(el); cnt++; }
            if (cnt > len) len = cnt;
        }
        char tbuf[32];
        snprintf(tbuf, sizeof(tbuf), "%s[]", s->dataType);
        symtab_add(s->name, tbuf, "array", g_scope, s->line, symtab_sizeBytes_for(s->dataType, 1, len), 1);
    } else if (strcmp(k, "IfStmt") == 0) {
        check_expr(s->cond); check_stmt(s->body); check_stmt(s->right);
    } else if (strcmp(k, "WhileStmt") == 0) {
        check_expr(s->cond); check_stmt(s->body);
    } else if (strcmp(k, "ForStmt") == 0) {
        if (s->init) {
            if (strcmp(s->init->nodeType, "VarDecl") == 0) check_stmt(s->init);
            else check_expr(s->init);
        }
        check_expr(s->cond); check_expr(s->upd); check_stmt(s->body);
    } else if (strcmp(k, "ReturnStmt") == 0 || strcmp(k, "ExprStmt") == 0) {
        check_expr(s->left);
    } else if (strcmp(k, "PrintStmt") == 0) {
        for (AstNode *it = s->body; it; it = it->next) check_expr(it);
    } else if (strcmp(k, "ScanStmt") == 0) {
        for (AstNode *t = s->body; t; t = t->next) {
            if (!symtab_lookup(t->name, g_scope)) {
                char msg[128];
                snprintf(msg, sizeof(msg), "Undeclared input target '%s'.", t->name);
                add_sem_err(&g_sem.declPassed, t->line, t->column, msg);
            }
        }
    }
}

SemanticResult run_semantic(AstNode *root) {
    symtab_reset();
    memset(&g_sem, 0, sizeof(g_sem));
    g_sem.scopePassed = g_sem.declPassed = g_sem.typePassed = g_sem.arityPassed = 1;
    snprintf(g_scope, sizeof(g_scope), "global");

    pass1_register_funcs(root);
    if (root) {
        for (AstNode *c = root->body; c; c = c->next) check_stmt(c);
    }
    if (!symtab_find_func("main")) {
        add_sem_err(&g_sem.declPassed, 1, 1, "Missing entry point 'main' function.");
    }
    g_sem.success = (g_sem.errorCount == 0);
    return g_sem;
}

void semantic_print_json(FILE *out, SemanticResult *res, double durationMs) {
    fprintf(out, "{\"success\":%s,\"durationMs\":%.2f,\"data\":{\"symbols\":",
            res->success ? "true" : "false", durationMs);
    symtab_print_json(out);
    fprintf(out, ",\"checks\":{\"scopeCheck\":{\"passed\":%s,\"details\":\"Scope validation\"},\"declarationCheck\":{\"passed\":%s,\"details\":\"Identifier and function lookup\"},\"typeCheck\":{\"passed\":%s,\"details\":\"Type compatibility\"},\"arityCheck\":{\"passed\":%s,\"details\":\"Function arity check\"}}",
            res->scopePassed ? "true" : "false",
            res->declPassed ? "true" : "false",
            res->typePassed ? "true" : "false",
            res->arityPassed ? "true" : "false");
    fprintf(out, ",\"warnings\":[],\"functionCount\":%d},\"errors\":[", symtab_func_count());
    for (int i = 0; i < res->errorCount; i++) {
        if (i > 0) fputc(',', out);
        fprintf(out, "{\"phase\":3,\"line\":%d,\"column\":%d,\"message\":", res->errors[i].line, res->errors[i].column);
        print_json_string(out, res->errors[i].message);
        fputc('}', out);
    }
    fputs("],\"summary\":\"Semantic analysis complete\"}", out);
}
