import {
  useQuery,
  useQueryClient,
  type MutationCacheNotifyEvent,
  type QueryCacheNotifyEvent,
} from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Route, Routes } from 'react-router';
import { DistrictOverview } from '@/components/shell/district-overview';
import { EnglishWords } from '@/components/shell/english-words';
import { EventHome } from '@/components/shell/event-home';
import { LoadingPlaceholder } from '@/components/shell/loading-placeholder';
import { NotFoundPage } from '@/components/shell/not-found-page';
import { OpenEventAnnouncer, OpenEventStrip } from '@/components/shell/open-event-strip';
import { pageTitleClass } from '@/components/shell/page-style';
import { SyntheticDataLabel } from '@/components/shell/synthetic-data-label';
import { AccountPage } from '@/features/accounts/account-page';
import { AccountsPage } from '@/features/accounts/accounts-page';
import { NewAccountPage } from '@/features/accounts/new-account-page';
import { AuditViewerPage } from '@/features/audit/audit-viewer-page';
import { ModuleActivationPage } from '@/features/modules/module-activation-page';
import { linkClass, primaryButtonClass } from '@/components/shell/form-controls';
import type { DistrictHealthOffice } from '@shared/schemas/district-health-office';
import { homeRoleOf, type RoleAssignment } from '@shared/schemas/access';
import { useOpenEvents, type OpenEvents } from '@/features/open-events/queries';
import { DistrictHealthOfficeContext } from '@/features/session/district-health-office';
import {
  SessionLoadError,
  sessionQueryOptions,
  showsSyntheticDataLabel,
  type Session,
} from '@/features/session/queries';
import { SessionEndedError, type SessionEnd } from '@/lib/api';
import { useDocumentTitle } from '@/lib/use-document-title';
import { FRONTEND_MODULES } from '@/modules';
import { PersonPageSections } from '@/modules/person-page-sections';
import { activatedManifests, isForRoles, type FrontendModuleManifest } from '@/modules/manifest';

/** Cloudflare Access ends the session at this address. */
const SIGN_OUT_URL = '/cdn-cgi/access/logout';

/** When any screen's request finds the session has ended, the whole shell says so, as `/api/me` would. */
function useSessionEnd() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const onEvent = (event: QueryCacheNotifyEvent | MutationCacheNotifyEvent) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      const { error } = event.action;
      if (!(error instanceof SessionEndedError)) return;
      const unsaved = 'mutation' in event && !event.mutation.meta?.readsOnly;
      const end: SessionEnd = unsaved ? { ...error.end, unsaved } : error.end;
      queryClient.setQueryData(sessionQueryOptions.queryKey, end);
      // Nothing read under the ended session is shown again without a fresh, audited read.
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== sessionQueryOptions.queryKey[0],
      });
    };
    const stops = [
      queryClient.getQueryCache().subscribe(onEvent),
      queryClient.getMutationCache().subscribe(onEvent),
    ];
    return () => stops.forEach((stop) => stop());
  }, [queryClient]);
}

/** The office this deployment serves, by the last answer that named it: an expired session names none. */
function useDistrictHealthOffice(
  session: Session | undefined,
  error: Error | null,
): DistrictHealthOffice | undefined {
  const [known, setKnown] = useState<DistrictHealthOffice>();
  const ofSession = session?.kind === 'session-expired' ? undefined : session?.districtHealthOffice;
  const told =
    ofSession ?? (error instanceof SessionLoadError ? error.districtHealthOffice : undefined);
  if (told && told !== known) setKnown(told);
  return told ?? known;
}

export function App({
  modules = FRONTEND_MODULES,
}: {
  /** The registered frontend manifests; tests add the example Module (OI-40). */
  modules?: readonly FrontendModuleManifest[];
}) {
  useSessionEnd();
  const session = useQuery(sessionQueryOptions);
  const data = session.data;
  const office = useDistrictHealthOffice(data, session.error);
  const showLabel = showsSyntheticDataLabel(data);
  // Only a signed-in user is told of open events.
  const signedIn = data?.kind === 'signed-in';
  const openEvents = useOpenEvents({ enabled: signedIn });
  const hasStrip = openEvents.entries.length > 0 || openEvents.knowledge !== 'all';

  return (
    <div className="min-h-screen bg-paper text-ink [--shell-width:64rem] has-data-wide:beside:[--shell-width:82rem]">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-(--shell-width) items-center gap-4 px-4 py-3">
          <div className="leading-tight whitespace-nowrap">
            <span
              lang="en"
              className="block text-wordmark-phone font-bold tracking-[-0.01em] sm:text-wordmark"
            >
              Care Map
            </span>
            {/* The line keeps its height until the office is known. */}
            <span className="block text-label text-mute">{office?.shortName ?? '\u00a0'}</span>
          </div>
          <div className="ml-auto flex items-center gap-3 text-sm whitespace-nowrap sm:gap-4">
            {data?.kind === 'signed-in' && (
              <span className="hidden font-medium sm:inline">{data.displayName}</span>
            )}
            <a
              href={SIGN_OUT_URL}
              className={`inline-flex min-h-11 items-center sm:min-h-0 ${linkClass}`}
            >
              ออกจากระบบ
            </a>
            {showLabel && !hasStrip && <SyntheticDataLabel />}
          </div>
        </div>
      </header>
      {hasStrip && <OpenEventStrip openEvents={openEvents} syntheticDataLabel={showLabel} />}
      {signedIn && (
        <OpenEventAnnouncer entries={openEvents.entries} knowledge={openEvents.knowledge} />
      )}

      <main className="mx-auto max-w-(--shell-width) px-4 py-8">
        {session.isPending && <LoadingPlaceholder />}
        {session.isError && (
          <Notice role="alert" title="เปิด Care Map ไม่สำเร็จ">
            ลองโหลดหน้านี้ใหม่ หากยังไม่ได้ ให้ติดต่อ
            {office?.name ?? 'สำนักงานสาธารณสุขอำเภอ'}
          </Notice>
        )}
        {data && (
          <DistrictHealthOfficeContext value={office}>
            <SessionView session={data} modules={modules} openEvents={openEvents} />
          </DistrictHealthOfficeContext>
        )}
      </main>
    </div>
  );
}

/** The sign-in ended as something was being saved: the screen that held it is gone, so it is said here. */
const NotSaved = () => <p className="font-semibold">สิ่งที่เพิ่งกดบันทึกยังไม่ได้บันทึก</p>;

function SessionView({
  session,
  modules,
  openEvents,
}: {
  session: Session;
  modules: readonly FrontendModuleManifest[];
  openEvents: OpenEvents;
}) {
  switch (session.kind) {
    case 'signed-in':
      return (
        <SignedInShell
          roles={session.roles}
          permissionSets={session.permissionSets}
          modules={activatedManifests(modules, session.activatedModules)}
          openEvents={openEvents}
        />
      );
    case 'not-approved':
      return (
        <Notice title="บัญชีนี้ยังใช้ Care Map ไม่ได้">
          {session.unsaved && <NotSaved />}
          <p>กรุณาติดต่อ{session.districtHealthOffice.name} และแจ้งรหัสอ้างอิงนี้ เพื่อให้ผู้ดูแลระบบเปิดบัญชีให้</p>
          <p className="mt-4 text-label text-mute">รหัสอ้างอิงการเข้าสู่ระบบ</p>
          <p className="text-xl font-bold tabular-nums sm:text-2xl">{session.signInReference}</p>
        </Notice>
      );
    case 'session-expired':
      return (
        <Notice title="การเข้าสู่ระบบหมดอายุแล้ว">
          {session.unsaved && <NotSaved />}
          <p>เข้าสู่ระบบอีกครั้งเพื่อกลับมาที่หน้านี้</p>
          <button
            type="button"
            onClick={() => window.location.assign(window.location.href)}
            className={`mt-4 ${primaryButtonClass}`}
          >
            เข้าสู่ระบบอีกครั้ง
          </button>
        </Notice>
      );
  }
}

/** The home while no Module draws one for the user's role. */
function EmptyHome() {
  useDocumentTitle('หน้าแรก');
  return <p className="text-mute">ยังไม่มีงานในหน้านี้ เมนูของแต่ละงานจะเพิ่มเข้ามาภายหลัง</p>;
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded-[4px] font-semibold text-flood hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flood sm:min-h-0 ${isActive ? 'underline underline-offset-4' : ''}`;

function SignedInShell({
  roles,
  permissionSets,
  modules,
  openEvents,
}: {
  roles: readonly RoleAssignment[];
  permissionSets: readonly string[];
  /** Activated Modules only. */
  modules: readonly FrontendModuleManifest[];
  openEvents: OpenEvents;
}) {
  const held = roles.map((assignment) => assignment.role);
  const home = homeRoleOf(roles);
  const managesAccounts = held.includes('system_administrator');
  const canReadAuditLog = permissionSets.includes('audit_viewer');
  const approvesModules = permissionSets.includes('module_activation_approver');
  const emptyHome = <EmptyHome />;
  const moduleLinks = modules
    .flatMap((manifest) => manifest.navigation)
    .filter((link) => isForRoles(link, held));
  const personPageSections = modules
    .flatMap((manifest) => manifest.personPageSections)
    .filter((section) => isForRoles(section, held));
  const homeTiles = modules.flatMap((manifest) => manifest.homeTiles);
  const overviewSections = modules.flatMap((manifest) => manifest.overviewSections ?? []);
  const moduleHome = modules
    .flatMap((manifest) => manifest.roleHomes ?? [])
    .find((entry) => entry.role === home)?.element;
  const homeOfRole = {
    district_health_office_staff: (
      <DistrictOverview openEvents={openEvents} tiles={homeTiles} sections={overviewSections} />
    ),
    system_administrator: <AccountsPage />,
    // Only a unit's home gives way to an open event's list; the server marks no event for the others.
    service_unit_staff: (
      <EventHome
        openEvents={openEvents}
        modules={modules}
        unitList={moduleHome}
        otherwise={emptyHome}
      />
    ),
  };
  const roleHome = home ? homeOfRole[home] : emptyHome;
  return (
    <div className="space-y-6">
      {(moduleLinks.length > 0 || managesAccounts || canReadAuditLog || approvesModules) && (
        <nav aria-label="เมนู" className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {moduleLinks.map((link) => (
            <NavLink key={link.to} to={link.to} className={navLinkClass}>
              {typeof link.label === 'string' ? link.label : link.label(held)}
            </NavLink>
          ))}
          {managesAccounts && (
            <NavLink to="/accounts" className={navLinkClass}>
              บัญชีผู้ใช้
            </NavLink>
          )}
          {canReadAuditLog && (
            <NavLink to="/audit" className={navLinkClass}>
              บันทึกการตรวจสอบ
            </NavLink>
          )}
          {approvesModules && (
            <NavLink to="/modules" className={navLinkClass}>
              การเปิดใช้โมดูล
            </NavLink>
          )}
        </nav>
      )}
      <PersonPageSections value={personPageSections}>
        <Routes>
          {managesAccounts && (
            <>
              <Route path="/accounts" element={<AccountsPage />} />
              <Route path="/accounts/new" element={<NewAccountPage />} />
              <Route path="/accounts/:userId" element={<AccountPage />} />
            </>
          )}
          {canReadAuditLog && <Route path="/audit" element={<AuditViewerPage />} />}
          {approvesModules && <Route path="/modules" element={<ModuleActivationPage />} />}
          {modules.flatMap((manifest) =>
            manifest.routes
              .filter((route) => isForRoles(route, held))
              .map((route) => <Route key={route.path} path={route.path} element={route.element} />),
          )}
          <Route path="/" element={roleHome} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </PersonPageSections>
    </div>
  );
}

function Notice({ title, children, role }: { title: string; children: ReactNode; role?: 'alert' }) {
  useDocumentTitle(title);
  return (
    <section role={role} className="max-w-xl rounded-xl border border-line bg-card p-6">
      <h1 className={`mb-2 ${pageTitleClass}`}>
        <EnglishWords>{title}</EnglishWords>
      </h1>
      <div className="text-ink">{children}</div>
    </section>
  );
}
