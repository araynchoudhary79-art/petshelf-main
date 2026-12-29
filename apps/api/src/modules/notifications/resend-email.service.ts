import { Injectable, Logger } from "@nestjs/common";
import { renderEmailTemplate } from "./templates/email-templates.js";

export interface SendEmailInput {
  to: string;
  template: string;
  data?: Record<string, unknown>;
}

export interface SendEmailResult {
  id: string;
  dryRun: boolean;
}

const DEFAULT_EMAIL_FROM = "PetShelf <noreply@petshelf.in>";
const RESEND_API_URL = "https://api.resend.com/emails";

export class RetryableEmailError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "RetryableEmailError";
  }
}

@Injectable()
export class ResendEmailService {
  private readonly logger = new Logger(ResendEmailService.name);

  async sendTemplatedEmail(input: SendEmailInput): Promise<SendEmailResult> {
    const rendered = renderEmailTemplate(input.template, input.data ?? {});
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM;
    const isProd = process.env.NODE_ENV === "production";
    const isPlaceholder = !apiKey || apiKey.toLowerCase().includes("placeholder");

    if (isPlaceholder && !isProd) {
      this.logger.log(
        {
          dryRun: true,
          to: input.to,
          from,
          template: input.template,
          subject: rendered.subject,
        },
        "Email delivery skipped (RESEND_API_KEY unset in non-production)",
      );
      return { id: "dry-run", dryRun: true };
    }

    if (!apiKey) {
      throw new RetryableEmailError("RESEND_API_KEY is missing in production", 500);
    }

    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      }),
    });

    if (response.status === 429 || response.status >= 500) {
      const errorText = await response.text().catch(() => "");
      throw new RetryableEmailError(
        `Resend API temporary failure (${response.status}): ${errorText}`,
        response.status,
      );
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(`Resend API rejected email (${response.status}): ${errorText}`);
    }

    const body = (await response.json()) as { id?: string };
    return { id: body.id ?? "unknown", dryRun: false };
  }
}
