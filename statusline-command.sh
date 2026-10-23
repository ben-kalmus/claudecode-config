#!/bin/bash
# Prints session cost, context usage, and token totals, then the caveman badge.

input=$(cat)

cost=$(echo "$input" | jq -r '.cost.total_cost_usd // 0')
used=$(echo "$input" | jq -r '.context_window.used_percentage // 0')
tokens_in=$(echo "$input" | jq -r '.context_window.total_input_tokens // 0')
tokens_out=$(echo "$input" | jq -r '.context_window.total_output_tokens // 0')

printf '$%.2f | ctx %.0f%% | in %s out %s' "$cost" "$used" "$tokens_in" "$tokens_out"

badge=$(bash "$HOME/.claude/hooks/caveman-statusline.sh" 2>/dev/null)
[ -n "$badge" ] && printf ' %s' "$badge"
printf '\n'
