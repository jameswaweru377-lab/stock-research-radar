// Keep local/Next builds unchanged; Workers Builds compiles via OpenNext.
// The adapter invokes npm run build internally, with the guard set.
import {execFileSync} from "node:child_process";
if (process.env.WORKERS_CI === "1" && process.env.RADAR_OPENNEXT_BUILD !== "1") {
  execFileSync("npx", ["--no-install","opennextjs-cloudflare","build"], {
    stdio: "inherit", env: {...process.env, RADAR_OPENNEXT_BUILD:"1"},
  });
} else {
  execFileSync("npx", ["--no-install","next","build"], {stdio:"inherit"});
}
