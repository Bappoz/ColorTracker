#!/bin/sh
# Monta a página em web/dist. O compilador é o Zig, que já traz clang e libc++
# para WebAssembly: `pip install ziglang` e `ZIG="python -m ziglang"`, ou um
# `zig` no PATH.
set -eu
cd "$(dirname "$0")/.."
rm -rf web/dist
cp -r web/site web/dist
${ZIG:-zig} c++ -target wasm32-wasi -mexec-model=reactor -std=c++17 -O2 -s \
  -fno-exceptions -fno-rtti -Wall -Wextra -Iinclude -Iweb \
  src/core/*.cpp src/vision/*.cpp src/app/*.cpp web/ecv_web.cpp -o web/dist/ecv.wasm
