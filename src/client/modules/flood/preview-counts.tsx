import type { DeclareFloodEvent } from '@shared/schemas/flood-event';
import { useEffect, useRef, type ReactNode } from 'react';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { focusRing } from '@/components/shell/form-controls';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import type { AreaPreview } from './flood-queries';

const countFormat = new Intl.NumberFormat('th-TH');

/**
 * What is about to be declared and what its area holds (Spec #2 story 2). What is not known
 * stands in a group of its own in the data-quality colour, so nothing here reads as "nobody
 * at risk". It takes the focus and the top of the screen, for on a phone it arrives below
 * the fold.
 */
export function PreviewCounts({
  preview,
  declaration,
}: {
  preview: AreaPreview;
  /** The name and start as the form has them now, unless something in it needs correcting. */
  declaration: DeclareFloodEvent | undefined;
}) {
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'start' });
  }, []);
  const { people, enrolled, medicalDevice } = preview;
  return (
    <section
      ref={panel}
      aria-labelledby="preview-title"
      className="scroll-mt-4 space-y-3 rounded-xl border border-line bg-card p-4"
    >
      <div className="space-y-0.5">
        <h2
          ref={heading}
          id="preview-title"
          tabIndex={-1}
          className={`rounded-[4px] text-title font-bold ${focusRing}`}
        >
          ในพื้นที่นี้
        </h2>
        <p className="text-sm text-pretty break-words text-mute">{preview.area}</p>
      </div>
      {people === 0 ? (
        <p className="text-pretty">
          <DataQualityTag>ยังไม่มีคนในทะเบียนที่อยู่ในพื้นที่นี้</DataQualityTag> ไม่ได้แปลว่าไม่มีคนเสี่ยง
          อาจยังไม่ได้ขึ้นทะเบียน จึงยังไม่รู้ว่ามีบ้านที่ยังไม่ประเมินกี่หลัง
        </p>
      ) : (
        <>
          <dl className={countsClass}>
            <Count label="คนในทะเบียน">
              <Figure value={people} unit="คน" />
            </Count>
            <Count label="อยู่ในโมดูลน้ำท่วม">
              {enrolled.people === 0 ? (
                <DataQualityTag>ยังไม่มีใครอยู่</DataQualityTag>
              ) : (
                <>
                  <Figure value={enrolled.people} unit="คน" />{' '}
                  <Figure value={enrolled.dwellings} unit="หลัง" />
                </>
              )}
            </Count>
            <Count label="พึ่งพาอุปกรณ์ทางการแพทย์">
              {/* Nobody on record, while some answers are missing, is not "nobody". */}
              {medicalDevice.dependent === 0 && medicalDevice.notRecorded > 0 ? (
                <DataQualityTag>ยังไม่มีที่บันทึกไว้</DataQualityTag>
              ) : (
                <Figure value={medicalDevice.dependent} unit="คน" />
              )}
            </Count>
          </dl>
          {/* DESIGN.md's data-quality count group: violet, dotted and outlined (Third Language Rule). */}
          <dl className={`${countsClass} rounded-xl border border-dq-line p-3 text-dq`}>
            <Count label="บ้านยังไม่ประเมิน" missing>
              <Figure value={preview.dwellingsNotAssessed} unit="หลัง" />
            </Count>
            <Count label="ไม่มีหน่วยรับผิดชอบ" missing>
              <Figure value={preview.unassigned} unit="คน" />
            </Count>
            <Count label="ยังไม่บันทึกอุปกรณ์" missing>
              <Figure value={medicalDevice.notRecorded} unit="คน" />
            </Count>
          </dl>
        </>
      )}
      <div className="border-t border-rule pt-3">
        {declaration && (
          <p className="text-pretty break-words tabular-nums">
            <b className="font-semibold">{declaration.name}</b> เริ่ม{' '}
            {thaiDateTimeOfInstant(declaration.startedAt)}
          </p>
        )}
        <p className="text-sm text-mute">เมื่อยืนยันแล้ว ทุกคนที่เข้าใช้ระบบจะเห็นเหตุการณ์นี้ทันที</p>
      </div>
    </section>
  );
}

const countsClass = 'grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3';

/** One labelled count; what is not known takes the dotted underline. */
function Count({
  label,
  missing = false,
  children,
}: {
  label: string;
  missing?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="text-label font-semibold">
        <span
          className={
            missing
              ? 'underline decoration-dq decoration-dotted decoration-[1.5px] underline-offset-4'
              : 'text-mute'
          }
        >
          {label}
        </span>{' '}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

const Figure = ({ value, unit }: { value: number; unit: string }) => (
  <span className="whitespace-nowrap tabular-nums">
    <span className="text-figure-phone font-bold sm:text-figure">{countFormat.format(value)}</span>{' '}
    <span className="text-(length:--text-secondary) font-medium">{unit}</span>
  </span>
);
