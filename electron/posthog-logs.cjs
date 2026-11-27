const { OTLPLogExporter } = require("@opentelemetry/exporter-logs-otlp-http");
const { resourceFromAttributes } = require("@opentelemetry/resources");
const {
  BatchLogRecordProcessor,
  LoggerProvider,
} = require("@opentelemetry/sdk-logs");

let logger;
let loggerProvider;

function getPostHogLogger() {
  if (logger) return logger;

  const token =
    process.env.POSTHOG_PROJECT_TOKEN ??
    process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.POSTHOG_HOST ?? process.env.VITE_PUBLIC_POSTHOG_HOST;

  if (!token || !host) {
    if (process.env.NODE_ENV !== "production") {
      const missingVariable = !token
        ? "VITE_PUBLIC_POSTHOG_PROJECT_TOKEN"
        : "VITE_PUBLIC_POSTHOG_HOST";
      console.warn(
        `${missingVariable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingVariable} is configured`,
      );
    }
    return null;
  }

  loggerProvider = new LoggerProvider({
    resource: resourceFromAttributes({
      "service.name": "trade-sentinel-desktop",
    }),
    processors: [
      new BatchLogRecordProcessor(
        new OTLPLogExporter({
          url: `${host.replace(/\/$/, "")}/i/v1/logs`,
          headers: { Authorization: `Bearer ${token}` },
        }),
        { scheduledDelayMillis: 1_000, exportTimeoutMillis: 2_000 },
      ),
    ],
  });

  logger = loggerProvider.getLogger("trade-sentinel-desktop-posthog");
  return logger;
}

function shutdownPostHogLogs() {
  return loggerProvider?.shutdown().catch(() => {});
}

module.exports = { getPostHogLogger, shutdownPostHogLogs };
