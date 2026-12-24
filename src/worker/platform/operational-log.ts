import type { ErrorCode } from '@shared/schemas/error-code';

/**
 * One structured Operational Log entry, held by Workers observability (ADR-0029).
 * It names codes and configuration only: never personal data, health data,
 * credentials, tokens, URLs or request bodies (BEH-051).
 */
export interface OperationalLogEntry {
  level: 'error';
  code: ErrorCode;
  message: string;
  correlationId: string;
}

export function writeOperationalLog(entry: OperationalLogEntry): void {
  // An object, not a string, so Workers Logs indexes each field.
  console.error(entry);
}

/** What a misconfigured deployment is refused with and logged as: one code for both. */
export const CONFIGURATION_ERROR = 'CONFIGURATION_ERROR' satisfies ErrorCode;

/**
 * Notes why a deployment is refused as misconfigured (ADR-0039): the mistake is seen here, and
 * never in the browser (ADR-0029).
 */
export function writeConfigurationProblem(problem: string, correlationId: string): void {
  writeOperationalLog({
    level: 'error',
    code: CONFIGURATION_ERROR,
    message: problem,
    correlationId,
  });
}
