/*
 * Phase Name: Phase 4 — Intermediate Code Generator (TAC) Implementation
 * Input: Validated AST from Phases 2 & 3
 * Core Logic: Post-order AST walk lowering expressions & loops into 3-address ops
 * Output: Unoptimized TAC array g_tac[0..g_tac_count-1]
 */
#include "4_tac.h"
#include <stdlib.h>
#include <string.h>

TacInstr g_tac[MAX_TAC];
int g_tac_count = 0;
int g_temp_count = 0;
int g_label_count = 0;

static void new_temp(char *buf, size_t sz) { snprintf(buf, sz, "t%d", g_temp_count++); }
static void new_label(char *buf, size_t sz, const char *p) { snprintf(buf, sz, "%s%d", p, g_label_count++); }

void tac_format_text(TacInstr *ins) {
    if (strcmp(ins->op, "FUNC_BEGIN") == 0) snprintf(ins->text, sizeof(ins->text), "FUNC_BEGIN %s(%s)", ins->res, ins->extra);
    else if (strcmp(ins->op, "FUNC_END") == 0) snprintf(ins->text, sizeof(ins->text), "FUNC_END %s", ins->res);
    else if (strcmp(ins->op, "LABEL") == 0) snprintf(ins->text, sizeof(ins->text), "%s:", ins->res);
    else if (strcmp(ins->op, "ASSIGN") == 0) snprintf(ins->text, sizeof(ins->text), "%s = %s", ins->res, ins->arg1);
    else if (strcmp(ins->op, "BINOP") == 0) snprintf(ins->text, sizeof(ins->text), "%s = %s %s %s", ins->res, ins->arg1, ins->oper, ins->arg2);
    else if (strcmp(ins->op, "UNOP") == 0) snprintf(ins->text, sizeof(ins->text), "%s = %s%s", ins->res, ins->oper, ins->arg1);
    else if (strcmp(ins->op, "JMP") == 0) snprintf(ins->text, sizeof(ins->text), "GOTO %s", ins->res);
    else if (strcmp(ins->op, "JMP_FALSE") == 0) snprintf(ins->text, sizeof(ins->text), "IF_FALSE %s GOTO %s", ins->arg1, ins->res);
    else if (strcmp(ins->op, "PARAM") == 0) snprintf(ins->text, sizeof(ins->text), "PARAM %s", ins->arg1);
    else if (strcmp(ins->op, "CALL") == 0) snprintf(ins->text, sizeof(ins->text), "%s = CALL %s(%s)", ins->res, ins->arg1, ins->extra);
    else if (strcmp(ins->op, "RET") == 0) snprintf(ins->text, sizeof(ins->text), ins->arg1[0] ? "RETURN %s" : "RETURN", ins->arg1);
    else if (strcmp(ins->op, "ARR_ALLOC") == 0) snprintf(ins->text, sizeof(ins->text), "%s = ALLOC_ARRAY[%s]", ins->res, ins->arg1);
    else if (strcmp(ins->op, "ARR_LOAD") == 0) snprintf(ins->text, sizeof(ins->text), "%s = %s[%s]", ins->res, ins->arg1, ins->arg2);
    else if (strcmp(ins->op, "ARR_STORE") == 0) snprintf(ins->text, sizeof(ins->text), "%s[%s] = %s", ins->res, ins->arg1, ins->arg2);
    else if (strcmp(ins->op, "ARR_LEN") == 0) snprintf(ins->text, sizeof(ins->text), "%s = LEN(%s)", ins->res, ins->arg1);
    else if (strcmp(ins->op, "PRINTF") == 0) snprintf(ins->text, sizeof(ins->text), ins->arg2[0] ? "PRINTF \"%s\", %s" : "PRINTF \"%s\"", ins->arg1, ins->arg2);
    else if (strcmp(ins->op, "PRINT") == 0) snprintf(ins->text, sizeof(ins->text), "PRINT %s", ins->arg1);
    else if (strcmp(ins->op, "PRINTLN") == 0) snprintf(ins->text, sizeof(ins->text), "PRINTLN %s", ins->arg1);
    else if (strcmp(ins->op, "SCAN") == 0) snprintf(ins->text, sizeof(ins->text), "%s = READ(%s)", ins->res, ins->arg1);
    else if (strcmp(ins->op, "SCAN_CALL") == 0) snprintf(ins->text, sizeof(ins->text), "%s = SCANNER.%s()", ins->res, ins->arg1);
}

static void emit(const char *op, const char *oper, const char *a1, const char *a2, const char *res, const char *extra, int line) {
    if (g_tac_count >= MAX_TAC) return;
    TacInstr *t = &g_tac[g_tac_count];
    memset(t, 0, sizeof(*t));
    t->id = g_tac_count++;
    snprintf(t->op, sizeof(t->op), "%s", op);
    if (oper) snprintf(t->oper, sizeof(t->oper), "%s", oper);
    if (a1) snprintf(t->arg1, sizeof(t->arg1), "%s", a1);
    if (a2) snprintf(t->arg2, sizeof(t->arg2), "%s", a2);
    if (res) snprintf(t->res, sizeof(t->res), "%s", res);
    if (extra) snprintf(t->extra, sizeof(t->extra), "%s", extra);
    t->line = line;
    tac_format_text(t);
}

static void gen_expr(AstNode *e, char *out, size_t sz) {
    if (!e) { snprintf(out, sz, "0"); return; }
    const char *k = e->nodeType;
    if (strcmp(k, "Literal") == 0) {
        if (e->dataType && strcmp(e->dataType, "string") == 0) snprintf(out, sz, "\"%s\"", e->val ? e->val : "");
        else snprintf(out, sz, "%s", e->val ? e->val : "0");
    } else if (strcmp(k, "Identifier") == 0) {
        snprintf(out, sz, "%s", e->name);
    } else if (strcmp(k, "UnaryExpr") == 0) {
        char a[128]; gen_expr(e->left, a, sizeof(a));
        new_temp(out, sz);
        emit("UNOP", e->op, a, NULL, out, NULL, e->line);
    } else if (strcmp(k, "BinaryExpr") == 0) {
        char l[128], r[128];
        gen_expr(e->left, l, sizeof(l));
        gen_expr(e->right, r, sizeof(r));
        new_temp(out, sz);
        emit("BINOP", e->op, l, r, out, NULL, e->line);
    } else if (strcmp(k, "Assign") == 0) {
        char rhs[128]; gen_expr(e->right, rhs, sizeof(rhs));
        if (strcmp(e->left->nodeType, "ArrayAccess") == 0) {
            char idx[128]; gen_expr(e->left->right, idx, sizeof(idx));
            emit("ARR_STORE", NULL, idx, rhs, e->left->left->name, NULL, e->line);
            snprintf(out, sz, "%s", rhs);
        } else if (strcmp(e->op, "=") == 0) {
            emit("ASSIGN", NULL, rhs, NULL, e->left->name, NULL, e->line);
            snprintf(out, sz, "%s", e->left->name);
        } else {
            char op1[2] = { e->op[0], '\0' };
            char tmp[64]; new_temp(tmp, sizeof(tmp));
            emit("BINOP", op1, e->left->name, rhs, tmp, NULL, e->line);
            emit("ASSIGN", NULL, tmp, NULL, e->left->name, NULL, e->line);
            snprintf(out, sz, "%s", e->left->name);
        }
    } else if (strcmp(k, "UpdateExpr") == 0) {
        const char *op = strcmp(e->op, "++") == 0 ? "+" : "-";
        char tmp[64]; new_temp(tmp, sizeof(tmp));
        emit("BINOP", op, e->left->name, "1", tmp, NULL, e->line);
        emit("ASSIGN", NULL, tmp, NULL, e->left->name, NULL, e->line);
        snprintf(out, sz, "%s", e->left->name);
    } else if (strcmp(k, "ArrayAccess") == 0) {
        char idx[128]; gen_expr(e->right, idx, sizeof(idx));
        new_temp(out, sz);
        emit("ARR_LOAD", NULL, e->left->name, idx, out, NULL, e->line);
    } else if (strcmp(k, "MemberExpr") == 0) {
        new_temp(out, sz);
        emit("ARR_LEN", NULL, e->left->name, NULL, out, NULL, e->line);
    } else if (strcmp(k, "MethodCallExpr") == 0) {
        new_temp(out, sz);
        emit("SCAN_CALL", NULL, e->name, NULL, out, NULL, e->line);
    } else if (strcmp(k, "CallExpr") == 0) {
        char argsStr[256] = "";
        for (AstNode *a = e->body; a; a = a->next) {
            char av[128]; gen_expr(a, av, sizeof(av));
            emit("PARAM", NULL, av, NULL, NULL, NULL, e->line);
            if (argsStr[0]) strncat(argsStr, ", ", sizeof(argsStr) - strlen(argsStr) - 1);
            strncat(argsStr, av, sizeof(argsStr) - strlen(argsStr) - 1);
        }
        new_temp(out, sz);
        emit("CALL", NULL, e->name, NULL, out, argsStr, e->line);
    } else {
        snprintf(out, sz, "0");
    }
}

static void gen_stmt(AstNode *s) {
    if (!s) return;
    const char *k = s->nodeType;
    if (strcmp(k, "ClassDecl") == 0 || strcmp(k, "Block") == 0 || strcmp(k, "DeclList") == 0) {
        for (AstNode *c = s->body; c; c = c->next) gen_stmt(c);
    } else if (strcmp(k, "FunctionDecl") == 0) {
        char pList[256] = "";
        for (AstNode *p = s->left; p; p = p->next) {
            if (pList[0]) strncat(pList, ", ", sizeof(pList) - strlen(pList) - 1);
            strncat(pList, p->name, sizeof(pList) - strlen(pList) - 1);
        }
        emit("FUNC_BEGIN", NULL, NULL, NULL, s->name, pList, s->line);
        gen_stmt(s->body);
        if (g_tac_count == 0 || strcmp(g_tac[g_tac_count - 1].op, "RET") != 0) {
            emit("RET", NULL, NULL, NULL, NULL, NULL, s->line);
        }
        emit("FUNC_END", NULL, NULL, NULL, s->name, NULL, s->line);
    } else if (strcmp(k, "VarDecl") == 0) {
        if (s->dataType && strcmp(s->dataType, "Scanner") == 0) return;
        if (s->init) {
            char rhs[128]; gen_expr(s->init, rhs, sizeof(rhs));
            emit("ASSIGN", NULL, rhs, NULL, s->name, NULL, s->line);
        } else {
            emit("ASSIGN", NULL, "0", NULL, s->name, NULL, s->line);
        }
    } else if (strcmp(k, "ArrayDecl") == 0) {
        char lenStr[64] = "0";
        if (s->left) gen_expr(s->left, lenStr, sizeof(lenStr));
        else if (s->init) {
            int cnt = 0; for (AstNode *e = s->init->body; e; e = e->next) cnt++;
            snprintf(lenStr, sizeof(lenStr), "%d", cnt);
        }
        emit("ARR_ALLOC", NULL, lenStr, NULL, s->name, NULL, s->line);
        if (s->init) {
            int idx = 0;
            for (AstNode *el = s->init->body; el; el = el->next, idx++) {
                char v[128], ib[16]; gen_expr(el, v, sizeof(v)); snprintf(ib, sizeof(ib), "%d", idx);
                emit("ARR_STORE", NULL, ib, v, s->name, NULL, s->line);
            }
        }
    } else if (strcmp(k, "IfStmt") == 0) {
        char c[128], lElse[32], lEnd[32];
        gen_expr(s->cond, c, sizeof(c));
        new_label(lElse, sizeof(lElse), "L_else_");
        new_label(lEnd, sizeof(lEnd), "L_end_");
        emit("JMP_FALSE", NULL, c, NULL, s->right ? lElse : lEnd, NULL, s->line);
        gen_stmt(s->body);
        if (s->right) {
            emit("JMP", NULL, NULL, NULL, lEnd, NULL, s->line);
            emit("LABEL", NULL, NULL, NULL, lElse, NULL, s->line);
            gen_stmt(s->right);
        }
        emit("LABEL", NULL, NULL, NULL, lEnd, NULL, s->line);
    } else if (strcmp(k, "WhileStmt") == 0) {
        char lCond[32], lEnd[32], c[128];
        new_label(lCond, sizeof(lCond), "L_while_");
        new_label(lEnd, sizeof(lEnd), "L_endwhile_");
        emit("LABEL", NULL, NULL, NULL, lCond, NULL, s->line);
        gen_expr(s->cond, c, sizeof(c));
        emit("JMP_FALSE", NULL, c, NULL, lEnd, NULL, s->line);
        gen_stmt(s->body);
        emit("JMP", NULL, NULL, NULL, lCond, NULL, s->line);
        emit("LABEL", NULL, NULL, NULL, lEnd, NULL, s->line);
    } else if (strcmp(k, "ForStmt") == 0) {
        char lCond[32], lEnd[32], c[128];
        new_label(lCond, sizeof(lCond), "L_for_");
        new_label(lEnd, sizeof(lEnd), "L_endfor_");
        if (s->init) {
            if (strcmp(s->init->nodeType, "VarDecl") == 0) gen_stmt(s->init);
            else { char d[128]; gen_expr(s->init, d, sizeof(d)); }
        }
        emit("LABEL", NULL, NULL, NULL, lCond, NULL, s->line);
        if (s->cond) { gen_expr(s->cond, c, sizeof(c)); emit("JMP_FALSE", NULL, c, NULL, lEnd, NULL, s->line); }
        gen_stmt(s->body);
        if (s->upd) { char d[128]; gen_expr(s->upd, d, sizeof(d)); }
        emit("JMP", NULL, NULL, NULL, lCond, NULL, s->line);
        emit("LABEL", NULL, NULL, NULL, lEnd, NULL, s->line);
    } else if (strcmp(k, "ReturnStmt") == 0) {
        char v[128] = "";
        if (s->left) gen_expr(s->left, v, sizeof(v));
        emit("RET", NULL, v, NULL, NULL, NULL, s->line);
    } else if (strcmp(k, "ExprStmt") == 0) {
        char d[128]; gen_expr(s->left, d, sizeof(d));
    } else if (strcmp(k, "PrintStmt") == 0) {
        if (s->op && strcmp(s->op, "printf") == 0) {
            char args[256] = "";
            for (AstNode *it = s->body; it; it = it->next) {
                char iv[128]; gen_expr(it, iv, sizeof(iv));
                if (args[0]) strncat(args, ", ", sizeof(args) - strlen(args) - 1);
                strncat(args, iv, sizeof(args) - strlen(args) - 1);
            }
            emit("PRINTF", NULL, s->left ? s->left->val : "", args, NULL, NULL, s->line);
        } else if (!s->body && s->newline) {
            emit("PRINTLN", NULL, "\"\"", NULL, NULL, NULL, s->line);
        } else {
            for (AstNode *it = s->body; it; it = it->next) {
                char iv[128]; gen_expr(it, iv, sizeof(iv));
                if (!it->next && s->newline) {
                    emit("PRINTLN", NULL, iv, NULL, NULL, NULL, s->line);
                } else {
                    emit("PRINT", NULL, iv, NULL, NULL, NULL, s->line);
                }
            }
        }
    } else if (strcmp(k, "ScanStmt") == 0) {
        for (AstNode *t = s->body; t; t = t->next) emit("SCAN", NULL, s->op, NULL, t->name, NULL, s->line);
    }
}

void run_tac(AstNode *root) {
    g_tac_count = g_temp_count = g_label_count = 0;
    if (!root) return;
    for (AstNode *c = root->body; c; c = c->next) gen_stmt(c);
}

void tac_print_json(FILE *out, double durationMs) {
    fprintf(out, "{\"success\":true,\"durationMs\":%.2f,\"data\":{\"instructions\":[", durationMs);
    for (int i = 0; i < g_tac_count; i++) {
        if (i > 0) fputc(',', out);
        fprintf(out, "{\"id\":%d,\"op\":", g_tac[i].id);
        print_json_string(out, g_tac[i].op);
        fputs(",\"oper\":", out); print_json_string(out, g_tac[i].oper);
        fputs(",\"arg1\":", out); print_json_string(out, g_tac[i].arg1);
        fputs(",\"arg2\":", out); print_json_string(out, g_tac[i].arg2);
        fputs(",\"res\":", out); print_json_string(out, g_tac[i].res);
        fputs(",\"extra\":", out); print_json_string(out, g_tac[i].extra);
        fputs(",\"text\":", out); print_json_string(out, g_tac[i].text);
        fprintf(out, ",\"meta\":{\"line\":%d}}", g_tac[i].line);
    }
    fprintf(out, "],\"tempCount\":%d,\"labelCount\":%d},\"errors\":[],\"summary\":\"Generated %d TAC ops\"}",
            g_temp_count, g_label_count, g_tac_count);
}
