#!/usr/bin/env bash
cmd=$(jq -r '.tool_input.command')

# Drop harmless redirects so they do not trip the write check.
stripped=$(echo "$cmd" | sed -E 's/[0-9]*>&[0-9-]//g; s/[0-9]*>+ *\/dev\/null//g')

start='(^|;|&&|\|\||\||\$\(|`)[[:space:]]*'
mutators='rm|mv|cp|tee|touch|mkdir|rmdir|chmod|chown|ln|dd|install|truncate'
git_writes='git +(add|commit|checkout|switch|reset|restore|clean|stash|rm|mv|push|pull|rebase|merge|cherry-pick|apply|am|tag)'
go_writes='go +(generate|install|get|fmt)|go +mod +tidy|gofmt +.*-w|golangci-lint +.*--fix'
inplace='sed +.*-i|perl +.*-i'

if echo "$stripped" | grep -Eq "${start}(${mutators}|${git_writes}|${go_writes}|${inplace})( |$)|>"; then
  echo "Auditor is read-only. This command can change files or repository state." >&2
  exit 2
fi
