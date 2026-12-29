"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, MapPin, RefreshCw } from "lucide-react";
import { Badge, Button, Input, Modal } from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import { PIN_CODE_PATTERN, useServiceabilityQuery } from "@/lib/serviceability";
import { useLocation } from "./location-context";

const POPULAR_JAIPUR_PINS = ["302001", "302017", "302020"] as const;

export function PinCheckerModal() {
  const { city, pinCode, isModalOpen, setLocation, clearPin, closePinModal } = useLocation();
  const [draftPin, setDraftPin] = React.useState(pinCode ?? "");
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [submittedPin, setSubmittedPin] = React.useState<string | null>(null);
  const lastAppliedPinRef = React.useRef<string | null>(null);
  const wasOpenRef = React.useRef(false);

  const query = useServiceabilityQuery(submittedPin);
  const isChecking = query.isFetching;

  React.useEffect(() => {
    if (isModalOpen && !wasOpenRef.current) {
      setDraftPin(pinCode ?? "");
      setValidationError(null);
      setSubmittedPin(null);
      lastAppliedPinRef.current = null;
    }
    wasOpenRef.current = isModalOpen;
  }, [isModalOpen, pinCode]);

  React.useEffect(() => {
    if (!submittedPin || !query.isSuccess || !query.data.serviceable) {
      return;
    }
    if (query.data.pincode !== submittedPin || lastAppliedPinRef.current === query.data.pincode) {
      return;
    }
    lastAppliedPinRef.current = query.data.pincode;
    setLocation(query.data.cityName ?? "Jaipur", query.data.pincode);
  }, [submittedPin, query.isSuccess, query.data, setLocation]);

  const handlePinChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = event.target.value.replace(/\D/g, "").slice(0, 6);
    setDraftPin(digitsOnly);
    if (validationError) setValidationError(null);
  };

  const submitPin = (rawPin: string) => {
    const normalized = rawPin.trim();
    if (!PIN_CODE_PATTERN.test(normalized)) {
      setValidationError("Enter a valid 6-digit Indian PIN code.");
      return;
    }
    setValidationError(null);
    lastAppliedPinRef.current = null;
    setSubmittedPin(normalized);
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitPin(draftPin);
  };

  const handleChipClick = (chipPin: string) => {
    setDraftPin(chipPin);
    submitPin(chipPin);
  };

  const handleClearPin = () => {
    clearPin();
    setDraftPin("");
    setSubmittedPin(null);
    setValidationError(null);
    lastAppliedPinRef.current = null;
  };

  const errorMessage =
    query.error instanceof ApiClientError
      ? query.error.message
      : "Could not check delivery availability right now. Please try again.";

  return (
    <Modal
      open={isModalOpen}
      onClose={closePinModal}
      title="Check Delivery Availability"
      description="Enter your 6-digit PIN code to confirm Jaipur launch delivery and COD eligibility."
      size="sm"
      footer={
        <Button variant="outline" onClick={closePinModal}>
          Done
        </Button>
      }
    >
      <div className="space-y-4">
        {pinCode ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-brand-700" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-700">Saved:</span>
              <Badge variant="brand" size="sm">
                {city} — {pinCode}
              </Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={handleClearPin} className="h-7 px-2 text-xs">
              Clear PIN
            </Button>
          </div>
        ) : null}

        <form onSubmit={handleFormSubmit} noValidate className="space-y-3">
          <Input
            label="Delivery PIN code"
            name="pincode"
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="e.g. 302017"
            maxLength={6}
            value={draftPin}
            onChange={handlePinChange}
            disabled={isChecking}
            {...(validationError ? { error: validationError } : {})}
          />
          <Button type="submit" isLoading={isChecking} className="w-full">
            {isChecking ? "Checking PIN..." : "Check availability"}
          </Button>
        </form>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-600">Popular Jaipur PIN codes</p>
          <div className="flex flex-wrap gap-2">
            {POPULAR_JAIPUR_PINS.map((chipPin) => (
              <Button
                key={chipPin}
                variant="outline"
                size="sm"
                disabled={isChecking}
                onClick={() => handleChipClick(chipPin)}
                className="h-7 rounded-full px-3 text-xs"
              >
                {chipPin}
              </Button>
            ))}
          </div>
        </div>

        <div aria-live="polite" aria-atomic="true" className="min-h-[56px]">
          {isChecking ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              Checking serviceability for {submittedPin}...
            </p>
          ) : query.isError ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <p>{errorMessage}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                className="h-7 shrink-0 border-red-300 bg-white px-2 text-xs text-red-900 hover:bg-red-100"
              >
                Retry
              </Button>
            </div>
          ) : submittedPin && query.isSuccess && query.data.serviceable ? (
            <div className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-xs text-green-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Delivering to {query.data.cityName ?? "Jaipur"} — {query.data.pincode}
                </p>
                {query.data.areaName ? <p>{query.data.areaName}</p> : null}
                <Badge variant={query.data.codEnabled ? "success" : "neutral"} size="sm">
                  {query.data.codEnabled ? "COD available" : "Prepaid only"}
                </Badge>
              </div>
            </div>
          ) : submittedPin && query.isSuccess && !query.data.serviceable ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <p>
                Delivery to <strong>{query.data.pincode}</strong> is not available yet. PetShelf is
                currently live in Jaipur launch areas only.
              </p>
            </div>
          ) : (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Enter a Jaipur PIN code (for example 302001, 302017, or 302020) to check availability.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
