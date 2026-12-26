import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { BackLink } from "@/components/back-link";
import { FavouriteButton } from "@/components/favourite-button";
import { AddToCollectionButton } from "@/components/add-to-collection-button";
import { AttributionCredit } from "@/components/attribution-credit";
import { AttributionClaimForm } from "@/components/attribution-claim-form";
import { PostCycle } from "@/components/post-cycle";
import { getSession, signInUrl } from "@/lib/auth";
import { canModerate } from "@/lib/capabilities";
import { COLLECTION_ITEM, isInUserCollection } from "@/lib/collections";
import { FAVORITE_SUBJECT, isFavourited } from "@/lib/favorites";
import { canAccessLibraryItem } from "@/lib/library";
import { prisma } from "@/lib/prisma";
import { blobberPublicHref } from "@/lib/blobbers";

export default async function PostDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await prisma.post.findUnique({
    where: { slug },
    include: {
      blobber: { select: { id: true, displayName: true, slug: true, userId: true } },
      tags: { include: { tag: true } },
      slides: { orderBy: { sortOrder: "asc" } },
    },
  });
  if (!post) notFound();

  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  const viewerId = session?.user?.id ? BigInt(session.user.id) : null;
  const isAdmin = !!(
    session?.user &&
    canModerate({
      role: session.user.role ?? "user",
      accountStatus: session.user.accountStatus ?? "active",
    })
  );
  if (
    !canAccessLibraryItem(
      { ...post, blobberUserId: post.blobber?.userId ?? null },
      { viewerId, isAdmin },
    )
  ) {
    notFound();
  }

  const [favourited, inCollection] = viewerId
    ? await Promise.all([
        isFavourited(viewerId, FAVORITE_SUBJECT.post, post.id),
        isInUserCollection(viewerId, COLLECTION_ITEM.post, post.id),
      ])
    : [false, false];
  const signInHref = signInUrl({ redirectTo: `/posts/${post.slug}` });

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <BackLink href="/clips" label="Clips" />
      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <PostCycle
          slides={post.slides.map((s) => ({
            id: s.id.toString(),
            thumb: `/api/posts/${post.id}/slides/${s.id}/media/thumbnail`,
            original: `/api/posts/${post.id}/slides/${s.id}/media/original`,
          }))}
        />
        <div>
          <h1 className="name-title">{post.title}</h1>
          <p className="mt-2 text-sm text-secondary">
            {post.slides.length} slide{post.slides.length === 1 ? "" : "s"}
          </p>
          {post.blobber ? (
            <div className="mt-4">
              <AttributionCredit
                label={post.blobber.displayName}
                blobberHref={blobberPublicHref(post.blobber)}
                sourceUrl={post.sourceUrl}
              />
            </div>
          ) : null}
          {post.description ? (
            <p className="mt-6 max-w-prose text-base leading-relaxed">
              {post.description}
            </p>
          ) : null}
          <div className="mt-7 flex flex-wrap gap-2.5">
            <FavouriteButton
              subjectType={FAVORITE_SUBJECT.post}
              subjectId={post.id.toString()}
              initialFavourited={favourited}
              initialLikesCount={Number(post.likesCount)}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
            <AddToCollectionButton
              subjectType={COLLECTION_ITEM.post}
              subjectId={post.id.toString()}
              initialInCollection={inCollection}
              signedIn={!!viewerId}
              signInHref={signInHref}
              variant="pill"
            />
          </div>
          <ul className="mt-6 space-y-2 text-sm">
            {post.slides.map((s) => (
              <li key={s.id.toString()} className="flex flex-wrap gap-3">
                <a
                  href={`/api/posts/${post.id}/slides/${s.id}/media/original?download=1`}
                  className="font-semibold text-pink-text hover:underline"
                >
                  Download slide {s.sortOrder + 1}
                </a>
                {viewerId ? (
                  <AddToCollectionButton
                    subjectType={COLLECTION_ITEM.postSlide}
                    subjectId={s.id.toString()}
                    signedIn
                    signInHref={signInHref}
                    variant="pill"
                  />
                ) : null}
              </li>
            ))}
          </ul>
          {viewerId ? (
            <div className="mt-10">
              <AttributionClaimForm
                stickerId={post.id.toString()}
                signedIn
                signInHref={signInHref}
                endpoint={`/api/posts/${post.id}/attribution-claims`}
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
