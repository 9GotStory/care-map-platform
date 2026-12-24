import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { thaiDate } from '@/lib/thai-date';
import { DEPENDENCY_LEVEL_LABEL, LEVEL_FILTER_LABEL } from './people-labels';
import type { PersonView } from './people-queries';

/**
 * The Dependency Level at the head of the person page (#112): what matters most in a hazard,
 * so it leads in weight and size, never in a colour of its own, with the assessment it rests on.
 */
export function DependencyLevelLines({ adl }: { adl: PersonView['adl'] }) {
  const label = <span className="text-mute">ระดับภาวะพึ่งพิง: </span>;
  if (adl.state !== 'assessed') {
    return (
      <p className="py-1">
        {label}
        <DataQualityTag>{LEVEL_FILTER_LABEL[adl.state]}</DataQualityTag>
      </p>
    );
  }
  return (
    <div className="py-1">
      <p>
        {label}
        <strong className="text-title font-bold">{DEPENDENCY_LEVEL_LABEL[adl.level]}</strong>
      </p>{' '}
      <p className="text-sm text-mute tabular-nums">
        {[
          `คะแนน ADL ${adl.totalScore}/20`,
          adl.provisional && 'เกณฑ์ชั่วคราว',
          `ประเมินเมื่อ ${thaiDate(adl.carriedOutOn)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </div>
  );
}
