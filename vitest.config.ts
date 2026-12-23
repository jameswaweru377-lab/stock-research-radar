import {fileURLToPath} from "node:url";
import {configDefaults,defineConfig} from "vitest/config";

export default defineConfig({
 resolve:{alias:{"@":fileURLToPath(new URL("./src",import.meta.url))}},
 // The Android app has its own packages and test run.
 test:{exclude:[...configDefaults.exclude,"mobile/**"]},
});
