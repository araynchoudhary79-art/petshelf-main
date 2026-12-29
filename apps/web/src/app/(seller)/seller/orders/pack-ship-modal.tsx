"use client";

import { useState, type FormEvent } from "react";
import {
  updateSellerSubOrderStatus,
  type SellerSubOrderDetail,
  type SellerSubOrderSummary,
} from "./orders-api";
import {
  INDIAN_COURIER_PRESETS,
  validatePackShipInput,
  type CourierPreset,
  type PackShipValidationErrors,
} from "./orders-validation";

export function PackShipModal({
  subOrder,
  hasConsumableItems,
  onClose,
  onUpdated,
}: {
  subOrder: SellerSubOrderSummary;
  hasConsumableItems: boolean;
  onClose: () => void;
  onUpdated: (updated: SellerSubOrderDetail) => void;
}) {
  const initialTarget: "PACKED" | "SHIPPED" =
    subOrder.status === "CONFIRMED" ? "PACKED" : "SHIPPED";

  const [targetStatus, setTargetStatus] = useState<"PACKED" | "SHIPPED">(initialTarget);
  const [courierPreset, setCourierPreset] = useState<CourierPreset>("Delhivery");
  const [customCourierName, setCustomCourierName] = useState("");
  const [trackingNumber, setTrackingNumber] = useState(subOrder.trackingNumber ?? "");
  const [batchExpiryNotes, setBatchExpiryNotes] = useState("");
  const [errors, setErrors] = useState<PackShipValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const check = validatePackShipInput({
      currentStatus: subOrder.status,
      targetStatus,
      courierPreset,
      customCourierName,
      trackingNumber,
      batchExpiryNotes,
      hasConsumableItems,
    });
    setErrors(check.errors);
    if (!check.valid) {
      return;
    }

    setSubmitting(true);
    try {
      const updated = await updateSellerSubOrderStatus(subOrder.id, {
        status: targetStatus,
        ...(targetStatus === "SHIPPED" && check.resolvedCourierName
          ? { courierName: check.resolvedCourierName }
          : {}),
        ...(targetStatus === "SHIPPED" && check.trimmedTrackingNumber
          ? { trackingNumber: check.trimmedTrackingNumber }
          : {}),
        ...(check.trimmedBatchNotes ? { batchExpiryNotes: check.trimmedBatchNotes } : {}),
      });
      onUpdated(updated);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to update fulfillment status.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Fulfill ${subOrder.subOrderNumber}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 p-4"
    >
      <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-neutral-100 pb-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">
              {subOrder.status === "CONFIRMED" ? "Pack Sub-Order" : "Ship Sub-Order"}
            </h2>
            <p className="text-xs text-neutral-500">
              {subOrder.subOrderNumber} • Parent {subOrder.orderNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100"
          >
            Close
          </button>
        </div>

        {hasConsumableItems ? (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <strong>Consumable Compliance Required:</strong> This order includes pet food or treats.
            Record batch number and expiry date before dispatching.
          </div>
        ) : null}

        {submitError ? (
          <div
            role="alert"
            className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {submitError}
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="fulfill-status"
              className="mb-1 block text-xs font-medium text-neutral-700"
            >
              Next Fulfillment Status
            </label>
            <select
              id="fulfill-status"
              value={targetStatus}
              onChange={(e) => setTargetStatus(e.target.value as "PACKED" | "SHIPPED")}
              className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm"
            >
              {subOrder.status === "CONFIRMED" ? (
                <option value="PACKED">PACKED (Ready for pickup)</option>
              ) : (
                <option value="SHIPPED">SHIPPED (Handed over to courier)</option>
              )}
            </select>
            {errors.targetStatus ? (
              <p className="mt-1 text-xs text-red-600">{errors.targetStatus}</p>
            ) : null}
          </div>

          {targetStatus === "SHIPPED" ? (
            <>
              <div>
                <label
                  htmlFor="courier-preset"
                  className="mb-1 block text-xs font-medium text-neutral-700"
                >
                  Courier Partner
                </label>
                <select
                  id="courier-preset"
                  value={courierPreset}
                  onChange={(e) => setCourierPreset(e.target.value as CourierPreset)}
                  className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm"
                >
                  {INDIAN_COURIER_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset}
                    </option>
                  ))}
                </select>
                {courierPreset === "Other" ? (
                  <input
                    type="text"
                    value={customCourierName}
                    onChange={(e) => setCustomCourierName(e.target.value)}
                    placeholder="Enter custom courier name..."
                    className="mt-2 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                  />
                ) : null}
                {errors.courierName ? (
                  <p className="mt-1 text-xs text-red-600">{errors.courierName}</p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="awb-input"
                  className="mb-1 block text-xs font-medium text-neutral-700"
                >
                  AWB / Tracking Number
                </label>
                <input
                  id="awb-input"
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="e.g. AWB123456789"
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
                {errors.trackingNumber ? (
                  <p className="mt-1 text-xs text-red-600">{errors.trackingNumber}</p>
                ) : null}
              </div>
            </>
          ) : null}

          <div>
            <label
              htmlFor="batch-notes"
              className="mb-1 block text-xs font-medium text-neutral-700"
            >
              Batch &amp; Expiry Notes {hasConsumableItems ? "(Required)" : "(Optional)"}
            </label>
            <textarea
              id="batch-notes"
              rows={2}
              value={batchExpiryNotes}
              onChange={(e) => setBatchExpiryNotes(e.target.value)}
              placeholder="e.g. Batch B2026-12, Exp 2027-12"
              className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
            />
            {errors.batchExpiryNotes ? (
              <p className="mt-1 text-xs text-red-600">{errors.batchExpiryNotes}</p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 border-t border-neutral-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-neutral-300 px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {submitting
                ? "Updating..."
                : targetStatus === "PACKED"
                  ? "Confirm Packed"
                  : "Confirm Shipped"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
