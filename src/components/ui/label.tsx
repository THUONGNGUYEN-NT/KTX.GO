import * as React from "react";

export type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement>;

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className = "", ...props }, ref) => {
    return (
      <label
        ref={ref}
        className={`block text-[13px] font-semibold text-[#182B43] ${className}`}
        {...props}
      />
    );
  }
);

Label.displayName = "Label";
