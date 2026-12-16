import type { Rule } from "./policy.ts";

export type Op = "read" | "write";

export interface Decision {
  decision: "allow" | "deny";
  op: Op;
  path: string;
  rule?: Rule;
}

/** A global [read] rule can never be overridden by a repo [allow]; otherwise allow beats read beats write. */
export function decide(rules: Rule[], op: Op, path: string): Decision {
  const hit = (section: Rule["section"], onlyGlobal = false): Rule | undefined =>
    rules.find((r) => r.section === section && (!onlyGlobal || r.global) && r.re.test(path));
  const lockedRead = hit("read", true);
  if (lockedRead) return { decision: "deny", op, path, rule: lockedRead };
  const allowed = rules.find((r) => r.section === "allow" && r.re.test(path));
  if (allowed) return { decision: "allow", op, path, rule: allowed };
  const read = hit("read");
  if (read) return { decision: "deny", op, path, rule: read };
  if (op === "write") {
    const w = hit("write");
    if (w) return { decision: "deny", op, path, rule: w };
  }
  return { decision: "allow", op, path };
}
