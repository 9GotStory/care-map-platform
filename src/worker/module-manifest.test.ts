import * as floodDeclarations from '@shared/modules/flood';
import * as pm25Declarations from '@shared/modules/pm25';
import * as registryDeclarations from '@shared/modules/registry';
import { moduleIdSchema, type ModuleId } from '@shared/schemas/modules';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { MODULES } from './modules';
import { ManifestError } from './platform/modules/manifest';
import { exampleModule } from './test/example-module';

/** A second Module that collides with nothing: the example under its own ID, prefix and namespace. */
const another = {
  ...exampleModule,
  moduleId: moduleIdSchema.parse('another'),
  ownedTables: { prefix: 'another_', tables: [] },
  permissions: { namespace: 'another', actions: [] },
};

describe('the composition root', () => {
  it('starts with the registered Modules and the example Module added', () => {
    expect(() => createApp({ modules: [...MODULES, exampleModule, another] })).not.toThrow();
  });

  it('refuses two Modules with the same Module ID (DEC-002)', () => {
    expect(() =>
      createApp({
        modules: [...MODULES, exampleModule, { ...another, moduleId: exampleModule.moduleId }],
      }),
    ).toThrow(/Module ID example is registered twice/);
  });

  it.each(['Bad_ID', '9lives', 'a'.repeat(41)])(
    'refuses the Module ID %s, which cannot be a segment of its address',
    (moduleId) => {
      // Cast round the schema, which gives no such string the type.
      const misnamed = { ...another, moduleId: moduleId as ModuleId };
      const starting = () => createApp({ modules: [...MODULES, misnamed] });
      expect(starting).toThrow(ManifestError);
      expect(starting).toThrow(`"${moduleId}" is not a Module ID`);
    },
  );

  // Characterization: the limit itself, and digits and hyphens after the first letter.
  it.each(['a'.repeat(40), 'pm2-5'])('starts with a Module whose ID is %s', (moduleId) => {
    const named = { ...another, moduleId: moduleIdSchema.parse(moduleId) };
    expect(() => createApp({ modules: [...MODULES, named] })).not.toThrow();
  });

  it('refuses two Modules that share a table prefix or a permission namespace (DEC-002)', () => {
    const samePrefix = { ...another, ownedTables: { prefix: 'example_', tables: [] } };
    expect(() => createApp({ modules: [...MODULES, exampleModule, samePrefix] })).toThrow(
      /table prefix example_ is declared by example and another/,
    );
    const sameNamespace = { ...another, permissions: { namespace: 'example', actions: [] } };
    expect(() => createApp({ modules: [...MODULES, exampleModule, sameNamespace] })).toThrow(
      /permission namespace example is declared by example and another/,
    );
  });

  it("refuses an owned table whose name does not start with its Module's prefix (DEC-003)", () => {
    const stray = { ...another, ownedTables: { prefix: 'another_', tables: ['registry_person'] } };
    expect(() => createApp({ modules: [...MODULES, stray] })).toThrow(
      /another declares the table registry_person outside its prefix another_/,
    );
  });

  it("refuses a raised event whose type is outside its Module's own namespace (BEH-063)", () => {
    const raising = (eventType: string) => ({
      ...another,
      raisedEvents: [{ eventType, schemaVersion: 1, payloadSchema: {} }],
    });
    expect(() =>
      createApp({ modules: [...MODULES, raising('registry.person-registered')] }),
    ).toThrow(/another declares the event registry.person-registered outside its namespace/);
    expect(() =>
      createApp({ modules: [...MODULES, raising('platform.data-disposition')] }),
    ).toThrow(/another declares the event platform.data-disposition outside its namespace/);
    expect(() => createApp({ modules: [...MODULES, raising('another.noted')] })).not.toThrow();
  });

  // Characterization: an event stated beside its Module and left out of the manifest would
  // otherwise show only where it is raised, as a refusal.
  it.each([
    ['registry', registryDeclarations],
    ['flood', floodDeclarations],
    ['pm25', pm25Declarations],
  ])('finds every event the %s Module states in its manifest (BEH-063)', (moduleId, stated) => {
    const statedTypes = Object.values(stated).flatMap((exported: unknown) =>
      typeof exported === 'object' && exported !== null && 'eventType' in exported
        ? [exported.eventType]
        : [],
    );
    const manifest = MODULES.find((module) => module.moduleId === moduleId);

    expect(statedTypes.length).toBeGreaterThan(0);
    expect(manifest?.raisedEvents.map(({ eventType }) => eventType).sort()).toEqual(
      statedTypes.sort(),
    );
  });

  it('refuses one version of an event type declared twice, and takes two versions of it (BEH-063)', () => {
    const raising = (...schemaVersions: number[]) => ({
      ...another,
      raisedEvents: schemaVersions.map((schemaVersion) => ({
        eventType: 'another.noted',
        schemaVersion,
        payloadSchema: {},
      })),
    });
    expect(() => createApp({ modules: [...MODULES, raising(1, 1)] })).toThrow(
      /another declares version 1 of the event another.noted twice/,
    );
    expect(() => createApp({ modules: [...MODULES, raising(1, 2)] })).not.toThrow();
  });

  it('refuses an action named as an export that its Module does not declare as one (BEH-007)', () => {
    const exporting = (exportActions?: string[]) => ({
      ...another,
      permissions: { namespace: 'another', actions: ['handoff-export.print'], exportActions },
    });
    expect(() => createApp({ modules: [...MODULES, exporting()] })).toThrow(
      /another does not declare its action handoff-export.print as an export/,
    );
    expect(() =>
      createApp({ modules: [...MODULES, exporting(['handoff-export.print'])] }),
    ).not.toThrow();
  });

  it('refuses export or grantable actions its Module does not have, or an export that is grantable (BEH-007)', () => {
    const declaring = (declared: { exportActions?: string[]; grantableActions?: string[] }) => () =>
      createApp({
        modules: [
          ...MODULES,
          {
            ...another,
            permissions: {
              namespace: 'another',
              actions: ['list.print', 'list.read'],
              ...declared,
            },
          },
        ],
      });
    expect(declaring({ exportActions: ['list.pirnt'] })).toThrow(
      /another declares list.pirnt, which is not one of its actions/,
    );
    expect(declaring({ grantableActions: ['list.raed'] })).toThrow(
      /another declares list.raed, which is not one of its actions/,
    );
    expect(declaring({ exportActions: ['list.print'], grantableActions: ['list.print'] })).toThrow(
      /another opens its export list.print to bounded grants/,
    );
    expect(
      declaring({ exportActions: ['list.print'], grantableActions: ['list.read'] }),
    ).not.toThrow();
  });

  it('refuses a dependency on a Module that is not registered', () => {
    const dependent = { ...another, dependencies: [moduleIdSchema.parse('unknown')] };
    expect(() => createApp({ modules: [...MODULES, dependent] })).toThrow(
      /another depends on unknown, which is not registered/,
    );
  });

  it('refuses a dependency on a Module that offers no Public Contract (ADR-0013)', () => {
    const dependent = { ...another, dependencies: [exampleModule.moduleId] };
    expect(() => createApp({ modules: [...MODULES, exampleModule, dependent] })).toThrow(
      /another depends on example, which offers no Public Contract/,
    );
  });
});
