import * as React from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftAddon?: React.ReactNode;
  rightAddon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      id,
      label,
      helperText,
      error,
      leftAddon,
      rightAddon,
      required,
      disabled,
      ...props
    },
    ref,
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const helperId = `${inputId}-helper`;
    const errorId = `${inputId}-error`;
    const describedBy = [error ? errorId : null, !error && helperText ? helperId : null]
      .filter(Boolean)
      .join(" ");

    return (
      <div className="w-full space-y-1.5">
        {label ? (
          <label
            htmlFor={inputId}
            className={cn(
              "block text-sm font-medium text-slate-900",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            {label}
            {required ? (
              <span className="ml-1 text-red-700" aria-hidden="true">
                *
              </span>
            ) : null}
          </label>
        ) : null}
        <div className="relative flex items-center">
          {leftAddon ? (
            <span
              className="pointer-events-none absolute left-3 inline-flex items-center text-slate-600"
              aria-hidden="true"
            >
              {leftAddon}
            </span>
          ) : null}
          <input
            ref={ref}
            id={inputId}
            required={required}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy || undefined}
            className={cn(
              "flex h-10 w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1",
              "disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500",
              error
                ? "border-red-700 focus-visible:ring-red-700"
                : "border-slate-300 hover:border-slate-400 focus-visible:border-brand-700 focus-visible:ring-brand-700",
              leftAddon ? "pl-10" : undefined,
              rightAddon ? "pr-10" : undefined,
              className,
            )}
            {...props}
          />
          {rightAddon ? (
            <span className="absolute right-3 inline-flex items-center text-slate-600">
              {rightAddon}
            </span>
          ) : null}
        </div>
        {error ? (
          <p id={errorId} role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        ) : helperText ? (
          <p id={helperId} className="text-xs text-slate-600">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = "Input";
