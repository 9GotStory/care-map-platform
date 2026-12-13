import type { Rule } from '../harness.ts';
import { crossModuleImports } from './module-imports.ts';

/** The one file of a Module that another Module may import. */
const PUBLIC_CONTRACT = 'public-contract';

export const onlyThroughPublicContract: Rule = {
  id: 'DEP-003',
  adr: '0013',
  description:
    "A module is used from outside only through its Public Contract; no import of another module's internal services or repositories.",
  check(project) {
    return crossModuleImports(project)
      .filter((found) => found.target !== PUBLIC_CONTRACT)
      .map(({ path, specifier, toModule }) => ({
        path,
        message: `imports '${specifier}' from inside ${toModule} instead of its Public Contract`,
      }));
  },
  examples: {
    valid: {
      'src/worker/modules/flood/routes.ts':
        "import { registryContractOf } from '../registry/public-contract';\n",
    },
    violation: {
      'src/worker/modules/flood/routes.ts':
        "import { findPerson } from '../registry/people/person-repository';\n",
    },
  },
};
