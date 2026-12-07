import * as React from "react";

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className = "", children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={`w-full rounded-[10px] border border-[#DCE5EE] bg-[#FFFFFF] px-3 py-2.5 text-sm font-normal text-[#182B43] transition-colors hover:border-[#B8C7D6] focus:border-[#008F78] focus:outline-none focus:ring-2 focus:ring-[#008F78]/20 disabled:bg-[#F0F5F9] disabled:text-[#60758A] ${className}`}
        {...props}
      >
        {children}
      </select>
    );
  }
);

Select.displayName = "Select";
