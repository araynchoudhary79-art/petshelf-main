"use client";

import * as React from "react";
import Image from "next/image";
import { PawPrint } from "lucide-react";
import { cn } from "@/lib/cn";

export interface ProductGalleryProps {
  title: string;
  images: string[];
}

export function ProductGallery({ title, images }: ProductGalleryProps) {
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const activeImage = images[selectedIndex];

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
        {activeImage ? (
          <Image
            src={activeImage}
            alt={title}
            fill
            priority={selectedIndex === 0}
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-50 to-slate-100 text-brand-700/60">
            <PawPrint className="h-14 w-14" aria-hidden="true" />
          </div>
        )}
      </div>

      {images.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Product images">
          {images.map((src, index) => {
            const isSelected = index === selectedIndex;
            return (
              <button
                key={`${src}-${index}`}
                type="button"
                aria-label={`View image ${index + 1} of ${images.length}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedIndex(index)}
                className={cn(
                  "relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border bg-slate-100 transition-all",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700",
                  isSelected
                    ? "border-brand-700 ring-2 ring-brand-200"
                    : "border-slate-200 hover:border-slate-400",
                )}
              >
                <Image
                  src={src}
                  alt={`${title} thumbnail ${index + 1}`}
                  fill
                  sizes="64px"
                  className="object-cover"
                />
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
