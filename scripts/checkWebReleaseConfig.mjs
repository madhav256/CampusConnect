import { loadEnv } from "vite";
import { resolveFirebaseClientConfig } from "../src/firebase/clientConfig.js";

// Read the same production-mode public variables as Vite's build. Never print
// values, contact Firebase, build, deploy, or run any administrative actions.
const env = loadEnv("production", process.cwd(), "VITE_");
const result = resolveFirebaseClientConfig(env);
if (result.isEmulator) {
  console.error("Release configuration invalid: emulator mode cannot be used for a cloud build.");
  process.exitCode = 1;
} else if (!result.isConfigured) {
  console.error(`Release configuration invalid: missing or placeholder Firebase fields: ${result.missing.join(", ")}.`);
  process.exitCode = 1;
} else {
  console.log("Cloud web configuration is present. This check does not confirm Firebase connectivity or authorize deployment.");
}
