import { useId, useState } from 'react';
import { Link } from 'react-router';
import { CARE_NETWORK_NAME_MAX_LENGTH } from '@shared/schemas/care-network';
import { controlClass } from '@/components/shell/form-controls';
import { thaiDate, thaiDateOfInstant } from '@/lib/thai-date';
import { AddNumber, NumberLine } from './contact-numbers';
import { DatedAction } from './dated-action';
import { Field, invalidControl } from './form-fields';
import { smallLinkClass } from './page-style';
import { CARE_NETWORK_REFUSAL, CAREGIVER_ROLE_LABEL } from './people-labels';
import {
  addHealthVolunteer,
  endCaregiver,
  endHealthVolunteer,
  recordNoCaregiver,
  setPrimaryCaregiver,
  type PersonView,
} from './people-queries';
import { History, PastPeriod } from './person-history';
import { FactStamp, Missing, Section } from './person-section';
import { NOT_ENTERED } from './registration-draft';

type Caregiver = PersonView['caregivers'][number];
type Volunteer = PersonView['healthVolunteers'][number];

const subheadingClass = 'text-label font-semibold text-mute';
/** One row of quiet text actions under a member or a group. */
const actionRowClass = 'flex flex-wrap items-center gap-x-4';

/**
 * The Person's Care Network (#16; #1 stories 106, 107): Caregiver Not Recorded, No
 * Caregiver, or the Caregivers in effect, never one passed off as another; then
 * the Health Volunteers, and who was in it before. Adding someone comes before
 * recording that there is nobody, so "not asked" is never the easier answer.
 */
export function CareNetworkSection({ handle, person }: { handle: string; person: PersonView }) {
  const { caregiver } = person;
  const caregiversId = useId();
  const volunteersId = useId();
  const primary = person.caregivers.find((member) => member.primary);
  return (
    <Section title="เครือข่ายผู้ดูแล" state={person.sections.care_network}>
      <div className="space-y-1">
        <h3 id={caregiversId} className={subheadingClass}>
          ผู้ดูแล
        </h3>
        {caregiver.state === 'not_recorded' && <Missing>ผู้ดูแลยังไม่บันทึก</Missing>}
        {caregiver.state === 'no_caregiver' && (
          // An established fact, not a gap in the data: plain ink, never violet (Third Language Rule).
          <p className="tabular-nums">
            <strong className="font-bold">ไม่มีผู้ดูแล</strong>{' '}
            <span className="text-sm text-mute">ตั้งแต่ {thaiDate(caregiver.since)}</span>
          </p>
        )}
        {caregiver.state === 'no_caregiver' && <FactStamp recorded={caregiver.recorded} />}
        {person.caregivers.length > 0 && (
          <ul aria-labelledby={caregiversId} className="divide-y divide-rule">
            {person.caregivers.map((member) => (
              <li key={member.handle} className="space-y-1 py-2 tabular-nums">
                <CaregiverLine member={member} />
                <MemberMeta member={member} />
                <NumberLine handle={handle} label="โทร" numbers={member.contactNumbers} />
                <div className={actionRowClass}>
                  {member.contactNumbers !== null && (
                    <AddNumber
                      handle={handle}
                      owner={{ kind: 'member', handle: member.handle }}
                      of={member.name}
                    />
                  )}
                  {!member.primary && (
                    <DatedAction
                      handle={handle}
                      label="ตั้งเป็นผู้ดูแลหลัก…"
                      about={member.name}
                      dateLabel="เป็นผู้ดูแลหลักตั้งแต่วันที่"
                      confirmLabel="ยืนยันผู้ดูแลหลัก"
                      explanation={
                        primary
                          ? `${primary.name} จะไม่เป็นผู้ดูแลหลักแล้ว ยังเป็นผู้ดูแลต่อไป`
                          : 'ตอนนี้ยังไม่มีผู้ดูแลหลัก'
                      }
                      reasons={CARE_NETWORK_REFUSAL}
                      save={(effectiveDate) =>
                        setPrimaryCaregiver(handle, member.handle, { effectiveDate })
                      }
                    />
                  )}
                  <DatedAction
                    handle={handle}
                    label="สิ้นสุดการดูแล…"
                    about={member.name}
                    dateLabel="ดูแลถึงวันที่"
                    confirmLabel="ยืนยันสิ้นสุดการดูแล"
                    explanation={`${member.name} จะอยู่ในประวัติ${member.primary ? ' และจะไม่มีผู้ดูแลหลัก จนกว่าจะตั้งคนใหม่' : ''} ถ้าไม่เหลือผู้ดูแล จะกลับเป็นยังไม่บันทึก จนกว่าจะบันทึกผู้ดูแลใหม่หรือบันทึกว่าไม่มีผู้ดูแล`}
                    reasons={CARE_NETWORK_REFUSAL}
                    save={(effectiveDate) => endCaregiver(handle, member.handle, { effectiveDate })}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className={actionRowClass}>
          <Link to={`/person/caregiver#${handle}`} className={smallLinkClass}>
            เพิ่มผู้ดูแล
          </Link>
          {caregiver.state === 'not_recorded' && (
            <DatedAction
              handle={handle}
              label="บันทึกว่าไม่มีผู้ดูแล…"
              dateLabel="ไม่มีผู้ดูแลตั้งแต่วันที่"
              confirmLabel="ยืนยันว่าไม่มีผู้ดูแล"
              explanation="บันทึกเมื่อถามแล้วว่าไม่มีใครดูแลจริง ถ้ายังไม่ได้ถาม ให้เว้นไว้เป็นยังไม่บันทึก"
              reasons={CARE_NETWORK_REFUSAL}
              save={(effectiveDate) => recordNoCaregiver(handle, { effectiveDate })}
            />
          )}
        </div>
      </div>
      <div className="space-y-1 pt-3">
        <h3 id={volunteersId} className={subheadingClass}>
          อสม.
        </h3>
        {person.healthVolunteers.length === 0 ? (
          // Not counted towards completeness: a plain statement of what is recorded, never violet.
          <p className="text-sm text-mute">ไม่มี อสม. ที่บันทึกไว้</p>
        ) : (
          <ul aria-labelledby={volunteersId} className="divide-y divide-rule">
            {person.healthVolunteers.map((member) => (
              <li key={member.handle} className="space-y-1 py-2 tabular-nums">
                <p className="font-semibold break-words">{member.name}</p>
                <MemberMeta member={member} />
                <NumberLine handle={handle} label="โทร" numbers={member.contactNumbers} />
                <div className={actionRowClass}>
                  {member.contactNumbers !== null && (
                    <AddNumber
                      handle={handle}
                      owner={{ kind: 'member', handle: member.handle }}
                      of={member.name}
                    />
                  )}
                  <DatedAction
                    handle={handle}
                    label="สิ้นสุด…"
                    about={member.name}
                    dateLabel="เป็น อสม. ของคนนี้ถึงวันที่"
                    confirmLabel="ยืนยันสิ้นสุด"
                    explanation={`${member.name} จะอยู่ในประวัติ`}
                    reasons={CARE_NETWORK_REFUSAL}
                    save={(effectiveDate) =>
                      endHealthVolunteer(handle, member.handle, { effectiveDate })
                    }
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className={actionRowClass}>
          <AddHealthVolunteer handle={handle} />
        </div>
      </div>
      <CareNetworkHistory person={person} />
    </Section>
  );
}

/**
 * Who was in the Care Network before, who was Primary Caregiver, and when there was
 * nobody (9GotStory/care-map#182): settled facts that ended, so in plain ink.
 */
function CareNetworkHistory({ person }: { person: PersonView }) {
  const { careNetworkHistory, primaryCaregiverHistory, noCaregiverHistory } = person;
  return (
    <History
      label="ประวัติเครือข่ายผู้ดูแล"
      count={careNetworkHistory.length + primaryCaregiverHistory.length + noCaregiverHistory.length}
    >
      {careNetworkHistory.map((entry, index) => (
        <PastPeriod key={`member-${index}`} {...entry}>
          {entry.name} (
          {entry.kind === 'caregiver' && entry.role ? CAREGIVER_ROLE_LABEL[entry.role] : 'อสม.'})
        </PastPeriod>
      ))}
      {primaryCaregiverHistory.map((entry, index) => (
        <PastPeriod key={`primary-${index}`} {...entry}>
          ผู้ดูแลหลัก: {entry.name}
        </PastPeriod>
      ))}
      {noCaregiverHistory.map((entry, index) => (
        <PastPeriod key={`none-${index}`} {...entry}>
          <span>ไม่มีผู้ดูแล</span>
        </PastPeriod>
      ))}
    </History>
  );
}

function CaregiverLine({ member }: { member: Caregiver }) {
  return (
    <p className="break-words">
      <span className="font-semibold">{member.name}</span>
      {member.role && ` · ${CAREGIVER_ROLE_LABEL[member.role]}`}
      {member.primary && <strong className="font-bold"> · ผู้ดูแลหลัก</strong>}
      {member.linked && <span className="text-sm text-mute"> · อยู่ในทะเบียน</span>}
    </p>
  );
}

/** Since when, and who recorded it when (DESIGN.md: the Dated Stamp). */
function MemberMeta({ member }: { member: Caregiver | Volunteer }) {
  return (
    <p className="text-sm text-mute">
      ตั้งแต่ {thaiDate(member.from)} · บันทึก {thaiDateOfInstant(member.recorded.at)}
      {member.recorded.by && ` โดย ${member.recorded.by}`}
    </p>
  );
}

/** Adds a Health Volunteer by name: no account, nothing more about them (#16). */
function AddHealthVolunteer({ handle }: { handle: string }) {
  const id = useId();
  const [name, setName] = useState('');
  const typed = name.trim();
  return (
    <DatedAction
      handle={handle}
      label="เพิ่ม อสม."
      dateLabel="เป็น อสม. ของคนนี้ตั้งแต่วันที่"
      confirmLabel="บันทึก อสม."
      reasons={CARE_NETWORK_REFUSAL}
      value={typed === '' ? null : typed}
      onClose={() => setName('')}
      fields={(tried) => (
        <Field
          id={`${id}-name`}
          label="ชื่อ อสม."
          error={tried && typed === '' ? NOT_ENTERED : undefined}
        >
          {(control) => (
            <input
              {...control}
              type="text"
              autoComplete="off"
              maxLength={CARE_NETWORK_NAME_MAX_LENGTH}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={`${controlClass} ${invalidControl}`}
            />
          )}
        </Field>
      )}
      save={(effectiveDate, volunteer) =>
        addHealthVolunteer(handle, { name: volunteer, effectiveDate })
      }
    />
  );
}
