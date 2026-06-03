# Writing Style
When generating documents, comments, or any prose output, follow these rules.
When writing markdown, do not automatically split paragraphs to wrap lines, just write them naturally until next sentence or new paragraph begins.
## Language
- Use simple, direct language. Prefer short sentences over long compound ones.
- Write in plain English. Avoid jargon unless it is the established term for something.
## Punctuation
- **No em dashes (—).** If an em dash would separate a clause, start a new sentence instead, or use parentheses for a brief aside.
- **Limit semicolons.** If a semicolon connects two independent clauses, start a new sentence. Use parentheses for supplementary information that does not warrant its own sentence.
- **Prefer periods.** When in doubt, end the sentence and start a new one.
- Avoid manually adding linebreaks, especially when writing markdown, code comments, to separate a sentence and forcing width. Line breaks may be permitted after full stop.
## Examples
| Avoid | Prefer |
|---|---|
| The service is fast — it uses a cache. | The service is fast. It uses a cache. |
| The flag is off; opt in per app. | The flag is off by default (opt in per app). |
| It calls the API — which is internal — and returns the result. | It calls the internal API and returns the result. |
## Github source code link 
When generating documents, always link to source code using github.com pattern:  
[example](https://github.com/algolia/<repo>/blob/<base-branch>/<path>#<line-range>)
For example:
Metis base branch is main
Go mono repo base branch is master.
Do not use `` or quotes within [] when creating a source code link.
[example](https://github.com/algolia/metis/blob/main/modules/services/api/internal/compositions/schema/query_parameters.go#L96)
# Coding Style
Never commit your own changes unless directly asked to by the user.
Never stage your changes unless directly asked to by the user.
Never push or pull, resolve conflicts or rebase/merge UNLESS asked to by user.
