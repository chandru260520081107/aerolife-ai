/**
 * AEROLIFE UI kit — accessible primitives (WCAG 2.2 AA).
 *
 * Every data surface gets four states: loading skeleton, empty, error and
 * content. Focus indicators, labels and roles are built in.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/* ---------------------------------- Card ---------------------------------- */

export function Card({
  children,
  className = '',
  as: Tag = 'section',
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article' | 'aside';
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={`card p-5 ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-forest-950">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-sm text-forest-700">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

/* --------------------------------- Buttons -------------------------------- */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost';
  loading?: boolean;
};

export function Button({ variant = 'primary', loading = false, disabled, children, className = '', ...rest }: ButtonProps) {
  const cls = variant === 'primary' ? 'btn-primary' : variant === 'secondary' ? 'btn-secondary' : 'btn-ghost';
  return (
    <button className={`${cls} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Spinner label="Working" /> : null}
      {children}
    </button>
  );
}

export function LinkButton({ to, children, variant = 'secondary', className = '' }: { to: string; children: ReactNode; variant?: 'primary' | 'secondary' | 'ghost'; className?: string }) {
  const cls = variant === 'primary' ? 'btn-primary' : variant === 'secondary' ? 'btn-secondary' : 'btn-ghost';
  return (
    <Link to={to} className={`${cls} ${className}`}>
      {children}
    </Link>
  );
}

/* --------------------------------- Spinner -------------------------------- */

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" aria-label={label} className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
  );
}

/* -------------------------------- Skeletons ------------------------------- */

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-[skeleton_1.6s_ease-in-out_infinite] rounded-lg bg-forest-100 ${className}`} />;
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <Card aria-busy="true" aria-live="polite">
      <Skeleton className="h-5 w-1/3" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className={i === lines - 1 ? 'h-4 w-2/3' : 'h-4 w-full'} />
        ))}
      </div>
    </Card>
  );
}

/* ------------------------------ Empty & Error ----------------------------- */

export function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <div aria-hidden className="mb-1 grid size-11 place-items-center rounded-full bg-forest-100 text-lg">
        ◍
      </div>
      <h3 className="text-sm font-semibold text-forest-950">{title}</h3>
      {body ? <p className="max-w-md text-sm text-forest-700">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5">
      <h3 className="text-sm font-semibold text-red-900">{title}</h3>
      <p className="mt-1 text-sm text-red-800">{message}</p>
      {onRetry ? (
        <Button variant="secondary" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/* --------------------------------- Badges --------------------------------- */

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'info'; className?: string }) {
  const tones = {
    neutral: 'bg-forest-100 text-forest-800',
    good: 'bg-green-100 text-green-900',
    warn: 'bg-amber-100 text-amber-900',
    bad: 'bg-red-100 text-red-900',
    info: 'bg-sky-100 text-sky-900',
  } as const;
  return <span className={`chip ${tones[tone]} ${className}`}>{children}</span>;
}

/**
 * Data-provenance badge: live / modelled / forecast / mock / stale.
 * Mock data must always be visually distinct — never presented as live.
 */
export function DataBadge({ mode }: { mode: 'live' | 'mock' | 'stale' | 'forecast' | 'modelled-estimate' | 'observation' | 'mixed' }) {
  const map = {
    live: { label: 'Live', cls: 'bg-green-100 text-green-900' },
    observation: { label: 'Observed', cls: 'bg-green-100 text-green-900' },
    'modelled-estimate': { label: 'Modelled estimate', cls: 'bg-sky-100 text-sky-900' },
    forecast: { label: 'Forecast', cls: 'bg-violet-100 text-violet-900' },
    mixed: { label: 'Mixed sources', cls: 'bg-forest-100 text-forest-800' },
    mock: { label: 'MOCK DATA', cls: 'bg-yellow-200 text-yellow-950 ring-1 ring-yellow-400' },
    stale: { label: 'Stale', cls: 'bg-orange-100 text-orange-900' },
  } as const;
  const item = map[mode];
  return (
    <span className={`chip ${item.cls}`} title={`Data provenance: ${item.label}`}>
      {item.label}
    </span>
  );
}

/* --------------------------------- Fields --------------------------------- */

export function Field({ label, hint, error, children, id }: { label: string; hint?: string; error?: string; children: ReactNode; id: string }) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
      {hint && !error ? (
        <p className="mt-1 text-xs text-forest-600" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="mt-1 text-xs font-semibold text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Select({ id, value, onChange, options, disabled }: { id: string; value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }>; disabled?: boolean }) {
  return (
    <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function TextInput({ id, value, onChange, type = 'text', placeholder, autoComplete, required, disabled, hint }: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <input
      id={id}
      className="field"
      type={type}
      value={value}
      placeholder={placeholder}
      autoComplete={autoComplete}
      required={required}
      disabled={disabled}
      aria-describedby={hint ? `${id}-hint` : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/* --------------------------------- Notice --------------------------------- */

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'good' }) {
  const map = {
    info: 'border-sky-200 bg-sky-50 text-sky-900',
    warn: 'border-amber-200 bg-amber-50 text-amber-950',
    good: 'border-green-200 bg-green-50 text-green-900',
  } as const;
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${map[tone]}`} role="note">
      {children}
    </div>
  );
}

/** Section wrapper with heading for page layout. */
export function Section({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-forest-950 sm:text-2xl">{title}</h1>
          {description ? <p className="mt-1 max-w-3xl text-sm text-forest-700">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
