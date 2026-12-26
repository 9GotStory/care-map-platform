import {
  newUserAccountSchema,
  type UserAccount,
  type UserAccountDetails,
} from '@shared/schemas/user-account';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ROLE_LABELS, SYSTEM_ADMINISTRATOR_LABEL } from '@/features/session/role-labels';

interface Values extends UserAccountDetails {
  email: string;
}

type FieldErrors = Partial<Record<'email' | 'name' | 'roles', string>>;

function findErrors({ email, name, role, isSystemAdministrator }: Values): FieldErrors {
  return {
    ...(!newUserAccountSchema.shape.email.safeParse(email).success && {
      email: 'กรอกอีเมลให้ครบ เช่น name@example.com',
    }),
    ...(name.trim() === '' && { name: 'กรอกชื่อ' }),
    ...(role === null && !isSystemAdministrator && { roles: 'เลือกบทบาทอย่างน้อยหนึ่งอย่าง' }),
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
  const [errors, setErrors] = useState<FieldErrors>({});

  const errorId = (field: keyof FieldErrors) =>
    errors[field] ? `${id}-${field}-error` : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values: Values = {
      email: account?.email ?? String(form.get('email')),
      name: String(form.get('name')),
      role: form.has('isOfficeStaff') ? 'district_health_office_staff' : null,
      isSystemAdministrator: form.has('isSystemAdministrator'),
    };
    const found = findErrors(values);
    setErrors(found);

    const [firstWrong] = Object.keys(found);
    if (firstWrong) {
      const name = firstWrong === 'roles' ? 'isOfficeStaff' : firstWrong;
      formRef.current?.querySelector<HTMLInputElement>(`[name="${name}"]`)?.focus();
      return;
    }
    onSubmit(values);
  }

  return (
    // The page names what is wrong itself: the browser would do so in its own language.
    <form ref={formRef} noValidate className="space-y-5" onSubmit={submit}>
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

      <fieldset aria-describedby={errorId('roles')}>
        <legend className="text-sm font-medium">บทบาท</legend>
        <div className="mt-1">
          <RoleCheckbox
            name="isOfficeStaff"
            label={ROLE_LABELS.district_health_office_staff}
            isChecked={account ? account.role === 'district_health_office_staff' : true}
          />
          <RoleCheckbox
            name="isSystemAdministrator"
            label={SYSTEM_ADMINISTRATOR_LABEL}
            description="เพิ่ม แก้ไข และปิดบัญชีได้"
            isChecked={account?.isSystemAdministrator ?? false}
          />
        </div>
        <FieldError id={errorId('roles')} message={errors.roles} />
      </fieldset>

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
      <p id={id} className="text-sm text-destructive">
        {message}
      </p>
    )
  );
}

function RoleCheckbox({
  name,
  label,
  description,
  isChecked,
}: {
  name: string;
  label: string;
  description?: string;
  isChecked: boolean;
}) {
  const id = useId();

  return (
    // The whole row is the control, and only its first line is the name of it.
    <label className="flex cursor-pointer items-start gap-2.5 py-2 text-sm">
      <input
        name={name}
        type="checkbox"
        defaultChecked={isChecked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description && `${id}-description`}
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
