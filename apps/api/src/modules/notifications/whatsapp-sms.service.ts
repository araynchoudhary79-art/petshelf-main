import { Injectable, Logger } from "@nestjs/common";
import { renderWhatsAppText } from "./templates/email-templates.js";

export interface SendWhatsAppInput {
  channel: "WHATSAPP" | "SMS";
  to: string;
  template: string;
  data?: Record<string, unknown>;
}

export interface SendWhatsAppResult {
  id: string;
  dryRun: boolean;
}

export class RetryableWhatsAppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "RetryableWhatsAppError";
  }
}

@Injectable()
export class WhatsAppSmsService {
  private readonly logger = new Logger(WhatsAppSmsService.name);

  async sendMessage(input: SendWhatsAppInput): Promise<SendWhatsAppResult> {
    const message = renderWhatsAppText(input.template, input.data ?? {});
    const providerUrl = process.env.WHATSAPP_PROVIDER_URL?.trim();
    const apiKey = process.env.WHATSAPP_API_KEY?.trim();
    const isProd = process.env.NODE_ENV === "production";

    if ((!providerUrl || !apiKey || apiKey.toLowerCase().includes("placeholder")) && !isProd) {
      this.logger.log(
        {
          dryRun: true,
          channel: input.channel,
          to: input.to,
          template: input.template,
        },
        "WhatsApp/SMS delivery skipped (provider credentials unset in non-production)",
      );
      return { id: "dry-run", dryRun: true };
    }

    if (!providerUrl || !apiKey) {
      throw new RetryableWhatsAppError("WhatsApp/SMS credentials missing in production", 500);
    }

    const response = await fetch(providerUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        channel: input.channel,
        to: input.to,
        template: input.template,
        message,
      }),
    });

    if (response.status === 429 || response.status >= 500) {
      const errorText = await response.text().catch(() => "");
      throw new RetryableWhatsAppError(
        `WhatsApp/SMS provider temporary failure (${response.status}): ${errorText}`,
        response.status,
      );
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(`WhatsApp/SMS provider rejected message (${response.status}): ${errorText}`);
    }

    const body = (await response.json()) as { id?: string };
    return { id: body.id ?? "unknown", dryRun: false };
  }
}
