import * as React from "react";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "subtle";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = "", variant = "primary", type = "button", ...props }, ref) => {
    const variantStyles = {
      primary: "bg-[#0f766e] text-white",
      secondary: "bg-[#ccf1eb] text-[#0f766e]",
      subtle: "bg-[#f1f5f9] text-[#0f172a]",
    }[variant];

    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold disabled:opacity-50 ${variantStyles} ${className}`}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";
