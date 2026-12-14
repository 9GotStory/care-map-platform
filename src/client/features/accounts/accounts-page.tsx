import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { linkClass, primaryButtonClass } from '@/components/shell/form-controls';
import { PageReadState } from '@/components/shell/page-read-state';
import { usePageRead } from '@/lib/use-page-read';
import { lastSignInText, PERMISSION_SET_LABEL, roleText, STATUS_LABEL } from './labels';
import { accountsQueryOptions } from './queries';

/** Account management: staff accounts only; nothing here leads to a Person. */
export function AccountsPage() {
  const accounts = useQuery(accountsQueryOptions);
  const read = usePageRead(accounts);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl leading-snug font-bold tracking-[-0.01em]">บัญชีผู้ใช้</h1>
        <Link to="/accounts/new" className={`${primaryButtonClass} inline-flex items-center`}>
          เพิ่มบัญชี
        </Link>
      </div>

      <PageReadState
        read={read}
        title="โหลดรายการบัญชีไม่สำเร็จ"
        refusals={{ FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์จัดการบัญชีผู้ใช้' }}
      />
      {accounts.data &&
        (accounts.data.accounts.length === 0 ? (
          <p className="text-mute">ยังไม่มีบัญชี</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line bg-card">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-soft text-label font-semibold whitespace-nowrap text-mute">
                <tr>
                  <th className="px-3 py-2">ชื่อ</th>
                  <th className="px-3 py-2">บทบาท</th>
                  <th className="px-3 py-2">ชุดสิทธิ์</th>
                  <th className="px-3 py-2">สถานะ</th>
                  <th className="px-3 py-2">เข้าสู่ระบบล่าสุด</th>
                </tr>
              </thead>
              <tbody>
                {accounts.data.accounts.map((account) => (
                  <tr key={account.userId} className="border-t border-rule align-top">
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Link to={`/accounts/${account.userId}`} className={linkClass}>
                        {account.displayName}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      {account.roles.map((assignment) => (
                        <span key={assignment.role} className="block whitespace-nowrap">
                          {roleText(assignment)}
                        </span>
                      ))}
                    </td>
                    <td className="px-3 py-2">
                      {account.permissionSets.length === 0 ? (
                        <span className="text-faint">—</span>
                      ) : (
                        account.permissionSets.map((set) => (
                          <span key={set} className="block">
                            {PERMISSION_SET_LABEL[set]}
                          </span>
                        ))
                      )}
                    </td>
                    <td
                      className={`px-3 py-2 font-semibold ${account.status === 'suspended' ? 'text-crit-ink' : ''}`}
                    >
                      {STATUS_LABEL[account.status]}
                      {account.grantRequestPending && (
                        // DESIGN.md: a state outline is 1.5px, and dashed is pending.
                        <span className="mt-1 block w-fit rounded-[4px] border-[1.5px] border-dashed border-ctl px-1.5 text-label font-semibold whitespace-nowrap text-ink">
                          มีคำขอรออนุมัติ
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                      {lastSignInText(account.lastSignInAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </section>
  );
}
