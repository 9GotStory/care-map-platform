import type { ReactNode } from 'react';
import { addressLine } from './address-line';
import { DEPENDENCY_LEVEL_LABEL } from './people-labels';
import type { DeathConsequences } from './people-queries';

/** What is in effect for a Person, as the server shows it before something about them is confirmed. */
type FactsInEffect = Pick<
  DeathConsequences,
  'memberships' | 'residence' | 'responsibleUnit' | 'supportingUnits'
>;

/** Each kind of fact in effect as a row of a description list; what there is none of is left out. */
export function FactRows({ facts }: { facts: FactsInEffect }) {
  const { memberships, residence, responsibleUnit, supportingUnits } = facts;
  return (
    <>
      {memberships.length > 0 && (
        <FactRow what="กลุ่มเปราะบาง">
          {memberships.map((group) => DEPENDENCY_LEVEL_LABEL[group]).join(', ')}
        </FactRow>
      )}
      {residence && <FactRow what="ที่พักอาศัย">{addressLine(residence)}</FactRow>}
      {responsibleUnit.kind === 'unit' && (
        <FactRow what="หน่วยบริการหลักที่รับผิดชอบ">{responsibleUnit.name}</FactRow>
      )}
      {supportingUnits.length > 0 && (
        <FactRow what="หน่วยบริการร่วมดูแล">
          {supportingUnits.map(({ name }) => name).join(', ')}
        </FactRow>
      )}
    </>
  );
}

export function FactRow({ what, children }: { what: string; children: ReactNode }) {
  return (
    <div className="py-2">
      <dt className="text-sm text-mute">{what}</dt>
      <dd className="break-words tabular-nums">{children}</dd>
    </div>
  );
}
