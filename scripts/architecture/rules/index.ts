import type { Rule } from '../harness.ts';
import { noInlineSuppression } from './dec-011.ts';
import { artifactProtection } from './dec-023.ts';
import { noDeployableTestAdapter } from './dec-025.ts';
import { clientDoesNotImportWorkerRuntime } from './dep-008.ts';

/**
 * Every enforced rule of the Architecture Rule Catalog
 * (docs/architecture/rule-catalog.md). A rule is Enforced only when it is here.
 */
export const rules: readonly Rule[] = [
  clientDoesNotImportWorkerRuntime,
  noInlineSuppression,
  artifactProtection,
  noDeployableTestAdapter,
];
