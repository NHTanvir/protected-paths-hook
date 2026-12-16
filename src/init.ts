import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Agent } from "./input.ts";

type Json = Record<string, unknown>;
type Group = { matcher?: string; hooks?: { command?: string }[] };

export const settingsFile = (a: Agent): string =>
  a === "claude" ? ".claude/settings.json" : a === "gemini" ? ".gemini/settings.json" : ".codex/hooks.json";

const MATCHER: Record<Agent, string> = {
  claude: "Read|Write|Edit|MultiEdit|NotebookEdit|Grep|Glob|Bash",
  codex: "*",
  gemini:
    "read_file|read_many_files|write_file|replace|run_shell_command|glob|search_file_content|list_directory",
};

/** Merge the hook entry. Codex gets onFailure "block" so a missing or crashing hook fails closed. */
export function merge(existing: string | null, agent: Agent, command: string): string {
  let data: Json = {};
  if (existing?.trim()) {
    try {
      data = JSON.parse(existing) as Json;
    } catch (error) {
      throw new Error(`settings file is not plain JSON (${(error as Error).message}); add the hook by hand`);
    }
  }
  const hooks = (
    typeof data.hooks === "object" && data.hooks !== null && !Array.isArray(data.hooks) ? data.hooks : {}
  ) as Record<string, Group[]>;
  const event = agent === "gemini" ? "BeforeTool" : "PreToolUse";
  const handler: Json = {
    type: "command",
    command: `${command} hook --agent ${agent}`,
    ...(agent === "gemini" ? { name: "protected-paths", timeout: 5000 } : { timeout: 10 }),
    ...(agent === "codex" ? { onFailure: "block" } : {}),
  };
  hooks[event] = [
    ...(hooks[event] ?? []).filter(
      (g) =>
        !(g.hooks ?? []).some((h) =>
          /hook\.mjs hook --agent|protected-paths-hook hook --agent/.test(h.command ?? ""),
        ),
    ),
    { matcher: MATCHER[agent], hooks: [handler] },
  ];
  data.hooks = hooks;
  return `${JSON.stringify(data, null, 2)}\n`;
}

export function plan(
  root: string,
  agent: Agent,
  command: string,
): { file: string; before: string | null; after: string } {
  const file = join(root, settingsFile(agent));
  const before = existsSync(file) ? readFileSync(file, "utf8") : null;
  return { file, before, after: merge(before, agent, command) };
}

export function apply(
  root: string,
  p: { file: string; before: string | null; after: string },
  defaults: string,
): string[] {
  const done: string[] = [];
  mkdirSync(dirname(p.file), { recursive: true });
  if (p.before !== null) {
    copyFileSync(p.file, `${p.file}.bak`);
    done.push(`backup ${p.file}.bak`);
  }
  writeFileSync(p.file, p.after);
  done.push(`wrote ${p.file}`);
  const policy = join(root, ".protected-paths");
  if (!existsSync(policy)) {
    writeFileSync(policy, defaults);
    done.push(`wrote ${policy}`);
  }
  return done;
}
