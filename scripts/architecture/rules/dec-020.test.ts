import { describe, expect, it } from 'vitest';
import { verifyArchitecture } from '../harness.ts';
import { namesComeFromTheDeployment } from './dec-020.ts';

function violationsFor(project: Record<string, string>) {
  return verifyArchitecture({
    project,
    rules: [namesComeFromTheDeployment],
    exceptions: [],
    today: '2026-12-23',
  }).violations.map(({ path, message }) => ({ path, message }));
}

const SONG = 'writes the name of Song district or its office';
const ANY_OFFICE = 'writes the name of a District Health Office';
const FROM_CONFIGURATION = 'it comes from the deployment configuration';

describe('DEC-020: no district or office name is written in code', () => {
  it.each([
    ['the office by its role alone', "const label = 'เจ้าหน้าที่ สสอ.';"],
    ['the office in a sentence', 'const A = () => <p>ให้ติดต่อ สสอ. เท่านั้น</p>;'],
    ['the kind of office with no name', "const office = 'สำนักงานสาธารณสุขอำเภอ';"],
    ['the district as a place', "const hint = 'ไปอยู่นอกอำเภอแล้ว';"],
    ['the number two', "const label = 'เทียบข้อมูลของสองคน';"],
  ])('allows %s', (_, source) => {
    expect(violationsFor({ 'src/client/a.tsx': source })).toEqual([]);
  });

  it.each([
    ['its office, in short', "const owner = 'สสอ.สอง';"],
    ['its office, in full', "const owner = 'สำนักงานสาธารณสุขอำเภอสอง';"],
    ['the district', "const place = 'ประชาชนในอำเภอสอง';"],
    ['the district, in short', "const place = 'อ.สอง จ.แพร่';"],
    ['its office, set off by a space', "const owner = 'สสอ. สอง';"],
    ['the district, set off by a space', "const place = 'อำเภอ สอง';"],
    ['its office, kept on one line', 'const A = () => <p>สสอ.&nbsp;สอง</p>;'],
  ])("rejects the configured default's name: %s", (_, source) => {
    expect(violationsFor({ 'src/worker/modules/flood/a.ts': source })).toEqual([
      { path: 'src/worker/modules/flood/a.ts', message: `${SONG}; ${FROM_CONFIGURATION}` },
    ]);
  });

  it.each([
    ['in short', "const owner = 'สสอ.สมมติ';"],
    ['in full', "const owner = 'สำนักงานสาธารณสุขอำเภอสมมติ';"],
  ])("rejects any other district's office, %s", (_, source) => {
    expect(violationsFor({ 'src/shared/a.ts': source })).toEqual([
      { path: 'src/shared/a.ts', message: `${ANY_OFFICE}; ${FROM_CONFIGURATION}` },
    ]);
  });

  it.each(['src/client/a.test.tsx', 'src/client/test/a.ts', 'src/worker/test/a.ts'])(
    "lets a test name a synthetic office, never Song's: %s",
    (path) => {
      expect(violationsFor({ [path]: "const owner = 'สสอ.สมมติ';" })).toEqual([]);
      expect(violationsFor({ [path]: 'const owner = /สสอ\\.สอง/;' })).toEqual([
        { path, message: `${SONG}; ${FROM_CONFIGURATION}` },
      ]);
    },
  );

  it('reads source alone: documents and the deployment configuration may name the office', () => {
    expect(
      violationsFor({ 'DESIGN.md': 'สสอ.สอง', 'wrangler.jsonc': '{ "vars": { "X": "สสอ.สอง" } }' }),
    ).toEqual([]);
  });
});
