import { MAX_AREA_REASON_LENGTH, type AdjustEpisodeArea } from '@shared/schemas/pm25-episode';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { textareaClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { areaInForce, movedText, sameArea, type AreaInForce } from './area-in-force';
import { useReadEpisodeAgain } from './decision-save';
import { adjustEpisodeArea, episodeQueryOptions } from './episode-queries';
import { SAVE_AGAIN } from './follow-up-labels';
import { ADJUST_REFUSAL, savedText } from './pm25-labels';
import { Pm25Sheet } from './pm25-sheet';
import { SubdistrictChoices } from './subdistrict-choices';
import { useFirstProblem } from './use-first-problem';

/** The area is what was chosen, though this save was not seen to make it so. */
const ALREADY_SO = 'พื้นที่ตอนนี้เป็นตามที่คุณเลือกแล้ว ดูผู้ปรับและเหตุผลได้ในประวัติพื้นที่';

/** Adjusting an open episode's area with a reason (Spec #3 stories 25–27), in a Pm25Sheet. */
export function AdjustAreaPanel({
  episodeId,
  opened,
  onSaved,
  onClose,
}: {
  episodeId: string;
  /** The area as it stood when the panel was opened. */
  opened: AreaInForce;
  onSaved: (text: string) => void;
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
      onSaved(savedText(`ปรับพื้นที่แล้ว: ${sent.moved}`, changedAt, Date.now()));
    },
    onError: async (failure, { adjustment }) => {
      const code = failureCode(failure);
      if (code !== undefined && code !== 'AREA_CHANGED') return;
      await readAgain();
      const episode = queryClient.getQueryData(episodeQueryOptions(episodeId).queryKey);
      const inForce = episode && areaInForce(episode);
      if (!inForce || inForce.version === adjustment.version) return;
      if (sameArea(inForce.codes, adjustment.subdistrictCodes)) onSaved(ALREADY_SO);
      else setFrom(inForce);
    },
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    const found = {
      ...(chosen.size === 0
        ? { area: 'ต้องเหลืออย่างน้อย 1 ตำบล' }
        : moved === '' && { area: 'พื้นที่ยังเหมือนเดิม' }),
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
      ? `พื้นที่ตอนนี้คือ ${from.area} ตรวจสิ่งที่จะเพิ่มและนำออก แล้วบันทึกอีกครั้ง`
      : undefined;
  return (
    <Pm25Sheet
      title="ปรับพื้นที่เหตุการณ์"
      about={null}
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
            failureCode(save.error) === 'AREA_CHANGED'
              ? (nowStands ?? 'ยังอ่านพื้นที่ล่าสุดไม่ได้ กดบันทึกอีกครั้งเพื่อลองใหม่')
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
