import type { CalculatedPriority, PriorityLevel } from '@shared/schemas/evacuation-priority';
import type { PriorityCriteria, PriorityFacts } from './criteria';

/**
 * Evacuation Priority (GLOSSARY) as Flood works it out: pure domain rules, free of the
 * Cloudflare runtime (ADR-0012). It is always calculated, never typed (BEH-040).
 */

/** Every priority where no criteria are in force (Spec #2, Domain model). */
export const NOT_CALCULABLE: CalculatedPriority = {
  state: 'not_calculable',
  reasons: ['no_criteria'],
  criteriaVersion: null,
};

/** A Person's priority under the criteria in force, carrying their version; with none, not calculable. */
export function calculatePriority(
  criteria: PriorityCriteria | undefined,
  facts: PriorityFacts,
): CalculatedPriority {
  if (!criteria) return NOT_CALCULABLE;
  return { ...criteria.calculate(facts), criteriaVersion: criteria.version };
}

/** What a Person stands at on the list: the override in force, else the calculated value. */
export const priorityInForce = ({
  priority,
  override,
}: {
  priority: CalculatedPriority;
  override?: { level: PriorityLevel } | undefined;
}): PriorityLevel | 'not_calculable' =>
  override?.level ?? (priority.state === 'calculated' ? priority.level : 'not_calculable');

/**
 * Most urgent first, by the ordering rule of the criteria in force, which says where a priority
 * it cannot work out sits: never among the low (story 55). An override orders by the level it
 * gives. Equal ones keep the order they come in.
 */
export function byPriority(criteria: PriorityCriteria) {
  type Ranked = Parameters<typeof priorityInForce>[0];
  const rankOf = (member: Ranked) => criteria.order.indexOf(priorityInForce(member));
  return (a: Ranked, b: Ranked) => rankOf(a) - rankOf(b);
}
