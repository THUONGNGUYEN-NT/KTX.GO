import * as React from "react";

export type CheckboxProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className = "", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type="checkbox"
        className={`mt-0.5 h-4 w-4 shrink-0 rounded-sm accent-[#0f766e] ${className}`}
        {...props}
      />
    );
  }
);

Checkbox.displayName = "Checkbox";
