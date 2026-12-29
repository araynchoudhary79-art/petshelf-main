import type { MetadataRoute } from "next";

const STATIC_PATHS = [
  { path: "/", changeFrequency: "daily" as const, priority: 1.0 },
  { path: "/search", changeFrequency: "daily" as const, priority: 0.7 },
  { path: "/species/dog", changeFrequency: "daily" as const, priority: 0.9 },
  { path: "/species/cat", changeFrequency: "daily" as const, priority: 0.9 },
  { path: "/species/bird", changeFrequency: "weekly" as const, priority: 0.8 },
  { path: "/species/fish", changeFrequency: "weekly" as const, priority: 0.8 },
  { path: "/species/small-pet", changeFrequency: "weekly" as const, priority: 0.8 },
  { path: "/terms", changeFrequency: "monthly" as const, priority: 0.3 },
  { path: "/privacy", changeFrequency: "monthly" as const, priority: 0.3 },
  { path: "/refund-policy", changeFrequency: "monthly" as const, priority: 0.3 },
  { path: "/grievance-officer", changeFrequency: "monthly" as const, priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://petshelf.in").replace(/\/+$/, "");
  const lastModified = new Date();

  return STATIC_PATHS.map((entry) => ({
    url: `${siteUrl}${entry.path}`,
    lastModified,
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));
}
