import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://petshelf.in").replace(/\/+$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/species/",
          "/category/",
          "/products/",
          "/terms",
          "/privacy",
          "/refund-policy",
          "/grievance-officer",
        ],
        disallow: [
          "/account",
          "/cart",
          "/checkout",
          "/orders",
          "/seller",
          "/admin",
          "/login",
          "/register",
          "/forgot-password",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
