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
        "bg-[#DDF5EF] text-[#008F78] hover:bg-[#CBECE3] focus-visible:ring-[#008F78]/30",
      subtle:
        "bg-[#F2F6FA] text-[#182B43] hover:bg-[#E2EAF2] focus-visible:ring-[#182B43]/20",
      outline:
        "border border-[#E2EAF2] bg-[#FFFFFF] text-[#182B43] hover:bg-[#F2F6FA] focus-visible:ring-[#008F78]/25",
      danger:
        "bg-[#E76F75]/15 text-[#C8434A] hover:bg-[#E76F75]/25 focus-visible:ring-[#E76F75]/30",
    }[variant];

    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 ${variantStyles} ${className}`}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";
