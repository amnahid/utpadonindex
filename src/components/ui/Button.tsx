import * as React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost" | "dark";
  size?: "sm" | "md" | "lg";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-emerald-700 text-white hover:bg-emerald-800 active:bg-emerald-900 shadow-sm border border-emerald-700",
      secondary:
        "bg-emerald-50 text-emerald-900 hover:bg-emerald-100 border border-emerald-200",
      outline:
        "bg-white text-slate-800 hover:bg-slate-50 border border-slate-300 shadow-xs",
      danger:
        "bg-rose-600 text-white hover:bg-rose-700 border border-rose-600 shadow-sm",
      ghost: "bg-transparent text-slate-700 hover:bg-slate-100 border border-transparent",
      dark: "bg-slate-900 text-white hover:bg-slate-800 border border-slate-900 shadow-sm",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "px-3 py-1.5 text-xs min-h-[36px] rounded-lg gap-1.5",
      md: "px-4 py-2.5 text-sm min-h-[42px] rounded-lg gap-2",
      lg: "px-5 py-3 text-base min-h-[48px] rounded-xl gap-2.5",
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";
