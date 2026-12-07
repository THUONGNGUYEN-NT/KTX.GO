import * as React from "react";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "subtle";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = "", variant = "primary", type = "button", ...props }, ref) => {
    const variantStyles = {
      primary:
        "bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-sm hover:brightness-105",
      secondary:
        "bg-teal-50 text-teal-800 ring-1 ring-teal-200 hover:bg-teal-100",
      subtle:
        "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
    }[variant];

    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition active:scale-[0.99] disabled:opacity-50 ${variantStyles} ${className}`}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";
