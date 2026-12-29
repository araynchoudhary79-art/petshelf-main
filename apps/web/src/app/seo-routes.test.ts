import { describe, expect, it } from "vitest";
import robots from "./robots";
import sitemap from "./sitemap";

describe("Production SEO routes", () => {
  it("configures robots.txt rules and sitemap URL correctly", () => {
    const result = robots();
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;

    expect(rule?.disallow).toContain("/account");
    expect(rule?.disallow).toContain("/checkout");
    expect(rule?.disallow).toContain("/admin");
    expect(result.sitemap).toBe("https://petshelf.in/sitemap.xml");
  });

  it("includes core storefront, species, and compliance URLs in sitemap.xml", () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);

    expect(urls).toContain("https://petshelf.in/");
    expect(urls).toContain("https://petshelf.in/species/dog");
    expect(urls).toContain("https://petshelf.in/species/cat");
    expect(urls).toContain("https://petshelf.in/terms");
    expect(urls).toContain("https://petshelf.in/privacy");
    expect(urls).toContain("https://petshelf.in/refund-policy");
    expect(urls).toContain("https://petshelf.in/grievance-officer");
  });
});
