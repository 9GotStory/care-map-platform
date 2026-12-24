import { useId, useState } from 'react';
import { Link } from 'react-router';
import { controlClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { smallLinkClass, subheadingClass } from '@/components/shell/page-style';
import { NOT_ENTERED } from '@/lib/date-draft';
import { contactNumberText } from '@/lib/contact-number';
import { CAREGIVER_ROLE_LABEL } from '@/lib/person-labels';
import { thaiDate } from '@/lib/thai-date';
import { CARE_NETWORK_NAME_MAX_LENGTH } from '@shared/schemas/care-network';
import { AddNumber, NumberLine } from './contact-numbers';
import { DatedAction } from './dated-action';
import { useRecordClosed } from './record-state';
import { CARE_NETWORK_REFUSAL } from './people-labels';
import {
  addHealthVolunteer,
  endCaregiver,
  endHealthVolunteer,
  recordNoCaregiver,
  setPrimaryCaregiver,
  type PersonView,
} from './people-queries';
import { History } from '@/components/shell/history';
import { PastPeriod } from './person-history';
import { FactStamp, Missing, Section } from './person-section';

type Caregiver = PersonView['caregivers'][number];
type Volunteer = PersonView['healthVolunteers'][number];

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
  const closed = useRecordClosed();
  const caregiversId = useId();
  const volunteersId = useId();
  const primary = person.caregivers.find((member) => member.primary);
  return (
    <Section name="care_network" title="เครือข่ายผู้ดูแล" state={person.sections.care_network}>
      <div className="space-y-1">
        <h3 id={caregiversId} className={subheadingClass}>
          ผู้ดูแล
        </h3>
        {caregiver.state === 'not_recorded' && <Missing>ผู้ดูแลยังไม่บันทึก</Missing>}
        {caregiver.state === 'no_caregiver' && (
          // An established fact, not a gap in the data: plain ink, never violet (Third Language Rule).
          <p className="tabular-nums">
            <strong className="font-bold">ไม่มีผู้ดูแล</strong>{' '}
            <span className="text-sm text-mute">ตั้งแต่ {thaiDate(caregiver.since)}</span>{' '}
            <FactStamp recorded={caregiver.recorded} />
          </p>
        )}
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
          {!closed && (
            <Link to={`/person/caregiver#${handle}`} className={smallLinkClass}>
              เพิ่มผู้ดูแล
            </Link>
          )}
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
 * nobody (9GotStory/care-map#182), as one story with what ended last first. They are
 * settled facts that ended, so in plain ink.
 */
function CareNetworkHistory({ person }: { person: PersonView }) {
  const periods = [
    ...person.careNetworkHistory.map((entry) => ({
      ...entry,
      what: `${entry.name} (${entry.kind === 'caregiver' && entry.role ? CAREGIVER_ROLE_LABEL[entry.role] : 'อสม.'})`,
    })),
    ...person.primaryCaregiverHistory.map((entry) => ({
      ...entry,
      what: `ผู้ดูแลหลัก: ${entry.name}`,
    })),
    ...(person.contactNumberHistory ?? [])
      .filter((entry) => entry.memberName !== null)
      .map((entry) => ({
        ...entry,
        what: `เบอร์ ${contactNumberText(entry.number)} ของ ${entry.memberName}`,
      })),
    ...person.noCaregiverHistory.map((entry) => ({ ...entry, what: 'ไม่มีผู้ดูแล' })),
  ].sort((a, b) => b.to.localeCompare(a.to) || b.from.localeCompare(a.from));
  return (
    <History label="ประวัติเครือข่ายผู้ดูแล" count={periods.length}>
      {periods.map((period, index) => (
        <PastPeriod key={index} from={period.from} to={period.to} recorded={period.recorded}>
          <span>{period.what}</span>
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
      {/* Registered too, whatever their status: never the words for Active (#104). */}
      {member.linked && <span className="text-sm text-mute"> · มีในทะเบียน</span>}
    </p>
  );
}

/** Since when, and who recorded it when (DESIGN.md: the Dated Stamp). */
function MemberMeta({ member }: { member: Caregiver | Volunteer }) {
  return (
    <p className="text-sm text-mute">
      ตั้งแต่ {thaiDate(member.from)} <FactStamp recorded={member.recorded} />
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
