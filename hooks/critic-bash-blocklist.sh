#!/usr/bin/env bash
cmd=$(jq -r '.tool_input.command')

start='(^|;|&&|\|\||\||\$\(|`)[[:space:]]*'
mutators='tee|printf|cp|mv|rm|chmod|bash|sh|zsh|python[^ ]*|node[^ ]*|bun|perl|ruby|php|xargs|eval|source|\./[^ ]*'
git_writes='git +(add|commit|checkout|reset|clean|stash|restore|apply|push)'
go_writes='go +(run|generate|build)'
gopls_writes='gopls +(format|imports|rename|codeaction|execute)'

if echo "$cmd" | grep -Eq "${start}(${mutators}|${git_writes}|${go_writes}|${gopls_writes})( |$)"; then
  echo "Critics are read-only. This command can change files, repository state, or run arbitrary code." >&2
  exit 2
fi
