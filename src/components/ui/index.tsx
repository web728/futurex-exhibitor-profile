import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[3px] text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-hazard text-ink hover:bg-[#e8990f] border border-hazard",
        dark: "bg-ink text-white hover:bg-ink-2 border border-ink",
        outline: "border border-ink/30 bg-white text-ink hover:bg-mist",
        ghost: "text-ink hover:bg-mist",
        danger: "bg-bad text-white hover:bg-[#8f1e18] border border-bad",
        link: "text-ink underline hover:text-ink-2 px-0",
      },
      size: { sm: "h-8 px-3", md: "h-10 px-4", lg: "h-12 px-6 text-base", icon: "h-10 w-10" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, type, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} ref={ref} type={asChild ? undefined : (type ?? "button")} {...props} />;
});
Button.displayName = "Button";

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------
const control =
  "w-full rounded-[3px] border border-[#b9b9b8] bg-white px-3 text-[15px] text-ink placeholder:text-steel/80 disabled:bg-mist disabled:text-steel aria-[invalid=true]:border-bad";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(control, "h-10", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(control, "min-h-24 py-2", className)} {...props} />
));
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <select ref={ref} className={cn(control, "h-10 pr-8", className)} {...props} />
));
Select.displayName = "Select";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("block text-sm font-semibold text-ink", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: React.ReactNode;
  htmlFor: string;
  hint?: React.ReactNode;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required ? (
          <span className="ml-0.5 text-bad" aria-hidden>
            *
          </span>
        ) : null}
        {required ? <span className="sr-only"> (required)</span> : null}
      </Label>
      {children}
      {hint ? (
        <p id={`${htmlFor}-hint`} className="text-xs text-steel">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-xs font-semibold text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({ label, id, className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: React.ReactNode; id: string }) {
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <input id={id} type="checkbox" className="mt-1 size-4 shrink-0 accent-ink" {...props} />
      <label htmlFor={id} className="text-sm leading-snug">
        {label}
      </label>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("border border-line bg-white", className)} {...props} />;
}
export function CardHeader({ title, description, actions, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4", className)}>
      <div className="min-w-0">
        <h2 className="text-base font-bold">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-steel">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 py-4", className)} {...props} />;
}

const badgeVariants = cva("inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 text-xs font-semibold whitespace-nowrap border", {
  variants: {
    tone: {
      neutral: "bg-mist text-ink-2 border-line",
      ok: "bg-ok-soft text-ok border-ok/30",
      warn: "bg-warn-soft text-warn border-hazard/50",
      bad: "bg-bad-soft text-bad border-bad/30",
      info: "bg-info-soft text-info border-info/30",
      dark: "bg-ink text-white border-ink",
      hazard: "bg-hazard text-ink border-hazard",
    },
  },
  defaultVariants: { tone: "neutral" },
});
export function Badge({ tone, className, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

export function Alert({ tone = "info", title, children, className }: { tone?: "info" | "ok" | "warn" | "bad"; title?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  const styles = {
    info: "border-info/40 bg-info-soft",
    ok: "border-ok/40 bg-ok-soft",
    warn: "border-hazard bg-warn-soft",
    bad: "border-bad/40 bg-bad-soft",
  }[tone];
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cn("border-l-4 px-4 py-3 text-sm", styles, className)}>
      {title ? <p className="font-bold">{title}</p> : null}
      {children ? <div className={title ? "mt-1" : ""}>{children}</div> : null}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
      <div className="min-w-0">
        {eyebrow ? <p className="text-xs font-bold uppercase tracking-[0.14em] text-steel">{eyebrow}</p> : null}
        <h1 className="font-display mt-1 text-3xl uppercase text-ink sm:text-[34px]">{title}</h1>
        {description ? <div className="mt-1.5 max-w-3xl text-sm text-steel">{description}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="border border-dashed border-line bg-mist/50 px-6 py-10 text-center">
      <p className="font-bold">{title}</p>
      {children ? <div className="mt-1 text-sm text-steel">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm", className)} {...props} />
    </div>
  );
}
export function Th({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={cn("border-b-2 border-ink bg-mist px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-ink-2", className)} {...props} />;
}
export function Td({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("border-b border-line px-3 py-2 align-top", className)} {...props} />;
}

export function Stat({ label, value, tone, hint }: { label: string; value: React.ReactNode; tone?: "default" | "warn" | "bad" | "ok"; hint?: React.ReactNode }) {
  const bar = { default: "bg-ink", warn: "bg-hazard", bad: "bg-bad", ok: "bg-ok" }[tone ?? "default"];
  return (
    <div className="relative border border-line bg-white px-4 py-3">
      <span className={cn("absolute left-0 top-0 h-full w-1", bar)} aria-hidden />
      <p className="text-xs font-semibold uppercase tracking-wide text-steel">{label}</p>
      <p className="tabular mt-1 text-2xl font-bold">{value}</p>
      {hint ? <p className="text-xs text-steel">{hint}</p> : null}
    </div>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="flex items-center gap-2" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-2 w-full min-w-16 bg-mist">
        <div className={cn("h-2", v === 100 ? "bg-ok" : "bg-hazard")} style={{ width: `${v}%` }} />
      </div>
      <span className="tabular w-10 text-right text-xs font-semibold">{v}%</span>
    </div>
  );
}

export function KeyValue({ items, className }: { items: [React.ReactNode, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[minmax(140px,max-content)_1fr]", className)}>
      {items.map(([k, v], i) => (
        <React.Fragment key={i}>
          <dt className="font-semibold text-steel">{k}</dt>
          <dd className="min-w-0 break-words">{v ?? "—"}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
