import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "formsight-ai",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-22",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "formsight-ai", id: "bc816390-6632-43be-a4cf-7f629b01e371" }),
      COOKIE_SECURE: bindings.text("true"),
      ADMIN_PASSWORD: bindings.secret(),
      GEMINI_API_KEY: bindings.secret(),
      GEMINI_MODEL: bindings.text("gemini-3.1-flash-lite"),
    },
  }),
});
