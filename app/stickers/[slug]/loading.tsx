import { Skeleton, StickerCardSkeleton } from "@/components/skeleton";

export default function StickerDetailLoading() {
  return (
    <section
      className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16"
      aria-busy="true"
      aria-label="Loading sticker"
    >
      <Skeleton height={14} width={96} borderRadius="0.5rem" />

      <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:items-start">
        <Skeleton
          className="!rounded-[2rem]"
          containerClassName="block aspect-square leading-none"
          height="100%"
          width="100%"
        />
        <div>
          <Skeleton height={12} width={72} borderRadius="0.5rem" />
          <Skeleton className="mt-3" height={36} width="70%" borderRadius="0.75rem" />
          <Skeleton className="mt-3" height={14} width="40%" borderRadius="0.5rem" />
          <Skeleton className="mt-6" height={14} width="100%" borderRadius="0.5rem" />
          <Skeleton className="mt-2" height={14} width="90%" borderRadius="0.5rem" />
          <div className="mt-6 flex flex-wrap gap-3">
            <Skeleton height={40} width={110} borderRadius="9999px" />
            <Skeleton height={40} width={140} borderRadius="9999px" />
            <Skeleton height={40} width={100} borderRadius="9999px" />
          </div>
        </div>
      </div>

      <div className="mt-16">
        <Skeleton height={12} width={64} borderRadius="0.5rem" />
        <Skeleton className="mt-2" height={32} width={180} borderRadius="0.75rem" />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 sm:gap-5">
          {Array.from({ length: 5 }, (_, i) => (
            <StickerCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </section>
  );
}
