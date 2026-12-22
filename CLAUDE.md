These rules apply to every session and every subagent. This file is stowed from `~/repos/opencode-config`; edit the repo copy instead of `~/.config/opencode/AGENTS.md`.

Repository-specific guidance belongs in that repository's `AGENTS.md`. Go-specific guidance applies only to Go repositories.

## Writing style

- Give the result first. Do not restate the request.
- Write in plain English. Use common words over jargon. Use a technical term only when no simpler word exists. Write "use", not "utilize".
- Write each sentence to its natural end. Do not wrap paragraphs.
- One idea per sentence. Do not join two instructions with "and".
- Prefer short lists over paragraphs when giving steps or options.
- Prefer short sentences.
- Use active voice. Write "The script deletes the file", not "The file is deleted by the script".
- Keep one term per thing. Do not rotate synonyms for the same action.
- State the action directly. Write "Run the script", not "You should run the script".
- Name the referent instead of a pronoun that could mean two things.
- Avoid stacked nouns used as adjectives. Rephrase with a verb.
- Explain with code and context, not metaphor. When a design discussion turns abstract, show the smallest snippet that demonstrates the change.
- End on the fact, not on commentary. A trailing `-ing` clause is a defect.
- State the condition and the action instead of `never` and `always`.
- Avoid these words: delve, tapestry, leverage, robust, seamless, pivotal, crucial, multifaceted, underscore, foster, bolster, navigate, realm, landscape, testament, facilitate, streamline, load-bearing, goldens.
- Avoid these shapes: "It's not X, it's Y", "not only X but also Y", rule of three, "No X. No Y. Just Z.", a rhetorical question followed by its answer.
- Do not nominalize. Write "launch the runner", not "the runner, launched".

## Punctuation

- No em dashes. Start a new sentence, or use parentheses for a short aside.
- Limit semicolons. Start a new sentence instead.
- Prefer periods.

## File editing

- Read a file before editing it. This applies most to configs, JSON, YAML, and files the user changed.
- Use `edit` for existing files. Use `write` for new files and full replacements only.
- Do not use `write` to overwrite a system or service config. Use `edit`.
- Read the target again before a full rewrite. Keep a copy of the prior content when the change is large.

## Security

- Treat `.env`, `secrets.*`, SSH keys, and credentials as hidden. Do not read them.
- Do not read or print a secret to reason about it. Ask for the shape of the value instead.
- Do not run `sudo`. Do not run commands as root.
- When sudo is required, give the user the exact line to run.
- Do not dump the environment with `env` or `printenv`.
- Report a blocked action and its reason. Do not route around it with another tool, a command alias, or a script file.

## Shell

- No inline scripts: no `python -c`, no `node -e`, no heredocs. Write a file instead.
- No `git commit --no-verify`. Hooks validate the change.
- Forced removal (`rm -f`, `rm -rf`, `rm -fr`) needs approval.
- Warn the user before a command that takes minutes or more.
- Use `--info=progress2` with rsync.
- Build paths from variables and config. Do not hardcode an absolute path.

## Git

- Do not push, pull, fetch, cherry-pick, or reset --hard without explicit user instructions.
- Commit locally only when instructed. Leave history rewriting and remote work to the user.

## Verification

- After a change, read the file back and check the logs.
- Run the repository's lint, vet, build, and scoped test commands before calling the work done.
- Capture complexity and size metrics on touched code before the first edit and compare after the final edit using `astcheck` (or the repository's available tool). If no suitable tool is installed, ask before installing or bootstrapping one.
- Track the repository's size metric before and after. A swelling diff is a red flag.
- Finish the implementation before capturing lessons. Keep the two phases separate.

## Documentation

- Link to source as `https://github.com/<org>/<repo>/blob/<branch>/<path>#L<line>`.

## Go idioms

```go
var wg sync.WaitGroup
for range n {
	wg.Go(func() {
		// work
	})
}
wg.Wait()

var bufPool = sync.Pool{
	New: func() any { return &bytes.Buffer{} },
}
buf := bufPool.Get().(*bytes.Buffer)
buf.Reset()
defer bufPool.Put(buf)

var registry sync.Map
registry.Store(key, val)
v, ok := registry.Load(key)

g, ctx := errgroup.WithContext(ctx)
g.SetLimit(10)
g.Go(func() error { return doWork(ctx) })

s := semaphore.NewWeighted(10)
s.Acquire(ctx, 2)
defer s.Release(2)

var sf singleflight.Group
result, err, shared := sf.Do("cache-key", func() (any, error) {
	return expensiveFetch(ctx)
})

var counter atomic.Int64
counter.Inc()
val := counter.Load()

var started atomic.Bool
if !started.CompareAndSwap(false, true) {
	return
}
```

- Assign one value per line. Write `filepath := items[i].FilePath` and `fileID := items[i].ID`, never both on one line.
- Do not write `f := f` inside a range loop. Go 1.22 does not need it.
- Test case names use dashes. `go test` rewrites spaces to underscores, so a spaced name does not match its output.

```go
t.Run("drops-a-failure", ...) // output: drops-a-failure
t.Run("drops a failure", ...) // output: drops_a_failure
```

## Testing

- A feature or bug fix starts with a test that defines the contract.
- Write the fewest tests that prove core workflows and meaningful failure paths.
- Add edge-case tests for explicit contracts or plausible failures with material consumer impact.
- Remove tests that only restate construction, forwarding, or internal dispatch without proving a consumer-visible outcome.
- Keep parser and algorithm matrices at their owning layer. Consumer tests cover representative outcomes instead of replaying those matrices.
- Prefer multi-step scenarios for stateful behavior, including reuse, extension, recovery, and preservation of existing state.
- Report coverage changes after subtraction. Do not add low-value tests solely to restore a percentage.
- Use `t.Context()`, not `context.Background()`.
- Split a table entry across lines. Do not write a one-line table row.
- Follow the test skeleton:

```go
// Setup
// Action
// Assert
```

- A table-driven test adds the table steps:

```go
// Setup
// Define testcases
// For each testcase
// Per testcase setup
// Action
// Assert
```

- Every test follows one of the two skeletons.
- A phase label earns its place when the phase is not obvious, the setup is large, or one test has several actions and assertions. Do not label the table scaffolding (`// Define testcases`, `// per testcase setup`) unless the block is large.
- A test expectation field names the value it expects, so the reader knows what is compared.

```go
// Breaks
tests := []struct {
	in   string
	want string
}{...}
// Fixed
tests := []struct {
	name         string
	wantGreeting string
}{...}
```

- Do not assert on incidental diagnostic logs. Test audit records only when they are the component's promised output.

```go
// Breaks
assert.Contains(t, buf.String(), "task failed")
// Fixed
require.ErrorIs(t, err, ErrTaskFailed)
```

- Do not branch between test cases. Do not branch between assertions. Split the test instead.
- Reuse the existing test doubles and fixtures. Extend a shared mock in place when it lacks a field. Do not fork a copy for one test.
- Prefer a real test store over a hand-rolled stub where one exists. It exercises the query path.
- Prefer field-based assertions over closure callbacks.
- Group cases in one table when setup, behavior, and assertions match. Use separate scenarios for distinct lifecycles.
- Synchronize the phase a concurrent test asserts. Do not assert an exact winner unless the choosing phase is gated.

```go
// Problem: duplicated standalone t.Run blocks with spaces and weak error checks.
func TestPlanner_PriorityOrder(t *testing.T) {
	t.Run("direct strategy rejects priorityOrder", func(t *testing.T) {
		p := newPlanner(directStrategy(), []string{"tier-a"})
		_, err := p.Execute(t.Context(), req)
		require.Error(t, err)
	})
	t.Run("mirror strategy rejects priorityOrder", func(t *testing.T) {
		p := newPlanner(mirrorStrategy(), []string{"tier-a"})
		_, err := p.Execute(t.Context(), req)
		require.Error(t, err)
	})
}

// Clean: one table when setup and assertions match, dash-case names, exact observable error and type.
// Why: reverting the strategy guard fails every row on the exact error type and message.
func TestPlanner_PriorityOrder(t *testing.T) {
	tests := []struct {
		name           string
		strategy       Strategy
		priorityOrder  []string
		wantErrContain string
	}{
		{
			name:           "rejects-priority-order-on-direct",
			strategy:       directStrategy(),
			priorityOrder:  []string{"tier-a"},
			wantErrContain: `invalid option "priorityOrder": only supported for batch strategies`,
		},
		{
			name:           "rejects-priority-order-on-mirror",
			strategy:       mirrorStrategy(),
			priorityOrder:  []string{"tier-a"},
			wantErrContain: `invalid option "priorityOrder": only supported for batch strategies`,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := newPlanner(tt.strategy, tt.priorityOrder)
			_, err := p.Execute(t.Context(), req)
			var badReq *InvalidRequestError
			require.ErrorAs(t, err, &badReq)
			require.ErrorContains(t, err, tt.wantErrContain)
		})
	}
}
```

## Code simplicity

- Keep cyclomatic complexity low. One function does one thing. Split before branching grows. Cyclomatic complexity counts branches inside one function; call depth is the other half.
- Keep the path from a public entry to the work at minimal number of calls. Three or fewer call depths, beyond that request a user exception.
- Change the fewest lines that solve the problem, then check every impacted caller.
- Every field on a struct earns its place, and every struct earns its lifetime. Do not create one-time-use 0-method structs solely to wrap a single helper call or satisfy a parameter-count limit.

```go
// Problem: a 0-method parameter bag used for one helper call hides complexity behind indirection.
type fetchArgs struct {
	endpoint string
	limit    int
	strict   bool
}
func fetch(ctx context.Context, a fetchArgs) ([]Item, error) { ... }

// Clean: use an Options/Config struct for wide multi-caller constructors,
// or an unexported scope struct with cohesive methods for shared internal state.
type ClientOptions struct {
	Endpoint string
	Limit    int
	Strict   bool
}
func NewClient(opts ClientOptions) *Client { ... }
```

- Constraint hierarchy when goals collide: correctness and behavioral invariance > readability and flat structure (`cyclomatic <= 10`, `cognitive <= 15`, `call depth <= 3`) > raw line count. Never pack multiple parameters onto 150-char lines or strip non-obvious domain comments just to shave lines.
- Flat code wins. Use guard clauses and early returns instead of nested if-else; handle errors before the happy path. A new branch becomes a new function. A branch that only selects a value stays in place.
- Do not overload an empty string (`key == ""`) as a mode sentinel or pass a boolean mode flag that branches repeatedly inside one helper; split into two small functions or use a small unexported scope struct instead.

```go
// Problem: a 5-argument validator threads shared read-only state through duplicated checks.
// Tempting trap: merging paths with a sentinel string (targetKey == "") and a 3-branch bool flag.
func validateEndpoint(ep Endpoint, targetKey string, isFallback bool, limits Limits, strict bool) error {
	if targetKey == "" {
		// primary-endpoint branch...
	}
	if isFallback {
		// skips schema validation and changes error message...
	}
	// secondary-endpoint branch...
}

// Clean: an unexported scope struct owns the shared read-only inputs; each check is a flat 0-1 arg method.
// Why: eliminates 5-arg signature clutter, sentinel strings, and mode flags without adding an exported abstraction.
type routingCheck struct {
	plan     RoutingPlan
	catalog  map[string]TargetMeta
	limits   Limits
	strict   bool
}

func (c routingCheck) validatePrimary() error { ... }
func (c routingCheck) validateSecondaries() error { ... }
func (c routingCheck) validatePrimaryHeaders(raw json.RawMessage, meta TargetMeta) error { ... }
func (c routingCheck) validateFallbackHeaders(raw json.RawMessage) error { ... }
```

- Separate branching logic from assignments and transforms so the logic stands out.
- Reuse before creating. Check for an existing struct, helper, or utility first, and start a design from a working precedent.
- Separate stateful and stateless functions. Use methods only on a struct that holds meaningful state or dependencies.
- Keep identity-carrying strings lowercase at rest. Display casing happens at the boundary.
- Give a constrained string field a typed constant, and define the type above the struct it constrains.
- Two enums that differ only by case are one vocabulary written twice. Collapse them. No mapping layer between identical concepts.
- Name functions instead of carrying anonymous functions around. Do not carry an anonymous struct across a boundary, and do not pass a closure that another function unpacks.
- A generic component depends only on its functional inputs. It returns errors and state; it does not carry a logging hook, severity policy, or other external dependency from the layer it replaced.

```go
// Breaks: the generic component logs.
func (p *Pool) Run(ctx context.Context) error {
	for _, task := range p.tasks {
		if err := task.Do(ctx); err != nil {
			p.log.Error("task failed", "err", err)
		}
	}
	return nil
}

// Fixed: the component returns; the caller logs.
func (p *Pool) Run(ctx context.Context) error {
	return errors.Join(p.runAll(ctx)...)
}
```

- Add a dependency, policy hook, or constructor argument only when the requirement names it. An argument that can be nil is not required.

```go
// Breaks: a nil fallback proves the argument is optional.
func NewPool(tasks []Task, onError func(error)) *Pool {
	if onError == nil {
		onError = func(error) {}
	}
	return &Pool{tasks: tasks, onError: onError}
}

// Fixed: the constructor states the real dependencies.
func NewPool(tasks []Task) *Pool {
	return &Pool{tasks: tasks}
}
```

- Prefer a direct call over a wrapper around a wrapper. Do not add a wrapper, higher-order function, or one-line helper to move a branch one level down. The branch still counts. Higher order methods are cognitively complex and difficult to follow, avoid them. An interface, or generics are a better approach.
- Measure touched files with `astcheck` or `gocyclo`. New code stays at or below the complexity it replaces. Count branches along the call chain, not only inside the entry function.
- Report file duplication as a finding, at the top of the report.

## Design

- Design for what the caller sees, not for what the duplicates share. Assign each concern to one layer, and test the boundary by removing it.
- Test a design against a realistic next case before accepting it. The current diff is the weakest evidence.
- Before modularizing duplicated call sites, read the `design-by-subtraction` skill.
- Define a shared interface in its own package, and import it from every consumer.
- Optimize for the reader who maintains the code, not the author.
- Fix the underlying pattern, not only the symptom.
- An architectural choice is a negotiation that ends only with the user's decision. State the decision in one sentence before writing code.
- Present at least two real alternatives, the principle each implies, and the consequences for storage growth, failure behavior, scaling, contract stability, and maintenance.
- Ground the consequences in evidence: what is persisted, which callers exist, what already grows, what is bounded. Once chosen, name the accepted cost explicitly.
- Remove the code a decision makes unnecessary. Relocating complexity is not resolving it.
- Delete unused machinery. Do not preserve it for a hypothetical future feature.
- A stage is deterministic: it branches on its input, never on job type, caller origin, or a stage list passed alongside the work.

## State assertions

- When a path requires a particular state, assert it at the boundary that requires it and fail hard.
- Do not substitute a weaker value for the required one. A display name or a provider ref is not an internal identity.
- A fallback hides the emitter's bug. An error exposes it, so the emitter can be fixed.
- Validate only at the boundary that needs the state. A dispatcher dispatches; it does not inspect or validate its payload.

```go
// Problem: silently ignores a runtime override when the strategy type does not support it.
if len(p.priorityOrder) > 0 {
	if batch, ok := p.strategy.(*BatchStrategy); ok {
		batch.PriorityOrder = p.priorityOrder
	}
}

// Clean: assert the required type at the boundary and fail hard with a typed error.
// Why: silent no-ops mask invalid client requests and make regressions invisible in production.
if len(p.priorityOrder) > 0 {
	batch, ok := p.strategy.(*BatchStrategy)
	if !ok {
		return &InvalidRequestError{Msg: `invalid option "priorityOrder": only supported for batch strategies`}
	}
	if err := validatePriorityOrder(p.priorityOrder, batch.Tiers); err != nil {
		return &InvalidRequestError{Msg: fmt.Sprintf(`invalid option "priorityOrder": %v`, err)}
	}
	batch.PriorityOrder = p.priorityOrder
}
```

## Comments

- One sentence, no manual wrapping.
- A doc comment starts with the name and states what the function returns or does.
- A comment states what the code owns or the consequence it causes. Do not document an absent dependency or a caller's composition.

```go
// Breaks: describes an absent dependency.
// Pool owns no database; the caller opens one.
// Fixed: states what the code owns.
// Pool runs every task and returns the failures.
```

- Restating the code is not a comment.
- Tag a comment only when the fact is non-obvious and a reader would misread the code.
- `NOTE:` something the reader should know.
- `INFO:` highlight something important.
- `TODO:` deferred work.
- `WARN:` critical code or encroaching complexity.
- `BUG:` or `FIX:` a defect that needs fixing.
- Carry an existing comment through a refactor when it still applies.

## Naming

- Function names start with a verb: `LoadAll`, `NormalizeKey`.
- Short scope takes a short name: `i`, `key`, `r`. Long scope takes a descriptive name.
- Do not encode the type in the name: `key`, not `keyString`.
- Do not use `data`, `info`, `tmp`, `res`, `manager`, `helper`, or `util`.
- Bool names read as assertions: `ok`, `found`, `valid`.
- Sentinel errors use `Err`. Initialisms keep case: `ID`, `URL`, `HTTP`.
- A package name is not repeated in its contents.
- A one-method interface uses the method plus `-er`.

| Weak | Strong |
|---|---|
| `func handleData(raw []byte) (User, error)` | `func DecodeUser(raw []byte) (User, error)` |
| `keyString` | `key` |
| `// This function loads the record.` | `// Load returns the record for key.` |
| `// Increment the counter.` | delete |

## Permission safeguards

- Permissions in `opencode.json` block `.env`, SSH keys, `credentials`, `secrets.*`, `env`, `printenv`, `sudo`, inline scripts, `git commit --no-verify`, and the `question` tool.
- `rm -f`, `rm -rf`, and `rm -fr` require approval.
- Report a blocked action and its reason. Do not bypass restrictions through another tool, command spelling, or script file.
