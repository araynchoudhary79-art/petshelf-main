import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from "@nestjs/swagger";

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("PetShelf API")
    .setDescription(
      "PetShelf hyperlocal multi-vendor pet commerce marketplace API (OpenAPI 3.1 contract). All JSON keys are camelCase, timestamps are ISO-8601 UTC, and all monetary amounts are integer paise.",
    )
    .setVersion("1.0.0")
    .setOpenAPIVersion("3.1.0")
    .addServer("http://localhost:4000", "Local development server")
    .addBearerAuth(
      {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Short-lived (15m) access JWT issued by /api/v1/auth/login or /refresh",
      },
      "access-token",
    )
    .addCookieAuth(
      "refresh_token",
      {
        type: "apiKey",
        in: "cookie",
        name: "refresh_token",
        description: "HttpOnly refresh token cookie used for rotation and logout",
      },
      "refresh_token",
    )
    .addTag("health", "Service health checks")
    .addTag("auth", "Authentication, token rotation, and password recovery")
    .addTag("addresses", "Customer delivery addresses (Jaipur serviceable PINs)")
    .addTag("catalog", "Cities, serviceability, categories, brands, and products")
    .addTag("search", "Marketplace product and seller search")
    .addTag("reviews", "Verified-purchase product reviews")
    .addTag("wishlist", "Customer product wishlist")
    .addTag("cart", "Multi-seller shopping cart")
    .addTag("orders", "Checkout, orders, cancellations, and sub-order returns")
    .addTag("webhooks", "Payment provider webhooks (Razorpay)")
    .addTag("seller", "Seller onboarding, catalog, inventory, orders, and payouts")
    .addTag("admin", "Admin moderation, KYC, taxonomy, refunds, and analytics")
    .addTag("notifications", "User and seller notifications")
    .build();

  return SwaggerModule.createDocument(app, config);
}
