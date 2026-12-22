import type { DomainEvent } from './outbox';

/**
 * What a Module declares of each Domain Event it raises (ADR-0013, ADR-0015): its type, its
 * schema version and what its payload may hold. A payload carries references and types only,
 * never health data or an identifier (BEH-063), so no kind of field takes free text.
 */

/** A list the registered manifests declare between them, which no one Module can spell out. */
export type DeclaredList = 'module-ids' | 'data-quality-item-types';

/** What one value in a payload may be. */
export type PayloadValue =
  /** An opaque reference: an ID in UUID format. */
  | { kind: 'reference' }
  /** A code from a list the declaration spells out. */
  | { kind: 'code'; oneOf: readonly string[] }
  /** A code from a list the manifests declare. */
  | { kind: 'code'; from: DeclaredList }
  /** An administrative area's code: six digits for a subdistrict, eight for a village. */
  | { kind: 'area-code'; level: 'subdistrict' | 'village' }
  | { kind: 'number' }
  | { kind: 'boolean' }
  /** A moment in UTC, as ISO 8601 writes it. */
  | { kind: 'timestamp' };

/** What one field of a payload may be: one value, or a list of values of one kind. */
export type PayloadField = PayloadValue | { kind: 'list'; of: PayloadValue };

/** One Domain Event type a Module raises, at one version of its schema. */
export interface EventDeclaration {
  /** Starts with the Module's ID, as `registry.person-registered` does. */
  eventType: string;
  schemaVersion: number;
  /** Every field a payload of this version holds: no more, and no fewer. */
  payloadSchema: Readonly<Record<string, PayloadField>>;
}

/** What a manifest says that decides which events may be raised, and what a code may name. */
export interface DeclaringModule {
  moduleId: string;
  raisedEvents: readonly EventDeclaration[];
  dataQualityItemTypes?: readonly { itemType: string }[];
}

export type EventRefusalCode =
  'EVENT_NOT_DECLARED' | 'EVENT_SCHEMA_VERSION_UNKNOWN' | 'EVENT_PAYLOAD_REFUSED';

/**
 * An event the outbox would not take. It is a Module's own mistake, never the user's, and says
 * which rule and which event type: never a value of the payload, which is what it kept out.
 */
export class EventRefusedError extends Error {
  constructor(
    readonly code: EventRefusalCode,
    eventType: string,
  ) {
    super(`The event ${eventType} was refused: ${code}`);
  }
}

type DeclaredLists = Readonly<Record<DeclaredList, ReadonlySet<string>>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fixed lengths: neither takes a national ID's thirteen digits, or a telephone number's ten. */
const AREA_CODE = { subdistrict: /^\d{6}$/, village: /^\d{8}$/ };

/** Exactly as the outbox writes the time an event occurred. */
const isTimestamp = (value: string): boolean => {
  const moment = new Date(value);
  return !Number.isNaN(moment.getTime()) && moment.toISOString() === value;
};

/** Whether a value is what its field declares. A kind no rule knows takes nothing. */
function holds(value: unknown, field: PayloadField, lists: DeclaredLists): boolean {
  switch (field.kind) {
    case 'reference':
      return typeof value === 'string' && UUID.test(value);
    case 'code':
      return (
        typeof value === 'string' &&
        ('oneOf' in field ? field.oneOf.includes(value) : lists[field.from].has(value))
      );
    case 'area-code':
      return typeof value === 'string' && AREA_CODE[field.level].test(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'timestamp':
      return typeof value === 'string' && isTimestamp(value);
    case 'list':
      return Array.isArray(value) && value.every((one) => holds(one, field.of, lists));
    default:
      return false;
  }
}

/** The events the registered Modules declare, against which each one raised is checked. */
export class DeclaredEvents {
  /** Each declared type, with the declaration of each of its schema versions. */
  private readonly declared = new Map<string, Map<number, EventDeclaration>>();
  private readonly lists: DeclaredLists;

  constructor(modules: readonly DeclaringModule[]) {
    for (const declaration of modules.flatMap(({ raisedEvents }) => raisedEvents)) {
      const versions = this.declared.get(declaration.eventType) ?? new Map();
      versions.set(declaration.schemaVersion, declaration);
      this.declared.set(declaration.eventType, versions);
    }
    this.lists = {
      'module-ids': new Set(modules.map(({ moduleId }) => moduleId)),
      'data-quality-item-types': new Set(
        modules.flatMap(({ dataQualityItemTypes = [] }) =>
          dataQualityItemTypes.map(({ itemType }) => itemType),
        ),
      ),
    };
  }

  /**
   * Throws `EventRefusedError` unless the event is one a manifest declares, at that version,
   * and its payload holds exactly the fields that version's schema says, each of its kind.
   */
  check(event: DomainEvent): void {
    const versions = this.declared.get(event.eventType);
    if (!versions) throw new EventRefusedError('EVENT_NOT_DECLARED', event.eventType);
    const declaration = versions.get(event.schemaVersion);
    if (!declaration) {
      throw new EventRefusedError('EVENT_SCHEMA_VERSION_UNKNOWN', event.eventType);
    }
    const { payloadSchema } = declaration;
    const payload: Readonly<Record<string, unknown>> = event.payload;
    const matches =
      Object.keys(payload).every((field) => Object.hasOwn(payloadSchema, field)) &&
      Object.entries(payloadSchema).every(([field, declared]) =>
        holds(payload[field], declared, this.lists),
      );
    if (!matches) throw new EventRefusedError('EVENT_PAYLOAD_REFUSED', event.eventType);
  }
}
