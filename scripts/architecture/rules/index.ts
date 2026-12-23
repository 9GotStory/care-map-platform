import type { Rule } from '../harness.ts';
import { eventsCarryTheirEnvelope } from './dec-010.ts';
import { noInlineSuppression } from './dec-011.ts';
import { namesComeFromTheDeployment } from './dec-020.ts';
import { artifactProtection } from './dec-023.ts';
import { noDeployableTestAdapter } from './dec-025.ts';
import { payloadsHoldNoFreeText } from './dec-026.ts';
import { sizeIsNotWrittenAsTheSecondaryColour } from './dec-027.ts';
import { onlyThroughPublicContract } from './dep-003.ts';
import { coreDoesNotDependOnFeatures } from './dep-004.ts';
import { featuresDoNotDependOnEachOther } from './dep-005.ts';
import { clientDoesNotImportWorkerRuntime } from './dep-008.ts';
import { handlersAreGivenNoDatabase } from './dep-009.ts';

/**
 * Every enforced rule of the Architecture Rule Catalog
 * (docs/architecture/rule-catalog.md). A rule is Enforced only when it is here.
 */
export const rules: readonly Rule[] = [
  onlyThroughPublicContract,
  coreDoesNotDependOnFeatures,
  featuresDoNotDependOnEachOther,
  clientDoesNotImportWorkerRuntime,
  handlersAreGivenNoDatabase,
  eventsCarryTheirEnvelope,
  noInlineSuppression,
  namesComeFromTheDeployment,
  artifactProtection,
  noDeployableTestAdapter,
  payloadsHoldNoFreeText,
  sizeIsNotWrittenAsTheSecondaryColour,
];
