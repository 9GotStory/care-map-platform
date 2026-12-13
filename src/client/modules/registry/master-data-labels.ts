import type { ServiceUnitKind } from '@shared/schemas/master-data';

/** How each kind of Service Unit is written (GLOSSARY). */
export const SERVICE_UNIT_KIND_LABEL: Record<ServiceUnitKind, string> = {
  hospital: 'รพ.',
  health_promoting_hospital: 'รพ.สต.',
  community_health_station: 'สสช.',
};

const NOT_SAVED = 'ไม่ได้บันทึกการเปลี่ยนแปลงนี้';

const REFUSAL: Record<string, string> = {
  OUTSIDE_GEOGRAPHIC_SCOPE: 'ตำบลนี้อยู่นอกขอบเขตพื้นที่ของระบบ',
  SUBDISTRICT_EXISTS: 'มีตำบลรหัสนี้ในข้อมูลหลักแล้ว',
  SUBDISTRICT_NOT_FOUND: 'ไม่พบตำบลนี้ในข้อมูลหลัก',
  VILLAGE_EXISTS: 'ตำบลนี้มีหมู่บ้านหมู่ที่นี้แล้ว',
  VILLAGE_NOT_FOUND: 'ไม่พบหมู่บ้านนี้ในข้อมูลหลัก',
  SERVICE_UNIT_EXISTS: 'มีหน่วยบริการรหัสนี้ในข้อมูลหลักแล้ว',
  SERVICE_UNIT_NOT_FOUND: 'ไม่พบหน่วยบริการนี้ในข้อมูลหลัก',
  CHANGED_MEANWHILE: 'มีผู้แก้ไขรายการนี้ไปก่อนแล้ว ตรวจสอบข้อมูลล่าสุดแล้วลองใหม่',
  VALIDATION_ERROR: 'ข้อมูลไม่ครบหรือไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์จัดการข้อมูลหลัก',
};

/** Says why, then that nothing was saved. Unknown failures, the Audit Log included, only say the latter. */
export function masterDataFailureText(code: string | undefined): string {
  const reason = code ? REFUSAL[code] : undefined;
  return reason ? `${reason} ${NOT_SAVED}` : `${NOT_SAVED} ลองใหม่อีกครั้ง`;
}
