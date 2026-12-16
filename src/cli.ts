import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { decide } from "./decide.ts";
import { DEFAULT_POLICY } from "./defaults.ts";
import { diff } from "./diff.ts";
import { evaluate, run } from "./engine.ts";
import { apply, plan } from "./init.ts";
import { type Agent, BadInput } from "./input.ts";
import { deny } from "./output.ts";
import { toRelative } from "./paths.ts";
import { load, PolicyError } from "./policy.ts";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  cwd: string;
  readStdin(): string;
}

export const COMMANDS: [string, string][] = [
  ["hook --agent <claude|codex|gemini>", "Hook entry point; reads JSON on stdin. Any error blocks."],
  ["init --agent <claude|codex|gemini> [--yes]", "Add the hook and a default .protected-paths (diff first)"],
  ["explain <path> [--op read|write]", "Why a path is allowed or denied, and by which rule"],
  ['explain --cmd "<shell command>"', "The same for a shell command"],
  ["check", "Lint the policy; warn about rules that match nothing"],
];

const OPTIONS = {
  agent: { type: "string" },
  op: { type: "string" },
  cmd: { type: "string" },
  json: { type: "boolean" },
  yes: { type: "boolean" },
  root: { type: "string" },
  help: { type: "boolean", short: "h" },
} as const;

export const help = (): string =>
  [
    "Usage: protected-paths-hook <command>",
    "",
    ...COMMANDS.map(([u, d]) => `  ${u.padEnd(46)} ${d}`),
    "",
    "Exit codes: 0 allow, 2 deny, 3 config error (a deny in hook mode).",
  ].join("\n");

export function findRoot(cwd: string): string {
  let dir = resolve(cwd);
  for (;;) {
    if (existsSync(join(dir, ".protected-paths")) || existsSync(join(dir, ".git"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return resolve(cwd);
    dir = parent;
  }
}

export async function main(argv: string[], io: Io): Promise<number> {
  let parsed: ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    io.err(`error: ${(error as Error).message}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    io.out(help());
    return command || values.help ? 0 : 2;
  }

  if (command === "hook") {
    const agent = values.agent as Agent;
    if (!["claude", "codex", "gemini"].includes(agent)) {
      io.err("usage: protected-paths-hook hook --agent <claude|codex|gemini>");
      return 2;
    }
    try {
      const raw = io.readStdin();
      let cwd = io.cwd;
      try {
        cwd = (JSON.parse(raw) as { cwd?: string }).cwd ?? io.cwd;
      } catch {
        // bad JSON is handled (and blocked) by the engine
      }
      const root = findRoot(cwd);
      const out = run(agent, raw, root, load(root, DEFAULT_POLICY));
      if (out.stdout) io.out(out.stdout);
      if (out.stderr) io.err(out.stderr);
      return out.code;
    } catch (error) {
      const out = deny(agent, `protected-paths: ${(error as Error).message}; blocking to be safe`);
      io.out(out.stdout);
      io.err(out.stderr || (error as Error).message);
      return 2;
    }
  }

  try {
    const root = values.root ? resolve(values.root) : findRoot(io.cwd);
    if (command === "init") {
      const agent = values.agent as Agent | undefined;
      if (!agent || !["claude", "codex", "gemini"].includes(agent)) {
        io.err("init needs --agent claude|codex|gemini");
        return 2;
      }
      const script = process.argv[1] ? resolve(process.argv[1]) : "protected-paths-hook";
      const p = plan(root, agent, `node ${JSON.stringify(script).slice(1, -1)}`);
      if (p.before === p.after) {
        io.out(`${p.file}: hook already installed`);
        return 0;
      }
      io.out(diff(p.before, p.after, p.file));
      if (!values.yes) {
        io.out("\nNothing written. Run again with --yes to apply (an existing file is backed up to .bak).");
        return 0;
      }
      for (const l of apply(root, p, DEFAULT_POLICY)) io.out(l);
      return 0;
    }
    const rules = load(root, DEFAULT_POLICY);
    if (command === "explain") {
      const results = values.cmd
        ? evaluate(rules, root, { cwd: io.cwd, tool: "Bash", reads: [], writes: [], command: values.cmd })
        : [
            decide(
              rules,
              (values.op ?? "write") as "read" | "write",
              toRelative(root, io.cwd, rest[0] ?? "") ?? "(outside the project)",
            ),
          ];
      if (values.cmd && results.length === 0)
        results.push({ decision: "allow", op: "write", path: "(no protected paths in this command)" });
      if (!values.cmd && !rest[0]) {
        io.err("usage: protected-paths-hook explain <path> [--op read|write]");
        return 2;
      }
      const denied = results.find((r) => r.decision === "deny");
      for (const r of results)
        io.out(
          values.json
            ? JSON.stringify({
                decision: r.decision,
                op: r.op,
                path: r.path,
                rule: r.rule?.pattern ?? null,
                source: r.rule ? `${r.rule.source}:${r.rule.line}` : null,
              })
            : `${r.decision.toUpperCase()} ${r.op} ${r.path}${r.rule ? ` (rule [${r.rule.section}] ${r.rule.pattern}, ${r.rule.source}:${r.rule.line})` : ""}`,
        );
      return denied ? 2 : 0;
    }
    if (command === "check") {
      const files = walk(root);
      let warnings = 0;
      for (const r of rules) {
        if (
          !files.some((f) => r.re.test(f.toLowerCase() === f ? f : f)) &&
          r.section !== "allow" &&
          !/[*?[]/.test(r.pattern) === false
        )
          continue;
        if (!files.some((f) => r.re.test(f))) {
          io.out(
            `${r.source}:${r.line} [${r.section}] ${r.pattern} matches no file in this project (fine for patterns that guard future files)`,
          );
          warnings += 1;
        }
      }
      io.out(`${rules.length} rule(s), ${warnings} that match nothing today`);
      return 0;
    }
    io.err(`unknown command "${command}". Run protected-paths-hook --help`);
    return 2;
  } catch (error) {
    io.err(`error: ${(error as Error).message}`);
    return error instanceof PolicyError || error instanceof BadInput ? 3 : 2;
  }
}

function walk(root: string, rel = "", depth = 0): string[] {
  if (depth > 6) return [];
  const out: string[] = [];
  for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(root, p, depth + 1));
    else out.push(p);
  }
  return out;
}
