/** Codex apply_patch: every file named in the *** headers, including moves. */
export function patchFiles(patch: string): string[] {
  const files: string[] = [];
  for (const line of patch.split("\n")) {
    const m = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+?)\s*$/.exec(line);
    if (m) files.push(m[1] as string);
  }
  return files;
}
