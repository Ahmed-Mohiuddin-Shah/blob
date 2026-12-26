"use client";

import { LiquidTabs } from "@/components/liquid-tabs";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Gift, Link2, MessageCircleHeart } from "lucide-react";
import { blobberMediaUrl } from "@/lib/blobber-media-url";
import { StickerCard, type StickerCardProps } from "./sticker-card";
import { StickerGridSkeleton } from "./skeleton";
import { UserBlobatar } from "./user-blobatar";

type Social = { linkType: string; handle: string; url: string };

function MerchSiteIcon({ url }: { url: string }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <Gift className="h-3.5 w-3.5" strokeWidth={1.75} />;
  }
  return (
    <>
      {!ready ? <Gift className="h-3.5 w-3.5" strokeWidth={1.75} /> : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/site-icon?url=${encodeURIComponent(url)}`}
        alt=""
        className={`h-full w-full rounded-full object-cover ${ready ? "" : "hidden"}`}
        onLoad={() => setReady(true)}
        onError={() => setFailed(true)}
      />
    </>
  );
}

function SocialLinkIcon({
  linkType,
  url,
}: {
  linkType: string;
  url: string;
}) {
  if (linkType === "youtube" || linkType === "instagram") {
    return (
      // ponytail: invert monochrome brand SVGs to match white Lucide icons
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/${linkType}.svg`}
        alt=""
        className="h-3.5 w-3.5 brightness-0 invert"
      />
    );
  }
  if (linkType === "merch") {
    return <MerchSiteIcon url={url} />;
  }
  if (linkType === "other") {
    return <MessageCircleHeart className="h-3.5 w-3.5" strokeWidth={1.75} />;
  }
  return <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />;
}

function PermalinkCopyButton({ blobberId }: { blobberId: string }) {
  const [copied, setCopied] = useState(false);
  const path = `/blobbers/id/${blobberId}`;

  async function copy() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}${path}`
        : path;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      title="Permanent profile link — still works if the display name changes. Click to copy."
      aria-label="Copy permanent profile link"
      className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-background text-secondary transition hover:text-pink-text"
    >
      <Link2 className="h-4 w-4" strokeWidth={1.75} aria-hidden />
      <span className="sr-only">
        {copied
          ? "Copied permanent link"
          : "Copy permanent profile link"}
      </span>
      {copied ? (
        <span className="pointer-events-none absolute mt-14 rounded-full bg-foreground px-2 py-1 text-xs font-semibold text-background">
          Copied
        </span>
      ) : null}
    </button>
  );
}

type Profile = {
  id: string;
  displayName: string;
  description: string | null;
  bannerGlassObjectId: string | null;
  avatarGlassObjectId: string | null;
  showStickers: boolean;
  showPosters: boolean;
  showClips: boolean;
  showPosts: boolean;
  showCollections: boolean;
  showStickerSheets: boolean;
  socialLinks: Social[];
  username: string | null;
};

type Section = "stickers" | "posters" | "clips" | "posts" | "collections" | "sheets";

export function BlobberProfile({ profile }: { profile: Profile }) {
  const sections = (
    [
      profile.showStickers ? "stickers" : null,
      profile.showPosters ? "posters" : null,
      profile.showClips ? "clips" : null,
      profile.showPosts ? "posts" : null,
      profile.showCollections ? "collections" : null,
      profile.showStickerSheets ? "sheets" : null,
    ] as const
  ).filter(Boolean) as Section[];

  const [section, setSection] = useState<Section>(sections[0] ?? "stickers");
  const [items, setItems] = useState<StickerCardProps[]>([]);
  const [extra, setExtra] = useState<
    Array<{ id: string; title: string; href: string; thumbUrl?: string | null }>
  >([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const endpoint =
    section === "stickers"
      ? `/api/blobbers/${profile.id}/stickers`
      : section === "posters"
        ? `/api/blobbers/${profile.id}/posters`
        : section === "clips"
          ? `/api/blobbers/${profile.id}/clips`
          : section === "posts"
            ? `/api/blobbers/${profile.id}/posts`
            : section === "collections"
              ? `/api/blobbers/${profile.id}/collections`
              : `/api/blobbers/${profile.id}/sheets`;

  const fetchPage = useCallback(
    async (nextCursor: string | null, replace: boolean) => {
      const params = new URLSearchParams();
      if (nextCursor) params.set("cursor", nextCursor);
      const res = await fetch(`${endpoint}?${params}`);
      if (!res.ok) throw new Error("Failed");
      const json = (await res.json()) as {
        items: Array<Record<string, unknown>>;
        nextCursor: string | null;
      };
      if (section === "stickers") {
        const mapped = json.items as unknown as StickerCardProps[];
        setItems((prev) => (replace ? mapped : [...prev, ...mapped]));
        setExtra([]);
      } else {
        setExtra((prev) =>
          replace
            ? (json.items as typeof extra)
            : [...prev, ...(json.items as typeof extra)],
        );
        setItems([]);
      }
      setCursor(json.nextCursor);
    },
    [endpoint, section],
  );

  useEffect(() => {
    setLoading(true);
    fetchPage(null, true)
      .catch(() => {
        setItems([]);
        setExtra([]);
      })
      .finally(() => setLoading(false));
  }, [fetchPage]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !cursor) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) void fetchPage(cursor, false);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [cursor, fetchPage]);

  const bannerUrl = blobberMediaUrl(profile.bannerGlassObjectId);
  const avatarUrl = blobberMediaUrl(profile.avatarGlassObjectId);

  return (
    <div>
      <div className="relative">
        <div
          className="h-36 overflow-hidden rounded-card bg-accent-gradient sm:h-56"
          style={
            bannerUrl
              ? {
                  backgroundImage: `url(${bannerUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        />
        <div className="relative px-5 pb-6 pt-0 sm:px-8">
          <div className="-mt-14 flex flex-wrap items-end gap-x-6 gap-y-3 sm:-mt-16">
            <div className="blob-a flex h-28 w-28 items-center justify-center overflow-hidden border-4 border-background bg-badge sm:h-36 sm:w-36">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <UserBlobatar
                  username={profile.username || profile.displayName}
                  size={144}
                />
              )}
            </div>
            <div className="min-w-0 flex-1 overflow-visible pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="name-title">
                  {profile.displayName}
                </h1>
                <PermalinkCopyButton blobberId={profile.id} />
              </div>
            </div>
          </div>
          {profile.description ? (
            <p className="mt-4 max-w-2xl text-base leading-7 text-secondary">
              {profile.description}
            </p>
          ) : null}
          {profile.socialLinks.length ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {profile.socialLinks.map((s) => (
                <li key={`${s.linkType}-${s.url}`}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-quiet"
                  >
                    <SocialLinkIcon linkType={s.linkType} url={s.url} />
                    <span className="text-sm text-secondary">
                      {s.linkType}
                    </span>
                    {s.handle}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      {sections.length ? (
        <LiquidTabs
          id="blobber"
          label="What this Blobber shares"
          className="mt-10"
          active={section}
          onSelect={(key) => setSection(key as typeof section)}
          tabs={sections.map((s) => ({
            key: s,
            label:
              s === "sheets"
                ? "Sticker sheets"
                : s.charAt(0).toUpperCase() + s.slice(1),
          }))}
        />
      ) : null}

      <div className="mt-8">
        {loading ? (
          <StickerGridSkeleton count={8} />
        ) : section === "stickers" ? (
          items.length ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-9 lg:grid-cols-5">
              {items.map((item) => (
                <StickerCard key={item.href} {...item} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-secondary">No stickers yet.</p>
          )
        ) : extra.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {extra.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className="flex items-center gap-3 rounded-field bg-surface p-3 transition hover:bg-badge"
                >
                  {item.thumbUrl ? (
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-field bg-badge">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.thumbUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : null}
                  <span className="truncate font-semibold">{item.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-secondary">Nothing here yet.</p>
        )}
        <div ref={loadMoreRef} className="h-8" />
      </div>
    </div>
  );
}
