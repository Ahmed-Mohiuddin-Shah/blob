"use client";

import { usePathname } from "next/navigation";
import { useMorphing } from "@/lib/morph-store";
import { StickerWell } from "./blob-well";
import { MorphTarget } from "./morph";
import { Skeleton } from "./skeleton";

/** What shows while a sticker's page loads: the picture that was clicked, already in its place. */
export function StickerLoading() {
  const pathname = usePathname();
  const morphing = useMorphing();
  const name = `sticker-${pathname.split("/").pop()}`;
  const known = morphing?.name === name ? morphing : null;

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-16" aria-busy="true">
      <MorphTarget name={name} className="mx-auto w-full max-w-[34rem]">
        <StickerWell
          id={known ? undefined : name}
          shape={known?.shape}
          src={known?.src ?? null}
          alt=""
          priority
        />
      </MorphTarget>
      <div>
        {known ? (
          <h1 className="name-title">{known.title}</h1>
        ) : (
          <Skeleton height={64} width="80%" borderRadius="1rem" />
        )}
        <Skeleton className="mt-4" height={16} width="40%" borderRadius="0.5rem" />
        <div className="mt-8 flex flex-wrap gap-3">
          <Skeleton height={44} width={160} borderRadius="9999px" />
          <Skeleton height={44} width={140} borderRadius="9999px" />
          <Skeleton height={44} width={130} borderRadius="9999px" />
        </div>
        <Skeleton className="mt-8" height={14} width="100%" borderRadius="0.5rem" />
        <Skeleton className="mt-2" height={14} width="85%" borderRadius="0.5rem" />
      </div>
    </div>
  );
}
