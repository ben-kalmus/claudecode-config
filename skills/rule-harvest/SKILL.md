---
name: rule-harvest
description: Collect the user's review annotations (TODO/FIX/WARN/NOTE/INFO/BUG, including decision notes) from any repository, triage their origin, discuss ambiguous clusters and rule conflicts with the user, and propose global lessons for ~/.claude/CLAUDE.md or repository CLAUDE.md. Waits for approval before editing.
---

# Rule harvest

Turn the user's code review annotations into the global ruleset. The annotations are evidence; the deliverable is portable judgment that applies to every repository and every domain. You read and report. You do not edit `CLAUDE.md` or any source file until the user approves the proposal.

## Annotation semantics

The repository's own `CLAUDE.md` or `AGENTS.md` defines what its markers mean. Read that section first; local definitions win and the harvest maps them, it does not relabel them.

Default mapping when the repository is silent:

| Marker | Local meaning | Harvest type |
|---|---|---|
| `NOTE:` | Something the reader should know. | comment or naming rule, or a repo fact |
| `INFO:` | Highlight something important. | rarely a global rule; repo fact or emphasis |
| `TODO:` | Deferred work, possibly a feature cut from an MVP. | scope or decision rule, often repo debt |
| `WARN:` | Critical code, encroaching complexity, handle with care. | guard or boundary rule |
| `BUG:` / `FIX:` | A defect that needs fixing; detailed. | wrong-pattern rule with defect evidence |
| `NOTE(decision):` | A judgment call: the approach and why the alternatives lost. | decision rule |

## Triage and Collect

Run from the repository root:

```sh
rg -n --no-heading 'TODO:|FIX:|WARN:|NOTE:|INFO:|BUG:' -g '!node_modules/**' -g '!vendor/**' -g '!.git/**' <paths>
```

Classify every hit as review annotation, pre-existing debt, or agent-written. Read surrounding context before clustering.

## Cluster, Discuss, and Propose

Group annotations by the lesson they imply. Discuss each cluster with full context, evidence (`file:line`), adjacent lessons, edge cases, and conflicts before proposing rules.

Only generalize rules that pass the portability test (no repo/package/symbol names in the rule text; states a condition and an action). Show the proposal table and wait for explicit approval before editing `~/.claude/CLAUDE.md`, `~/.claude/skills/`, or repository instructions.
