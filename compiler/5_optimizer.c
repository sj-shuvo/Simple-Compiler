/*
 * Phase Name: Phase 5 — Code Optimizer Implementation
 * Input: Unoptimized TAC array g_tac[] from Phase 4
 * Core Logic: Fixed-point Constant Folding, Copy Propagation & DCE
 * Output: Optimized TAC array g_opt[] and JSON stats/diff/log
 */
#include "5_optimizer.h"
#include <ctype.h>
#include <stdlib.h>
#include <string.h>

TacInstr g_opt[MAX_TAC];
int g_opt_count = 0;

typedef struct { char key[64]; char val[128]; } PropEntry;
typedef struct { int pass; char rule[32]; char before[256]; char after[256]; } OptLog;

static OptLog g_logs[512];
static int g_log_count = 0;
static int g_folded = 0, g_propagated = 0, g_dead = 0;

static int is_int_lit(const char *s, long *out) {
    if (!s || !*s) return 0;
    char *end = NULL;
    long v = strtol(s, &end, 10);
    if (*end == '\0') { *out = v; return 1; }
    return 0;
}

static void add_log(int pass, const char *rule, const char *before, const char *after) {
    if (g_log_count >= 512) return;
    OptLog *l = &g_logs[g_log_count++];
    l->pass = pass;
    snprintf(l->rule, sizeof(l->rule), "%s", rule);
    snprintf(l->before, sizeof(l->before), "%s", before);
    snprintf(l->after, sizeof(l->after), "%s", after);
}

static const char *lookup_prop(PropEntry *env, int n, const char *key) {
    for (int i = n - 1; i >= 0; i--) {
        if (strcmp(env[i].key, key) == 0) return env[i].val;
    }
    return NULL;
}

static int var_is_used(const char *name, int fnStart, int fnEnd, int skipIdx) {
    for (int i = fnStart; i <= fnEnd; i++) {
        if (i == skipIdx || g_opt[i].removed) continue;
        TacInstr *ins = &g_opt[i];
        if (strcmp(ins->arg1, name) == 0 || strcmp(ins->arg2, name) == 0) return 1;
        if (ins->extra[0] && strstr(ins->extra, name) != NULL) {
            /* Check whole-word match inside comma list */
            const char *p = ins->extra;
            size_t nlen = strlen(name);
            while ((p = strstr(p, name)) != NULL) {
                int leftOk = (p == ins->extra || (!isalnum((unsigned char)p[-1]) && p[-1] != '_'));
                int rightOk = (!isalnum((unsigned char)p[nlen]) && p[nlen] != '_');
                if (leftOk && rightOk) return 1;
                p += nlen;
            }
        }
    }
    return 0;
}

void run_optimizer(void) {
    g_opt_count = g_tac_count;
    for (int i = 0; i < g_tac_count; i++) g_opt[i] = g_tac[i];
    g_log_count = g_folded = g_propagated = g_dead = 0;

    for (int pass = 1; pass <= 5; pass++) {
        int changed = 0;
        PropEntry env[128];
        int envN = 0;

        for (int i = 0; i < g_opt_count; i++) {
            TacInstr *ins = &g_opt[i];
            if (ins->removed) continue;

            if (strcmp(ins->op, "FUNC_BEGIN") == 0 || strcmp(ins->op, "FUNC_END") == 0 ||
                strcmp(ins->op, "LABEL") == 0 || strcmp(ins->op, "JMP") == 0 || strcmp(ins->op, "JMP_FALSE") == 0) {
                if (strcmp(ins->op, "JMP_FALSE") == 0) {
                    const char *sub = lookup_prop(env, envN, ins->arg1);
                    if (sub) {
                        char before[256]; snprintf(before, sizeof(before), "%s", ins->text);
                        snprintf(ins->arg1, sizeof(ins->arg1), "%s", sub);
                        tac_format_text(ins); ins->modified = 1; g_propagated++; changed = 1;
                        add_log(pass, "Copy Propagation", before, ins->text);
                    }
                }
                envN = 0;
                continue;
            }

            /* Substitute known constants / copies into arg1 & arg2 */
            if (strcmp(ins->op, "ASSIGN") == 0 || strcmp(ins->op, "BINOP") == 0 ||
                strcmp(ins->op, "RET") == 0 || strcmp(ins->op, "PARAM") == 0 ||
                strcmp(ins->op, "PRINTF") == 0 || strcmp(ins->op, "PRINT") == 0 ||
                strcmp(ins->op, "PRINTLN") == 0) {
                const char *s1 = (strcmp(ins->op, "PRINTF") != 0) ? lookup_prop(env, envN, ins->arg1) : NULL;
                const char *s2 = lookup_prop(env, envN, ins->arg2);
                if (s1 || s2) {
                    char before[256]; snprintf(before, sizeof(before), "%s", ins->text);
                    if (s1) snprintf(ins->arg1, sizeof(ins->arg1), "%s", s1);
                    if (s2) snprintf(ins->arg2, sizeof(ins->arg2), "%s", s2);
                    tac_format_text(ins); ins->modified = 1; g_propagated++; changed = 1;
                    add_log(pass, "Copy Propagation", before, ins->text);
                }
            }

            /* Constant Folding on integer BINOP */
            long a, b;
            if (strcmp(ins->op, "BINOP") == 0 && is_int_lit(ins->arg1, &a) && is_int_lit(ins->arg2, &b)) {
                long r = 0; int ok = 1;
                if (strcmp(ins->oper, "+") == 0) r = a + b;
                else if (strcmp(ins->oper, "-") == 0) r = a - b;
                else if (strcmp(ins->oper, "*") == 0) r = a * b;
                else if (strcmp(ins->oper, "/") == 0 && b != 0) r = a / b;
                else if (strcmp(ins->oper, "%") == 0 && b != 0) r = a % b;
                else ok = 0;
                if (ok) {
                    char before[256]; snprintf(before, sizeof(before), "%s", ins->text);
                    snprintf(ins->op, sizeof(ins->op), "ASSIGN");
                    ins->oper[0] = '\0'; ins->arg2[0] = '\0';
                    snprintf(ins->arg1, sizeof(ins->arg1), "%ld", r);
                    tac_format_text(ins); ins->modified = 1; g_folded++; changed = 1;
                    add_log(pass, "Constant Folding", before, ins->text);
                }
            }

            if (ins->res[0] && strcmp(ins->op, "ARR_STORE") != 0) {
                for (int k = 0; k < envN; k++) {
                    if (strcmp(env[k].key, ins->res) == 0 || strcmp(env[k].val, ins->res) == 0) {
                        env[k] = env[--envN]; k--;
                    }
                }
            }
            if (strcmp(ins->op, "ASSIGN") == 0 && envN < 128 && strcmp(ins->res, ins->arg1) != 0) {
                snprintf(env[envN].key, sizeof(env[envN].key), "%s", ins->res);
                snprintf(env[envN].val, sizeof(env[envN].val), "%s", ins->arg1);
                envN++;
            } else if (strcmp(ins->op, "CALL") == 0) envN = 0;
        }

        /* Dead-Code Elimination inside each function */
        int fnStart = 0;
        while (fnStart < g_opt_count) {
            if (strcmp(g_opt[fnStart].op, "FUNC_BEGIN") != 0) { fnStart++; continue; }
            int fnEnd = fnStart + 1;
            while (fnEnd < g_opt_count && strcmp(g_opt[fnEnd].op, "FUNC_END") != 0) fnEnd++;
            for (int i = fnEnd; i >= fnStart; i--) {
                TacInstr *ins = &g_opt[i];
                if (ins->removed) continue;
                if ((strcmp(ins->op, "ASSIGN") == 0 || strcmp(ins->op, "BINOP") == 0 || strcmp(ins->op, "UNOP") == 0) &&
                    ins->res[0] && !var_is_used(ins->res, fnStart, fnEnd, i)) {
                    ins->removed = 1; g_dead++; changed = 1;
                    add_log(pass, "Dead-Code Elimination", ins->text, "(removed)");
                }
            }
            fnStart = fnEnd + 1;
        }
        if (!changed) break;
    }
}

void optimizer_print_json(FILE *out, double durationMs) {
    int active = 0;
    for (int i = 0; i < g_opt_count; i++) if (!g_opt[i].removed) active++;
    double pct = g_opt_count > 0 ? ((double)(g_opt_count - active) * 100.0) / g_opt_count : 0.0;

    fprintf(out, "{\"success\":true,\"durationMs\":%.2f,\"data\":{\"stats\":{\"originalCount\":%d,\"optimizedCount\":%d,\"removedCount\":%d,\"reductionPercent\":%.1f,\"constantsFolded\":%d,\"copiesPropagated\":%d,\"deadCodeRemoved\":%d},\"originalInstructions\":[",
            durationMs, g_opt_count, active, g_opt_count - active, pct, g_folded, g_propagated, g_dead);
    for (int i = 0; i < g_opt_count; i++) {
        if (i > 0) fputc(',', out);
        fputs("{\"text\":", out); print_json_string(out, g_tac[i].text); fputc('}', out);
    }
    fputs("],\"optimizedInstructions\":[", out);
    for (int i = 0, f = 1; i < g_opt_count; i++) {
        if (g_opt[i].removed) continue;
        if (!f) fputc(',', out);
        f = 0;
        fputs("{\"text\":", out); print_json_string(out, g_opt[i].text);
        fprintf(out, ",\"modified\":%s}", g_opt[i].modified ? "true" : "false");
    }
    fputs("],\"diffRows\":[", out);
    for (int i = 0; i < g_opt_count; i++) {
        if (i > 0) fputc(',', out);
        const char *st = g_opt[i].removed ? "removed" : (g_opt[i].modified ? "modified" : "unchanged");
        fprintf(out, "{\"originalIndex\":%d,\"status\":\"%s\",\"originalText\":", i, st);
        print_json_string(out, g_tac[i].text);
        fputs(",\"optimizedText\":", out);
        if (g_opt[i].removed) fputs("null", out); else print_json_string(out, g_opt[i].text);
        fputc('}', out);
    }
    fputs("],\"log\":[", out);
    for (int i = 0; i < g_log_count; i++) {
        if (i > 0) fputc(',', out);
        fprintf(out, "{\"pass\":%d,\"rule\":", g_logs[i].pass);
        print_json_string(out, g_logs[i].rule);
        fputs(",\"before\":", out); print_json_string(out, g_logs[i].before);
        fputs(",\"after\":", out); print_json_string(out, g_logs[i].after);
        fputc('}', out);
    }
    fputs("]},\"errors\":[],\"summary\":\"Optimization complete\"}", out);
}
