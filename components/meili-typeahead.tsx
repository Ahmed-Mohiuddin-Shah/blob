"use client";

import {
  Configure,
  Index,
  InstantSearch,
  useHits,
  useSearchBox,
} from "react-instantsearch";
import { useEffect } from "react";
import { createInstantSearchClient } from "@/lib/meili/instant";
import { MEILI_INDEX } from "@/lib/meili/indexes";
import { hitType } from "@/lib/search/filters";

type Props = {
  query: string;
  onPick: (title: string) => void;
};

/** One suggestion chip, shared with the server-side typeahead. */
export function SuggestionChip({
  title,
  type,
  onPick,
}: {
  title: string;
  type?: string;
  onPick: (title: string) => void;
}) {
  return (
    <button
      type="button"
      className="rounded-full bg-surface px-3 py-1.5 text-xs text-secondary hover:bg-badge hover:text-pink-text"
      onClick={() => onPick(title)}
    >
      {title}
      {type ? <span className="ml-1.5 text-inactive">{type}</span> : null}
    </button>
  );
}

function TypeaheadHits({
  index,
  onPick,
}: {
  index: string;
  onPick: (title: string) => void;
}) {
  const { items } = useHits<{
    title?: string;
    name?: string;
    displayName?: string;
  }>();
  return items.map((hit) => {
    const label = hit.title || hit.name || hit.displayName;
    if (!label) return null;
    return (
      <li key={hit.objectID}>
        <SuggestionChip
          title={label}
          type={hitType({ index, id: hit.objectID })}
          onPick={onPick}
        />
      </li>
    );
  });
}

function SyncQuery({ query }: { query: string }) {
  const { refine } = useSearchBox();
  useEffect(() => {
    refine(query);
  }, [query, refine]);
  return null;
}

// `object`: the library's own prop type is empty without Algolia's typings.
const PER_INDEX: object = { hitsPerPage: 2 };

/** InstantSearch typeahead when NEXT_PUBLIC_MEILI_* is set; otherwise renders nothing. */
export function MeiliTypeahead({ query, onPick }: Props) {
  const client = createInstantSearchClient();
  if (!client || query.trim().length < 2) return null;

  const [first, ...rest] = Object.values(MEILI_INDEX);
  return (
    <InstantSearch searchClient={client} indexName={first!}>
      <Configure {...PER_INDEX} />
      <SyncQuery query={query} />
      <ul className="mt-3 flex flex-wrap gap-2">
        <TypeaheadHits index={first!} onPick={onPick} />
        {rest.map((uid) => (
          <Index key={uid} indexName={uid}>
            <TypeaheadHits index={uid} onPick={onPick} />
          </Index>
        ))}
      </ul>
    </InstantSearch>
  );
}
