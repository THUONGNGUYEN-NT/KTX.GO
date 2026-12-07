import * as React from "react";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "mint" | "primary" | "neutral" | "warning" | "danger";
}

export function Badge({
  className = "",
  variant = "neutral",
  ...props
}: BadgeProps) {
  const styles = {
    mint: "bg-[#DDF5EF] text-[#087F72]",
    primary: "bg-[#008F78] text-[#FFFFFF]",
    neutral: "bg-[#F0F5F9] text-[#60758A]",
    warning: "bg-[#FEF3C7] text-[#92400E]",
    danger: "bg-[#FEE2E2] text-[#B91C1C]",
  }[variant];

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs font-semibold leading-none ${styles} ${className}`}
      {...props}
    />
  );
}
