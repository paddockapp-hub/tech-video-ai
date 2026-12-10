/**
 * OpenTelemetry for the server runtimes, exported to Superlog over OTLP/HTTP.
 * Next.js calls register() once per server runtime, before the app loads.
 *
 * Set SUPERLOG_INGEST_KEY (sl_ingest_...) or the three OTEL_EXPORTER_OTLP_*
 * variables to turn telemetry on. With neither, telemetry stays off and the
 * app runs exactly as before.
 */
import { logger } from "@/lib/logger";

const SUPERLOG_ENDPOINT = "https://superlog.sh/api/ingest";

let started = false;

function envIsSet(name: string): boolean {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Point the OTLP exporters at Superlog from an ingest key.
 * Values already set in the environment win. Returns false when nothing
 * should be exported.
 */
function configureExporter(): boolean {
  if (envIsSet("OTEL_EXPORTER_OTLP_HEADERS")) return true;
  const key = (process.env.SUPERLOG_INGEST_KEY ?? "").trim();
  if (!key.startsWith("sl_ingest_")) return false;
  if (!envIsSet("OTEL_EXPORTER_OTLP_ENDPOINT")) {
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = SUPERLOG_ENDPOINT;
  }
  process.env.OTEL_EXPORTER_OTLP_HEADERS = "x-api-key=" + key;
  if (!envIsSet("OTEL_EXPORTER_OTLP_PROTOCOL")) {
    process.env.OTEL_EXPORTER_OTLP_PROTOCOL = "http/protobuf";
  }
  return true;
}

export async function register() {
  // The SDK is Node only; the edge runtime keeps its own (no-op) telemetry.
  if (process.env.NEXT_RUNTIME !== "nodejs" || started) return;
  if (!configureExporter()) return;
  started = true;

  const [
    { NodeSDK },
    { getNodeAutoInstrumentations },
    { OTLPTraceExporter },
    { OTLPMetricExporter },
    { OTLPLogExporter },
    { resourceFromAttributes },
    { BatchLogRecordProcessor },
    { PeriodicExportingMetricReader },
  ] = await Promise.all([
    import("@opentelemetry/sdk-node"),
    import("@opentelemetry/auto-instrumentations-node"),
    import("@opentelemetry/exporter-trace-otlp-proto"),
    import("@opentelemetry/exporter-metrics-otlp-proto"),
    import("@opentelemetry/exporter-logs-otlp-proto"),
    import("@opentelemetry/resources"),
    import("@opentelemetry/sdk-logs"),
    import("@opentelemetry/sdk-metrics"),
  ]);

  // Exporters read OTEL_EXPORTER_OTLP_* themselves, so they take no options.
  const sdk = new NodeSDK({
    resource: resourceFromAttributes({
      "service.name": "shortsmaking",
      "service.version":
        process.env.GIT_COMMIT_SHA ??
        process.env.VERCEL_GIT_COMMIT_SHA ??
        "dev",
      "deployment.environment.name":
        process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    }),
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [
      new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() }),
    ],
    logRecordProcessors: [
      new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() }),
    ],
    instrumentations: [
      getNodeAutoInstrumentations({
        "@opentelemetry/instrumentation-fs": { enabled: false },
      }),
    ],
  });

  sdk.start();
  logger.info("OpenTelemetry started");

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      void sdk.shutdown().finally(() => process.exit(0));
    });
  }
}
