import { Hono } from 'hono';
import {
  ADL_ASSESSMENT_MARKED_IN_ERROR,
  ADL_ASSESSMENT_RECORDED,
  CARE_NETWORK_CHANGED,
  CARE_RESPONSIBILITY_CHANGED,
  CONTACT_NUMBERS_CHANGED,
  DATA_DISPOSITION_STARTED,
  DATA_QUALITY_ITEM_RESOLVED,
  DEATH_CONFIRMED,
  DEATH_CORRECTED,
  DEATH_REPORTED,
  DWELLING_CORRECTED,
  MASTER_DATA_CHANGED,
  MEDICAL_DEVICE_DEPENDENCY_CHANGED,
  MEMBERSHIP_ENDED,
  MEMBERSHIP_REQUEST_DECIDED,
  MEMBERSHIP_STARTED,
  PERSON_REGISTERED,
  PERSON_RELOCATED,
  POSSIBLE_DUPLICATE_RESOLVED,
  REGISTRATION_STATUS_CHANGED,
  REGISTRY_BOUNDARIES_PATH,
  REGISTRY_DISPOSITIONS_PATH,
  REGISTRY_DWELLINGS_PATH,
  REGISTRY_MASTER_DATA_PATH,
  REGISTRY_MODULE,
  REGISTRY_PEOPLE_PATH,
  REGISTRY_REGISTRATION_OPTIONS_PATH,
  REGISTRY_TRANSFER_REQUESTS_PATH,
  REGISTRY_WORK_QUEUES_PATH,
  RESIDENCE_ENDED,
  RESIDENCE_RESTORED,
  SUPPORTING_CARE_UNIT_ENDED,
  SUPPORTING_CARE_UNIT_RESTORED,
  TEMPORARY_REASON_ENDED,
  TRANSFER_REQUEST_RESOLVED,
  TRANSFER_REQUESTED,
} from '@shared/modules/registry';
import { VILLAGE_LOCATION_MISMATCH } from '@shared/schemas/data-quality';
import type { AppEnv } from '../../platform/http/app-env';
import type { BackendModuleManifest } from '../../platform/modules/manifest';
import { registryContract } from './contract/registry-contract';
import { dispositionRoutes } from './disposition/disposition-routes';
import { dispositionStands, finishDispositions } from './disposition/finish-dispositions';
import {
  DECLARED_RETENTION_POLICIES,
  type DataRetentionPolicy,
} from './disposition/retention-policy';
import { boundaryRoutes } from './master-data/boundary-routes';
import { masterDataRoutes } from './master-data/master-data-routes';
import { dwellingRoutes } from './people/dwelling-routes';
import { personRoutes } from './people/person-routes';
import { registrationOptionsRoutes } from './people/registration-options-routes';
import { deathStands } from './people/vital-status-repository';
import { REGISTRY_PERMISSIONS } from './permissions';
import { REGISTRY_CONTRACT } from './public-contract';
import { unitTransferRoutes } from './transfers/unit-transfer-routes';
import { workQueueRoutes } from './work-queues/work-queue-routes';

/**
 * The Vulnerable Person Registry as the Core Module. It is subject to the same
 * activation as any other Module and starts Not Activated. Its tables, routes
 * and contracts arrive with its tickets: master data first (#9), then #12 onwards. It disposes
 * of a Person's data under the retention policies it is given (#25).
 */
export const createRegistryModule = (
  retentionPolicies: readonly DataRetentionPolicy[] = DECLARED_RETENTION_POLICIES,
): BackendModuleManifest => ({
  ...REGISTRY_MODULE,
  dependencies: [],
  publicContracts: [{ contractId: REGISTRY_CONTRACT, provide: registryContract }],
  ownedTables: {
    prefix: 'registry_',
    tables: [
      'registry_subdistrict',
      'registry_subdistrict_version',
      'registry_village',
      'registry_village_version',
      'registry_service_unit',
      'registry_service_unit_version',
      'registry_service_area_version',
      'registry_service_area_village',
      'registry_person',
      'registry_person_identity_version',
      'registry_recorded_age_version',
      'registry_national_id_answer_version',
      'registry_dwelling',
      'registry_dwelling_address_version',
      'registry_residence_version',
      'registry_residence_end',
      'registry_adl_assessment',
      'registry_adl_assessment_error',
      'registry_vulnerability_membership_version',
      'registry_care_responsibility_version',
      'registry_registration_status_version',
      'registry_vital_status_version',
      'registry_data_quality_review_item',
      'registry_work_item',
      'registry_work_item_resolution',
      'registry_not_same_mark',
      'registry_alias',
      'registry_care_network_member',
      'registry_care_network_member_end',
      'registry_primary_caregiver_version',
      'registry_none_fact_version',
      'registry_device_dependency',
      'registry_device_dependency_end',
      'registry_contact_number',
      'registry_contact_number_end',
      'registry_transfer_request',
      'registry_transfer_outcome',
      'registry_supporting_care_unit',
      'registry_supporting_care_unit_end',
      'registry_temporary_reason',
      'registry_temporary_reason_end',
      'registry_membership_request',
      'registry_disposition_review',
      'registry_disposition_approval',
      'registry_disposition_record',
    ],
  },
  routes: new Hono<AppEnv>()
    .route(REGISTRY_MASTER_DATA_PATH, masterDataRoutes)
    .route(REGISTRY_BOUNDARIES_PATH, boundaryRoutes)
    .route(REGISTRY_PEOPLE_PATH, personRoutes)
    .route(REGISTRY_REGISTRATION_OPTIONS_PATH, registrationOptionsRoutes)
    .route(REGISTRY_DWELLINGS_PATH, dwellingRoutes)
    .route(REGISTRY_WORK_QUEUES_PATH, workQueueRoutes)
    .route(REGISTRY_TRANSFER_REQUESTS_PATH, unitTransferRoutes)
    .route(REGISTRY_DISPOSITIONS_PATH, dispositionRoutes(retentionPolicies)),
  permissions: REGISTRY_PERMISSIONS,
  raisedEvents: [
    MASTER_DATA_CHANGED,
    PERSON_REGISTERED,
    PERSON_RELOCATED,
    DWELLING_CORRECTED,
    CARE_RESPONSIBILITY_CHANGED,
    ADL_ASSESSMENT_RECORDED,
    MEMBERSHIP_STARTED,
    MEMBERSHIP_ENDED,
    ADL_ASSESSMENT_MARKED_IN_ERROR,
    CARE_NETWORK_CHANGED,
    MEDICAL_DEVICE_DEPENDENCY_CHANGED,
    CONTACT_NUMBERS_CHANGED,
    TRANSFER_REQUESTED,
    TRANSFER_REQUEST_RESOLVED,
    DATA_QUALITY_ITEM_RESOLVED,
    POSSIBLE_DUPLICATE_RESOLVED,
    DEATH_REPORTED,
    DEATH_CONFIRMED,
    DEATH_CORRECTED,
    RESIDENCE_RESTORED,
    SUPPORTING_CARE_UNIT_RESTORED,
    REGISTRATION_STATUS_CHANGED,
    RESIDENCE_ENDED,
    SUPPORTING_CARE_UNIT_ENDED,
    TEMPORARY_REASON_ENDED,
    MEMBERSHIP_REQUEST_DECIDED,
    DATA_DISPOSITION_STARTED,
  ],
  eventSubscriptions: [],
  // The registry ends its own facts with the death itself; every other Module is told to (#21).
  lifecycleHandlers: [],
  lifecycleCauses: [
    {
      eventType: DEATH_CONFIRMED.eventType,
      command: 'end-active-enrollments',
      stillStands: ({ aggregateId }, { db }) => deathStands(db, aggregateId),
    },
    {
      eventType: DATA_DISPOSITION_STARTED.eventType,
      command: 'data-disposition',
      stillStands: ({ aggregateId }, { db }) => dispositionStands(db, aggregateId),
    },
  ],
  dataQualityItemTypes: [VILLAGE_LOCATION_MISMATCH],
  scheduledJobs: [{ jobId: 'finish-dispositions', obligation: true, run: finishDispositions }],
  processingDeclaration: {
    // A draft until the Purpose and Legal Basis Review (OI-08, OI-09); Synthetic Data only.
    version: 'registry-draft-5',
    purpose: 'ระบุและติดตามดูแลกลุ่มเปราะบางในอำเภอ',
    legalBasis: { pending: 'OI-08, OI-09' },
    // Each kind of Person data the registry stores, in GLOSSARY's terms (#105). A change to what
    // it stores is a change to this list, under a new version.
    requiredData: [
      // Person Identity: the Person Name, sex, and a Date of Birth or a Recorded Age.
      'ชื่อ-สกุล เพศ และวันเกิดหรืออายุที่บันทึก พร้อมวันที่ของอายุและผู้ให้ข้อมูลอายุ',
      // A Person Identifier: the Thai national ID answer. No number is stored yet, only why
      // there is none.
      'เอกสารระบุตัวตน: คำตอบเรื่องเลขประจำตัวประชาชน ขณะนี้เก็บเฉพาะเหตุที่ยังไม่มีเลข',
      // The Dwelling's address and location, and the Person's Residence there.
      'ที่อยู่และพิกัดของหลังคาเรือน และที่พักอาศัยหลัก',
      // An assessor without an account is named, a third party; one marked in error stays.
      'การประเมิน ADL พร้อมชื่อผู้ประเมินและแหล่งข้อมูล ระดับภาวะพึ่งพิงที่ได้จากการประเมิน และการประเมินที่บันทึกผิดพลาดพร้อมเหตุผล (มีข้อมูลของบุคคลที่สาม)',
      // Vulnerability Membership, and a Module's request for one with what the registry decided.
      'การอยู่ในกลุ่มเปราะบาง',
      'คำขอของโมดูลให้เริ่มการอยู่ในกลุ่มเปราะบางพร้อมผลการตัดสิน',
      // Care Responsibility: the Primary Responsible Unit or Unassigned with why it was decided,
      // each Supporting Care Unit, and a Transfer request with what became of it (#59).
      'หน่วยบริการหลักที่รับผิดชอบ หรือยังไม่มีหน่วยรับผิดชอบ พร้อมเหตุผล',
      'หน่วยบริการร่วมดูแล',
      'คำขอโอนความรับผิดชอบพร้อมเหตุผล และผลของคำขอพร้อมเหตุผลหรือสาเหตุที่ยกเลิก',
      // Registration Status, and a Module's temporary reason for a Person being in the registry.
      'สถานะการขึ้นทะเบียนพร้อมเหตุผล และเหตุผลชั่วคราวจากโมดูลอื่นให้อยู่ในทะเบียน',
      // Vital Status, with the date of a death, where word of it came from, and why one was
      // corrected.
      'สถานะการมีชีวิต พร้อมวันที่เสียชีวิต แหล่งข้อมูล และเหตุผลของการแก้ไข',
      // The Care Network. Caregivers and Health Volunteers are third parties, not only the
      // Person: for the Purpose and Legal Basis Review (OI-08, OI-09) and retention (OI-12),
      // so the entry says so where the approver reads it.
      'เครือข่ายผู้ดูแล: ชื่อและบทบาทของผู้ดูแล ผู้ดูแลหลัก ชื่อ อสม. และการไม่มีผู้ดูแล (มีข้อมูลของบุคคลที่สาม)',
      // Medical Device Dependency, and the established fact of none.
      'การพึ่งพาอุปกรณ์ทางการแพทย์ และการไม่พึ่งพาอุปกรณ์',
      // The Person's own numbers and their Care Network's, third parties' again.
      'เบอร์ติดต่อของบุคคลและของเครือข่ายผู้ดูแล (มีข้อมูลของบุคคลที่สาม)',
      // What Duplicate Detection flagged, and a decision that two are not the same. A Person
      // Merge and a Dwelling Merge are not recorded yet (#61, #63), and join this list when they are.
      'คู่ที่อาจซ้ำกัน และการตัดสินว่าไม่ใช่คนเดียวกันพร้อมเหตุผล',
      // Data Quality Review and Registration Review items, kept with their outcome once decided.
      'รายการทบทวนคุณภาพข้อมูลและรายการทบทวนเหตุผลการขึ้นทะเบียน พร้อมผลการตัดสิน',
      // A Data Disposition's review and approval, and the Disposition Record: a Person ID in
      // them is still personal data.
      'การทบทวน การอนุมัติ และบันทึกการกำจัดข้อมูล',
    ],
    // Both read people through the Public Contract: Flood (Product Owner, 2026-12-14, #24, #27)
    // and PM2.5, for Individual Monitoring (#44).
    recipients: ['โมดูลน้ำท่วม', 'โมดูลฝุ่น PM2.5'],
    retention: { pending: 'OI-12' },
  },
});

export const registryModule = createRegistryModule();
