import Link from "next/link";
import { StickerMedia } from "@/components/sticker-media";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { requireSessionUser } from "@/lib/require-user";
import { MEDIA_KIND } from "@/lib/stickers";

function typeFromMedia(kinds: string[]): string {
  if (kinds.includes(MEDIA_KIND.video)) return "VIDEO";
  if (kinds.includes(MEDIA_KIND.gif)) return "GIF";
  return "IMAGE";
}

export default async function ProfileEditsPage() {
  const { user } = await requireSessionUser();

  const editWhere = {
    moderationStatus: MODERATION_STATUS.needsEdit,
    OR: [
      { uploadedById: user.id },
      { createdById: user.id },
      { blobber: { userId: user.id } },
    ],
  };
  const [stickers, posters, clips, posts] = await Promise.all([
    prisma.sticker.findMany({
      where: editWhere,
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        media: { select: { kind: true } },
      },
    }),
    prisma.poster.findMany({
      where: editWhere,
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.clip.findMany({
      where: editWhere,
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.post.findMany({
      where: editWhere,
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
  ]);

  return (
    <div>
      <h1 className="section-title">Edit requests</h1>
      <p className="mt-1 text-sm text-secondary">
        Admins asked for changes. Update composition and/or metadata, then
        resubmit. Includes items credited to your Blobber.
      </p>

      {stickers.length === 0 &&
      posters.length === 0 &&
      clips.length === 0 &&
      posts.length === 0 ? (
        <p className="mt-10 py-6 text-center text-sm text-secondary">
          No pending edit requests.
        </p>
      ) : (
        <ul className="mt-8 space-y-4">
          {stickers.map((s) => {
            const kinds = s.media.map((m) => m.kind);
            const type = typeFromMedia(kinds);
            const prev = kinds.includes(MEDIA_KIND.prevThumbnail);
            return (
              <li
                key={s.id.toString()}
                className="flex flex-col gap-4 rounded-field bg-surface p-4 sm:flex-row sm:items-center"
              >
                <div className="flex shrink-0 gap-2">
                  {prev ? (
                    <div
                      className="h-24 w-24 overflow-hidden rounded-field opacity-70"
                      title="Previous"
                    >
                      <StickerMedia
                        src={`/api/stickers/${s.id}/media/${MEDIA_KIND.prevThumbnail}`}
                        alt={`${s.title} previous`}
                      />
                    </div>
                  ) : null}
                  <Link
                    href={`/stickers/${s.slug}/compose`}
                    className="h-24 w-24 overflow-hidden rounded-field"
                  >
                    <StickerMedia
                      src={`/api/stickers/${s.id}/media/${MEDIA_KIND.thumbnail}`}
                     
                      alt={s.title}
                    />
                  </Link>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.title}</p>
                  <p className="mt-0.5 text-xs text-secondary">
                    {type} · needs edit
                  </p>
                  {s.moderationNote ? (
                    <p className="mt-2 text-sm text-pink-text">
                      {s.moderationNote}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/stickers/${s.slug}/compose`}
                    className="btn btn-accent"
                  >
                    Edit composition
                  </Link>
                  <Link
                    href={`/stickers/${s.slug}/edit`}
                    className="btn bg-badge"
                  >
                    Metadata
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {posters.length || clips.length || posts.length ? (
        <ul className="mt-8 space-y-4">
          {[
            ...posters.map((p) => ({
              key: `poster-${p.id}`,
              href: `/posters/${p.slug}`,
              title: p.title,
              kind: "poster",
              note: p.moderationNote,
            })),
            ...clips.map((c) => ({
              key: `clip-${c.id}`,
              href: `/clips/${c.slug}`,
              title: c.title,
              kind: "clip",
              note: c.moderationNote,
            })),
            ...posts.map((p) => ({
              key: `post-${p.id}`,
              href: `/posts/${p.slug}`,
              title: p.title,
              kind: "post",
              note: p.moderationNote,
            })),
          ].map((item) => (
            <li
              key={item.key}
              className="flex flex-col gap-3 rounded-field bg-surface p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <Link href={item.href} className="font-semibold hover:text-pink-text">
                  {item.title}
                </Link>
                <p className="mt-0.5 text-xs text-secondary">
                  {item.kind} · needs edit
                </p>
                {item.note ? (
                  <p className="mt-2 text-sm text-pink-text">{item.note}</p>
                ) : null}
              </div>
              <Link href={item.href} className="btn btn-accent">
                Open
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
