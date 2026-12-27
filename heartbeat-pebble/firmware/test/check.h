#pragma once
#include <stdio.h>
#include <string>
static int g_failed = 0;
static bool g_ok; static std::string g_why;
#define CHECK(cond, ...) do { if (!(cond)) { char b_[200]; snprintf(b_, sizeof b_, __VA_ARGS__); \
  if (g_ok) { g_why = b_; } \
  g_ok = false; } } while (0)
#define RUN(fn) do { g_ok = true; g_why = ""; fn(); if (!g_ok) g_failed++; \
  printf("%s %s %s\n", g_ok ? "PASS" : "FAIL", #fn, g_why.c_str()); } while (0)
