import { LiquidTabs } from "./liquid-tabs";

export type CategoryPill = { name: string; slug: string };

export function CategoryPills({
  categories,
  activeSlug,
  basePath = "/stickers",
  className = "",
}: {
  categories: CategoryPill[];
  activeSlug?: string | null;
  basePath?: string;
  className?: string;
}) {
  if (categories.length === 0) return null;
  return (
    <LiquidTabs
      id="categories"
      label="Categories"
      className={className}
      active={activeSlug || "all"}
      tabs={[
        { key: "all", label: "All", href: basePath },
        ...categories.map((c) => ({
          key: c.slug,
          label: c.name,
          href: `${basePath}?category=${encodeURIComponent(c.slug)}`,
        })),
      ]}
    />
  );
}
