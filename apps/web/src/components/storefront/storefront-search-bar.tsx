"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatPaise } from "@petshelf/shared-types";
import { Clock, PawPrint, Search, X } from "lucide-react";
import { listCatalogProducts, type CatalogProduct } from "@/lib/catalog";

const RECENT_SEARCHES_KEY = "petshelf.recent_searches";
const MAX_RECENT = 5;

function readRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function writeRecentSearches(items: string[]): void {
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(items.slice(0, MAX_RECENT)));
  } catch {
    // Ignore storage errors.
  }
}

export function StorefrontSearchBar() {
  const router = useRouter();
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [recent, setRecent] = React.useState<string[]>([]);
  const [suggestions, setSuggestions] = React.useState<CatalogProduct[]>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    setRecent(readRecentSearches());
  }, []);

  React.useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      void listCatalogProducts({ sort: "relevance", page: 1, limit: 5 }, controller.signal)
        .then((res) => {
          const lower = trimmed.toLowerCase();
          setSuggestions(
            res.items.filter(
              (item) =>
                item.title.toLowerCase().includes(lower) ||
                item.brandName.toLowerCase().includes(lower) ||
                item.species.toLowerCase().includes(lower) ||
                item.category.toLowerCase().includes(lower),
            ),
          );
        })
        .catch(() => {
          if (!controller.signal.aborted) setSuggestions([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const saveRecent = (term: string) => {
    const normalized = term.trim();
    if (!normalized) return;
    const next = [
      normalized,
      ...recent.filter((item) => item.toLowerCase() !== normalized.toLowerCase()),
    ].slice(0, MAX_RECENT);
    setRecent(next);
    writeRecentSearches(next);
  };

  const removeRecent = (term: string) => {
    const next = recent.filter((item) => item !== term);
    setRecent(next);
    writeRecentSearches(next);
  };

  const clearAllRecent = () => {
    setRecent([]);
    writeRecentSearches([]);
  };

  const submitSearch = (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) return;
    saveRecent(trimmed);
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
    }
  };

  const trimmed = query.trim();
  const showRecent = open && trimmed.length < 2 && recent.length > 0;
  const showSuggestions = open && trimmed.length >= 2;

  return (
    <div ref={containerRef} className="relative w-full">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submitSearch(query);
        }}
        className="relative flex items-center"
      >
        <Search
          className="pointer-events-none absolute left-3 h-4 w-4 text-slate-500"
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label="Search pet products"
          placeholder="Search pet food, toys, grooming..."
          value={query}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          className="flex h-10 w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 transition-colors hover:border-slate-400 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-700"
        />
      </form>

      {showRecent ? (
        <div
          aria-label="Recent searches"
          className="absolute inset-x-0 top-12 z-40 rounded-xl border border-slate-200 bg-white p-2 shadow-modal"
        >
          <div className="mb-1 flex items-center justify-between px-2 py-1">
            <span className="text-xs font-semibold text-slate-600">Recent searches</span>
            <button
              type="button"
              onClick={clearAllRecent}
              className="text-xs font-medium text-brand-800 hover:underline"
            >
              Clear all
            </button>
          </div>
          <ul>
            {recent.map((term) => (
              <li
                key={term}
                className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-50"
              >
                <button
                  type="button"
                  onClick={() => {
                    setQuery(term);
                    submitSearch(term);
                  }}
                  className="flex flex-1 items-center gap-2 text-left text-sm text-slate-800"
                >
                  <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>{term}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${term} from recent searches`}
                  onClick={() => removeRecent(term)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {showSuggestions ? (
        <div
          aria-label="Search suggestions"
          className="absolute inset-x-0 top-12 z-40 rounded-xl border border-slate-200 bg-white p-2 shadow-modal"
        >
          {loading ? (
            <p className="px-3 py-2 text-xs text-slate-600">Searching...</p>
          ) : suggestions.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-600">
              No matches for &ldquo;{trimmed}&rdquo;.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {suggestions.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/products/${item.slug}`}
                    onClick={() => {
                      saveRecent(trimmed);
                      setOpen(false);
                    }}
                    className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50"
                  >
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                      <PawPrint className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
                      <p className="text-xs capitalize text-slate-500">
                        {item.species} · {item.category}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-slate-900">
                      {formatPaise(item.pricePaise)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
