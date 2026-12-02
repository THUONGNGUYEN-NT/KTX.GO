import * as React from "react";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = "", ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={`w-full rounded-lg bg-[#f1f5f9] px-3 py-2.5 text-sm font-normal text-[#0f172a] placeholder:text-[#475569] outline-none ${className}`}
        {...props}
      />
    );
  }
);

Input.displayName = "Input";
