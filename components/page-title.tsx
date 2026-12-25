import type { ReactNode } from "react";

/** Top of a browse page: the oversized title, and what you can do there. */
export function PageTitle({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children?: ReactNode;
}) {
  return (
    <div className="pb-8 pt-6 sm:pb-10 sm:pt-8">
      <h1 className="zune-title">{title}</h1>
      {lead ? (
        <p className="mt-2 max-w-xl text-base leading-7 text-secondary">{lead}</p>
      ) : null}
      {children}
    </div>
  );
}
