import type { Metadata } from "next";
import { ProductDetailView } from "@/components/storefront";

function formatSlugTitle(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const readable = formatSlugTitle(slug);
  const title = `${readable} in Jaipur | PetShelf`;
  const description = `Buy ${readable} from verified local pet stores in Jaipur with fast delivery and COD eligibility on PetShelf.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
  };
}

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ProductDetailView slug={slug} />;
}
