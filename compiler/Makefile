CC = gcc
CFLAGS = -std=c99 -O2 -Wall -Wextra -I. -Ibuild
FLEX = flex
BISON = bison
BUILD_DIR = build

ifeq ($(OS),Windows_NT)
	EXE = .exe
else
	EXE =
endif

TARGET = $(BUILD_DIR)/minicc$(EXE)
SRCS = $(BUILD_DIR)/parser.tab.c $(BUILD_DIR)/lex.yy.c ast.c symtab.c 3_semantic.c 4_tac.c 5_optimizer.c 6_codegen.c main.c

all: $(TARGET)

$(BUILD_DIR):
	mkdir $(BUILD_DIR)

$(BUILD_DIR)/parser.tab.c $(BUILD_DIR)/parser.tab.h: 2_parser.y | $(BUILD_DIR)
	$(BISON) -d -o $(BUILD_DIR)/parser.tab.c 2_parser.y

$(BUILD_DIR)/lex.yy.c: 1_lexer.l $(BUILD_DIR)/parser.tab.h | $(BUILD_DIR)
	$(FLEX) -t 1_lexer.l > $(BUILD_DIR)/lex.yy.c

$(TARGET): $(SRCS)
	$(CC) $(CFLAGS) -o $(TARGET) $(SRCS)

clean:
	rm -rf $(BUILD_DIR)
