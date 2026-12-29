"use client";

import { formatPaise } from "@petshelf/shared-types";
import { useState, type FormEvent } from "react";
import { createIdempotencyKey } from "../../../../../lib/api-client";
import {
  initiateSubOrderRefund,
  type AdminOrderSubOrderDetail,
  type AdminRefundResult,
} from "./order-detail-api";
import {
  REFUND_REASON_PRESETS,
  validateRefundInput,
  type RefundMode,
} from "./order-detail-validation";

export function RefundModal({
  subOrder,
  remainingRefundablePaise,
  onClose,
  onRefunded,
}: {
  subOrder: AdminOrderSubOrderDetail;
  remainingRefundablePaise: bigint;
  onClose: () => void;
  onRefunded: (result: AdminRefundResult) => void;
}) {
  // Stable idempotency key retained across retries for this modal attempt.
  const [idempotencyKey] = useState<string>(() => createIdempotencyKey());
  const [mode, setMode] = useState<RefundMode>("FULL");
  const [partialAmountRupees, setPartialAmountRupees] = useState("");
  const [reason, setReason] = useState("");
  const [restoreStock, setRestoreStock] = useState(false);

  const [errors, setErrors] = useState<{
    amount?: string | undefined;
    reason?: string | undefined;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const check = validateRefundInput({
      mode,
      partialAmountRupees,
      remainingRefundablePaise,
      reason,
    });
    setErrors(check.errors);
    if (!check.valid || check.amountPaise === undefined) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await initiateSubOrderRefund(
        subOrder.id,
        {
          reason: check.trimmedReason,
          restoreStock,
          ...(mode === "PARTIAL" ? { amountPaise: Number(check.amountPaise) } : {}),
        },
        idempotencyKey,
      );
      onRefunded(result);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to process refund request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Initiate refund for ${subOrder.subOrderNumber}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 p-4"
    >
      <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-neutral-100 pb-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Initiate Admin Refund</h2>
            <p className="text-xs text-neutral-500">
              {subOrder.subOrderNumber} • {subOrder.sellerName}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100 disabled:opacity-50"
          >
            Close
          </button>
        </div>

        <div className="mb-4 flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-xs">
          <span className="text-neutral-600">Remaining Refundable Balance</span>
          <span className="font-semibold text-neutral-900">
            {formatPaise(remainingRefundablePaise)}
          </span>
        </div>

        {submitError ? (
          <div
            role="alert"
            className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {submitError}
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("FULL")}
              className={`rounded-md border px-3 py-2 text-xs font-medium ${
                mode === "FULL"
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50"
              }`}
            >
              Full Refund ({formatPaise(remainingRefundablePaise)})
            </button>
            <button
              type="button"
              onClick={() => setMode("PARTIAL")}
              className={`rounded-md border px-3 py-2 text-xs font-medium ${
                mode === "PARTIAL"
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50"
              }`}
            >
              Partial Refund
            </button>
          </div>

          {mode === "PARTIAL" ? (
            <div>
              <label
                htmlFor="partial-refund-inr"
                className="mb-1 block text-xs font-medium text-neutral-700"
              >
                Partial Refund Amount (₹)
              </label>
              <input
                id="partial-refund-inr"
                type="text"
                inputMode="decimal"
                value={partialAmountRupees}
                onChange={(e) => setPartialAmountRupees(e.target.value)}
                placeholder="e.g. 250.00"
                aria-invalid={Boolean(errors.amount)}
                aria-describedby={errors.amount ? "refund-amount-err" : undefined}
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
              />
              {errors.amount ? (
                <p id="refund-amount-err" className="mt-1 text-xs text-red-600">
                  {errors.amount}
                </p>
              ) : null}
            </div>
          ) : errors.amount ? (
            <p className="text-xs text-red-600">{errors.amount}</p>
          ) : null}

          {/* Reason Presets & Input */}
          <div>
            <label
              htmlFor="refund-reason"
              className="mb-1 block text-xs font-medium text-neutral-700"
            >
              Refund Reason (min 5 chars)
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {REFUND_REASON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="rounded-full border border-neutral-300 bg-neutral-50 px-2.5 py-0.5 text-[11px] text-neutral-700 hover:bg-neutral-100"
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              id="refund-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this refund is being issued..."
              aria-invalid={Boolean(errors.reason)}
              aria-describedby={errors.reason ? "refund-reason-err" : undefined}
              className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
            {errors.reason ? (
              <p id="refund-reason-err" className="mt-1 text-xs text-red-600">
                {errors.reason}
              </p>
            ) : null}
          </div>

          <label className="flex items-center gap-2 text-xs text-neutral-700">
            <input
              type="checkbox"
              checked={restoreStock}
              onChange={(e) => setRestoreStock(e.target.checked)}
            />
            Restore variant inventory stock after refund
          </label>

          <p className="font-mono text-[10px] text-neutral-400">
            Idempotency-Key: {idempotencyKey}
          </p>

          <div className="flex justify-end gap-2 border-t border-neutral-100 pt-3">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-md border border-neutral-300 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {submitting ? "Processing Refund..." : "Confirm Refund"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
