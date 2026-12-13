/*
 * Phase Name: Phase 6 — Target Code Generator Implementation
 * Input: Optimized TAC array g_opt[] from Phase 5
 * Core Logic: Lowers TAC ops into commented Intel-syntax pseudo-x86-64
 * Output: Phase 6 JSON (.data, .text, fullText)
 */
#include "6_codegen.h"
#include <string.h>

static AsmLine g_data[256];
static int g_data_count = 0;
static AsmLine g_text[2048];
static int g_text_count = 0;

static void add_data(const char *lbl, const char *ins, const char *cmt) {
    if (g_data_count >= 256) return;
    AsmLine *a = &g_data[g_data_count];
    a->lineNo = g_data_count + 1;
    snprintf(a->label, sizeof(a->label), "%s", lbl ? lbl : "");
    snprintf(a->instr, sizeof(a->instr), "%s", ins ? ins : "");
    snprintf(a->comment, sizeof(a->comment), "%s", cmt ? cmt : "");
    g_data_count++;
}

static void add_text(const char *lbl, const char *ins, const char *cmt) {
    if (g_text_count >= 2048) return;
    AsmLine *a = &g_text[g_text_count];
    a->lineNo = g_text_count + 1;
    snprintf(a->label, sizeof(a->label), "%s", lbl ? lbl : "");
    snprintf(a->instr, sizeof(a->instr), "%s", ins ? ins : "");
    snprintf(a->comment, sizeof(a->comment), "%s", cmt ? cmt : "");
    g_text_count++;
}

void run_codegen(void) {
    g_data_count = g_text_count = 0;
    int strId = 0;

    for (int i = 0; i < g_opt_count; i++) {
        TacInstr *ins = &g_opt[i];
        if (ins->removed) continue;
        if (strcmp(ins->op, "PRINTF") == 0 && ins->arg1[0]) {
            char lbl[32], buf[160];
            snprintf(lbl, sizeof(lbl), "str_%d", strId++);
            snprintf(buf, sizeof(buf), ".asciz \"%s\"", ins->arg1);
            add_data(lbl, buf, "format literal");
        }
    }
    if (g_data_count == 0) add_data("fmt_int", ".asciz \"%d\\n\"", "default format");
    add_text("", ".globl main", "program entry point");

    for (int i = 0; i < g_opt_count; i++) {
        TacInstr *ins = &g_opt[i];
        if (ins->removed) continue;
        char buf[160];
        if (strcmp(ins->op, "FUNC_BEGIN") == 0) {
            add_text(ins->res, "", "function prologue");
            add_text("", "push rbp", "save base pointer");
            add_text("", "mov rbp, rsp", "new stack frame");
            add_text("", "sub rsp, 64", "reserve local slots");
        } else if (strcmp(ins->op, "FUNC_END") == 0) {
            add_text("", "leave", "restore stack frame");
            add_text("", "ret", "return to caller");
        } else if (strcmp(ins->op, "LABEL") == 0) {
            add_text(ins->res, "", "branch target");
        } else if (strcmp(ins->op, "ASSIGN") == 0) {
            snprintf(buf, sizeof(buf), "mov rax, %s", ins->arg1);
            add_text("", buf, ins->text);
            snprintf(buf, sizeof(buf), "mov [%s], rax", ins->res);
            add_text("", buf, "");
        } else if (strcmp(ins->op, "BINOP") == 0) {
            snprintf(buf, sizeof(buf), "mov rax, %s", ins->arg1);
            add_text("", buf, ins->text);
            if (strcmp(ins->oper, "+") == 0) snprintf(buf, sizeof(buf), "add rax, %s", ins->arg2);
            else if (strcmp(ins->oper, "-") == 0) snprintf(buf, sizeof(buf), "sub rax, %s", ins->arg2);
            else if (strcmp(ins->oper, "*") == 0) snprintf(buf, sizeof(buf), "imul rax, %s", ins->arg2);
            else snprintf(buf, sizeof(buf), "cmp rax, %s", ins->arg2);
            add_text("", buf, "");
            snprintf(buf, sizeof(buf), "mov [%s], rax", ins->res);
            add_text("", buf, "");
        } else if (strcmp(ins->op, "JMP") == 0) {
            snprintf(buf, sizeof(buf), "jmp %s", ins->res);
            add_text("", buf, "");
        } else if (strcmp(ins->op, "JMP_FALSE") == 0) {
            snprintf(buf, sizeof(buf), "cmp %s, 0", ins->arg1);
            add_text("", buf, ins->text);
            snprintf(buf, sizeof(buf), "je %s", ins->res);
            add_text("", buf, "");
        } else if (strcmp(ins->op, "CALL") == 0) {
            snprintf(buf, sizeof(buf), "call %s", ins->arg1);
            add_text("", buf, ins->text);
        } else if (strcmp(ins->op, "RET") == 0) {
            if (ins->arg1[0]) { snprintf(buf, sizeof(buf), "mov rax, %s", ins->arg1); add_text("", buf, ins->text); }
            add_text("", "leave", ""); add_text("", "ret", "");
        } else if (strcmp(ins->op, "PRINTF") == 0 || strcmp(ins->op, "PRINT") == 0) {
            add_text("", "call __stdio_print", ins->text);
        } else if (strcmp(ins->op, "SCAN") == 0 || strcmp(ins->op, "SCAN_CALL") == 0) {
            add_text("", "call __stdio_scan", ins->text);
        }
    }
}

void codegen_print_json(FILE *out, double durationMs) {
    fprintf(out, "{\"success\":true,\"durationMs\":%.2f,\"data\":{\"dataSection\":[", durationMs);
    for (int i = 0; i < g_data_count; i++) {
        if (i > 0) fputc(',', out);
        fprintf(out, "{\"lineNo\":%d,\"label\":", g_data[i].lineNo);
        print_json_string(out, g_data[i].label);
        fputs(",\"instr\":", out); print_json_string(out, g_data[i].instr);
        fputs(",\"comment\":", out); print_json_string(out, g_data[i].comment);
        fputc('}', out);
    }
    fputs("],\"textSection\":[", out);
    for (int i = 0; i < g_text_count; i++) {
        if (i > 0) fputc(',', out);
        fprintf(out, "{\"lineNo\":%d,\"label\":", g_text[i].lineNo);
        print_json_string(out, g_text[i].label);
        fputs(",\"instr\":", out); print_json_string(out, g_text[i].instr);
        fputs(",\"comment\":", out); print_json_string(out, g_text[i].comment);
        fputc('}', out);
    }
    fputs("],\"fullText\":", out);
    /* Build fullText cleanly */
    static char full[32768];
    size_t pos = 0;
    pos += (size_t)snprintf(full + pos, sizeof(full) - pos, "section .data\n");
    for (int i = 0; i < g_data_count && pos < sizeof(full) - 256; i++) {
        pos += (size_t)snprintf(full + pos, sizeof(full) - pos, "%s: %s\n", g_data[i].label, g_data[i].instr);
    }
    pos += (size_t)snprintf(full + pos, sizeof(full) - pos, "\nsection .text\n");
    for (int i = 0; i < g_text_count && pos < sizeof(full) - 256; i++) {
        if (g_text[i].label[0]) pos += (size_t)snprintf(full + pos, sizeof(full) - pos, "%s:\n", g_text[i].label);
        else pos += (size_t)snprintf(full + pos, sizeof(full) - pos, "    %s\n", g_text[i].instr);
    }
    print_json_string(out, full);
    fprintf(out, ",\"totalLines\":%d},\"errors\":[],\"summary\":\"Generated assembly\"}", g_data_count + g_text_count);
}
