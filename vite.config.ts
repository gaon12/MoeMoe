import { execFileSync } from "node:child_process";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import packageJson from "./package.json" with { type: "json" };
import deploymentEnvironment from "./config/deployment-env.json" with {
  type: "json",
};

const appVersion = packageJson.version ?? "0.0.0";

/**
 * The commit this bundle was built from, used at runtime to tell whether the
 * deployed build is behind the repository.
 *
 * An explicit `VITE_APP_COMMIT` wins so a CI build can supply the SHA it
 * checked out. Otherwise it is read from git, and an empty string is a valid
 * answer -- a build from a source tarball has no commit, and the update check
 * stays switched off rather than comparing against a made-up value.
 */
function resolveCommitSha(
  // Typed with `undefined` because an absent key really is absent, which is
  // what makes the optional chain below meaningful rather than defensive.
  environment: Record<string, string | undefined>,
): string {
  const configured = environment.VITE_APP_COMMIT?.trim();
  if (configured) {
    return configured;
  }
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

/**
 * Content Security Policy for the built page.
 *
 * Only applied to `vite build`: the dev server injects inline scripts for hot
 * reloading that a strict `script-src` would block. Wallpapers, weather, quote
 * and geolocation endpoints are user-configurable or rotate between many
 * providers, so remote images and fetches are limited to HTTPS rather than to
 * a host list that would go stale. Scripts, however, may only come from this
 * origin, which is what actually stops injected markup from running code.
 *
 * `frame-ancestors` cannot be set from a meta tag; the server should send it
 * as a header (see the deployment section of the README).
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "media-src 'self' https: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https: blob: data:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

function productionHardening(commit: string): Plugin {
  return {
    name: "moemoe-production-hardening",
    apply: "build",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: {
            "http-equiv": "Content-Security-Policy",
            content: CONTENT_SECURITY_POLICY,
          },
          injectTo: "head",
        },
      ];
    },
    generateBundle() {
      // Read by the running app to tell whether the server now serves a
      // different build. Written only when the commit is known, so a build
      // without one simply never announces an update.
      if (!commit) {
        return;
      }
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: `${JSON.stringify({ commit, version: appVersion })}
`,
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const localEnvironment = loadEnv(mode, process.cwd(), "VITE_");
  const effectiveDeploymentEnvironment = Object.fromEntries(
    Object.entries(deploymentEnvironment).map(([key, fallback]) => [
      key,
      localEnvironment[key]?.trim() || fallback,
    ]),
  );

  const commit = resolveCommitSha(localEnvironment);

  return {
    plugins: [react(), productionHardening(commit)],
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_COMMIT__: JSON.stringify(commit),
      ...Object.fromEntries(
        Object.entries(effectiveDeploymentEnvironment).map(([key, value]) => [
          `import.meta.env.${key}`,
          JSON.stringify(value),
        ]),
      ),
    },
  };
});
