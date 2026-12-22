import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { buildAdvisorEnv, handlePostEdit, handlePrompt, handleStop } from "./hook.mjs";
import {
	checkGoRules,
	collectReviewBundle,
	createSessionStore,
	extractClaudeEditedPaths,
	isProtectedPath,
	loadConfig,
	parseAdvisorVerdict,
	resolveHeadCommit,
	runGoEditChecks,
} from "./lib.mjs";

describe("extractClaudeEditedPaths", () => {
	test("extracts paths from Claude Edit, Write, and MultiEdit inputs", () => {
		assert.deepEqual(extractClaudeEditedPaths("Edit", { file_path: "pkg/a.go" }), ["pkg/a.go"]);
		assert.deepEqual(extractClaudeEditedPaths("Write", { file_path: "pkg/b.go" }), ["pkg/b.go"]);
		assert.deepEqual(
			extractClaudeEditedPaths("MultiEdit", {
				edits: [{ file_path: "pkg/a.go" }, { file_path: "vendor/x.go" }, { file_path: "pkg/a.go" }],
			}),
			["pkg/a.go"],
		);
		assert.deepEqual(extractClaudeEditedPaths("Read", { file_path: "pkg/a.go" }), []);
	});
});

describe("checkGoRules and config", () => {
	test("flags Go inline rules once per session and loads env overrides", () => {
		const seen = new Set();
		const prod = `package p
type cfg struct {
	skip bool
}
func f(x any) {
	v, _ := x.(string)
	_ = v
}
`;
		const hits = checkGoRules("pkg/a.go", prod, seen);
		assert.equal(hits.length, 2);
		assert.deepEqual(checkGoRules("pkg/a.go", prod, seen), []);

		const cfg = loadConfig(null, { LEAN_GUARD_MODEL: "opus", LEAN_GUARD_MAX_PASSES: "3" });
		assert.equal(cfg.advisorModel, "opus");
		assert.equal(cfg.maxAdvisorPasses, 3);
		assert.equal(cfg.enabled, true);

		assert.equal(parseAdvisorVerdict("CLEAN").kind, "clean");
		assert.equal(parseAdvisorVerdict("CONCERN: a.go:10 fix").kind, "findings");
	});
});

describe("collectReviewBundle scope, secret exclusion, and baseCommit", () => {
	test("excludes secrets/unrelated changes, reviews committed changes against baseCommit, and re-hashes untracked edits", async () => {
		assert.equal(isProtectedPath(".env"), true);
		assert.equal(isProtectedPath(".env.example"), false);
		assert.equal(isProtectedPath("secrets.yaml"), true);
		assert.equal(isProtectedPath(".ssh/id_ed25519"), true);

		const dir = mkdtempSync(join(tmpdir(), "claude-lean-guard-bundle-"));
		try {
			execFileSync("git", ["init", "-q"], { cwd: dir });
			execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
			execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
			writeFileSync(join(dir, "app.go"), "package app\n\nfunc V() int { return 1 }\n");
			writeFileSync(join(dir, "unrelated.txt"), "before\n");
			execFileSync("git", ["add", "."], { cwd: dir });
			execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: dir });

			const baseCommit = await resolveHeadCommit(dir);
			assert.ok(baseCommit);

			writeFileSync(join(dir, ".env"), "SECRET_SENTINEL=leak\n");
			writeFileSync(join(dir, "unrelated.txt"), "unrelated_change\n");
			writeFileSync(join(dir, "app.go"), "package app\n\nfunc V() int { return 42 }\n");
			execFileSync("git", ["add", "app.go"], { cwd: dir });
			execFileSync("git", ["commit", "-q", "-m", "update V"], { cwd: dir });

			const bundle = await collectReviewBundle(dir, ["app.go", ".env"], 60_000, undefined, baseCommit);
			assert.ok(bundle !== null);
			assert.match(bundle.diff, /return 42/);
			assert.doesNotMatch(bundle.diff, /unrelated_change/);
			assert.doesNotMatch(bundle.diff, /SECRET_SENTINEL/);
			assert.doesNotMatch(bundle.touchedSnapshots, /SECRET_SENTINEL/);

			writeFileSync(join(dir, "new_file.go"), "package app\n\nfunc H() int { return 1 }\n");
			const pass1 = await collectReviewBundle(dir, ["new_file.go"], 60_000, undefined, baseCommit);
			writeFileSync(join(dir, "new_file.go"), "package app\n\nfunc H() int { return 2 }\n");
			const pass2 = await collectReviewBundle(dir, ["new_file.go"], 60_000, undefined, baseCommit);
			assert.ok(pass1 && pass2);
			assert.notEqual(pass1.diffHash, pass2.diffHash);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("hook lifecycle (prompt -> post-edit -> stop)", () => {
	test("skips advisor on no-edit turns, injects astcheck-guard on Go edits, and blocks/caps on Stop", async () => {
		const dir = mkdtempSync(join(tmpdir(), "claude-lean-guard-e2e-"));
		const stateDir = mkdtempSync(join(tmpdir(), "claude-lean-guard-state-"));
		try {
			execFileSync("git", ["init", "-q"], { cwd: dir });
			execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
			execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
			writeFileSync(join(dir, "go.mod"), "module example.com/test\n\ngo 1.22\n");
			writeFileSync(join(dir, "a.go"), "package test\n\nfunc Ok() int { return 1 }\n");
			execFileSync("git", ["add", "."], { cwd: dir });
			execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: dir });

			const store = createSessionStore(stateDir);
			let advisorCalls = 0;
			const advisorRunner = async () => {
				advisorCalls += 1;
				return { code: 0, stdout: "CONCERN: a_test.go:6 replace spaced subtest name", stderr: "" };
			};
			const cfg = { advisorModel: "sonnet", maxAdvisorPasses: 1, maxContextChars: 60_000, enabled: true };

			// 1. No-edit turn: Stop must not invoke advisor.
			await handlePrompt({ session_id: "s1", cwd: dir }, { store });
			const noEditStop = await handleStop(
				{ session_id: "s1", cwd: dir },
				{ store, config: cfg, advisorRunner, watchdogMd: "# Watchdog" },
			);
			assert.equal(noEditStop, null);
			assert.equal(advisorCalls, 0);

			// 2. Edit introducing spaced subtest triggers [astcheck-guard] on PostToolUse.
			writeFileSync(
				join(dir, "a_test.go"),
				`package test

import "testing"

func TestBad(t *testing.T) {
	t.Run("has spaces", func(t *testing.T) {})
}
`,
			);
			const postRes = await handlePostEdit(
				{ session_id: "s1", cwd: dir, tool_name: "Write", tool_input: { file_path: "a_test.go" } },
				{ store },
			);
			assert.ok(postRes?.hookSpecificOutput?.additionalContext?.includes('spaced t.Run "has spaces"'));

			// 3. Stop invokes advisor once and returns decision: block.
			const stop1 = await handleStop(
				{ session_id: "s1", cwd: dir },
				{ store, config: cfg, advisorRunner, watchdogMd: "# Watchdog" },
			);
			assert.equal(advisorCalls, 1);
			assert.equal(stop1?.decision, "block");
			assert.match(stop1?.reason ?? "", /\[watchdog-advisor\]/);

			// 4. Pass cap (maxAdvisorPasses=1) prevents infinite loop on next Stop.
			await handlePostEdit(
				{ session_id: "s1", cwd: dir, tool_name: "Write", tool_input: { file_path: "a_test.go" } },
				{ store },
			);
			const stop2 = await handleStop(
				{ session_id: "s1", cwd: dir },
				{ store, config: cfg, advisorRunner, watchdogMd: "# Watchdog" },
			);
			assert.equal(stop2, null);
			assert.equal(advisorCalls, 1);

			// 5. Subcall recursion guard prevents nested claude -p invocation.
			const subcallStop = await handleStop(
				{ session_id: "s1", cwd: dir },
				{ store, config: cfg, advisorRunner, watchdogMd: "# Watchdog", env: { LEAN_GUARD_SUBCALL: "1" } },
			);
			assert.equal(subcallStop, null);

			// 6. Child env strips Claude nested-session vars and sets recursion guard.
			const childEnv = buildAdvisorEnv({
				PATH: "/usr/bin",
				CLAUDECODE: "1",
				CLAUDE_CODE_ENTRYPOINT: "cli",
			});
			assert.equal(childEnv.CLAUDECODE, undefined);
			assert.equal(childEnv.CLAUDE_CODE_ENTRYPOINT, undefined);
			assert.equal(childEnv.LEAN_GUARD_SUBCALL, "1");

			// 7. Advisor invocation errors are surfaced via logError instead of silently swallowed.
			await handlePrompt({ session_id: "s2", cwd: dir }, { store });
			await handlePostEdit(
				{ session_id: "s2", cwd: dir, tool_name: "Write", tool_input: { file_path: "a_test.go" } },
				{ store },
			);
			const logged = [];
			const errStop = await handleStop(
				{ session_id: "s2", cwd: dir },
				{
					store,
					config: cfg,
					watchdogMd: "# Watchdog",
					advisorRunner: async () => ({ code: 1, stdout: "", stderr: "nested launch denied" }),
					logError: (msg) => logged.push(msg),
				},
			);
			assert.equal(errStop, null);
			assert.equal(logged.length, 1);
			assert.match(logged[0], /nested launch denied/);

			// 8. Concurrent PostToolUse calls for two files must preserve both touched files for Stop.
			await handlePrompt({ session_id: "s3", cwd: dir }, { store });
			writeFileSync(join(dir, "one.go"), "package test\n\nfunc One() int { return 1 }\n");
			writeFileSync(join(dir, "two.go"), "package test\n\nfunc Two() int { return 2 }\n");
			await Promise.all([
				handlePostEdit(
					{ session_id: "s3", cwd: dir, tool_name: "Write", tool_input: { file_path: "one.go" } },
					{ store },
				),
				handlePostEdit(
					{ session_id: "s3", cwd: dir, tool_name: "Write", tool_input: { file_path: "two.go" } },
					{ store },
				),
			]);
			const merged = store.load("s3");
			assert.equal(merged.dirty, true);
			assert.deepEqual(merged.touchedFiles.sort(), ["one.go", "two.go"]);
		} finally {
			rmSync(dir, { recursive: true, force: true });
			rmSync(stateDir, { recursive: true, force: true });
		}
	});
});

describe("runGoEditChecks standalone", () => {
	test("flags spaced subtest against HEAD baseline", async () => {
		const dir = mkdtempSync(join(tmpdir(), "claude-lean-guard-ast-"));
		try {
			execFileSync("git", ["init", "-q"], { cwd: dir });
			execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
			execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
			writeFileSync(join(dir, "go.mod"), "module example.com/test\n\ngo 1.22\n");
			writeFileSync(join(dir, "a.go"), "package test\n\nfunc Ok() int { return 1 }\n");
			execFileSync("git", ["add", "."], { cwd: dir });
			execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: dir });
			writeFileSync(
				join(dir, "a_test.go"),
				`package test\n\nimport "testing"\n\nfunc TestX(t *testing.T) {\n\tt.Run("bad name", func(t *testing.T) {})\n}\n`,
			);
			const notes = await runGoEditChecks(dir, ["a_test.go"], new Set());
			assert.equal(notes.some((n) => n.includes('spaced t.Run "bad name"')), true);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
