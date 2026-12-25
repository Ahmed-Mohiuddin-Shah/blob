import { PageTitle } from "@/components/page-title";
import { StickerGridSkeleton } from "@/components/skeleton";

export default function CollectionsLoading() {
  return (
    <div className="mx-auto max-w-7xl px-5 sm:px-8">
      <PageTitle title="Collections" />
      <StickerGridSkeleton />
    </div>
  );
}
