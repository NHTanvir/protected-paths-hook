import type { Decision } from "./decide.ts";
import type { Agent } from "./input.ts";

export const reasonOf = (d: Decision): string =>
  `Blocked by protected-paths: ${d.op} of ${d.path} is not allowed${d.rule ? ` (rule [${d.rule.section}] ${d.rule.pattern}, ${d.rule.source}:${d.rule.line})` : ""}. Ask the user if this is intended.`;

export interface Out {
  stdout: string;
  stderr: string;
  code: number;
}

/** Claude and Codex: deny JSON on stdout plus the reason on stderr and exit 2, which blocks either way. Gemini: JSON and exit 0. */
export function deny(agent: Agent, reason: string): Out {
  if (agent === "gemini")
    return { stdout: JSON.stringify({ decision: "deny", reason }), stderr: "", code: 0 };
  return {
    stdout: JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    }),
    stderr: reason,
    code: 2,
  };
}

export const allow = (): Out => ({ stdout: "", stderr: "", code: 0 });
