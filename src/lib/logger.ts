/**
 * Server logger: keeps the existing console output and also emits an
 * OpenTelemetry log record, so traces and logs carry the same trace ID.
 * Errors are recorded with their exception, never with request bodies.
 */
import { logs, SeverityNumber } from "@opentelemetry/api";

type Attributes = Record<string, string | number | boolean>;

// Proxy logger: it starts forwarding once the SDK registers in instrumentation.ts.
const otelLogger = logs.getLogger("shortsmaking");

function errorAttributes(error: unknown): Attributes {
  if (error instanceof Error) {
    const attributes: Attributes = {
      "exception.type": error.name,
      "exception.message": error.message,
    };
    if (error.stack) attributes["exception.stacktrace"] = error.stack;
    return attributes;
  }
  if (error === undefined || error === null) return {};
  return { "exception.message": String(error) };
}

function emit(
  severityNumber: SeverityNumber,
  severityText: string,
  message: string,
  error: unknown,
  attributes?: Attributes
): void {
  otelLogger.emit({
    severityNumber,
    severityText,
    body: message,
    attributes: { ...attributes, ...errorAttributes(error) },
  });
}

export const logger = {
  info(message: string, attributes?: Attributes): void {
    console.log(message, attributes ?? "");
    emit(SeverityNumber.INFO, "INFO", message, undefined, attributes);
  },
  warn(message: string, error?: unknown, attributes?: Attributes): void {
    if (error === undefined) console.warn(message);
    else console.warn(message, error);
    emit(SeverityNumber.WARN, "WARN", message, error, attributes);
  },
  error(message: string, error?: unknown, attributes?: Attributes): void {
    if (error === undefined) console.error(message);
    else console.error(message, error);
    emit(SeverityNumber.ERROR, "ERROR", message, error, attributes);
  },
};
