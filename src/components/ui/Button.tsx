import type { ButtonHTMLAttributes, Ref } from "react";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: "primary" | "secondary" | "ghost";
  readonly ref?: Ref<HTMLButtonElement> | undefined;
}

const VARIANTS = {
  primary: "clay-primary bg-accent text-raised border-accent min-h-11 md:min-h-9 px-5",
  secondary: "clay-button bg-raised text-ink border-rule min-h-9 px-4",
  ghost: "bg-transparent text-ink border-transparent min-h-6 px-2 underline",
} as const;

export function Button({ variant = "secondary", className = "", ...rest }: Props) {
  return (
    <button
      type="button"
      className={`text-label inline-flex min-w-6 items-center justify-center gap-2 rounded-full border disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}
