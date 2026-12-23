import type { Rule, RuleViolation } from '../harness.ts';

const FROM_CONFIGURATION = 'it comes from the deployment configuration';

/**
 * ADR-0032's default district, by its Thai name, after any word for a district or its office, spaced
 * or not. Its name is also the number two, so "two districts" written that way is caught as well.
 */
const SONG = /(?:อำเภอ|อ\\?\.)(?:\s|&nbsp;)*สอง/;

/** The words for a District Health Office with a name run on to them; a role or a sentence puts a space. */
const ANY_OFFICE = /(?:สำนักงานสาธารณสุขอำเภอ|สสอ\\?\.)[ก-๛]/;

const SOURCE = 'src/';

/** A test may name a synthetic office, as its deployment's configuration does. */
const TEST = /\.test\.tsx?$|^src\/(?:client|worker)\/test\//;

/**
 * One codebase serves any district (ADR-0032), so what a screen calls the District Health Office
 * comes from the deployment configuration. Text-based, over every word of a file, a comment's
 * included: it knows a name by the Thai words before it, so one put together from parts or written in
 * English, and another district's own name with no office before it, are not seen.
 */
export const namesComeFromTheDeployment: Rule = {
  id: 'DEC-020',
  adr: '0032',
  description:
    "No source writes Song district's Thai name or its office's, and none outside tests writes a name run on to the words for a District Health Office: the names come from the deployment configuration.",
  check(project) {
    const violations: RuleViolation[] = [];
    for (const path of project.paths.filter((file) => file.startsWith(SOURCE))) {
      const text = project.read(path);
      if (SONG.test(text)) {
        violations.push({
          path,
          message: `writes the name of Song district or its office; ${FROM_CONFIGURATION}`,
        });
      } else if (!TEST.test(path) && ANY_OFFICE.test(text)) {
        violations.push({
          path,
          message: `writes the name of a District Health Office; ${FROM_CONFIGURATION}`,
        });
      }
    }
    return violations;
  },
  examples: {
    valid: {
      'src/client/a.tsx': 'export const A = () => <p>{office.shortName} สสอ. เท่านั้น</p>;\n',
    },
    violation: { 'src/client/a.tsx': 'export const A = () => <p>สสอ.สอง</p>;\n' },
  },
};
