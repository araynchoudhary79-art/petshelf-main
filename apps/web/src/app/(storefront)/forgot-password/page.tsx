"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import { ApiClientError } from "@/lib/api-client";
import { extractFieldErrors, PasswordResetRequestSchema, requestPasswordReset } from "@/lib/auth";

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);
    setSuccessMessage(null);

    const parsed = PasswordResetRequestSchema.safeParse({ email: email.trim() });
    if (!parsed.success) {
      setFieldErrors(extractFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const response = await requestPasswordReset(parsed.data);
      setSuccessMessage(response.message);
    } catch (error) {
      setServerError(
        error instanceof ApiClientError
          ? error.message
          : "Unable to process your request right now. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="py-6">
      <Card className="mx-auto w-full max-w-md">
        <CardHeader>
          <CardTitle>Reset your password</CardTitle>
          <CardDescription>
            Enter the email linked to your account and we will send reset instructions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div aria-live="polite" aria-atomic="true">
            {serverError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
              >
                {serverError}
              </p>
            ) : successMessage ? (
              <div className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-green-700"
                  aria-hidden="true"
                />
                <p>{successMessage}</p>
              </div>
            ) : null}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
            <Input
              label="Email address"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              {...(fieldErrors.email ? { error: fieldErrors.email } : {})}
            />
            <Button type="submit" isLoading={isSubmitting} className="w-full">
              Send reset link
            </Button>
          </form>

          <p className="text-center text-sm text-slate-600">
            Remember your password?{" "}
            <Link
              href="/login"
              className="font-medium text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              Back to sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
