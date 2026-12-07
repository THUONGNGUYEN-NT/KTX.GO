import * as React from "react";

export function Card({
  className = "",
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-[16px] border border-[#DCE5EE] bg-[#FFFFFF] p-4 shadow-[0_1px_3px_rgba(24,43,67,0.06),0_1px_2px_rgba(24,43,67,0.04)] sm:p-5 ${className}`}
      {...props}
    />
  );
}
