import * as React from "react";

export type CheckboxProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className = "", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type="checkbox"
        className={`mt-0.5 h-4 w-4 shrink-0 rounded-[4px] border border-[#B8C7D6] accent-[#008F78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008F78]/30 ${className}`}
        {...props}
      />
    );
  }
);

Checkbox.displayName = "Checkbox";
