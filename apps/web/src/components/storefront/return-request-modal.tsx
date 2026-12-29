"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ImagePlus, X } from "lucide-react";
import { Badge, Button, Modal, Select } from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import { extractFieldErrors } from "@/lib/auth";
import { orderKeys } from "@/lib/query-keys";
import {
  createReturnRequest,
  MAX_RETURN_PHOTOS,
  requestReturnPhotoUpload,
  RETURN_REASON_OPTIONS,
  ReturnRequestFormSchema,
  validateReturnPhoto,
  type ReturnReason,
} from "@/lib/returns";

export interface ReturnRequestModalProps {
  open: boolean;
  onClose: () => void;
  orderId: string;
  subOrderId: string;
  sellerName: string;
}

export function ReturnRequestModal({
  open,
  onClose,
  orderId,
  subOrderId,
  sellerName,
}: ReturnRequestModalProps) {
  const queryClient = useQueryClient();
  const [reason, setReason] = React.useState<ReturnReason>("DAMAGED_ITEM");
  const [description, setDescription] = React.useState("");
  const [photos, setPhotos] = React.useState<Array<{ name: string; fileUrl: string }>>([]);
  const [photoError, setPhotoError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const wasOpenRef = React.useRef(false);
  React.useEffect(() => {
    if (open && !wasOpenRef.current) {
      setReason("DAMAGED_ITEM");
      setDescription("");
      setPhotos([]);
      setPhotoError(null);
      setFieldErrors({});
      setServerError(null);
      setSubmitted(false);
    }
    wasOpenRef.current = open;
  }, [open]);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (photos.length >= MAX_RETURN_PHOTOS) {
      setPhotoError(`You can attach up to ${MAX_RETURN_PHOTOS} photos.`);
      return;
    }

    const validationError = validateReturnPhoto(file);
    if (validationError) {
      setPhotoError(validationError);
      return;
    }

    setPhotoError(null);
    try {
      const { fileUrl } = await requestReturnPhotoUpload({
        fileName: file.name,
        contentType: file.type,
      });
      setPhotos((prev) => [...prev, { name: file.name, fileUrl }]);
    } catch {
      setPhotoError("Could not upload photo right now. Please try again.");
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);

    const parsed = ReturnRequestFormSchema.safeParse({
      reason,
      description,
      photoUrls: photos.map((p) => p.fileUrl),
    });

    if (!parsed.success) {
      setFieldErrors(extractFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      await createReturnRequest({
        orderId,
        subOrderId,
        reason: parsed.data.reason,
        description: parsed.data.description,
        ...(parsed.data.photoUrls ? { photoUrls: parsed.data.photoUrls } : {}),
      });
      await queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) });
      setSubmitted(true);
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : "Could not submit return request.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request a Return"
      description={`Submit a return request for items from ${sellerName}.`}
      size="sm"
      footer={
        submitted ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="return-request-form" isLoading={isSubmitting}>
              Submit Return
            </Button>
          </>
        )
      }
    >
      <div aria-live="polite" aria-atomic="true">
        {submitted ? (
          <div className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
            <p>Your return request has been submitted. Our Jaipur team will review it shortly.</p>
          </div>
        ) : (
          <form
            id="return-request-form"
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="space-y-4"
          >
            <Select
              label="Return reason"
              value={reason}
              onChange={(e) => setReason(e.target.value as ReturnReason)}
              options={RETURN_REASON_OPTIONS}
              disabled={isSubmitting}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="return-description"
                className="block text-sm font-medium text-slate-900"
              >
                Describe the issue
              </label>
              <textarea
                id="return-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isSubmitting}
                placeholder="Tell us about damaged packaging, expiry date, or missing items..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700"
              />
              {fieldErrors.description ? (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {fieldErrors.description}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="return-photo" className="text-sm font-medium text-slate-900">
                  Evidence photos (optional)
                </label>
                <span className="text-xs text-slate-500">
                  {photos.length}/{MAX_RETURN_PHOTOS}
                </span>
              </div>
              <label
                htmlFor="return-photo"
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <ImagePlus className="h-4 w-4 text-brand-700" aria-hidden="true" />
                <span>Attach JPG, PNG, or WebP (max 5 MB)</span>
              </label>
              <input
                id="return-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
              {photoError ? (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {photoError}
                </p>
              ) : null}
              {photos.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {photos.map((photo) => (
                    <Badge key={photo.fileUrl} variant="neutral" className="gap-1.5 pr-1.5">
                      <span className="max-w-[140px] truncate">{photo.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${photo.name}`}
                        onClick={() =>
                          setPhotos((prev) => prev.filter((p) => p.fileUrl !== photo.fileUrl))
                        }
                        className="rounded-full p-0.5 hover:bg-slate-200"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>

            {serverError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
              >
                {serverError}
              </p>
            ) : null}
          </form>
        )}
      </div>
    </Modal>
  );
}
