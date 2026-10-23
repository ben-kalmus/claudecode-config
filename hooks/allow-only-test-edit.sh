#!/usr/bin/env bash
path=$(jq -r '.tool_input.file_path')
case "$path" in
  *_test.*) exit 0 ;;
esac
echo "Tester may only edit *_test.* files." >&2
exit 2
