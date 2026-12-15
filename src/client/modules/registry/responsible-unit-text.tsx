import { DataQualityTag } from '@/components/shell/data-quality-tag';
import type { PersonView } from './people-queries';

/**
 * A Primary Responsible Unit by name, or Unassigned, said one way on the person page and
 * the people list: always the data-quality tag (Third Language Rule; 9GotStory/care-map#161).
 */
export function ResponsibleUnitText({ unit }: { unit: PersonView['responsibleUnit'] }) {
  if (unit.kind === 'unit') return <>{unit.name}</>;
  return <DataQualityTag>ยังไม่มีหน่วยรับผิดชอบ</DataQualityTag>;
}
