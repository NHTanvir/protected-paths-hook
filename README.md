# protected-paths-hook: protect .env, keys and lockfiles from AI coding agents

```
protected-paths-hook init --agent claude     # hook + .protected-paths (diff first, --yes to write)
protected-paths-hook explain .env --op read  # DENY read .env (rule [read] .env*, ...)
protected-paths-hook explain --cmd "sed -i s/a/b/ package-lock.json"
```

One `.protected-paths` file drives Claude Code (`PreToolUse`), Codex CLI (`hooks.json` `PreToolUse`, including `apply_patch` headers) and Gemini CLI (`BeforeTool`).

```
[read]    # denied for Read, Grep and shell commands, and for writes: secrets never enter the context
.env*
**/*.pem
**/id_rsa*
[write]   # denied for writes only
package-lock.json
*.lock
.github/workflows/**
[allow]   # wins
.env.example
```

- **It really blocks.** Claude and Codex: deny JSON plus the reason on stderr and exit 2. Gemini: `{"decision":"deny","reason":...}` with exit 0. Malformed input, a policy error or a crash also exits 2, so failure blocks. The Codex entry sets `onFailure: "block"`.
- **Covers shell commands.** A small tokenizer finds write targets (`>`, `>>`, `tee`, `sed -i`, `rm`, `mv`, `cp` destination, `truncate`, `git checkout --`, `git restore`) and read targets (`cat`, `grep`, `head`, ...). Any word in a command that names a `[read]` path is denied, which also catches `bash -c` and `python -c "open('.env')"`.
- **Path tricks.** `..` and symlinks are resolved, `\` is handled, case is folded on Windows and macOS, and paths are anchored to the project root.
- **Self-protecting.** The policy file and the agent hook configs are write-protected by default. A user-global `~/.config/protected-paths` can add rules; a repo file can never remove a global `[read]` rule.

## Limits (it is a guard against accidents, not a sandbox)

- The shell parsing is a heuristic. Obfuscated commands (`$(printf ...)`, building a path from pieces, a script that reads the file) can get past it.
- `Grep` or `Glob` with no path searches the whole project and is not stopped; only requests that name a protected path are.
- Path rules only; file contents are not scanned. Windows and macOS paths were not tested here.

MIT licensed.
