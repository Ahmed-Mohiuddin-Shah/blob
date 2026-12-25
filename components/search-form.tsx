"use client";

import Link from "next/link";
import { SearchBar } from "@/components/search-bar";

type Props = {
  action?: string;
  placeholder?: string;
  popular?: string[];
  className?: string;
  /** Guest → keywords; signed-in defaults set by parent */
  searchMode?: string;
  showCamera?: boolean;
};

export function SearchForm({
  action = "/search",
  placeholder = "Search cats, reactions, memes...",
  popular = [],
  className = "",
  searchMode = "keywords",
  showCamera = false,
}: Props) {
  return (
    <div className={className}>
      <SearchBar
        variant="hero"
        placeholder={placeholder}
        navigateTo={action}
        defaultMode={searchMode}
        showCamera={showCamera}
        className="max-w-2xl"
      />

      {popular.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="mr-1 text-secondary">Popular:</span>
          {popular.map((term) => (
            <Link
              key={term}
              href={`/search?q=${encodeURIComponent(term)}&mode=${encodeURIComponent(searchMode)}`}
              className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 font-semibold transition-colors hover:bg-badge"
            >
              {term}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
