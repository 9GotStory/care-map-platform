import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { NO_UNIT } from './people-labels';
import type { PersonView } from './people-queries';
import { useNothingMissing } from './record-state';

/**
 * A Primary Responsible Unit by name, or Unassigned, said one way on the person page and
 * the people list: always the data-quality tag (Third Language Rule; 9GotStory/care-map#161).
 */
export function ResponsibleUnitText({ unit }: { unit: PersonView['responsibleUnit'] }) {
  if (unit.kind === 'unit') return <>{unit.name}</>;
  return <DataQualityTag>{NO_UNIT}</DataQualityTag>;
}

/** The unit responsible now: for someone nobody has to take up, none is a settled fact and no gap. */
export function CurrentUnitText({ unit }: { unit: PersonView['responsibleUnit'] }) {
  const nothingMissing = useNothingMissing();
  if (unit.kind !== 'unit' && nothingMissing) return <>ไม่มีหน่วยรับผิดชอบ</>;
  return <ResponsibleUnitText unit={unit} />;
}
