import { sameArea } from '@shared/schemas/master-data';
import { MAX_AREA_REASON_LENGTH, type AdjustEpisodeArea } from '@shared/schemas/pm25-episode';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { textareaClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { areaInForce, movedText, type AreaInForce } from './area-in-force';
import { useReadEpisodeAgain } from './decision-save';
import { adjustEpisodeArea, episodeQueryOptions } from './episode-queries';
import { SAVE_AGAIN } from './follow-up-labels';
import { ADJUST_REFUSAL, NOT_SERVED, savedText } from './pm25-labels';
import { Pm25Sheet } from './pm25-sheet';
import { SubdistrictChoices } from './subdistrict-choices';
import { useFirstProblem } from '@/components/shell/use-first-problem';

/** How the panel ended by itself: with the area as it was chosen. */
export type AreaOutcome =
  | { kind: 'saved'; text: string }
  /** A colleague had already made the same change, so nothing of this one was saved. */
  | { kind: 'overtaken'; changed: string }
  /** No answer came, and the area turned out to be as chosen. */
  | { kind: 'unanswered'; changed: string };

/** Refusals that sending the same again cannot mend. */
const FINAL = new Set([
  'FORBIDDEN',
  'EPISODE_NOT_FOUND',
  'EPISODE_NOT_OPEN',
  ...Object.keys(NOT_SERVED),
]);

/** Adjusting an open episode's area with a reason (Spec #3 stories 25–27), in a Pm25Sheet. */
export function AdjustAreaPanel({
  episodeId,
  name,
  opened,
  onDone,
  onClose,
}: {
  episodeId: string;
  /** The episode's name. */
  name: string;
  /** The area as it stood when the panel was opened. */
  opened: AreaInForce;
  onDone: (outcome: AreaOutcome) => void;
  onClose: () => void;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const readAgain = useReadEpisodeAgain();
  // What is chosen is told against this. It moves on only after a save that did not go through.
  const [from, setFrom] = useState(opened);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(from.codes));
  const [reason, setReason] = useState('');
  const [problems, setProblems] = useState<{ area?: string; reason?: string }>({});
  const stopped = useFirstProblem();
  const moved = movedText(from, chosen);
  const narrower = from.codes.some((code) => !chosen.has(code));
  const save = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: ({ adjustment }: { adjustment: AdjustEpisodeArea; moved: string }) =>
      adjustEpisodeArea(episodeId, adjustment),
    onSuccess: async ({ changedAt }, sent) => {
      await readAgain();
      onDone({
        kind: 'saved',
        text: savedText(`ปรับพื้นที่แล้ว: ${sent.moved}`, changedAt, Date.now()),
      });
    },
    onError: async (failure, { adjustment }) => {
      const code = failureCode(failure);
      const mayHaveMoved =
        code === undefined || code === 'AREA_CHANGED' || code === 'EPISODE_NOT_OPEN';
      if (!mayHaveMoved) return;
      await readAgain();
      const episode = queryClient.getQueryData(episodeQueryOptions(episodeId).queryKey);
      const inForce = episode && areaInForce(episode);
      if (!inForce || inForce.version === adjustment.version) return;
      if (!sameArea(inForce.codes, adjustment.subdistrictCodes)) setFrom(inForce);
      else onDone({ kind: code ? 'overtaken' : 'unanswered', changed: inForce.changed });
    },
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    const found = {
      ...(chosen.size === 0
        ? { area: 'ต้องเหลืออย่างน้อย 1 ตำบล' }
        : moved === '' && { area: 'พื้นที่ยังเหมือนเดิม เลือกเพิ่มหรือนำออกอย่างน้อย 1 ตำบล' }),
      ...(reason.trim() === '' && { reason: 'ระบุเหตุผลที่ปรับพื้นที่' }),
    };
    setProblems(found);
    if (Object.keys(found).length > 0) stopped(event);
    else {
      save.mutate({
        adjustment: {
          subdistrictCodes: [...chosen].sort(),
          reason: reason.trim(),
          version: from.version,
        },
        moved,
      });
    }
  };
  // Said once the area turned out to have changed since the save was made.
  const nowStands =
    save.isError && save.variables.adjustment.version !== from.version
      ? `ตรวจสิ่งที่จะเพิ่มและนำออก แล้วบันทึกอีกครั้ง พื้นที่ตอนนี้คือ ${from.area} ${from.changed}`
      : undefined;
  const refused = save.isError ? failureCode(save.error) : undefined;
  return (
    <Pm25Sheet
      title="ปรับพื้นที่เหตุการณ์"
      about={
        <p className="text-sm break-words text-mute">
          {name} · ตอนนี้: {from.area}
        </p>
      }
      saving={save.isPending}
      onClose={onClose}
      onSubmit={onSubmit}
      saveDescribedBy={`${id}-moved`}
    >
      <SubdistrictChoices
        id={`${id}-area`}
        legend="พื้นที่"
        subdistricts={from.subdistricts}
        chosen={chosen}
        error={problems.area}
        onChange={(area) => {
          setChosen(area);
          setProblems({ ...problems, area: undefined });
        }}
      />
      <Field id={`${id}-reason`} label="เหตุผล" error={problems.reason}>
        {(control) => (
          <textarea
            {...control}
            value={reason}
            maxLength={MAX_AREA_REASON_LENGTH}
            onChange={(event) => {
              setReason(event.target.value);
              setProblems({ ...problems, reason: undefined });
            }}
            className={`${textareaClass} ${invalidControl}`}
          />
        )}
      </Field>
      {save.isError && (
        <SaveFailure
          key={save.submittedAt}
          failure={save.error}
          reasons={ADJUST_REFUSAL}
          whenNotSaved={
            refused === 'AREA_CHANGED'
              ? (nowStands ?? 'ยังอ่านพื้นที่ล่าสุดไม่ได้ กดบันทึกอีกครั้งเพื่อลองใหม่')
              : refused !== undefined && FINAL.has(refused)
                ? null
                : undefined
          }
          whenUnsure={nowStands ?? SAVE_AGAIN}
        />
      )}
      <p id={`${id}-moved`} className="text-sm text-pretty break-words">
        {moved && <span className="block font-semibold">{moved}</span>}{' '}
        {narrower && <span className="text-mute">บันทึกการติดตามที่ทำไว้ยังอยู่ครบ</span>}
      </p>
    </Pm25Sheet>
  );
}
