#!/usr/bin/env bash
cmd=$(jq -r '.tool_input.command')

start='(^|;|&&|\|\||\||\$\(|`)[[:space:]]*'
blocked='(python[0-9.]*|node|bun|deno|perl|ruby|php|eval|source|xargs) +|(bash|sh|zsh) +-c|go +run'

if echo "$cmd" | grep -Eq "${start}(${blocked})"; then
  echo "Blocked: interpreters, eval, source, xargs and go run are not allowed for this agent." >&2
  exit 2
fi
