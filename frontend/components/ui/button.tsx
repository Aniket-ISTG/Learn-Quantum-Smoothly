import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/ui/cn";
import { Icon, type IconName } from "./icon";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-card border border-accent hover:bg-accent-ink hover:border-accent-ink",
  secondary: "bg-raised text-ink border border-line hover:border-line-strong",
  ghost: "bg-transparent text-ink-2 border border-transparent hover:text-ink hover:bg-raised",
  danger: "bg-transparent text-negative border border-negative/45 hover:bg-negative/10",
};
const SIZE: Record<Size, string> = {
  sm: "h-8 min-w-8 px-3 text-small",
  md: "h-9 min-w-9 px-4 text-body",
  lg: "h-11 min-w-11 px-5 text-body",
};
const SQUARE: Record<Size, string> = { sm: "size-8", md: "size-9", lg: "size-11" };

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors duration-150 ease-out select-none disabled:opacity-50 disabled:pointer-events-none aria-busy:cursor-progress";

function buttonClass(variant: Variant, size: Size, extra?: string) {
  return cn(BASE, VARIANT[variant], SIZE[size], extra);
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  loading?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="size-3.5 rounded-full border-2 border-current border-t-transparent animate-spin"
        />
      ) : icon ? (
        <Icon name={icon} />
      ) : null}
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  size = "md",
  active,
  className,
  type = "button",
  ...rest
}: {
  icon: IconName;
  label: string;
  size?: Size;
  active?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={typeof active === "boolean" ? active : undefined}
      className={cn(
        BASE,
        SQUARE[size],
        "border border-transparent hover:bg-raised",
        active ? "text-accent-ink bg-raised border-line" : "text-ink-2 hover:text-ink",
        className,
      )}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  ...rest
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...rest}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </Link>
  );
}
