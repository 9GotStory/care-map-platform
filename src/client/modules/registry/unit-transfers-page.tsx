import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { focusRing } from '@/components/shell/form-controls';
import { Pager } from '@/components/shell/pager';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { RereadButton } from '@/components/shell/page-read-state';
import { RereadPage } from '@/components/shell/reread-page';
import { SavedNotice } from '@/components/shell/saved-notice';
import { thaiDateOfInstant, thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageInAddress } from '@/lib/use-page-in-address';
import { wayBackState } from '@/lib/way-back';
import { ItemStateMark } from './item-state';
import { CANCELLED_BECAUSE, ENDED, ITEM_OUTCOME_WORD, settledText } from './item-text';
import { PendingTransfer } from './open-items';
import { usePeopleListWords } from './people-list-words';
import { UNIT_TRANSFERS_PATH, UNIT_TRANSFERS_TITLE } from './review-address';
import { WithdrawTransfer } from './transfer-withdrawal';
import { unitTransfersQueryOptions, type UnitTransfer } from './unit-transfer-queries';

/**
 * The Transfer requests a unit made and what became of each (Spec #4 story 115; #59), those that
 * wait first. It is where the unit reads the office's answer about a Person whose page an
 * approval closed to it.
 */
export function UnitTransfersPage() {
  useDocumentTitle(UNIT_TRANSFERS_TITLE);
  const { title: listTitle } = usePeopleListWords();
  const [page, setPage] = usePageInAddress();
  const list = useQuery(unitTransfersQueryOptions(page));
  const [withdrawn, setWithdrawn] = useState<{ key: number; fullName: string } | null>(null);
  return (
    <section className="max-w-3xl space-y-4">
      <div className="space-y-1">
        <Link to="/people" className={smallLinkClass}>
          ‹ {listTitle}
        </Link>
        <h1 className={pageTitleClass}>{UNIT_TRANSFERS_TITLE}</h1>
        <p className="text-sm text-pretty text-mute">คำขอที่หน่วยนี้ส่งให้ สสอ. ตัดสิน และผลของแต่ละคำขอ</p>
      </div>
      {withdrawn && (
        <SavedNotice key={withdrawn.key}>
          <span className="min-w-0 flex-1 text-pretty break-words">
            ถอนคำขอโอนแล้ว: {withdrawn.fullName}
          </span>
        </SavedNotice>
      )}
      <RereadPage
        query={list}
        title="โหลดคำขอโอนไม่สำเร็จ"
        refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูคำขอโอนของหน่วย' }}
        outdated={(readAt) => `รายการนี้อ่านเมื่อ ${readAt} อาจมีคำขอที่ตัดสินไปแล้ว`}
      >
        {({ requests, hasMore }) => (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <p className="text-sm text-mute tabular-nums">
                ข้อมูลเมื่อ {thaiDateTimeOfInstant(new Date(list.dataUpdatedAt).toISOString())}
              </p>
              <p role="status" className="sr-only">
                {list.isFetching ? 'กำลังโหลดคำขอ' : `โหลดคำขอหน้า ${page} แล้ว`}
              </p>
              <RereadButton reading={list.isFetching} readAgain={() => void list.refetch()}>
                โหลดใหม่
              </RereadButton>
            </div>
            {requests.length === 0 && <NoneMade page={page} />}
            <Requests
              title={WAITS}
              requests={requests.filter(({ outcome }) => outcome === null)}
              page={page}
              onWithdrawn={(fullName) =>
                setWithdrawn((before) => ({ key: (before?.key ?? 0) + 1, fullName }))
              }
            />
            <Requests
              title={ENDED}
              requests={requests.filter(({ outcome }) => outcome !== null)}
              page={page}
            />
            <Pager
              page={page}
              hasMore={hasMore}
              turning={list.isPlaceholderData}
              turnTo={(next) => {
                setWithdrawn(null);
                setPage(next);
              }}
            />
          </>
        )}
      </RereadPage>
    </section>
  );
}

/** What a request waits for, over those that wait. */
const WAITS = 'รอ สสอ. ตัดสิน';

/** The requests of this page that wait, or that ended; nothing when there is none. */
function Requests({
  title,
  requests,
  page,
  onWithdrawn = () => undefined,
}: {
  title: string;
  requests: readonly UnitTransfer[];
  page: number;
  onWithdrawn?: (fullName: string) => void;
}) {
  const id = useId();
  if (requests.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 id={id} className="text-title font-bold">
        {title}
      </h2>
      <ul
        aria-labelledby={id}
        className="divide-y divide-rule rounded-xl border border-line bg-card tabular-nums"
      >
        {requests.map((request) => (
          // Never by the handle, which is another on every read: a reason being typed would go.
          <li key={`${request.openedAt} ${request.fullName}`} className="space-y-1 px-4 py-3">
            <Request
              request={request}
              page={page}
              onWithdrawn={() => onWithdrawn(request.fullName)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Request({
  request,
  page,
  onWithdrawn,
}: {
  request: UnitTransfer;
  page: number;
  onWithdrawn: () => void;
}) {
  const { handle, fullName, personHandle, receivingUnit, openedAt, outcome } = request;
  const path = page === 1 ? UNIT_TRANSFERS_PATH : `${UNIT_TRANSFERS_PATH}?page=${page}`;
  const asked = <span className="text-sm text-mute">ขอเมื่อ {thaiDateOfInstant(openedAt)}</span>;
  return (
    <>
      <p className="flex min-h-11 items-center font-semibold break-words max-sm:text-title sm:min-h-0">
        {personHandle === null ? (
          fullName
        ) : (
          <Link
            to={`/person#${personHandle}`}
            state={wayBackState({ path, label: UNIT_TRANSFERS_TITLE })}
            className={`flex min-h-11 min-w-0 items-center rounded-[4px] text-flood underline underline-offset-4 sm:min-h-0 ${focusRing}`}
          >
            {fullName}
          </Link>
        )}
      </p>{' '}
      {outcome === null ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <PendingTransfer to={receivingUnit.name} /> {asked}{' '}
          <WithdrawTransfer request={handle} about={fullName} onWithdrawn={onWithdrawn} />
        </div>
      ) : (
        <>
          <p>
            ขอโอนไป <span className="font-semibold">{receivingUnit.name}</span> {asked}
          </p>{' '}
          <Outcome outcome={outcome} />
        </>
      )}
    </>
  );
}

type Ended = NonNullable<UnitTransfer['outcome']>;

/** How each outcome is drawn, so that a refusal is not skimmed as an approval. */
const DRAWN_AS = {
  approved: 'resolved',
  rejected: 'refused',
  withdrawn: 'ended',
  cancelled: 'ended',
} as const satisfies Record<Ended['kind'], string>;

/** What became of a request, when, and why. */
function Outcome({ outcome }: { outcome: Ended }) {
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <ItemStateMark
          state="resolved"
          word={ITEM_OUTCOME_WORD[outcome.kind]}
          drawn={DRAWN_AS[outcome.kind]}
        />{' '}
        <span className="text-mute">
          {settledText(outcome.kind).since} {thaiDateOfInstant(outcome.at)}
        </span>
      </p>{' '}
      <p className="text-sm text-pretty break-words whitespace-pre-line">{whyText(outcome)}</p>
    </>
  );
}

const whyText = ({ kind, reason, cancelledBecause }: Ended) =>
  cancelledBecause === null
    ? `${kind === 'withdrawn' ? 'เหตุผลที่ถอน' : 'เหตุผลของ สสอ.'}: ${reason}`
    : `สาเหตุ: ${CANCELLED_BECAUSE[cancelledBecause]}`;

const NoneMade = ({ page }: { page: number }) => (
  <div className="max-w-xl rounded-xl border border-line bg-card p-6">
    <p className="font-semibold">{page > 1 ? 'หน้านี้ไม่มีคำขอแล้ว' : 'หน่วยนี้ยังไม่เคยขอโอน'}</p>
    <p className="mt-1 text-sm text-pretty text-mute">
      {page > 1 ? 'กลับไปหน้าก่อนเพื่อดูคำขอที่เหลือ' : 'ขอโอนได้จากหน้าบุคคล ในส่วน “หน่วยรับผิดชอบ”'}
    </p>
  </div>
);
