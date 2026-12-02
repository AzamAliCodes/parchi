import type { ButtonHTMLAttributes, Ref } from "react";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: "primary" | "secondary" | "ghost";
  readonly ref?: Ref<HTMLButtonElement> | undefined;
}

const VARIANTS = {
  primary: "bg-ink text-raised border-ink min-h-11 md:min-h-9 px-4",
  secondary: "bg-raised text-ink border-rule min-h-9 px-3",
  ghost: "bg-transparent text-ink border-transparent min-h-6 px-2 underline",
} as const;

export function Button({ variant = "secondary", className = "", ...rest }: Props) {
  return (
    <button
      type="button"
      className={`text-label inline-flex min-w-6 items-center justify-center gap-2 rounded border disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}
