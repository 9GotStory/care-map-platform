import { PM25_MODULE, PM25_SECTION_PATH } from '@shared/modules/pm25';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { RereadPage } from '@/components/shell/reread-page';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { outcomeOf, useDecision } from './decision-save';
import { DecisionNotice, EpisodeDecision } from './episode-decision';
import { AreaHistory, EpisodeArea } from './episode-area';
import { episodeQueryOptions, type Episode } from './episode-queries';
import { EpisodeCapsule } from './episode-status';
import { FollowUpList } from './follow-up-list';
import { PAGE_REFUSAL, UNNAMED_EPISODE } from './pm25-labels';
import { PROTECTION_HEADING_ID, PROTECTION_TITLE } from './protection-labels';
import { ProtectionSection } from './protection-section';
import { TriggeringReadings } from './triggering-readings';

/**
 * A PM2.5 Episode (Spec #3 stories 14–36): where it stands and what it was proposed on. While
 * it is open its follow-up list comes first, and how it began goes to the foot of the page.
 */
export function EpisodePage() {
  const { episodeId = '' } = useParams();
  // Another episode is another page: nothing typed or said of one is kept for the next.
  return <EpisodeRecord key={episodeId} episodeId={episodeId} />;
}

function EpisodeRecord({ episodeId }: { episodeId: string }) {
  const episode = useQuery(episodeQueryOptions(episodeId));
  const save = useDecision(episodeId);
  // What this reader was offered, kept after the server stops offering it: a form that was
  // open must say why it went.
  const [offered, setOffered] = useState<Episode['decision']>(null);
  const offeredNow = episode.data?.decision ?? null;
  if (offered === null && offeredNow !== null) setOffered(offeredNow);
  useDocumentTitle(episode.data?.name ?? UNNAMED_EPISODE);
  return (
    // The shell widens for an open episode, so that its list and map fit side by side (DESIGN.md, Layout).
    <section data-wide={episode.data?.status === 'confirmed' || undefined} className="space-y-5">
      <Link to={PM25_SECTION_PATH} className={smallLinkClass}>
        ‹ {PM25_MODULE.displayName}
      </Link>
      <RereadPage
        query={episode}
        title="โหลดเหตุการณ์ฝุ่น PM2.5 ไม่สำเร็จ"
        refusals={PAGE_REFUSAL}
        outdated={(readAt) => `หน้านี้อ่านเมื่อ ${readAt} สถานะอาจเปลี่ยนไปแล้ว`}
      >
        {(read) => {
          const outcome = offered ? outcomeOf(save, read.status) : undefined;
          const open = read.status === 'confirmed';
          return (
            <>
              <div className="space-y-1">
                <EpisodeHeading episode={read} />
                {open && (
                  <>
                    <EpisodeArea episode={read} />
                    {/* Past a follow-up list that may be long, above all on a phone. */}
                    <a href={`#${PROTECTION_HEADING_ID}`} className={smallLinkClass}>
                      ไปที่{PROTECTION_TITLE}
                    </a>
                  </>
                )}
              </div>
              {outcome && (
                <div className="max-w-3xl">
                  <DecisionNotice outcome={outcome} />
                </div>
              )}
              {open && (
                <FollowUpList
                  episodeId={episodeId}
                  confirmedAt={read.decidedAt ?? read.proposedAt}
                />
              )}
              {open && (
                <ProtectionSection
                  episodeId={episodeId}
                  confirmedAt={read.decidedAt ?? read.proposedAt}
                />
              )}
              <div className={`max-w-3xl space-y-5 ${open ? 'pt-3' : ''}`}>
                {open && <h2 className="text-title font-bold">ที่มาของเหตุการณ์</h2>}
                <EpisodeFacts episode={read} />
                <AreaHistory history={read.areaHistory} />
                <TriggeringReadings triggers={read.triggers} rules={read.rules} />
                {offered && !outcome && (
                  <EpisodeDecision
                    proposedCodes={read.subdistrictCodes}
                    offered={offered}
                    save={save}
                  />
                )}
              </div>
            </>
          );
        }}
      </RereadPage>
    </section>
  );
}

const EpisodeHeading = ({ episode: { name, status } }: { episode: Episode }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
    <h1 className={`min-w-0 break-words ${pageTitleClass}`}>{name ?? UNNAMED_EPISODE}</h1>
    <EpisodeCapsule status={status} />
  </div>
);

function EpisodeFacts({ episode }: { episode: Episode }) {
  const { status, area, proposedAt, decidedAt, decidedBy, dismissalReason } = episode;
  const dismissed = status === 'dismissed';
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-line bg-card p-4 tabular-nums sm:grid-cols-[auto_minmax(0,1fr)]">
      {/* An open episode's area stands under its name. */}
      {status !== 'confirmed' && (
        <Fact term={status === 'closed' ? 'พื้นที่' : 'พื้นที่ที่เสนอ'}>{area}</Fact>
      )}
      <Fact term="ระบบเสนอเมื่อ">{thaiDateTimeOfInstant(proposedAt)}</Fact>
      {decidedAt !== null && (
        <Fact term={dismissed ? 'ไม่ยืนยันเมื่อ' : 'ยืนยันเมื่อ'}>
          {thaiDateTimeOfInstant(decidedAt)} โดย{' '}
          {decidedBy ?? <NotRecorded>ไม่ทราบชื่อผู้ตัดสิน</NotRecorded>}
        </Fact>
      )}
      {dismissalReason !== null && <Fact term="เหตุผล">{dismissalReason}</Fact>}
    </dl>
  );
}

const Fact = ({ term, children }: { term: string; children: ReactNode }) => (
  <div className="grid gap-x-6 sm:col-span-2 sm:grid-cols-subgrid">
    <dt className="text-sm text-mute">{term} </dt>
    <dd className="min-w-0 text-pretty break-words whitespace-pre-line">{children}</dd>
  </div>
);
