import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize, relative, resolve } from "node:path";

const fold = (s: string): string =>
  process.platform === "win32" || process.platform === "darwin" ? s.toLowerCase() : s;

/** realpath of the longest existing prefix, with the rest appended: works for files that do not exist yet. */
function real(p: string): string {
  const parts: string[] = [];
  let cur = p;
  while (!existsSync(cur) && dirname(cur) !== cur) {
    parts.unshift(basename(cur));
    cur = dirname(cur);
  }
  try {
    return join(realpathSync.native(cur), ...parts);
  } catch {
    return p;
  }
}

/** A path as the policy sees it: root-relative, forward slashes, `..` and symlinks resolved, case-folded where the OS is. Null when outside the root. */
export function toRelative(root: string, cwd: string, raw: string): string | null {
  const cleaned = raw.replace(/^~(?=\/|\\|$)/, process.env.HOME ?? "~").replace(/\\/g, "/");
  const abs = normalize(isAbsolute(cleaned) || /^[a-z]:\//i.test(cleaned) ? cleaned : resolve(cwd, cleaned));
  const rel = relative(real(root), real(abs)).replace(/\\/g, "/");
  if (rel === "") return ".";
  if (rel.startsWith("../") || rel === ".." || isAbsolute(rel) || /^[a-z]:/i.test(rel)) return null;
  return fold(rel);
}

export const foldCase = fold;
