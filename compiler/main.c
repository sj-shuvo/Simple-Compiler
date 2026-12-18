/*
 * Phase Name: Master Compiler Driver (main.c)
 * Input: Source file path (argv[1]) + optional dialect (argv[2])
 * Core Logic: Runs Phases 1-6 sequentially and serializes one valid JSON object
 * Output: JSON report on stdout for the Node.js Express bridge & React UI
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "ast.h"
#include "3_semantic.h"
#include "4_tac.h"
#include "5_optimizer.h"
#include "6_codegen.h"

typedef struct { int id; char *type; char *category; char *value; int line; int column; int endColumn; } LexToken;
typedef struct { int line; int column; char message[256]; char suggestion[256]; } LexError;
typedef struct { int line; int column; char message[256]; char suggestion[256]; } SynError;

extern FILE *yyin;
extern int yylex(void);
extern int yyparse(void);
extern int yylineno;
extern LexToken g_tokens[];
extern int g_token_count;
extern LexError g_lex_errors[];
extern int g_lex_error_count;
extern int g_comment_count;
extern AstNode *g_ast_root;
extern SynError g_syn_errors[];
extern int g_syn_error_count;
extern const char *g_dialect;

static double ms_since(clock_t t0) { return ((double)(clock() - t0) * 1000.0) / CLOCKS_PER_SEC; }

static void print_phase1_json(FILE *out, double ms) {
    int ok = (g_lex_error_count == 0);
    fprintf(out, "{\"success\":%s,\"durationMs\":%.2f,\"data\":{\"tokens\":[", ok ? "true" : "false", ms);
    for (int i = 0; i < g_token_count; i++) {
        if (i > 0) fputc(',', out);
        LexToken *t = &g_tokens[i];
        fprintf(out, "{\"id\":%d,\"type\":", t->id); print_json_string(out, t->type);
        fputs(",\"category\":", out); print_json_string(out, t->category);
        fputs(",\"value\":", out); print_json_string(out, t->value);
        fprintf(out, ",\"line\":%d,\"column\":%d,\"endColumn\":%d}", t->line, t->column, t->endColumn);
    }
    /* Compute categoryCounts for ALL/filter dropdown */
    const char *cats[] = {"DIRECTIVE","KEYWORD","TYPE","IDENTIFIER","NUMBER","STRING","CHAR","BOOLEAN","OPERATOR","PUNCTUATION"};
    int counts[10] = {0};
    for (int i = 0; i < g_token_count; i++) {
        for (int c = 0; c < 10; c++) if (strcmp(g_tokens[i].category, cats[c]) == 0) counts[c]++;
    }
    fputs("],\"categoryCounts\":{", out);
    for (int c = 0, first = 1; c < 10; c++) {
        if (counts[c] > 0) { if (!first) fputc(',', out); first = 0; fprintf(out, "\"%s\":%d", cats[c], counts[c]); }
    }
    fprintf(out, "},\"commentCount\":%d,\"lineCount\":%d},\"errors\":[", g_comment_count, yylineno);
    for (int i = 0; i < g_lex_error_count; i++) {
        if (i > 0) fputc(',', out);
        fprintf(out, "{\"phase\":1,\"line\":%d,\"column\":%d,\"message\":", g_lex_errors[i].line, g_lex_errors[i].column);
        print_json_string(out, g_lex_errors[i].message);
        fputs(",\"suggestion\":", out);
        print_json_string(out, g_lex_errors[i].suggestion);
        fputc('}', out);
    }
    fputs("],\"summary\":\"Lexical scan complete\"}", out);
}

static void print_phase2_json(FILE *out, int ok, double ms) {
    fprintf(out, "{\"success\":%s,\"durationMs\":%.2f,\"data\":{\"ast\":", ok ? "true" : "false", ms);
    if (ok) ast_print_json(out, g_ast_root); else fputs("null", out);
    fprintf(out, ",\"nodeCount\":%d},\"errors\":[", ok ? ast_count_nodes(g_ast_root) : 0);
    for (int i = 0; i < g_syn_error_count; i++) {
        if (i > 0) fputc(',', out);
        fprintf(out, "{\"phase\":2,\"line\":%d,\"column\":%d,\"message\":", g_syn_errors[i].line, g_syn_errors[i].column);
        print_json_string(out, g_syn_errors[i].message);
        fputs(",\"suggestion\":", out);
        print_json_string(out, g_syn_errors[i].suggestion);
        fputc('}', out);
    }
    fputs("],\"summary\":\"Syntax parse complete\"}", out);
}

int main(int argc, char **argv) {
    if (argc >= 2 && strcmp(argv[1], "-") != 0) {
        yyin = fopen(argv[1], "rb");
        if (!yyin) {
            fprintf(stderr, "Cannot open input file: %s\n", argv[1]);
            return 1;
        }
    }
    if (argc >= 3) g_dialect = argv[2];

    clock_t tTotal = clock();
    clock_t tParse = clock();
    int parseRc = yyparse();
    if (parseRc != 0 || g_lex_error_count > 0) {
        /* Drain remaining tokens so Phase 1 reports all lexical errors across the entire file */
        while (yylex() != 0) { }
    }
    double parseMs = ms_since(tParse);
    if (yyin && yyin != stdin) fclose(yyin);

    int p1Ok = (g_lex_error_count == 0);
    int p2Ok = (p1Ok && parseRc == 0 && g_syn_error_count == 0 && g_ast_root != NULL);

    SemanticResult semRes = {0};
    double p3Ms = 0, p4Ms = 0, p5Ms = 0, p6Ms = 0;
    if (p2Ok) {
        clock_t t3 = clock(); semRes = run_semantic(g_ast_root); p3Ms = ms_since(t3);
        if (semRes.success) {
            clock_t t4 = clock(); run_tac(g_ast_root); p4Ms = ms_since(t4);
            clock_t t5 = clock(); run_optimizer(); p5Ms = ms_since(t5);
            clock_t t6 = clock(); run_codegen(); p6Ms = ms_since(t6);
        }
    }

    int failed = !p1Ok ? 1 : (!p2Ok ? 2 : (!semRes.success ? 3 : 0));
    fprintf(stdout, "{\"success\":%s,\"failedPhase\":", failed == 0 ? "true" : "false");
    if (failed == 0) fputs("null", stdout); else fprintf(stdout, "%d", failed);
    fputs(",\"errors\":[", stdout);
    if (failed == 1) {
        for (int i = 0; i < g_lex_error_count; i++) {
            if (i > 0) fputc(',', stdout);
            fprintf(stdout, "{\"phase\":1,\"line\":%d,\"column\":%d,\"message\":", g_lex_errors[i].line, g_lex_errors[i].column);
            print_json_string(stdout, g_lex_errors[i].message);
            fputs(",\"suggestion\":", stdout);
            print_json_string(stdout, g_lex_errors[i].suggestion);
            fputc('}', stdout);
        }
    } else if (failed == 2) {
        for (int i = 0; i < g_syn_error_count; i++) {
            if (i > 0) fputc(',', stdout);
            fprintf(stdout, "{\"phase\":2,\"line\":%d,\"column\":%d,\"message\":", g_syn_errors[i].line, g_syn_errors[i].column);
            print_json_string(stdout, g_syn_errors[i].message);
            fputs(",\"suggestion\":", stdout);
            print_json_string(stdout, g_syn_errors[i].suggestion);
            fputc('}', stdout);
        }
    } else if (failed == 3) {
        for (int i = 0; i < semRes.errorCount; i++) {
            if (i > 0) fputc(',', stdout);
            fprintf(stdout, "{\"phase\":3,\"line\":%d,\"column\":%d,\"message\":", semRes.errors[i].line, semRes.errors[i].column);
            print_json_string(stdout, semRes.errors[i].message);
            fputs(",\"suggestion\":", stdout);
            print_json_string(stdout, semRes.errors[i].suggestion);
            fputc('}', stdout);
        }
    }
    fputs("],\"phases\":{\"1\":", stdout);
    print_phase1_json(stdout, parseMs * 0.4);
    if (p1Ok) { fputs(",\"2\":", stdout); print_phase2_json(stdout, p2Ok, parseMs * 0.6); }
    if (p2Ok) { fputs(",\"3\":", stdout); semantic_print_json(stdout, &semRes, p3Ms); }
    if (p2Ok && semRes.success) {
        fputs(",\"4\":", stdout); tac_print_json(stdout, p4Ms);
        fputs(",\"5\":", stdout); optimizer_print_json(stdout, p5Ms);
        fputs(",\"6\":", stdout); codegen_print_json(stdout, p6Ms);
    }
    fprintf(stdout, "},\"totalDurationMs\":%.2f}\n", ms_since(tTotal));
    return 0;
}
