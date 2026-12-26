import type { ServiceUnit } from '@shared/schemas/service-unit';
import {
  hasRoleOrMark,
  unitMatchesRole,
  newUserAccountSchema,
  type UserAccount,
  type UserAccountDetails,
} from '@shared/schemas/user-account';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { Link } from 'react-router';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { serviceUnitsQueryOptions } from '@/features/service-units/queries';
import { ROLE_LABELS, SYSTEM_ADMINISTRATOR_LABEL } from '@/features/session/role-labels';

interface Values extends UserAccountDetails {
  email: string;
}

/** By the name of the control to put right. */
type FieldErrors = Partial<Record<keyof Values, string>>;

function findErrors(values: Values, hasChosenRole: boolean): FieldErrors {
  return {
    ...(!newUserAccountSchema.shape.email.safeParse(values.email).success && {
      email: 'กรอกอีเมลให้ครบ เช่น name@example.com',
    }),
    ...(values.name.trim() === '' && { name: 'กรอกชื่อ' }),
    ...(!hasChosenRole && { role: 'เลือกบทบาท' }),
    ...(hasChosenRole && !unitMatchesRole(values) && { serviceUnitCode: 'ต้องระบุหน่วยบริการหนึ่งแห่ง' }),
    ...(hasChosenRole &&
      !hasRoleOrMark(values) && {
        isSystemAdministrator: 'บัญชีที่ไม่มีบทบาทต้องเป็นผู้ดูแลระบบ',
      }),
  };
}

interface UserAccountFormProps {
  /** The account to change. Its address stays as it is; without one, the form enters a new account. */
  account?: UserAccount;
  submitLabel: string;
  isPending: boolean;
  /** Why the server refused what was sent. */
  error: Error | null;
  onSubmit: (values: Values) => void;
}

export function UserAccountForm({
  account,
  submitLabel,
  isPending,
  error,
  onSubmit,
}: UserAccountFormProps) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // Undefined until one is chosen: a role chosen beforehand could let someone reach too many people.
  const [role, setRole] = useState(account?.role);
  const [errors, setErrors] = useState<FieldErrors>({});

  const errorId = (field: keyof FieldErrors) =>
    errors[field] ? `${id}-${field}-error` : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values: Values = {
      email: account?.email ?? String(form.get('email')),
      name: String(form.get('name')),
      role: role ?? null,
      isSystemAdministrator: form.has('isSystemAdministrator'),
      serviceUnitCode: String(form.get('serviceUnitCode') ?? '') || null,
    };
    const found = findErrors(values, role !== undefined);
    setErrors(found);

    const [firstWrong] = Object.keys(found);
    if (firstWrong) {
      formRef.current?.querySelector<HTMLElement>(`[name="${firstWrong}"]`)?.focus();
      return;
    }
    onSubmit(values);
  }

  /** What was wrong with a control is not known once it changes. The role decides two others. */
  function forgetErrors(event: FormEvent<HTMLFormElement>) {
    const { name } = event.target as HTMLInputElement | HTMLSelectElement;
    const changed = name === 'role' ? ['role', 'serviceUnitCode', 'isSystemAdministrator'] : [name];
    setErrors((shown) =>
      Object.fromEntries(Object.entries(shown).filter(([field]) => !changed.includes(field))),
    );
  }

  return (
    // The page names what is wrong itself: the browser would do so in its own language.
    <form ref={formRef} noValidate className="space-y-5" onChange={forgetErrors} onSubmit={submit}>
      {!account && (
        <div className="space-y-1.5">
          <label htmlFor={`${id}-email`} className="block text-sm font-medium">
            อีเมลที่ใช้เข้าสู่ระบบ
          </label>
          <Input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errorId('email')}
          />
          <FieldError id={errorId('email')} message={errors.email} />
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor={`${id}-name`} className="block text-sm font-medium">
          ชื่อ
        </label>
        <Input
          id={`${id}-name`}
          name="name"
          autoComplete="off"
          defaultValue={account?.name}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errorId('name')}
        />
        <FieldError id={errorId('name')} message={errors.name} />
      </div>

      <fieldset aria-describedby={errorId('role')}>
        <legend className="text-sm font-medium">บทบาท</legend>
        <div className="mt-1">
          <RoleOption
            type="radio"
            name="role"
            label={ROLE_LABELS.district_health_office_staff}
            checked={role === 'district_health_office_staff'}
            onChange={() => setRole('district_health_office_staff')}
          />
          <RoleOption
            type="radio"
            name="role"
            label={ROLE_LABELS.service_unit_staff}
            checked={role === 'service_unit_staff'}
            onChange={() => setRole('service_unit_staff')}
          />
          {role === 'service_unit_staff' && (
            <div className="space-y-1.5 pb-2 pl-6.5">
              <ServiceUnitField
                id={`${id}-serviceUnitCode`}
                current={account?.serviceUnit ?? null}
                errorId={errorId('serviceUnitCode')}
              />
              <FieldError id={errorId('serviceUnitCode')} message={errors.serviceUnitCode} />
            </div>
          )}
          <RoleOption
            type="radio"
            name="role"
            label="ไม่มี"
            description="เป็นผู้ดูแลระบบอย่างเดียว"
            checked={role === null}
            onChange={() => setRole(null)}
          />
          <FieldError id={errorId('role')} message={errors.role} />
        </div>
      </fieldset>

      <div className="border-t pt-3">
        <RoleOption
          type="checkbox"
          name="isSystemAdministrator"
          label={SYSTEM_ADMINISTRATOR_LABEL}
          description="เพิ่ม แก้ไข และปิดบัญชีได้"
          defaultChecked={account?.isSystemAdministrator ?? false}
          errorId={errorId('isSystemAdministrator')}
        />
        <div className="pl-6.5">
          <FieldError
            id={errorId('isSystemAdministrator')}
            message={errors.isSystemAdministrator}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {submitLabel}ไม่สำเร็จ: {error.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isPending}>
          {submitLabel}
        </Button>
        <Button asChild variant="outline">
          <Link to="/accounts">ยกเลิก</Link>
        </Button>
      </div>
    </form>
  );
}

function FieldError({ id, message }: { id: string | undefined; message: string | undefined }) {
  return (
    message && (
      <p id={id} role="alert" className="text-sm text-destructive">
        {message}
      </p>
    )
  );
}

/** The unit of Service Unit Staff, chosen from those a Source Update has brought. */
function ServiceUnitField({
  id,
  current,
  errorId,
}: {
  id: string;
  /** The unit the account names. It can be chosen even when the list, read earlier, does not hold it. */
  current: ServiceUnit | null;
  errorId: string | undefined;
}) {
  const { data: units, error, isFetching, refetch } = useQuery(serviceUnitsQueryOptions);

  if (!units) {
    return error ? (
      <LoadError
        message={`โหลดหน่วยบริการไม่สำเร็จ: ${error.message}`}
        isRetrying={isFetching}
        onRetry={() => {
          void refetch();
        }}
      />
    ) : (
      <p role="status" className="text-sm text-muted-foreground">
        กำลังโหลดหน่วยบริการ...
      </p>
    );
  }
  if (units.length === 0) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        ยังไม่มีหน่วยบริการให้เลือก ต้องอัปเดตข้อมูลจากต้นทางก่อน
      </p>
    );
  }
  const choices =
    current && !units.some(({ code }) => code === current.code) ? [...units, current] : units;
  return (
    <>
      <label htmlFor={id} className="block text-sm font-medium">
        หน่วยบริการ
      </label>
      <NativeSelect
        id={id}
        name="serviceUnitCode"
        autoComplete="off"
        defaultValue={current?.code ?? ''}
        aria-invalid={Boolean(errorId)}
        aria-describedby={errorId}
      >
        {/* Not disabled: when the option chosen goes away, the browser falls back to the first that
            is not, which would be another unit. */}
        <option value="">เลือกหน่วยบริการ</option>
        {choices.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </NativeSelect>
    </>
  );
}

interface RoleOptionProps extends Pick<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'name' | 'checked' | 'defaultChecked' | 'onChange'
> {
  label: string;
  description?: string;
  errorId?: string;
}

function RoleOption({ label, description, errorId, ...input }: RoleOptionProps) {
  const id = useId();
  const describedBy = [description && `${id}-description`, errorId].filter(Boolean).join(' ');

  return (
    // The whole row is the control, and only its first line is the name of it.
    <label className="flex cursor-pointer items-start gap-2.5 py-2 text-sm">
      <input
        {...input}
        aria-labelledby={`${id}-label`}
        aria-describedby={describedBy || undefined}
        aria-invalid={errorId ? true : undefined}
        className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      <span className="min-w-0 flex-1">
        <span id={`${id}-label`} className="block">
          {label}
        </span>
        {description && (
          <span id={`${id}-description`} className="block text-muted-foreground">
            {description}
          </span>
        )}
      </span>
    </label>
  );
}
