/** gitignore-style glob to RegExp over root-relative POSIX paths: `**`, `*`, `?`, `[..]`, leading `/` anchors, trailing `/` is a folder. */
export function globToRegExp(pattern: string): RegExp {
  let p = pattern.trim();
  const dirOnly = p.endsWith("/");
  if (dirOnly) p = p.slice(0, -1);
  const anchored = p.startsWith("/") || p.slice(0, -1).includes("/");
  p = p.replace(/^\//, "");
  let src = "";
  for (let i = 0; i < p.length; i++) {
    const c = p.charAt(i);
    if (c === "*") {
      if (p.charAt(i + 1) === "*") {
        const slash = p.charAt(i + 2) === "/";
        src += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else src += "[^/]*";
    } else if (c === "?") src += "[^/]";
    else if (c === "[") {
      const end = p.indexOf("]", i + 1);
      if (end === -1) src += "\\[";
      else {
        src += `[${p
          .slice(i + 1, end)
          .replace(/^!/, "^")
          .replace(/\\/g, "\\\\")}]`;
        i = end;
      }
    } else src += c.replace(/[.+^${}()|\]\\]/g, "\\$&");
  }
  const prefix = anchored ? "^" : "^(?:.*/)?";
  return new RegExp(`${prefix}${src}${dirOnly ? "/.*" : "(?:/.*)?"}$`);
}
