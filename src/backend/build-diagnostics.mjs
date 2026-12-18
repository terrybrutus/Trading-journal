// Caffeine displays only the final error line on a failed draft import.
import { spawnSync } from "node:child_process";
const task = process.argv[2];
if (!["build", "check"].includes(task)) throw Error("Unknown build task");
const result = spawnSync("mops", [task], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
process.stdout.write(result.stdout || "");
process.stderr.write(result.stderr || "");
if (result.error) throw result.error;
if (result.status !== 0) {
  const lines = [result.stdout, result.stderr].join("\n").split("\n");
  const issues = lines.filter(line => /\[ERROR\]|error \[M|\.mo:|×/.test(line) && !/warning/i.test(line));
  console.error(`Journal ${task} failed — ${issues.slice(0, 6).join(" ").slice(0, 600)}`);
  process.exitCode = result.status ?? 1;
}
