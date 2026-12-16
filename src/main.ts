import { readFileSync } from "node:fs";
import { main } from "./cli.ts";

try {
  process.exitCode = await main(process.argv.slice(2), {
    out: (text) => process.stdout.write(`${text}\n`),
    err: (text) => process.stderr.write(`${text}\n`),
    cwd: process.cwd(),
    readStdin: () => {
      try {
        return readFileSync(0, "utf8");
      } catch {
        return "";
      }
    },
  });
} catch (error) {
  // A crash must block, never allow: exit 2 is the blocking code.
  process.stderr.write(`protected-paths: ${(error as Error).message}; blocking to be safe\n`);
  process.exitCode = 2;
}
