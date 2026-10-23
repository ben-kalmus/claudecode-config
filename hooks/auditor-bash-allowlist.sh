#!/usr/bin/env bash
cmd=$(jq -r '.tool_input.command')
if echo "$cmd" | grep -Eq '^(ls|head|tail|grep|find|time|rg|cd|make|go|git|golangci-lint)( |$)'; then
  exit 0
fi
echo "Auditor shell is limited to read-only inspection, make, go, git and golangci-lint." >&2
exit 2
