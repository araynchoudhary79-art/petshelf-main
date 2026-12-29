import { Injectable, InternalServerErrorException } from "@nestjs/common";
import { EnvConfigService } from "../../config/env-config.service.js";

export const RAZORPAY_GATEWAY = Symbol("RAZORPAY_GATEWAY");
const RAZORPAY_API_BASE_URL = "https://api.razorpay.com/v1";
const RAZORPAY_TIMEOUT_MS = 10_000;

export interface CreateRazorpayOrderInput {
  amountPaise: bigint;
  currency: "INR";
  receipt: string;
}

export interface RazorpayOrderResult {
  id: string;
  amountPaise: bigint;
  currency: string;
  status: string;
}

export interface RazorpayPaymentSummary {
  id: string;
  orderId: string;
  amountPaise: bigint;
  currency: string;
  status: string;
  errorDescription?: string | null;
}

export interface RazorpayRefundResult {
  id: string;
  paymentId: string;
  amountPaise: bigint;
  currency: string;
  status: string;
}

export interface RazorpayGateway {
  createOrder(input: CreateRazorpayOrderInput): Promise<RazorpayOrderResult>;
  fetchOrderPayments(razorpayOrderId: string): Promise<RazorpayPaymentSummary[]>;
  createRefund(
    providerPaymentId: string,
    amountPaise: bigint,
    notes?: Record<string, string>,
  ): Promise<RazorpayRefundResult>;
}

/**
 * Safely converts an integer BigInt paise amount to a JS safe integer for
 * external JSON APIs (e.g., Razorpay). Fails closed on non-positive or unsafe values.
 */
export function bigIntPaiseToSafeNumber(paise: bigint): number {
  if (paise <= 0n) {
    throw new Error(`Payment amount in paise must be positive (got ${paise.toString()})`);
  }
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(
      `Payment amount in paise exceeds Number.MAX_SAFE_INTEGER (got ${paise.toString()})`,
    );
  }
  return Number(paise);
}

interface RazorpayOrderApiResponse {
  id?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
}

interface RazorpayPaymentsListApiResponse {
  items?: unknown;
}

interface RazorpayRefundApiResponse {
  id?: unknown;
  payment_id?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
}

@Injectable()
export class HttpRazorpayGateway implements RazorpayGateway {
  constructor(private readonly envConfig: EnvConfigService) {}

  private getAuthHeader(): string {
    const credentials = `${this.envConfig.razorpayKeyId}:${this.envConfig.razorpayKeySecret}`;
    return `Basic ${Buffer.from(credentials, "utf8").toString("base64")}`;
  }

  async createOrder(input: CreateRazorpayOrderInput): Promise<RazorpayOrderResult> {
    const amount = bigIntPaiseToSafeNumber(input.amountPaise);
    const response = await fetch(`${RAZORPAY_API_BASE_URL}/orders`, {
      method: "POST",
      headers: {
        Authorization: this.getAuthHeader(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        currency: input.currency,
        receipt: input.receipt,
      }),
      signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new InternalServerErrorException({
        code: "RAZORPAY_ORDER_CREATION_FAILED",
        message: `Razorpay order creation failed with HTTP ${response.status}${errorText ? `: ${errorText.slice(0, 200)}` : ""}`,
      });
    }

    const data = (await response.json()) as RazorpayOrderApiResponse;
    if (
      typeof data.id !== "string" ||
      typeof data.amount !== "number" ||
      !Number.isSafeInteger(data.amount) ||
      typeof data.currency !== "string" ||
      typeof data.status !== "string"
    ) {
      throw new InternalServerErrorException({
        code: "RAZORPAY_INVALID_RESPONSE",
        message: "Razorpay returned an unexpected order payload",
      });
    }

    return {
      id: data.id,
      amountPaise: BigInt(data.amount),
      currency: data.currency,
      status: data.status,
    };
  }

  async fetchOrderPayments(razorpayOrderId: string): Promise<RazorpayPaymentSummary[]> {
    const encodedId = encodeURIComponent(razorpayOrderId);
    const response = await fetch(`${RAZORPAY_API_BASE_URL}/orders/${encodedId}/payments`, {
      method: "GET",
      headers: {
        Authorization: this.getAuthHeader(),
      },
      signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new InternalServerErrorException({
        code: "RAZORPAY_FETCH_PAYMENTS_FAILED",
        message: `Razorpay fetch payments failed with HTTP ${response.status}`,
      });
    }

    const data = (await response.json()) as RazorpayPaymentsListApiResponse;
    if (!Array.isArray(data.items)) {
      return [];
    }

    const results: RazorpayPaymentSummary[] = [];
    for (const rawItem of data.items) {
      if (typeof rawItem !== "object" || rawItem === null) {
        continue;
      }
      const item = rawItem as Record<string, unknown>;
      if (
        typeof item.id !== "string" ||
        typeof item.order_id !== "string" ||
        typeof item.amount !== "number" ||
        !Number.isSafeInteger(item.amount) ||
        typeof item.currency !== "string" ||
        typeof item.status !== "string"
      ) {
        continue;
      }
      results.push({
        id: item.id,
        orderId: item.order_id,
        amountPaise: BigInt(item.amount),
        currency: item.currency,
        status: item.status,
        errorDescription:
          typeof item.error_description === "string" ? item.error_description : null,
      });
    }
    return results;
  }

  async createRefund(
    providerPaymentId: string,
    amountPaise: bigint,
    notes?: Record<string, string>,
  ): Promise<RazorpayRefundResult> {
    const amount = bigIntPaiseToSafeNumber(amountPaise);
    const encodedPaymentId = encodeURIComponent(providerPaymentId);
    const response = await fetch(`${RAZORPAY_API_BASE_URL}/payments/${encodedPaymentId}/refund`, {
      method: "POST",
      headers: {
        Authorization: this.getAuthHeader(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        ...(notes !== undefined ? { notes } : {}),
      }),
      signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new InternalServerErrorException({
        code: "RAZORPAY_REFUND_FAILED",
        message: `Razorpay refund failed with HTTP ${response.status}${errorText ? `: ${errorText.slice(0, 200)}` : ""}`,
      });
    }

    const data = (await response.json()) as RazorpayRefundApiResponse;
    if (
      typeof data.id !== "string" ||
      typeof data.amount !== "number" ||
      !Number.isSafeInteger(data.amount) ||
      typeof data.status !== "string"
    ) {
      throw new InternalServerErrorException({
        code: "RAZORPAY_INVALID_RESPONSE",
        message: "Razorpay returned an unexpected refund payload",
      });
    }

    return {
      id: data.id,
      paymentId: typeof data.payment_id === "string" ? data.payment_id : providerPaymentId,
      amountPaise: BigInt(data.amount),
      currency: typeof data.currency === "string" ? data.currency : "INR",
      status: data.status,
    };
  }
}
