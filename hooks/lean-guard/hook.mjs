import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	buildAdvisorPrompt,
	collectReviewBundle,
	createSessionStore,
	defaultExec,
	extractClaudeEditedPaths,
	loadConfig,
	parseAdvisorVerdict,
	resolveHeadCommit,
	runGoEditChecks,
} from "./lib.mjs";

const HOOK_DIR = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(HOOK_DIR, "config.json");
const WATCHDOG_PATH = join(HOOK_DIR, "WATCHDOG.md");

function readStdin() {
	return new Promise((resolvePromise) => {
		let data = "";
		process.stdin.setEncoding("utf8");
		process.stdin.on("data", (chunk) => {
			data += chunk;
		});
		process.stdin.on("end", () => resolvePromise(data));
		process.stdin.on("error", () => resolvePromise(""));
	});
}

export function buildAdvisorEnv(parentEnv = process.env) {
	const childEnv = { ...parentEnv, LEAN_GUARD_SUBCALL: "1" };
	delete childEnv.CLAUDECODE;
	delete childEnv.CLAUDE_CODE_ENTRYPOINT;
	return childEnv;
}

export function runClaudeAdvisor(prompt, model, cwd) {
	return new Promise((resolvePromise) => {
		const child = spawn(
			"claude",
			[
				"-p",
				"--model",
				model,
				"--no-session-persistence",
				"--setting-sources",
				"",
				"--tools",
				"",
				"--output-format",
				"text",
			],
			{
				cwd,
				env: buildAdvisorEnv(process.env),
				stdio: ["pipe", "pipe", "pipe"],
			},
		);

		let stdout = "";
		let stderr = "";
		const timer = setTimeout(() => {
			child.kill("SIGTERM");
		}, 45_000);

		child.stdout.on("data", (chunk) => {
			stdout += chunk;
		});
		child.stderr.on("data", (chunk) => {
			stderr += chunk;
		});
		child.on("error", (err) => {
			clearTimeout(timer);
			resolvePromise({ code: 1, stdout: "", stderr: err.message });
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			resolvePromise({ code: code ?? 1, stdout, stderr });
		});

		child.stdin.write(prompt);
		child.stdin.end();
	});
}

export async function handlePrompt(input, deps = {}) {
	const store = deps.store ?? createSessionStore();
	const exec = deps.exec ?? defaultExec;
	const sessionId = input.session_id ?? "default";
	const cwd = input.cwd || process.cwd();
	const baseCommit = await resolveHeadCommit(cwd, exec);

	const prev = store.load(sessionId);
	store.save(sessionId, {
		baseCommit,
		touchedFiles: [],
		seenRuleHits: prev.seenRuleHits,
		passes: 0,
		lastDiffHash: null,
		dirty: false,
	});
	return null;
}

export async function handlePostEdit(input, deps = {}) {
	const store = deps.store ?? createSessionStore();
	const exec = deps.exec ?? defaultExec;
	const sessionId = input.session_id ?? "default";
	const cwd = input.cwd || process.cwd();

	const editedPaths = extractClaudeEditedPaths(input.tool_name, input.tool_input);
	if (editedPaths.length === 0) return null;

	const state = store.load(sessionId);
	const baseCommit = state.baseCommit ?? (await resolveHeadCommit(cwd, exec));
	const seenRules = new Set(state.seenRuleHits);
	const prevSeenSize = seenRules.size;
	const notes = await runGoEditChecks(cwd, editedPaths, seenRules, exec);
	const newRuleHits = seenRules.size > prevSeenSize ? [...seenRules].slice(prevSeenSize) : [];

	store.recordEdit(sessionId, {
		baseCommit,
		touchedFiles: editedPaths,
		seenRuleHits: newRuleHits,
	});

	if (notes.length === 0) return null;
	return {
		hookSpecificOutput: {
			hookEventName: "PostToolUse",
			additionalContext: "[astcheck-guard]\n" + notes.map((n) => `- ${n}`).join("\n"),
		},
	};
}

export async function handleStop(input, deps = {}) {
	const env = deps.env ?? process.env;
	if (env.LEAN_GUARD_SUBCALL === "1") return null;

	const config = deps.config ?? loadConfig(CONFIG_PATH, env);
	if (!config.enabled || config.maxAdvisorPasses <= 0) return null;

	const store = deps.store ?? createSessionStore();
	const exec = deps.exec ?? defaultExec;
	const advisorRunner = deps.advisorRunner ?? runClaudeAdvisor;
	const watchdogMd = deps.watchdogMd ?? readFileSync(WATCHDOG_PATH, "utf8");

	const sessionId = input.session_id ?? "default";
	const cwd = input.cwd || process.cwd();
	const state = store.load(sessionId);

	if (!state.dirty || state.passes >= config.maxAdvisorPasses) return null;

	state.dirty = false;
	const bundle = await collectReviewBundle(
		cwd,
		state.touchedFiles,
		config.maxContextChars,
		exec,
		state.baseCommit,
	);
	if (!bundle || bundle.diffHash === state.lastDiffHash) {
		store.save(sessionId, state);
		return null;
	}

	const prompt = buildAdvisorPrompt(watchdogMd, bundle);
	const res = await advisorRunner(prompt, config.advisorModel, cwd);
	if (res.code !== 0) {
		const detail = (res.stderr || res.stdout || `exit code ${res.code}`).trim().split("\n")[0];
		const logErr = deps.logError ?? ((msg) => process.stderr.write(`${msg}\n`));
		logErr(`[lean-guard] advisor failed (${config.advisorModel}): ${detail}`);
		store.save(sessionId, state);
		return null;
	}

	const verdict = parseAdvisorVerdict(res.stdout);
	state.lastDiffHash = bundle.diffHash;
	if (verdict.kind === "clean") {
		state.touchedFiles = [];
		store.save(sessionId, state);
		return null;
	}

	state.passes += 1;
	store.save(sessionId, state);
	return {
		decision: "block",
		reason:
			"[watchdog-advisor]\n" +
			verdict.body +
			"\n\nFix the cited items in one focused pass and re-run your verification gate. If a finding is factually wrong, refute it with exact file:line evidence.",
	};
}

async function main() {
	if (process.env.LEAN_GUARD_SUBCALL === "1") return;
	const mode = process.argv[2];
	const raw = await readStdin();
	let input = {};
	if (raw.trim()) {
		try {
			input = JSON.parse(raw);
		} catch {
			return;
		}
	}

	let output = null;
	if (mode === "prompt") {
		output = await handlePrompt(input);
	} else if (mode === "post-edit") {
		output = await handlePostEdit(input);
	} else if (mode === "stop") {
		output = await handleStop(input);
	}

	if (output) {
		process.stdout.write(JSON.stringify(output) + "\n");
	}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	main().catch((err) => {
		process.stderr.write(`[lean-guard] ${err instanceof Error ? err.message : String(err)}\n`);
	});
}
