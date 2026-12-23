import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { createApp } from './app';
import { MODULES } from './modules';
import { exampleModule } from './test/example-module';
import {
  latestStatusChanges,
  seedLocalAccountFixture,
  versionDisagreements,
} from './test/local-fixture';

/**
 * A Module the local Synthetic Data fixture activates is Activated under the version of the
 * Processing Declaration its manifest declares (#290). Once a changed declaration stops a
 * Module (ADR-0040, BEH-072), a fixture left behind would start `pnpm dev` with that Module
 * Awaiting Re-approval. Synthetic Data only.
 */

it('finds the fixture, seeded into an empty Local D1, in agreement with the registered manifests', async () => {
  await seedLocalAccountFixture(env.DB);
  const latest = await latestStatusChanges(env.DB);

  // A fixture that activated nothing would agree with anything.
  expect(latest).not.toEqual([]);
  expect(versionDisagreements(latest, MODULES)).toEqual([]);
});

it('activates each Module on one reference for each review, as the approver would (ADR-0040)', async () => {
  await seedLocalAccountFixture(env.DB);

  // Read as the local developer, who holds the module activation approver in the fixture.
  const list = await createApp().request(
    'https://caremap.test/api/module-activation',
    { headers: { 'X-Test-Identity': 'test|local-developer' } },
    env,
  );
  const { modules } = (await list.json()) as {
    modules: { moduleId: string; status: string; history: { reviewReferences: unknown }[] }[];
  };
  const activated = modules.filter((module) => module.status === 'activated');

  expect(activated.map((module) => module.moduleId).sort()).toEqual(['flood', 'pm25', 'registry']);
  for (const module of activated) {
    expect(module.history.map((entry) => entry.reviewReferences)).toEqual([
      {
        purposeAndLegalBasisReview: expect.stringMatching(/^PLBR-SYN-LOCAL-\d{3}$/) as unknown,
        securityReview: expect.stringMatching(/^SECURITY-SYN-LOCAL-\d{3}$/) as unknown,
        migrationVerification: expect.stringMatching(/^MIGRATION-SYN-LOCAL-\d{3}$/) as unknown,
      },
    ]);
  }
});

it('names a Module that is Activated under a version its manifest no longer declares', () => {
  const moved = {
    ...exampleModule,
    processingDeclaration: { ...exampleModule.processingDeclaration, version: 'example-2' },
  };

  expect(
    versionDisagreements(
      [{ moduleId: 'example', toStatus: 'activated', processingDeclarationVersion: 'example-1' }],
      [moved],
    ),
  ).toEqual(['example is Activated under example-1, and its manifest declares example-2']);
});

it('names a Module ID that has a status history and no registered manifest', () => {
  expect(
    versionDisagreements(
      [{ moduleId: 'ghost', toStatus: 'activated', processingDeclarationVersion: 'ghost-1' }],
      [exampleModule],
    ),
  ).toEqual(['ghost has a status history, and no registered manifest has that Module ID']);
});

it('leaves out a Module that is not Activated, whatever version it stopped under (ADR-0040)', () => {
  expect(
    versionDisagreements(
      [{ moduleId: 'example', toStatus: 'suspended', processingDeclarationVersion: 'example-0' }],
      [exampleModule],
    ),
  ).toEqual([]);
});
