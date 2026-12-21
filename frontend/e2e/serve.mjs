import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const env = { ...process.env, NEXT_PUBLIC_API_URL: "http://localhost:8013" };
let child;
function run(args) {
  return new Promise((resolve, reject) => {
    child = spawn(process.execPath, [next, ...args], { stdio: "inherit", env });
    child.on("error", reject);
    child.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`Next.js exited with ${code}`)));
  });
}
process.on("SIGTERM", () => child?.kill());
process.on("SIGINT", () => child?.kill());
await run(["build"]);
await run(["start", "--port", "3013"]);
