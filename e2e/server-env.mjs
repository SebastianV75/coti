// Environment of the app under test: the E2E suite (playwright.config.ts) and scripts/verify.sh start it with this.
// Whatever could reach a real service is set to empty: what is defined here wins over the .env file.
import webpush from "web-push";

/** @param {{ port: number; smtpPort: number; databaseUrl: string }} options */
export function serverEnv({ port, smtpPort, databaseUrl }) {
  // Throwaway notification keys: nothing is sent (no test leaves a device subscribed when accepting).
  const vapid = webpush.generateVAPIDKeys();
  return {
    DATABASE_URL: databaseUrl,
    BETTER_AUTH_SECRET: "only-for-the-e2e-tests-0123456789",
    COTI_URL_PUBLICA: `http://localhost:${port}`,
    SMTP_URL: `smtp://127.0.0.1:${smtpPort}`,
    // With a key in .env, Resend would win over the local mail server and send real emails.
    RESEND_API_KEY: "",
    COTI_CORREO_DE: "Coti <coti@ejemplo.mx>",
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: "mailto:coti@ejemplo.mx",
    // No key and in demo mode: the app reads the note with simple rules (lib/demo.ts), with no external network.
    ANTHROPIC_API_KEY: "",
    GROQ_API_KEY: "",
    COTI_MODO_DEMO: "true",
    NEXT_TELEMETRY_DISABLED: "1",
    // Tests do not send analytics, even if there is a key in .env.
    NEXT_PUBLIC_POSTHOG_KEY: "",
    PORT: String(port),
    // The suite makes many POST/PATCH requests in a row from localhost: the
    // lib/security limits are raised only here. The production defaults do not change.
    COTI_TRUST_PROXY: "false",
    COTI_RATE_CREATE: "1000/60",
    COTI_RATE_WRITE: "1000/60",
    COTI_RATE_READ: "10000/60",
    COTI_RATE_PAGE: "10000/60",
    COTI_RATE_ACCESS: "1000/60",
    COTI_MAX_AGENT_RUNS_PER_BUSINESS_DAY: "10000",
    COTI_MAX_AGENT_RUNS_PER_HOUR: "10000",
    COTI_MAX_AGENT_RUNS_PER_DAY: "10000",
    COTI_MAX_AGENT_RUNS_PER_BUSINESS_HOUR: "10000",
    COTI_MAX_AGENT_RUNS_PER_NEW_BUSINESS_DAY: "10000",
    COTI_AGENT_NEW_BUSINESS_PCT: "100",
    COTI_AGENT_PER_BUSINESS: "50",
    COTI_AGENT_QUEUE: "50",
  };
}
