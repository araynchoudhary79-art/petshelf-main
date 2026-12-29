import * as React from "react";
import { AlertTriangle, Inbox } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface StateFeedbackProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  className,
}: StateFeedbackProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center",
        className,
      )}
    >
      <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-600">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-600">{description}</p>
      {actionLabel && onAction ? (
        <Button variant="outline" size="sm" onClick={onAction} className="mt-4">
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function ErrorState({
  icon,
  title,
  description,
  actionLabel = "Retry",
  onAction,
  className,
}: StateFeedbackProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 px-6 py-10 text-center",
        className,
      )}
    >
      <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-700">
        {icon ?? <AlertTriangle className="h-5 w-5" aria-hidden="true" />}
      </div>
      <h3 className="text-sm font-semibold text-red-900">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-red-800">{description}</p>
      {actionLabel && onAction ? (
        <Button
          variant="outline"
          size="sm"
          onClick={onAction}
          className="mt-4 border-red-300 bg-white text-red-900 hover:bg-red-100"
        >
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
