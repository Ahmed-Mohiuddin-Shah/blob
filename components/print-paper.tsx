/** A sheet of paper: white in both themes, because that is what gets printed. */
export function PrintPaper({
  src,
  note,
  alt = "",
  className = "",
}: {
  src: string | null;
  /** What to say while there is no picture, e.g. a processing status. */
  note?: string;
  alt?: string;
  className?: string;
}) {
  return (
    <span
      className={`relative block aspect-[210/297] w-full rounded-[3px] bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_4px_0_rgb(0_0_0/0.12)] transition-transform duration-300 ease-(--ease-blob) group-hover:-rotate-1 dark:shadow-none ${className}`}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-contain p-2"
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm font-semibold text-[#595959] first-letter:uppercase">
          {note?.replaceAll("_", " ")}
        </span>
      )}
    </span>
  );
}
