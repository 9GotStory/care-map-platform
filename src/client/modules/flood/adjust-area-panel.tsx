import type { AdjustFloodArea } from '@shared/schemas/flood-event';
import { sameArea } from '@shared/schemas/master-data';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { FailureMessage } from '@/components/shell/failure-message';
import { focusRing, primaryButtonClass } from '@/components/shell/form-controls';
import { FormSheet } from '@/components/shell/form-sheet';
import { LOADING } from '@/components/shell/loading-placeholder';
import { SaveFailure } from '@/components/shell/save-failure';
import { useFirstProblem } from '@/components/shell/use-first-problem';
import { READS_ONLY } from '@/lib/api';
import { failureCode, saveOutcomeOf } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { AreaPicker } from './area-picker';
import {
  lastChangeText,
  movedLines,
  UNANSWERED,
  useChangedSince,
  useReadEventAgain,
  type ChangeOutcome,
  type CoordinatedEvent,
} from './coordinated-event';
import {
  ADJUST_REFUSAL,
  isFinalRefusal,
  movementText,
  peopleText,
  reasonsFor,
} from './flood-labels';
import { adjustFloodArea, previewAdjustment, type AreaMovement } from './flood-queries';

/**
 * Adjusting an open event's area (Spec #2 stories 8 and 9), one button at a time: who would join
 * and leave, then, once that is of this area, the adjustment.
 */
export function AdjustAreaPanel({
  opened,
  onDone,
  onClose,
}: {
  /** The event as it stood when the panel was opened. */
  opened: CoordinatedEvent;
  onDone: (outcome: ChangeOutcome) => void;
  onClose: () => void;
}) {
  const id = useId();
  const { eventId } = opened;
  const readAgain = useReadEventAgain(eventId);
  const changedSince = useChangedSince(eventId);
  // What is chosen is told against this. It moves on only when the area turns out to have changed.
  const [from, setFrom] = useState(opened);
  const { coordination } = from;
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(opened.coordination.villageCodes),
  );
  const [problem, setProblem] = useState<string>();
  const stopped = useFirstProblem();

  /** Follows a request that may have been overtaken, or saved with its answer lost. */
  const catchUp = async (failure: unknown, { version, area }: AdjustFloodArea) => {
    const now = await changedSince(
      failure,
      'AREA_CHANGED',
      ({ coordination: { areaVersion } }) => areaVersion,
      version,
    );
    if (!now) return;
    if (!sameArea(now.coordination.villageCodes, area.villageCodes)) return setFrom(now);
    const changed = `ปรับพื้นที่${lastChangeText(now, 'area')}`;
    onDone({
      kind: 'already',
      ...(failureCode(failure) === undefined
        ? { what: UNANSWERED, details: ['พื้นที่ตอนนี้เป็นตามที่คุณเลือกแล้ว', changed] }
        : { what: 'มีคนปรับเป็นพื้นที่นี้ไปก่อนแล้ว', details: [changed] }),
    });
  };
  const preview = useMutation({
    networkMode: 'always',
    mutationFn: (adjustment: AdjustFloodArea) => previewAdjustment(eventId, adjustment),
    meta: READS_ONLY,
  });
  const save = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: (adjustment: AdjustFloodArea) => adjustFloodArea(eventId, adjustment),
    onSuccess: async ({ changedAt, moved }) => {
      await readAgain();
      onDone({
        kind: 'saved',
        text: `ปรับพื้นที่แล้ว: ${movementText(moved)} เมื่อ ${thaiDateTimeOfInstant(changedAt)}`,
      });
    },
    onError: catchUp,
  });

  // Counts speak only for the area they were set against, as well as the one asked of.
  const counted = preview.data && preview.variables.version === coordination.areaVersion;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (preview.isPending || save.isPending) return;
    const found =
      chosen.size === 0
        ? 'ต้องเหลืออย่างน้อย 1 หมู่บ้าน'
        : sameArea(coordination.villageCodes, [...chosen])
          ? 'พื้นที่ยังเหมือนเดิม เลือกเพิ่มหรือนำออกอย่างน้อย 1 หมู่บ้าน'
          : undefined;
    setProblem(found);
    if (found !== undefined) return stopped(event);
    save.reset();
    // Village by village, even where a subdistrict is chosen whole: one added to it since it was
    // read was never on the screen, so it is not taken in unseen.
    const adjustment = {
      area: { subdistrictCodes: [], villageCodes: [...chosen].sort() },
      version: coordination.areaVersion,
    };
    if (counted) save.mutate(adjustment);
    else preview.mutate(adjustment, { onError: catchUp });
  };

  /** What stands now, once the area turned out to have changed since the request was made. */
  const nowStands = ({ variables }: { variables: AdjustFloodArea | undefined }) =>
    variables && variables.version !== coordination.areaVersion
      ? `พื้นที่ตอนนี้คือ ${from.area} ปรับ${lastChangeText(from, 'area')} ตรวจสิ่งที่เลือก แล้วดูว่าใครเข้าใครออกอีกครั้ง`
      : undefined;
  return (
    <FormSheet
      title="ปรับพื้นที่เหตุการณ์"
      about={
        <p className="text-sm break-words text-mute">
          {from.name} · ตอนนี้: {from.area}
        </p>
      }
      fromTop
      busy={preview.isPending || save.isPending}
      submit={
        counted
          ? { label: 'ยืนยันปรับพื้นที่', describedBy: `${id}-moved`, className: primaryButtonClass }
          : { label: 'ดูว่าใครเข้าใครออก', busyLabel: LOADING, className: primaryButtonClass }
      }
      onClose={onClose}
      onSubmit={onSubmit}
      // Enter on a choice may ask for the preview, but only the button confirms.
      onKeyDown={(event) => {
        if (counted && event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault();
        }
      }}
    >
      <AreaPicker
        id={`${id}-area`}
        subdistricts={coordination.subdistricts}
        chosen={chosen}
        error={problem}
        onChange={(villages) => {
          // What is being saved is not changed under it.
          if (save.isPending) return;
          setChosen(villages);
          setProblem(undefined);
          // Counts, even ones still on their way, speak only for the area they were asked of.
          preview.reset();
          save.reset();
        }}
      />
      {counted && (
        <Movement
          id={`${id}-moved`}
          moved={movedLines(coordination, chosen)}
          movement={preview.data}
        />
      )}
      {preview.isError && (
        <PreviewFailure
          key={preview.submittedAt}
          failure={preview.error}
          nowStands={nowStands(preview)}
        />
      )}
      {save.isError && (
        <SaveFailure
          key={save.submittedAt}
          failure={save.error}
          reasons={reasonsFor(save.error, ADJUST_REFUSAL)}
          whenNotSaved={
            nowStands(save) ?? (isFinalRefusal(save.error) ? null : 'สิ่งที่เลือกยังอยู่ แก้ไขแล้วลองอีกครั้งได้')
          }
          whenUnsure={nowStands(save) ?? 'กดยืนยันอีกครั้งได้ ระบบจะบันทึกเพียงครั้งเดียว'}
        />
      )}
    </FormSheet>
  );
}

/** Counts that could not be made. Nothing was to be saved, so it is in ink, not red. */
function PreviewFailure({ failure, nowStands }: { failure: unknown; nowStands?: string }) {
  const outcome = saveOutcomeOf(failure, reasonsFor(failure, ADJUST_REFUSAL));
  const why = outcome.saved === 'no' ? outcome.reason : 'ไม่ได้รับคำตอบจากระบบ ลองอีกครั้ง';
  return (
    <FailureMessage
      tone="ink"
      what="ดูว่าใครเข้าใครออกไม่ได้"
      details={[why, ...(nowStands ? [nowStands] : [])]}
    />
  );
}

/**
 * What the adjustment moves and how many people with it (Spec #2 story 8). It takes the focus, so
 * it is read before it is confirmed.
 */
function Movement({
  id,
  moved,
  movement: { joining, leaving, leavingAwaiting },
}: {
  id: string;
  moved: readonly string[];
  movement: AreaMovement;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <section
      ref={panel}
      aria-labelledby={`${id}-title`}
      className="scroll-mb-24 space-y-2 rounded-xl border border-line p-3"
    >
      <h3
        ref={heading}
        id={`${id}-title`}
        tabIndex={-1}
        className={`w-fit rounded-[4px] font-bold ${focusRing}`}
      >
        ถ้าปรับพื้นที่นี้
      </h3>
      <div id={id} className="space-y-2 text-pretty break-words tabular-nums">
        <div className="text-sm">
          {moved.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <p>
          <b className="font-semibold">เข้ารายชื่อ {peopleText(joining)}</b>
          {joining === 0 && (
            <span className="block text-sm">
              <DataQualityTag>ไม่มีคนในทะเบียนเข้าเพิ่ม</DataQualityTag> ไม่ได้แปลว่าไม่มีคนเสี่ยง
            </span>
          )}
        </p>
        <p>
          <b className="font-semibold">ออกจากรายชื่อ {peopleText(leaving)}</b>
          {leavingAwaiting > 0 && (
            <span className="block font-semibold">
              ในคนที่ออก มี {peopleText(leavingAwaiting)}กำลังรออพยพ
            </span>
          )}
          {leaving > 0 && (
            <span className="block text-sm text-mute">สถานะการอพยพที่บันทึกไว้ยังอยู่ครบ</span>
          )}
        </p>
      </div>
    </section>
  );
}
