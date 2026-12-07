import * as React from "react";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "subtle" | "outline" | "danger";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = "", variant = "primary", type = "button", ...props }, ref) => {
    const variantStyles = {
      primary:
        "bg-[#008F78] text-[#FFFFFF] hover:bg-[#087F72] focus-visible:ring-[#008F78]/35",
      secondary:
        "bg-[#DDF5EF] text-[#087F72] hover:bg-[#CBECE3] focus-visible:ring-[#008F78]/30",
      subtle:
        "bg-[#F0F5F9] text-[#182B43] hover:bg-[#E2EBF2] focus-visible:ring-[#182B43]/20",
      outline:
        "border border-[#DCE5EE] bg-[#FFFFFF] text-[#182B43] hover:bg-[#F0F5F9] focus-visible:ring-[#008F78]/25",
      danger:
        "border border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FECACA] focus-visible:ring-[#DC2626]/25",
    }[variant];

    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 ${variantStyles} ${className}`}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";
