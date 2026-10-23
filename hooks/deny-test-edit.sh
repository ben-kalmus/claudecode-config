#!/usr/bin/env bash
path=$(jq -r '.tool_input.file_path')
case "$path" in
  *_test.*)
    echo "Producer cannot edit tests. Ask coordinator to dispatch tester." >&2
    exit 2
    ;;
esac
