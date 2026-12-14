import type { ButtonHTMLAttributes, ReactNode } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost";
  children: ReactNode;
};

/** Mend button — one .primary per screen, 6px radius, 56px target. */
export function Button({ variant = "primary", children, className = "", ...rest }: Props) {
  return (
    <button type="button" className={`btn ${variant} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
}
