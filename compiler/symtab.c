/*
 * Phase Name: Phase 3 — Symbol Table Implementation
 * Input: Identifiers, arrays, parameters, and functions from 3_semantic.c
 * Core Logic: Linear array scan for scoped symbol lookup & duplicate detection
 * Output: JSON symbol table array consumed by Phase 3 UI
 */
#include "symtab.h"
#include "ast.h"
#include <string.h>

static Symbol g_symbols[MAX_SYMBOLS];
static int g_symbol_count = 0;

static FuncSig g_funcs[128];
static int g_func_count = 0;

void symtab_reset(void) {
    g_symbol_count = 0;
    g_func_count = 0;
}

int symtab_sizeBytes_for(const char *type, int isArray, int arrayLen) {
    int base = 4;
    if (type) {
        if (strcmp(type, "double") == 0) base = 8;
        else if (strcmp(type, "char") == 0 || strcmp(type, "bool") == 0) base = 1;
        else if (strcmp(type, "string") == 0) base = 24;
        else if (strcmp(type, "Scanner") == 0) base = 32;
        else if (strcmp(type, "void") == 0) base = 0;
    }
    return isArray ? base * (arrayLen > 0 ? arrayLen : 1) : base;
}

Symbol *symtab_find_in_scope(const char *name, const char *scope) {
    for (int i = 0; i < g_symbol_count; i++) {
        if (strcmp(g_symbols[i].name, name) == 0 && strcmp(g_symbols[i].scope, scope) == 0) {
            return &g_symbols[i];
        }
    }
    return NULL;
}

int symtab_exists_in_scope(const char *name, const char *scope) {
    return symtab_find_in_scope(name, scope) != NULL;
}

Symbol *symtab_find(const char *name, const char *fnScope) {
    for (int i = g_symbol_count - 1; i >= 0; i--) {
        if (strcmp(g_symbols[i].name, name) == 0) {
            if (strcmp(g_symbols[i].scope, fnScope) == 0 || strcmp(g_symbols[i].scope, "global") == 0) {
                return &g_symbols[i];
            }
        }
    }
    return NULL;
}

int symtab_lookup(const char *name, const char *fnScope) {
    return symtab_find(name, fnScope) != NULL;
}

void symtab_add(const char *name, const char *type, const char *kind, const char *scope, int line, int sizeBytes, int isArray) {
    if (g_symbol_count >= MAX_SYMBOLS) return;
    Symbol *s = &g_symbols[g_symbol_count++];
    s->name = xstrdup(name);
    s->type = xstrdup(type);
    s->kind = xstrdup(kind);
    s->scope = xstrdup(scope);
    s->line = line;
    s->sizeBytes = sizeBytes;
    s->isArray = isArray;
}

void symtab_add_func(const char *name, const char *retType, int paramCount) {
    if (g_func_count >= 128) return;
    FuncSig *f = &g_funcs[g_func_count++];
    f->name = xstrdup(name);
    f->returnType = xstrdup(retType);
    f->paramCount = paramCount;
}

FuncSig *symtab_find_func(const char *name) {
    for (int i = 0; i < g_func_count; i++) {
        if (strcmp(g_funcs[i].name, name) == 0) return &g_funcs[i];
    }
    return NULL;
}

int symtab_func_count(void) {
    return g_func_count;
}

void symtab_print_json(FILE *out) {
    fputc('[', out);
    for (int i = 0; i < g_symbol_count; i++) {
        if (i > 0) fputc(',', out);
        Symbol *s = &g_symbols[i];
        fputs("{\"name\":", out); print_json_string(out, s->name);
        fputs(",\"type\":", out); print_json_string(out, s->type);
        fputs(",\"kind\":", out); print_json_string(out, s->kind);
        fputs(",\"scope\":", out); print_json_string(out, s->scope);
        fprintf(out, ",\"line\":%d,\"sizeBytes\":%d}", s->line, s->sizeBytes);
    }
    fputc(']', out);
}
