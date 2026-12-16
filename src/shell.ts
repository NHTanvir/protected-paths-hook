/** A small tokenizer and command table, documented as heuristic: not a shell parser. */

export interface Access {
  op: "read" | "write";
  path: string;
}

const WRITERS = new Set([
  "rm",
  "rmdir",
  "truncate",
  "touch",
  "mkdir",
  "chmod",
  "chown",
  "shred",
  "unlink",
  "ln",
]);
const READERS = new Set([
  "cat",
  "less",
  "more",
  "head",
  "tail",
  "grep",
  "rg",
  "egrep",
  "fgrep",
  "awk",
  "sort",
  "uniq",
  "wc",
  "cut",
  "tr",
  "nl",
  "bat",
  "xxd",
  "od",
  "strings",
  "diff",
  "cmp",
  "base64",
  "file",
  "stat",
  "open",
  "source",
  ".",
]);

export function segments(command: string): string[] {
  const parts: string[] = [];
  let cur = "";
  let quote = "";
  for (let i = 0; i < command.length; i++) {
    const c = command.charAt(i);
    if (quote) {
      cur += c;
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") {
      quote = c;
      cur += c;
    } else if ((c === "&" || c === "|") && command.charAt(i + 1) === c) {
      parts.push(cur);
      cur = "";
      i++;
    } else if (c === ";" || c === "|" || c === "\n" || c === "&") {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

export function words(segment: string): string[] {
  return (segment.match(/"(?:[^"\\]|\\.)*"|'[^']*'|[^\s"']+/g) ?? []).map((w) =>
    w.replace(/^["']|["']$/g, ""),
  );
}

/** Files a command writes (redirections, tee, sed -i, cp/mv destination, rm, git checkout --, git restore) or reads (cat and friends). */
export function accesses(command: string): Access[] {
  const out: Access[] = [];
  for (const seg of segments(command)) {
    for (const m of seg.matchAll(/(?:^|[^<>&0-9])\d?>{1,2}\|?\s*([^\s;&|<>()]+)/g))
      if (!/^&?\d$|^\/dev\/(?:null|stderr|stdout)$/.test(m[1] as string))
        out.push({ op: "write", path: (m[1] as string).replace(/^["']|["']$/g, "") });
    for (const m of seg.matchAll(/<\s*([^\s;&|<>()]+)/g))
      out.push({ op: "read", path: (m[1] as string).replace(/^["']|["']$/g, "") });
    const w = words(seg).filter((x) => !/^\w+=/.test(x));
    const tool = (w[0] ?? "").split(/[\\/]/).pop() ?? "";
    const args = w.slice(1).filter((a) => !a.startsWith("-"));
    if (tool === "tee") for (const a of args) out.push({ op: "write", path: a });
    else if (tool === "sed") {
      const inPlace = w.some((a) => /^-[a-zA-Z]*i/.test(a) || a === "--in-place");
      const files = args.slice(1);
      for (const a of files) out.push({ op: inPlace ? "write" : "read", path: a });
    } else if (tool === "cp" || tool === "mv" || tool === "install") {
      if (args.length >= 2) {
        out.push({ op: "write", path: args[args.length - 1] as string });
        for (const a of args.slice(0, -1)) out.push({ op: tool === "mv" ? "write" : "read", path: a });
      }
    } else if (tool === "dd") {
      for (const a of w) if (a.startsWith("of=")) out.push({ op: "write", path: a.slice(3) });
    } else if (tool === "git" && (w[1] === "checkout" || w[1] === "restore")) {
      for (const a of args.slice(1)) out.push({ op: "write", path: a });
    } else if (WRITERS.has(tool)) {
      for (const a of args) out.push({ op: "write", path: a });
    } else if (READERS.has(tool)) {
      for (const a of args) out.push({ op: "read", path: a });
    }
  }
  return out;
}

/** Every word in the command that could be a path, including text inside quotes, for the read-protected catch-all. */
export function literals(command: string): string[] {
  return [
    ...new Set(
      command.match(/[A-Za-z0-9_.~/\\*@+-]*[./\\][A-Za-z0-9_.~/\\*@+-]*|[A-Za-z0-9_-]+\.[A-Za-z0-9_.-]+/g) ??
        [],
    ),
  ];
}
