import { defineConfig, devices } from "@playwright/test";
import { randomUUID } from "node:crypto";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://xfounder:xfounder@127.0.0.1:55432/xfounder";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(testDatabaseUrl).hostname)) throw Error("E2E database must be local");
const e2eSchema = `xfounder_e2e_${randomUUID().replaceAll("-", "")}`;
process.env.XFOUNDER_E2E_SCHEMA = e2eSchema;
const database = new URL(testDatabaseUrl);
database.searchParams.set("options", `-c search_path=${e2eSchema},public`);

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:4175",
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: "npm run build && npm run start -- --hostname 127.0.0.1 --port 4175",
    url: "http://127.0.0.1:4175/privacy",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: database.toString(),
      XFOUNDER_E2E_SCHEMA: e2eSchema,
      ADMIN_PASSWORD: "e2e-only-admin-password",
      AUTH_SECRET: "e2e-only-auth-secret-00000000000000000000000000000000",
      AUTH_GITHUB_ID: "e2e-fixture-client",
      AUTH_GITHUB_SECRET: "e2e-fixture-secret",
      AUTH_TRUST_HOST: "true",
      SITE_URL: "http://127.0.0.1:4175",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      ERROR_MONITORING_ENABLED: "true",
      NEXT_PUBLIC_ERROR_MONITORING: "true",
      NEXT_PUBLIC_APP_VERSION: "e2e-build",
    },
  },
});
