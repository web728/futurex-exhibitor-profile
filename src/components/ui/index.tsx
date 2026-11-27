
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// =========================================================
// BUTTON
// =========================================================

export const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2",
    "whitespace-nowrap rounded-[3px]",
    "text-sm font-semibold leading-none tracking-[-0.01em]",
    "select-none transition-soft",
    "disabled:pointer-events-none disabled:opacity-50",
    "aria-disabled:opacity-50",
    "active:translate-y-px",
    "[&_svg]:size-4 [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        primary:
          "border border-hazard bg-hazard text-ink hover:border-[#e8990f] hover:bg-[#e8990f]",

        dark:
          "border border-ink bg-ink text-white hover:border-ink-2 hover:bg-ink-2",

        outline:
          "border border-ink/25 bg-white text-ink hover:border-ink/40 hover:bg-mist",

        ghost:
          "text-ink hover:bg-mist",

        danger:
          "border border-bad bg-bad text-white hover:border-[#8f1e18] hover:bg-[#8f1e18]",

        link:
          "px-0 text-ink underline underline-offset-4 hover:text-ink-2",
      },

      size: {
        sm: "h-9 px-3",

        md: "h-11 px-4 sm:h-10",

        lg: "h-12 px-6 text-base",

        icon: "size-11 p-0 sm:size-10",
      },
    },

    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<
  HTMLButtonElement,
  ButtonProps
>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      type,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";

    return (
      <Comp
        ref={ref}
        className={cn(
          buttonVariants({ variant, size }),
          className,
        )}
        type={asChild ? undefined : (type ?? "button")}
        {...props}
      />
    );
  },
);

Button.displayName = "Button";

// =========================================================
// FORM CONTROLS
// =========================================================

const control = cn(
  "block w-full min-w-0",
  "rounded-[3px]",
  "border border-[#b9b9b8] bg-white",
  "px-3 text-base font-normal text-ink",
  "leading-relaxed tracking-[-0.01em]",
  "sm:text-[15px]",
  "placeholder:text-steel/80",
  "transition-colors duration-150",
  "hover:border-steel",
  "focus:border-ink/70",
  "disabled:cursor-not-allowed",
  "disabled:border-line disabled:bg-mist disabled:text-steel",
  "aria-[invalid=true]:border-bad",
  "aria-[invalid=true]:focus:border-bad",
);

// =========================================================
// INPUT
// =========================================================

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      control,
      "h-11 sm:h-10",
      className,
    )}
    {...props}
  />
));

Input.displayName = "Input";

// =========================================================
// TEXTAREA
// =========================================================

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      control,
      "min-h-28 resize-y py-2.5",
      className,
    )}
    {...props}
  />
));

Textarea.displayName = "Textarea";

// =========================================================
// SELECT
// =========================================================

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      control,
      "h-11 cursor-pointer pr-8 sm:h-10",
      className,
    )}
    {...props}
  />
));

Select.displayName = "Select";

// =========================================================
// LABEL
// =========================================================

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        "block text-sm font-semibold leading-snug",
        "tracking-[-0.01em] text-ink",
        className,
      )}
      {...props}
    />
  );
}

// =========================================================
// FIELD
// =========================================================

interface FieldProps {
  label: React.ReactNode;
  htmlFor: string;
  hint?: React.ReactNode;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: FieldProps) {
  return (
    <div
      className={cn(
        "min-w-0 space-y-2",
        className,
      )}
    >
      <Label htmlFor={htmlFor}>
        {label}

        {required ? (
          <>
            <span
              className="ml-1 text-bad"
              aria-hidden="true"
            >
              *
            </span>

            <span className="sr-only">
              {" "}(required)
            </span>
          </>
        ) : null}
      </Label>

      {children}

      {hint ? (
        <p
          id={`${htmlFor}-hint`}
          className="text-xs leading-relaxed text-steel"
        >
          {hint}
        </p>
      ) : null}

      {error ? (
        <p
          id={`${htmlFor}-error`}
          role="alert"
          className="text-xs font-semibold leading-relaxed text-bad"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

// =========================================================
// CHECKBOX
// =========================================================

export function Checkbox({
  label,
  id,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: React.ReactNode;
  id: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-start gap-3",
        className,
      )}
    >
      <input
        {...props}
        id={id}
        type="checkbox"
        className={cn(
          "peer mt-0.5 size-[18px] shrink-0",
          "cursor-pointer accent-ink",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      />

      <label
        htmlFor={id}
        className={cn(
          "min-w-0 cursor-pointer",
          "text-sm leading-relaxed text-ink",
          "peer-disabled:cursor-not-allowed",
          "peer-disabled:text-steel",
        )}
      >
        {label}
      </label>
    </div>
  );
}

// =========================================================
// CARD
// =========================================================

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-[3px]",
        "border border-line bg-white",
        "shadow-panel",
        className,
      )}
      {...props}
    />
  );
}

// =========================================================
// CARD HEADER
// =========================================================

interface CardHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function CardHeader({
  title,
  description,
  actions,
  className,
}: CardHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-start justify-between",
        "gap-3.5 border-b border-line",
        "px-4 py-4 sm:px-5",
        "sm:flex-row sm:flex-wrap",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <h2
          className={cn(
            "break-words text-base font-bold",
            "leading-snug tracking-[-0.02em]",
            "text-ink",
          )}
        >
          {title}
        </h2>

        {description ? (
          <p className="mt-1 text-sm leading-relaxed text-steel">
            {description}
          </p>
        ) : null}
      </div>

      {actions ? (
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

// =========================================================
// CARD BODY
// =========================================================

export function CardBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "min-w-0 px-4 py-4 sm:px-5 sm:py-5",
        className,
      )}
      {...props}
    />
  );
}

// =========================================================
// BADGE
// =========================================================

const badgeVariants = cva(
  [
    "inline-flex max-w-full items-center gap-1.5",
    "whitespace-nowrap rounded-[2px]",
    "border px-2 py-1",
    "text-xs font-semibold leading-none",
    "tracking-[0.005em]",
    "[&_svg]:size-3 [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      tone: {
        neutral:
          "border-line bg-mist text-ink-2",

        ok:
          "border-ok/30 bg-ok-soft text-ok",

        warn:
          "border-hazard/50 bg-warn-soft text-warn",

        bad:
          "border-bad/30 bg-bad-soft text-bad",

        info:
          "border-info/30 bg-info-soft text-info",

        dark:
          "border-ink bg-ink text-white",

        hazard:
          "border-hazard bg-hazard text-ink",
      },
    },

    defaultVariants: {
      tone: "neutral",
    },
  },
);

export function Badge({
  tone,
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> &
  VariantProps<typeof badgeVariants>) {
  return (
    <span
      className={cn(
        badgeVariants({ tone }),
        className,
      )}
      {...props}
    />
  );
}

// =========================================================
// ALERT
// =========================================================

interface AlertProps {
  tone?: "info" | "ok" | "warn" | "bad";
  title?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: AlertProps) {
  const styles = {
    info: "border-info/40 bg-info-soft",
    ok: "border-ok/40 bg-ok-soft",
    warn: "border-hazard bg-warn-soft",
    bad: "border-bad/40 bg-bad-soft",
  }[tone];

  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cn(
        "min-w-0 rounded-r-[3px]",
        "border-l-4 px-4 py-3.5",
        "text-sm leading-relaxed",
        styles,
        className,
      )}
    >
      {title ? (
        <p className="font-bold leading-snug tracking-[-0.01em]">
          {title}
        </p>
      ) : null}

      {children ? (
        <div
          className={cn(
            "break-words",
            title && "mt-1.5",
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

// =========================================================
// PAGE HEADER
// =========================================================

interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "mb-5 flex flex-col items-start justify-between",
        "gap-4 border-b border-line pb-5",
        "sm:mb-6",
        "lg:flex-row lg:items-end lg:gap-6",
      )}
    >
      <div className="min-w-0 flex-1">
        {eyebrow ? (
          <p
            className={cn(
              "mb-2 text-[11px] font-bold uppercase",
              "leading-relaxed tracking-[0.14em]",
              "text-steel",
            )}
          >
            {eyebrow}
          </p>
        ) : null}

        <h1
          className={cn(
            "font-display break-words uppercase text-ink",
            "text-[28px] leading-[1.18]",
            "sm:text-[32px] lg:text-[34px]",
          )}
        >
          {title}
        </h1>

        {description ? (
          <div
            className={cn(
              "mt-2 max-w-3xl",
              "text-sm leading-relaxed text-steel",
            )}
          >
            {description}
          </div>
        ) : null}
      </div>

      {actions ? (
        <div
          className={cn(
            "flex w-full flex-wrap items-center gap-2",
            "lg:w-auto lg:justify-end",
          )}
        >
          {actions}
        </div>
      ) : null}
    </div>
  );
}

// =========================================================
// EMPTY STATE
// =========================================================

interface EmptyStateProps {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}

export function EmptyState({
  title,
  children,
  action,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "rounded-[3px] border border-dashed border-line",
        "bg-mist/50 px-5 py-10",
        "text-center sm:px-8 sm:py-12",
      )}
    >
      <p
        className={cn(
          "text-base font-bold leading-snug",
          "tracking-[-0.02em] text-ink",
        )}
      >
        {title}
      </p>

      {children ? (
        <div className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-steel">
          {children}
        </div>
      ) : null}

      {action ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {action}
        </div>
      ) : null}
    </div>
  );
}

// =========================================================
// TABLE
// =========================================================

export function Table({
  className,
  ...props
}: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="table-scroll min-w-0">
      <table
        className={cn(
          "w-full border-collapse",
          "text-sm leading-relaxed",
          className,
        )}
        {...props}
      />
    </div>
  );
}

// =========================================================
// TABLE HEADER CELL
// =========================================================

export function Th({
  className,
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b-2 border-ink bg-mist",
        "px-3 py-3 sm:px-4",
        "text-left align-middle",
        "text-[11px] font-bold uppercase",
        "leading-snug tracking-[0.055em]",
        "text-ink-2",
        className,
      )}
      {...props}
    />
  );
}

// =========================================================
// TABLE DATA CELL
// =========================================================

export function Td({
  className,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn(
        "border-b border-line",
        "px-3 py-3 sm:px-4",
        "align-top text-sm leading-relaxed",
        className,
      )}
      {...props}
    />
  );
}

// =========================================================
// STAT CARD
// =========================================================

interface StatProps {
  label: string;
  value: React.ReactNode;
  tone?: "default" | "warn" | "bad" | "ok";
  hint?: React.ReactNode;
}

export function Stat({
  label,
  value,
  tone,
  hint,
}: StatProps) {
  const bar = {
    default: "bg-ink",
    warn: "bg-hazard",
    bad: "bg-bad",
    ok: "bg-ok",
  }[tone ?? "default"];

  return (
    <div
      className={cn(
        "relative min-w-0 rounded-[3px]",
        "border border-line bg-white",
        "py-4 pl-5 pr-4 sm:py-5",
        "shadow-panel",
      )}
    >
      <span
        className={cn(
          "absolute inset-y-0 left-0 w-1",
          "rounded-l-[2px]",
          bar,
        )}
        aria-hidden="true"
      />

      <p
        className={cn(
          "text-[11px] font-semibold uppercase",
          "leading-relaxed tracking-[0.065em]",
          "text-steel",
        )}
      >
        {label}
      </p>

      <p
        className={cn(
          "tabular mt-2 break-words",
          "text-2xl font-bold leading-none",
          "tracking-[-0.035em] text-ink",
          "sm:text-[28px]",
        )}
      >
        {value}
      </p>

      {hint ? (
        <p className="mt-2 text-xs leading-relaxed text-steel">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

// =========================================================
// PROGRESS BAR
// =========================================================

interface ProgressProps {
  value: number;
  label: string;
}

export function Progress({
  value,
  label,
}: ProgressProps) {
  const v = Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : 0;

  return (
    <div
      className="flex min-w-0 items-center gap-3"
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className={cn(
          "h-2 min-w-12 flex-1",
          "overflow-hidden rounded-[2px]",
          "bg-mist",
        )}
      >
        <div
          className={cn(
            "h-full rounded-[2px]",
            "transition-[width,background-color]",
            "duration-300 ease-out",
            v === 100 ? "bg-ok" : "bg-hazard",
          )}
          style={{
            width: `${v}%`,
          }}
        />
      </div>

      <span
        className={cn(
          "tabular w-10 shrink-0",
          "text-right text-xs font-semibold",
          "leading-none text-ink",
        )}
      >
        {v}%
      </span>
    </div>
  );
}

// =========================================================
// KEY VALUE DETAILS
// =========================================================

interface KeyValueProps {
  items: [React.ReactNode, React.ReactNode][];
  className?: string;
}

export function KeyValue({
  items,
  className,
}: KeyValueProps) {
  return (
    <dl
      className={cn(
        "grid min-w-0 grid-cols-1",
        "gap-x-6 gap-y-1",
        "text-sm leading-relaxed",
        "sm:grid-cols-[minmax(140px,max-content)_minmax(0,1fr)]",
        "sm:gap-y-3",
        className,
      )}
    >
      {items.map(([k, v], i) => (
        <React.Fragment key={i}>
          <dt
            className={cn(
              "min-w-0 break-words",
              "font-semibold text-steel",
            )}
          >
            {k}
          </dt>

          <dd
            className={cn(
              "mb-3 min-w-0 break-words",
              "text-ink sm:mb-0",
            )}
          >
            {v ?? "—"}
          </dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
