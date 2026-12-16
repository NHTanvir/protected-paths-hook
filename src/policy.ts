import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { globToRegExp } from "./glob.ts";
import { foldCase } from "./paths.ts";

export type Section = "read" | "write" | "allow";

export interface Rule {
  section: Section;
  pattern: string;
  re: RegExp;
  source: string;
  line: number;
  global: boolean;
}

export class PolicyError extends Error {}

export function parse(text: string, source: string, global: boolean): Rule[] {
  const rules: Rule[] = [];
  let section: Section | null = null;
  text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .forEach((raw, i) => {
      const line = raw.trim();
      if (!line || line.startsWith("#")) return;
      const head = /^\[(read|write|allow)\]$/.exec(line);
      if (head) {
        section = head[1] as Section;
        return;
      }
      if (line.startsWith("["))
        throw new PolicyError(`${source}:${i + 1}: unknown section ${line} (use [read], [write] or [allow])`);
      if (!section)
        throw new PolicyError(`${source}:${i + 1}: rule before any [read], [write] or [allow] section`);
      rules.push({
        section,
        pattern: line,
        re: new RegExp(globToRegExp(foldCase(line)).source),
        source,
        line: i + 1,
        global,
      });
    });
  return rules;
}

export const globalFile = (): string =>
  process.env.PROTECTED_PATHS_GLOBAL ??
  join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "protected-paths");

/** The repo policy plus the user-global one. No repo file at all means the built-in defaults are used. */
export function load(root: string, defaults: string): Rule[] {
  const repo = join(root, ".protected-paths");
  const rules: Rule[] = [];
  const g = globalFile();
  if (existsSync(g)) rules.push(...parse(readFileSync(g, "utf8"), g, true));
  rules.push(
    ...(existsSync(repo)
      ? parse(readFileSync(repo, "utf8"), ".protected-paths", false)
      : parse(defaults, "(built-in defaults)", false)),
  );
  return rules;
}
