import { type Decision, decide } from "./decide.ts";
import { type Agent, type BadInput, parseInput, type Request } from "./input.ts";
import { allow, deny, type Out, reasonOf } from "./output.ts";
import { toRelative } from "./paths.ts";
import type { Rule } from "./policy.ts";
import { accesses, literals } from "./shell.ts";

/** Every decision a request needs: each path it reads or writes, shell write targets, and the read-protected literal catch-all. */
export function evaluate(rules: Rule[], root: string, req: Request): Decision[] {
  const cwd = req.cwd ?? root;
  const out: Decision[] = [];
  const check = (op: "read" | "write", raw: string): void => {
    const rel = toRelative(root, cwd, raw);
    if (rel === null) return;
    out.push(decide(rules, op, rel));
  };
  for (const p of req.writes) check("write", p);
  for (const p of req.reads) check("read", p);
  if (req.command) {
    for (const a of accesses(req.command)) check(a.op, a.path);
    // Any word that names a read-protected path is denied, which also catches bash -c and python -c.
    for (const lit of literals(req.command)) {
      const rel = toRelative(root, cwd, lit);
      if (rel === null) continue;
      const d = decide(rules, "read", rel);
      if (d.decision === "deny" && d.rule?.section === "read") out.push(d);
    }
  }
  return out;
}

export function run(agent: Agent, raw: string, root: string, rules: Rule[]): Out {
  let req: Request;
  try {
    req = parseInput(agent, raw);
  } catch (error) {
    return deny(
      agent === "gemini" ? "claude" : agent,
      `protected-paths: ${(error as BadInput).message}; blocking to be safe`,
    );
  }
  const bad = evaluate(rules, root, req).find((d) => d.decision === "deny");
  return bad ? deny(agent, reasonOf(bad)) : allow();
}
