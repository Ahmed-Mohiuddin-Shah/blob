import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppWindow, Smartphone } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { CollectionCollage } from "@/components/collection-collage";
import { getDeepLinkConfig } from "@/lib/app-version/deep-links";
import { COLLECTION_ITEM } from "@/lib/collections";
import { collectionWhatsAppItems, whatsappPackCountError } from "@/lib/collection-whatsapp";
import { MIN_WHATSAPP_PACK } from "@/lib/library";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { publicSiteUrl } from "@/lib/site-url";
import {
  PROCESSING_STATUS,
  VISIBILITY,
  stickerPreviewUrl,
} from "@/lib/stickers";
import { DEFAULT_APP_GROUP_KEY } from "@/modules/app-version";

type Params = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: "WhatsApp pack" };

/** Only an app can add stickers to WhatsApp, so this page hands the collection over to ours. */
export default async function CollectionWhatsappPage({ params }: Params) {
  const { slug } = await params;
  const collection = await prisma.collection.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      items: { select: { subjectType: true, subjectId: true } },
    },
  });
  if (!collection) notFound();

  const packItems = collectionWhatsAppItems(collection.items);
  const stickerIds = packItems
    .filter((i) => i.subjectType === COLLECTION_ITEM.sticker)
    .map((i) => BigInt(i.subjectId));
  const slideIds = packItems
    .filter((i) => i.subjectType === COLLECTION_ITEM.postSlide)
    .map((i) => BigInt(i.subjectId));

  const [stickers, slides, app, links, reqHeaders] = await Promise.all([
    prisma.sticker.findMany({
      where: {
        id: { in: stickerIds },
        visibility: VISIBILITY.public,
        moderationStatus: MODERATION_STATUS.approved,
        processingStatus: PROCESSING_STATUS.ready,
      },
      select: {
        id: true,
        media: { select: { kind: true, status: true, mimeType: true } },
      },
    }),
    slideIds.length
      ? prisma.postSlide.findMany({
          where: {
            id: { in: slideIds },
            post: {
              visibility: VISIBILITY.public,
              moderationStatus: MODERATION_STATUS.approved,
              processingStatus: PROCESSING_STATUS.ready,
            },
          },
          select: { id: true, postId: true },
        })
      : Promise.resolve([]),
    prisma.appGroup.findUnique({
      where: { key: DEFAULT_APP_GROUP_KEY },
      select: {
        androidStoreUrl: true,
        iosStoreUrl: true,
        androidApkObjectId: true,
      },
    }),
    getDeepLinkConfig(),
    headers(),
  ]);

  const packCount = stickers.length + slides.length;
  const packError = whatsappPackCountError(packCount);
  const missing = MIN_WHATSAPP_PACK - packCount;
  const page = new URL(`/collections/${slug}/whatsapp`, publicSiteUrl());
  const android = /android/i.test(reqHeaders.get("user-agent") ?? "");
  // A plain link to our own site stays in the browser. This form asks Android for the app.
  const openInApp =
    android && links.androidPackageName
      ? `intent://${page.host}${page.pathname}#Intent;scheme=https;package=${links.androidPackageName};end`
      : null;

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <BackLink href={`/collections/${slug}`} label={collection.name} />
      <div className="mt-6 grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="mx-auto w-full max-w-[26rem] lg:order-2">
          <CollectionCollage
            urls={[
              ...stickers.map((s) => stickerPreviewUrl(s.id, s.media)),
              ...slides.map(
                (s) => `/api/posts/${s.postId}/slides/${s.id}/media/thumbnail`,
              ),
            ]
              .filter((u): u is string => !!u)
              .slice(0, 5)}
            seed={collection.id.toString()}
            alt=""
          />
        </div>
        <div>
          <h1 className="section-title !text-[clamp(3rem,8vw,6rem)]">
            WhatsApp pack
          </h1>
          {packError ? (
            <>
              <p className="mt-5 max-w-lg text-lg leading-8">
                {missing > 0
                  ? `WhatsApp needs at least ${MIN_WHATSAPP_PACK} stickers or slides in a pack. Add ${missing} more to ${collection.name} first.`
                  : packError}
              </p>
              <Link href="/stickers" className="btn btn-accent mt-7">
                Browse stickers
              </Link>
            </>
          ) : (
            <>
              <p className="mt-5 max-w-lg text-lg leading-8">
                Get {collection.name} in WhatsApp, with moving stickers and
                sound. WhatsApp only takes packs from an app, so open this
                collection in BLOB and tap WhatsApp pack.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                {openInApp ? (
                  <a href={openInApp} className="btn btn-accent">
                    <AppWindow className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                    Open in BLOB
                  </a>
                ) : null}
                {app?.androidStoreUrl ? (
                  <a href={app.androidStoreUrl} className="btn btn-quiet">
                    <Smartphone className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                    Google Play
                  </a>
                ) : null}
                {app?.iosStoreUrl ? (
                  <a href={app.iosStoreUrl} className="btn btn-quiet">
                    App Store
                  </a>
                ) : null}
                {app?.androidApkObjectId ? (
                  <a
                    href="/api/app-version/download?platform=android"
                    className="btn btn-quiet"
                  >
                    Download APK
                  </a>
                ) : null}
              </div>
              <p className="mt-6 max-w-lg text-sm leading-6 text-secondary">
                Posters, clips, whole posts, sheets and packs are left out.
                Individual post slides can join the pack. Older versions of
                WhatsApp add the stickers without sound.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
