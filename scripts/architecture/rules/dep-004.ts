import type { Rule } from '../harness.ts';
import { CORE_MODULE, crossModuleImports } from './module-imports.ts';

export const coreDoesNotDependOnFeatures: Rule = {
  id: 'DEP-004',
  adr: '0013',
  description: 'The Core Module does not depend on any Feature Module.',
  check(project) {
    return crossModuleImports(project)
      .filter((found) => found.fromModule === CORE_MODULE)
      .map(({ path, specifier, toModule }) => ({
        path,
        message: `the Core Module imports the Feature Module ${toModule} through '${specifier}'`,
      }));
  },
  examples: {
    valid: {
      'src/worker/modules/flood/routes.ts':
        "import { registryContractOf } from '../registry/public-contract';\n",
    },
    violation: {
      'src/worker/modules/registry/people/person-routes.ts':
        "import type { FloodContract } from '../../flood/public-contract';\n",
    },
  },
};
