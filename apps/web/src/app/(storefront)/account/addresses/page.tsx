"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { RequireAuth } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/storefront";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  Modal,
  Skeleton,
} from "@/components/ui";
import {
  AddressFormSchema,
  createAddress,
  deleteAddress,
  setDefaultAddress,
  updateAddress,
  useAddressesQuery,
  type AddressDto,
  type AddressFormInput,
} from "@/lib/addresses";
import { ApiClientError } from "@/lib/api-client";
import { extractFieldErrors } from "@/lib/auth";
import { addressKeys } from "@/lib/query-keys";
import {
  checkServiceability,
  PIN_CODE_PATTERN,
  type ServiceabilityResponse,
} from "@/lib/serviceability";

const EMPTY_FORM: AddressFormInput = {
  label: "Home",
  recipientName: "",
  recipientPhone: "",
  line1: "",
  line2: "",
  landmark: "",
  pincode: "",
  isDefault: false,
};

export default function AddressesPage() {
  const queryClient = useQueryClient();
  const addressesQuery = useAddressesQuery();

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<AddressFormInput>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [pinStatus, setPinStatus] = React.useState<ServiceabilityResponse | null>(null);
  const [pinChecking, setPinChecking] = React.useState(false);
  const [pinError, setPinError] = React.useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  const closeAddressModal = React.useCallback(() => setModalOpen(false), []);
  const closeDeleteModal = React.useCallback(() => setConfirmDeleteId(null), []);

  const invalidateAddresses = () => queryClient.invalidateQueries({ queryKey: addressKeys.list() });

  const saveMutation = useMutation({
    mutationFn: (payload: AddressFormInput) =>
      editingId ? updateAddress(editingId, payload) : createAddress(payload),
    onSuccess: async () => {
      await invalidateAddresses();
      setModalOpen(false);
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiClientError ? error.message : "Could not save address. Please retry.",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAddress(id),
    onSuccess: async () => {
      setConfirmDeleteId(null);
      await invalidateAddresses();
    },
  });

  const defaultMutation = useMutation({
    mutationFn: (id: string) => setDefaultAddress(id),
    onSuccess: () => invalidateAddresses(),
  });

  const openAddModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError(null);
    setPinStatus(null);
    setPinError(null);
    setModalOpen(true);
  };

  const openEditModal = (address: AddressDto) => {
    setEditingId(address.id);
    setForm({
      label: address.label,
      recipientName: address.recipientName,
      recipientPhone: address.recipientPhone,
      line1: address.line1,
      line2: address.line2 ?? "",
      landmark: address.landmark ?? "",
      pincode: address.pincode,
      isDefault: address.isDefault,
    });
    setFieldErrors({});
    setFormError(null);
    setPinStatus(null);
    setPinError(null);
    setModalOpen(true);
  };

  const handleCheckPin = async () => {
    setPinError(null);
    setPinStatus(null);
    if (!PIN_CODE_PATTERN.test(form.pincode.trim())) {
      setPinError("Enter a valid 6-digit Indian PIN code.");
      return;
    }
    setPinChecking(true);
    try {
      const result = await checkServiceability(form.pincode.trim());
      setPinStatus(result);
    } catch {
      setPinError("Could not verify PIN code right now.");
    } finally {
      setPinChecking(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const parsed = AddressFormSchema.safeParse({
      label: form.label,
      recipientName: form.recipientName,
      recipientPhone: form.recipientPhone,
      line1: form.line1,
      ...(form.line2?.trim() ? { line2: form.line2.trim() } : {}),
      ...(form.landmark?.trim() ? { landmark: form.landmark.trim() } : {}),
      pincode: form.pincode,
      isDefault: Boolean(form.isDefault),
    });

    if (!parsed.success) {
      setFieldErrors(extractFieldErrors(parsed.error));
      return;
    }
    setFieldErrors({});
    saveMutation.mutate(parsed.data);
  };

  const addresses = addressesQuery.data ?? [];

  return (
    <RequireAuth>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <Link
              href="/account"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-800 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Account
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Saved Addresses</h1>
          </div>
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openAddModal}>
            Add Address
          </Button>
        </div>

        {addressesQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : addressesQuery.isError ? (
          <ErrorState
            title="Could not load addresses"
            description="Something went wrong while fetching your saved addresses."
            actionLabel="Retry"
            onAction={() => void addressesQuery.refetch()}
          />
        ) : addresses.length === 0 ? (
          <EmptyState
            icon={<MapPin className="h-5 w-5" aria-hidden="true" />}
            title="No saved addresses yet"
            description="Add a Jaipur delivery address for faster checkout."
            actionLabel="Add Address"
            onAction={openAddModal}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {addresses.map((address) => (
              <Card
                key={address.id}
                className={address.isDefault ? "border-brand-300 ring-1 ring-brand-200" : undefined}
              >
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <CardTitle className="text-base">{address.label}</CardTitle>
                  {address.isDefault ? <Badge variant="brand">Default</Badge> : null}
                </CardHeader>
                <CardContent className="space-y-1 text-sm text-slate-700">
                  <p className="font-medium text-slate-900">{address.recipientName}</p>
                  <p>{address.line1}</p>
                  {address.line2 ? <p>{address.line2}</p> : null}
                  {address.landmark ? (
                    <p className="text-xs text-slate-600">{address.landmark}</p>
                  ) : null}
                  <p>PIN: {address.pincode}</p>
                  <p className="text-xs text-slate-600">Phone: {address.recipientPhone}</p>
                </CardContent>
                <CardFooter className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => openEditModal(address)}
                  >
                    Edit
                  </Button>
                  {!address.isDefault ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      isLoading={
                        defaultMutation.isPending && defaultMutation.variables === address.id
                      }
                      onClick={() => defaultMutation.mutate(address.id)}
                    >
                      Set as Default
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto text-red-700 hover:bg-red-50 hover:text-red-800"
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => setConfirmDeleteId(address.id)}
                  >
                    Delete
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}

        <Modal
          open={modalOpen}
          onClose={closeAddressModal}
          title={editingId ? "Edit Address" : "Add New Address"}
          description="Save a delivery address within Jaipur launch areas."
          footer={
            <>
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="address-form" isLoading={saveMutation.isPending}>
                {editingId ? "Save Changes" : "Save Address"}
              </Button>
            </>
          }
        >
          <form id="address-form" onSubmit={handleSubmit} noValidate className="space-y-3">
            <div aria-live="polite" aria-atomic="true">
              {formError ? (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
                >
                  {formError}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Label"
                name="label"
                placeholder="Home / Office"
                value={form.label}
                onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
                {...(fieldErrors.label ? { error: fieldErrors.label } : {})}
              />
              <Input
                label="Recipient Name"
                name="recipientName"
                value={form.recipientName}
                onChange={(e) => setForm((prev) => ({ ...prev, recipientName: e.target.value }))}
                {...(fieldErrors.recipientName ? { error: fieldErrors.recipientName } : {})}
              />
            </div>

            <Input
              label="Mobile Number"
              type="tel"
              name="recipientPhone"
              inputMode="numeric"
              maxLength={10}
              value={form.recipientPhone}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  recipientPhone: e.target.value.replace(/\D/g, "").slice(0, 10),
                }))
              }
              {...(fieldErrors.recipientPhone ? { error: fieldErrors.recipientPhone } : {})}
            />

            <Input
              label="Address Line 1"
              name="line1"
              value={form.line1}
              onChange={(e) => setForm((prev) => ({ ...prev, line1: e.target.value }))}
              {...(fieldErrors.line1 ? { error: fieldErrors.line1 } : {})}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Address Line 2 (optional)"
                name="line2"
                value={form.line2 ?? ""}
                onChange={(e) => setForm((prev) => ({ ...prev, line2: e.target.value }))}
              />
              <Input
                label="Landmark (optional)"
                name="landmark"
                value={form.landmark ?? ""}
                onChange={(e) => setForm((prev) => ({ ...prev, landmark: e.target.value }))}
              />
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Input
                  label="PIN Code"
                  name="pincode"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="302017"
                  value={form.pincode}
                  onChange={(e) => {
                    setForm((prev) => ({
                      ...prev,
                      pincode: e.target.value.replace(/\D/g, "").slice(0, 6),
                    }));
                    setPinStatus(null);
                    setPinError(null);
                  }}
                  {...(fieldErrors.pincode ? { error: fieldErrors.pincode } : {})}
                />
              </div>
              <Button
                variant="outline"
                isLoading={pinChecking}
                onClick={() => void handleCheckPin()}
              >
                Check PIN
              </Button>
            </div>

            <div aria-live="polite">
              {pinError ? (
                <p className="text-xs font-medium text-red-700">{pinError}</p>
              ) : pinStatus?.serviceable ? (
                <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
                  <span>{pinStatus.areaName ?? pinStatus.cityName ?? "Jaipur"} is serviceable</span>
                  {pinStatus.codEnabled ? (
                    <Badge variant="success" size="sm" className="ml-auto">
                      COD
                    </Badge>
                  ) : null}
                </div>
              ) : pinStatus && !pinStatus.serviceable ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Not serviceable yet — delivery is currently limited to Jaipur launch areas.
                </p>
              ) : null}
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(form.isDefault)}
                onChange={(e) => setForm((prev) => ({ ...prev, isDefault: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-700"
              />
              Set as default delivery address
            </label>
          </form>
        </Modal>

        <Modal
          open={Boolean(confirmDeleteId)}
          onClose={closeDeleteModal}
          title="Delete address?"
          description="This address will be removed from your saved address book."
          size="sm"
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmDeleteId(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                isLoading={deleteMutation.isPending}
                onClick={() => {
                  if (confirmDeleteId) deleteMutation.mutate(confirmDeleteId);
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-700">You can add this address again anytime.</p>
        </Modal>
      </div>
    </RequireAuth>
  );
}
