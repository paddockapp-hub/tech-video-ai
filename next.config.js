/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Next.js 14 loads src/instrumentation.ts only with this flag.
    instrumentationHook: true,
    // The OpenTelemetry SDK is Node only: keep it out of the webpack bundle.
    serverComponentsExternalPackages: [
      // Edge TTS opens a WebSocket from the Node runtime. Bundling `ws` breaks
      // its mask helper, so keep both packages as plain Node requires.
      "msedge-tts",
      "ws",
      "@opentelemetry/sdk-node",
      "@opentelemetry/auto-instrumentations-node",
      "@opentelemetry/exporter-trace-otlp-proto",
      "@opentelemetry/exporter-metrics-otlp-proto",
      "@opentelemetry/exporter-logs-otlp-proto",
      "@opentelemetry/sdk-logs",
      "@opentelemetry/sdk-metrics",
      "@opentelemetry/resources",
    ],
  },
  webpack: (config, { nextRuntime }) => {
    // The OpenTelemetry SDK runs in the Node server only. Stub it out of the
    // edge compilation so its Node-only dependencies are never resolved.
    if (nextRuntime === "edge") {
      config.resolve.alias = {
        ...config.resolve.alias,
        "@opentelemetry/sdk-node": false,
        "@opentelemetry/auto-instrumentations-node": false,
        "@opentelemetry/exporter-trace-otlp-proto": false,
        "@opentelemetry/exporter-metrics-otlp-proto": false,
        "@opentelemetry/exporter-logs-otlp-proto": false,
        "@opentelemetry/sdk-logs": false,
        "@opentelemetry/sdk-metrics": false,
        "@opentelemetry/resources": false,
      };
    }
    return config;
  },
};

module.exports = nextConfig;
