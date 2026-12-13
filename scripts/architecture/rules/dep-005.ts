import type { Rule } from '../harness.ts';
import { CORE_MODULE, crossModuleImports } from './module-imports.ts';

export const featuresDoNotDependOnEachOther: Rule = {
  id: 'DEP-005',
  adr: '0013',
  description: 'Feature Modules do not depend on each other.',
  check(project) {
    return crossModuleImports(project)
      .filter((found) => found.fromModule !== CORE_MODULE && found.toModule !== CORE_MODULE)
      .map(({ path, specifier, fromModule, toModule }) => ({
        path,
        message: `the Feature Module ${fromModule} imports the Feature Module ${toModule} through '${specifier}'`,
      }));
  },
  examples: {
    valid: {
      'src/worker/modules/flood/routes.ts':
        "import { registryContractOf } from '../registry/public-contract';\n",
    },
    violation: {
      'src/worker/modules/pm25/routes.ts':
        "import { floodContractOf } from '../flood/public-contract';\n",
    },
  },
};
