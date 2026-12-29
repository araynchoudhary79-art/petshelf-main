export type EmailTemplateName =
  | "WELCOME"
  | "PASSWORD_RESET"
  | "SELLER_KYC_APPROVED"
  | "SELLER_KYC_REJECTED"
  | "SELLER_LOW_STOCK_ALERT"
  | "ORDER_CONFIRMED"
  | "ORDER_PACKED"
  | "ORDER_SHIPPED"
  | "ORDER_DELIVERED"
  | "ORDER_CANCELLED"
  | "REFUND_PROCESSED"
  | "SELLER_SLA_REMINDER"
  | "RETURN_REQUESTED";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function str(data: Record<string, unknown>, key: string, fallback: string): string {
  const val = data[key];
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : fallback;
}

export function renderEmailTemplate(
  template: string,
  data: Record<string, unknown> = {},
): RenderedEmail {
  switch (template as EmailTemplateName) {
    case "WELCOME": {
      const name = str(data, "fullName", "Pet Parent");
      return {
        subject: "Welcome to PetShelf Jaipur!",
        html: `<p>Hi ${escapeHtml(name)},</p><p>Welcome to PetShelf — Jaipur's hyperlocal pet marketplace. Discover fresh pet food, treats, and essentials delivered right to your doorstep.</p>`,
        text: `Hi ${name},\n\nWelcome to PetShelf — Jaipur's hyperlocal pet marketplace. Discover fresh pet food, treats, and essentials delivered right to your doorstep.`,
      };
    }
    case "PASSWORD_RESET": {
      const resetUrl = str(data, "resetUrl", "https://petshelf.in/reset-password");
      const expiresMinutes = str(data, "expiresMinutes", "30");
      return {
        subject: "Reset your PetShelf password",
        html: `<p>We received a request to reset your PetShelf password.</p><p><a href="${escapeHtml(resetUrl)}">Reset Password</a></p><p>This link expires in ${escapeHtml(expiresMinutes)} minutes. If you did not request this, you can safely ignore this email.</p>`,
        text: `We received a request to reset your PetShelf password.\nReset link: ${resetUrl}\nThis link expires in ${expiresMinutes} minutes.`,
      };
    }
    case "SELLER_KYC_APPROVED": {
      const businessName = str(data, "businessName", "your store");
      return {
        subject: `Congratulations! ${businessName} is approved on PetShelf`,
        html: `<p>Great news!</p><p><strong>${escapeHtml(businessName)}</strong> has passed KYC verification on PetShelf. Log in to your Seller Dashboard to configure Jaipur PIN service areas and publish your catalog.</p>`,
        text: `Great news! ${businessName} has passed KYC verification on PetShelf. Log in to your Seller Dashboard to configure Jaipur PIN service areas and publish your catalog.`,
      };
    }
    case "SELLER_KYC_REJECTED": {
      const businessName = str(data, "businessName", "your store");
      const reason = str(data, "reason", "One or more submitted documents could not be verified.");
      return {
        subject: `Action required: KYC update for ${businessName}`,
        html: `<p>We could not approve <strong>${escapeHtml(businessName)}</strong> during KYC review.</p><p><strong>Reason:</strong> ${escapeHtml(reason)}</p><p>Please update your documents in the Seller Onboarding portal and resubmit for review.</p>`,
        text: `We could not approve ${businessName} during KYC review.\nReason: ${reason}\nPlease update your documents in the Seller Onboarding portal and resubmit for review.`,
      };
    }
    case "SELLER_LOW_STOCK_ALERT": {
      const productTitle = str(data, "productTitle", "Product");
      const variantName = str(data, "variantName", "Default variant");
      const sku = str(data, "sku", "N/A");
      const stockQuantity = typeof data.stockQuantity === "number" ? data.stockQuantity : 0;
      const threshold = typeof data.lowStockThreshold === "number" ? data.lowStockThreshold : 5;
      const isOutOfStock = stockQuantity === 0;
      const statusLabel = isOutOfStock
        ? "0 units — Out of Stock"
        : `${stockQuantity} units remaining`;
      return {
        subject: isOutOfStock
          ? `Out of stock alert: ${productTitle} (${sku})`
          : `Low stock alert: ${productTitle} (${sku})`,
        html: `<p>Inventory alert for <strong>${escapeHtml(productTitle)}</strong> — ${escapeHtml(variantName)} (SKU: <code>${escapeHtml(sku)}</code>).</p><p><strong>Status:</strong> ${escapeHtml(statusLabel)} (threshold: ${threshold}).</p><p>Please restock soon in your Seller Dashboard to avoid missed orders.</p>`,
        text: `Inventory alert for ${productTitle} — ${variantName} (SKU: ${sku}).\nStatus: ${statusLabel} (threshold: ${threshold}).\nPlease restock soon in your Seller Dashboard to avoid missed orders.`,
      };
    }
    case "ORDER_CONFIRMED": {
      const orderNumber = str(data, "orderNumber", "your order");
      return {
        subject: `Order confirmed: ${orderNumber}`,
        html: `<p>Thank you for shopping with PetShelf! Your order <strong>${escapeHtml(orderNumber)}</strong> is confirmed and being prepared by our Jaipur partner store.</p>`,
        text: `Thank you for shopping with PetShelf! Your order ${orderNumber} is confirmed and being prepared by our Jaipur partner store.`,
      };
    }
    case "ORDER_PACKED": {
      const orderNumber = str(data, "subOrderNumber", str(data, "orderNumber", "your order"));
      return {
        subject: `Order packed: ${orderNumber}`,
        html: `<p>Good news! Your PetShelf shipment <strong>${escapeHtml(orderNumber)}</strong> is packed and ready for dispatch.</p>`,
        text: `Good news! Your PetShelf shipment ${orderNumber} is packed and ready for dispatch.`,
      };
    }
    case "ORDER_SHIPPED": {
      const orderNumber = str(data, "subOrderNumber", str(data, "orderNumber", "your order"));
      const courierName = str(data, "courierName", "our courier partner");
      const trackingNumber = str(data, "trackingNumber", "N/A");
      return {
        subject: `Order shipped: ${orderNumber}`,
        html: `<p>Your PetShelf shipment <strong>${escapeHtml(orderNumber)}</strong> is on its way via <strong>${escapeHtml(courierName)}</strong>.</p><p><strong>Tracking / AWB:</strong> ${escapeHtml(trackingNumber)}</p>`,
        text: `Your PetShelf shipment ${orderNumber} is on its way via ${courierName}. Tracking / AWB: ${trackingNumber}.`,
      };
    }
    case "ORDER_DELIVERED": {
      const orderNumber = str(data, "subOrderNumber", str(data, "orderNumber", "your order"));
      return {
        subject: `Delivered: ${orderNumber} — leave a review!`,
        html: `<p>Your PetShelf shipment <strong>${escapeHtml(orderNumber)}</strong> has been delivered. We hope your pet loves it!</p><p>Share a verified-purchase review to help fellow pet parents in Jaipur.</p>`,
        text: `Your PetShelf shipment ${orderNumber} has been delivered! Share a verified-purchase review to help fellow pet parents in Jaipur.`,
      };
    }
    case "ORDER_CANCELLED": {
      const orderNumber = str(data, "subOrderNumber", str(data, "orderNumber", "your order"));
      const reason = str(data, "reason", "Cancelled per request");
      const isPrepaid = Boolean(data.isPrepaid);
      const refundNote = isPrepaid
        ? " Your prepaid refund has been initiated and will reflect in 5-7 business days."
        : "";
      return {
        subject: `Order cancelled: ${orderNumber}`,
        html: `<p>Your PetShelf order <strong>${escapeHtml(orderNumber)}</strong> has been cancelled.</p><p><strong>Reason:</strong> ${escapeHtml(reason)}.</p>${isPrepaid ? "<p>Your prepaid refund has been initiated and will reflect in 5-7 business days.</p>" : ""}`,
        text: `Your PetShelf order ${orderNumber} has been cancelled. Reason: ${reason}.${refundNote}`,
      };
    }
    case "REFUND_PROCESSED": {
      const subOrderNumber = str(data, "subOrderNumber", "your order");
      const amountINR = str(data, "amountINR", "0.00");
      const reason = str(data, "reason", "Approved refund");
      return {
        subject: `Refund processed: ${subOrderNumber} (₹${amountINR})`,
        html: `<p>Your refund of <strong>₹${escapeHtml(amountINR)}</strong> for PetShelf shipment <strong>${escapeHtml(subOrderNumber)}</strong> has been processed.</p><p><strong>Reason:</strong> ${escapeHtml(reason)}</p><p>Funds typically reflect within 5-7 business days.</p>`,
        text: `Your refund of ₹${amountINR} for PetShelf shipment ${subOrderNumber} has been processed. Reason: ${reason}. Funds typically reflect within 5-7 business days.`,
      };
    }
    case "SELLER_SLA_REMINDER": {
      const subOrderNumber = str(data, "subOrderNumber", "sub-order");
      const hoursOverdue = typeof data.hoursOverdue === "number" ? data.hoursOverdue : 24;
      return {
        subject: `Action required: ${subOrderNumber} awaiting packing (${hoursOverdue}h+)`,
        html: `<p>Order <strong>${escapeHtml(subOrderNumber)}</strong> has been in <code>CONFIRMED</code> status for over <strong>${hoursOverdue} hours</strong>.</p><p>Please pack and dispatch this order from your Seller Dashboard to meet PetShelf Jaipur SLA targets.</p>`,
        text: `Order ${subOrderNumber} has been CONFIRMED for over ${hoursOverdue} hours. Please pack and dispatch it from your Seller Dashboard.`,
      };
    }
    case "RETURN_REQUESTED": {
      const subOrderNumber = str(data, "subOrderNumber", "your order");
      const reason = str(data, "reason", "Return requested by customer");
      const returnWindowDays =
        typeof data.returnWindowDays === "number" ? data.returnWindowDays : 7;
      return {
        subject: `Return request received: ${subOrderNumber}`,
        html: `<p>We have received your return request for PetShelf shipment <strong>${escapeHtml(subOrderNumber)}</strong>.</p><p><strong>Reason:</strong> ${escapeHtml(reason)}</p><p>Policy window: ${returnWindowDays} days from delivery. Our Jaipur support team will review your request within 24 hours.</p>`,
        text: `We have received your return request for PetShelf shipment ${subOrderNumber}. Reason: ${reason}. Policy window: ${returnWindowDays} days from delivery. Our Jaipur support team will review it within 24 hours.`,
      };
    }
    default:
      throw new Error(`Unsupported email template: ${template}`);
  }
}

export function renderWhatsAppText(template: string, data: Record<string, unknown> = {}): string {
  return renderEmailTemplate(template, data).text;
}
