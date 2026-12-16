import { patchFiles } from "./patch.ts";

export type Agent = "claude" | "codex" | "gemini";

export interface Request {
  cwd?: string;
  tool: string;
  reads: string[];
  writes: string[];
  command?: string;
}

const READ_TOOLS = new Set(["Read", "read_file", "Glob", "glob", "list_directory", "LS"]);
const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit", "write_file", "replace"]);
const SEARCH_TOOLS = new Set(["Grep", "grep_search", "search_file_content"]);

const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

export class BadInput extends Error {}

export function parseInput(agent: Agent, raw: string): Request {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new BadInput("the hook input is not valid JSON");
  }
  if (typeof data !== "object" || data === null || typeof data.tool_name !== "string")
    throw new BadInput("the hook input has no tool_name");
  const tool = data.tool_name;
  const input = (
    typeof data.tool_input === "object" && data.tool_input !== null ? data.tool_input : {}
  ) as Record<string, unknown>;
  const req: Request = {
    cwd: typeof data.cwd === "string" ? data.cwd : undefined,
    tool,
    reads: [],
    writes: [],
  };
  const paths = [
    input.file_path,
    input.notebook_path,
    input.path,
    input.absolute_path,
    input.dir_path,
    input.paths,
  ].flatMap(strings);
  if (WRITE_TOOLS.has(tool)) req.writes.push(...paths);
  else if (READ_TOOLS.has(tool) || SEARCH_TOOLS.has(tool) || tool === "read_many_files")
    req.reads.push(
      ...paths,
      ...strings(input.include),
      ...(READ_TOOLS.has(tool) ? strings(input.pattern) : []),
    );
  else if (tool === "apply_patch" || tool === "ApplyPatch")
    req.writes.push(...patchFiles(String(input.command ?? input.input ?? input.patch ?? "")));
  else if (
    typeof input.command === "string" &&
    (tool === "Bash" || tool === "run_shell_command" || /shell|exec|bash/i.test(tool))
  ) {
    req.command = input.command;
    if (/apply_patch/.test(input.command)) req.writes.push(...patchFiles(input.command));
  } else if (paths.length)
    (/read|get|view|search|find|list/i.test(tool) ? req.reads : req.writes).push(...paths);
  if (agent === "gemini" && tool === "read_many_files") req.reads.push(...strings(input.paths));
  return req;
}
