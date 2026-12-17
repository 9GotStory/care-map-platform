import { ErrorMarkForm } from './error-mark-form';
import { stampText } from './stamp-text';
import { StatusPage } from './status-page';

/** Reversing a mark of Registered in Error made by mistake (#22; #1 story 117; ADR-0008). */
export function ReverseErrorPage() {
  return (
    <StatusPage
      title="ยกเลิกการทำเครื่องหมายผิดพลาด"
      changes={['error_reversal']}
      refused="การยกเลิกเริ่มได้จากหน้าบุคคลที่ถูกทำเครื่องหมายว่าขึ้นทะเบียนผิดพลาด โดยผู้ดูแลความถูกต้องของทะเบียนเท่านั้น"
    >
      {(handle, { registrationStatusRecord: record, vitalStatus }) => (
        <>
          {record && (
            <div className="space-y-0.5 text-sm text-pretty break-words tabular-nums">
              <p>เหตุผลที่ทำเครื่องหมายไว้: {record.reason}</p>
              <p className="text-mute">บันทึก {stampText(record.recorded)}</p>
            </div>
          )}
          <ErrorMarkForm handle={handle} reversal deceased={vitalStatus === 'deceased'} />
        </>
      )}
    </StatusPage>
  );
}
