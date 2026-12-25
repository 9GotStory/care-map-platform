import { REGISTRY_MODULE, UNASSIGNED_QUEUE_PATH } from '@shared/modules/registry';
import type { Role } from '@shared/schemas/access';
import type { FrontendModuleManifest } from '../manifest';
import { ChangeStatusPage } from './change-status-page';
import { CorrectDeathPage } from './correct-death-page';
import { CorrectDwellingPage } from './correct-dwelling-page';
import { DistrictWorkPage } from './district-work-page';
import { MasterDataPage } from './master-data-page';
import { PeopleListPage } from './people-list-page';
import { peopleListWords } from './people-list-words';
import { PersonPage } from './person-page';
import { RecordDeathPage } from './record-death-page';
import { RecordAdlPage } from './record-adl-page';
import { AddCaregiverPage } from './add-caregiver-page';
import { RegisterPersonPage } from './register-person-page';
import { RelocatePersonPage } from './relocate-person-page';
import { ReturnToActivePage } from './return-to-active-page';
import { ReverseErrorPage } from './reverse-error-page';
import {
  DUPLICATE_QUEUE_PATH,
  REVIEW_QUEUE_PATH,
  TRANSFER_QUEUE_PATH,
  UNIT_TRANSFERS_PATH,
} from './review-address';
import { UnitTransfersPage } from './unit-transfers-page';
import {
  useDataQualityFigure,
  usePossibleDuplicatesFigure,
  useTransfersFigure,
  useUnassignedFigure,
} from './work-queue-queries';

/** Who works with Persons: Service Unit Staff and District Health Office Staff (ADR-0009). */
const PEOPLE_ROLES: readonly Role[] = ['service_unit_staff', 'district_health_office_staff'];

/** Who makes Transfer requests, and reads what became of them: Service Unit Staff only (#59). */
const UNIT_ROLES: readonly Role[] = ['service_unit_staff'];

/** Who works the งานของ สสอ. queues: District Health Office Staff only (Spec #4 story 4). */
const QUEUE_ROLES: readonly Role[] = ['district_health_office_staff'];

/** The registry's frontend manifest: master data (#9), then registering and finding Persons (#12). */
export const registryFrontend: FrontendModuleManifest = {
  moduleId: REGISTRY_MODULE.moduleId,
  navigation: [
    { to: '/people', label: (held) => peopleListWords(held).title, roles: PEOPLE_ROLES },
    { to: '/district-work', label: 'งานของ สสอ.', roles: QUEUE_ROLES },
    { to: '/master-data', label: 'ข้อมูลหลัก', roles: ['system_administrator'] },
  ],
  routes: [
    { path: '/people', element: <PeopleListPage />, roles: PEOPLE_ROLES },
    { path: '/people/new', element: <RegisterPersonPage />, roles: PEOPLE_ROLES },
    { path: UNIT_TRANSFERS_PATH, element: <UnitTransfersPage />, roles: UNIT_ROLES },
    { path: '/person', element: <PersonPage />, roles: PEOPLE_ROLES },
    { path: '/person/relocation', element: <RelocatePersonPage />, roles: PEOPLE_ROLES },
    { path: '/person/dwelling-correction', element: <CorrectDwellingPage />, roles: PEOPLE_ROLES },
    { path: '/person/adl-assessment', element: <RecordAdlPage />, roles: PEOPLE_ROLES },
    { path: '/person/death', element: <RecordDeathPage />, roles: PEOPLE_ROLES },
    { path: '/person/death-correction', element: <CorrectDeathPage />, roles: QUEUE_ROLES },
    { path: '/person/registration-status', element: <ChangeStatusPage />, roles: PEOPLE_ROLES },
    { path: '/person/return-to-active', element: <ReturnToActivePage />, roles: PEOPLE_ROLES },
    { path: '/person/error-reversal', element: <ReverseErrorPage />, roles: QUEUE_ROLES },
    { path: '/person/caregiver', element: <AddCaregiverPage />, roles: PEOPLE_ROLES },
    { path: '/district-work', element: <DistrictWorkPage />, roles: QUEUE_ROLES },
    { path: '/master-data', element: <MasterDataPage />, roles: ['system_administrator'] },
  ],
  // Service Unit Staff start the day on their unit's people (information architecture §2).
  roleHomes: [{ role: 'service_unit_staff', element: <PeopleListPage /> }],
  // The size of each built queue on the district overview, opening its tab (Spec #4 story 3).
  homeTiles: [
    {
      key: 'unassigned',
      label: 'ยังไม่มีหน่วยรับผิดชอบ',
      unit: 'คน',
      to: UNASSIGNED_QUEUE_PATH,
      useFigure: useUnassignedFigure,
    },
    {
      key: 'data-quality',
      label: 'ทบทวนคุณภาพข้อมูล',
      unit: 'รายการ',
      to: REVIEW_QUEUE_PATH,
      useFigure: useDataQualityFigure,
    },
    {
      key: 'duplicates',
      label: 'อาจซ้ำกัน',
      unit: 'คู่',
      to: DUPLICATE_QUEUE_PATH,
      useFigure: usePossibleDuplicatesFigure,
    },
    {
      key: 'transfers',
      label: 'คำขอโอน',
      unit: 'คำขอ',
      to: TRANSFER_QUEUE_PATH,
      useFigure: useTransfersFigure,
    },
  ],
  personPageSections: [],
};
