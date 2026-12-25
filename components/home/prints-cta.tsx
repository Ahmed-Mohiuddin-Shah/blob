import Link from "next/link";
import { PrintPaper } from "../print-paper";

/** Two real sheets lying on a wide blob of colour. */
export function PrintsCta({ previews }: { previews: string[] }) {
  return (
    <section className="relative overflow-hidden pb-28">
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div
          className="blob-c blob-breathe absolute inset-y-0 -inset-x-[60%] bg-accent-gradient sm:-inset-x-[30%] lg:-right-40 lg:left-[-6rem]"
          aria-hidden
        />
        <div className="relative grid items-center gap-12 px-3 py-20 text-on-accent sm:px-10 lg:grid-cols-[1.2fr_1fr] lg:py-28">
          <div>
            <h2 className="section-title !text-[clamp(2.75rem,6.5vw,5.5rem)]">
              Your sticker sheet problem is solved.
            </h2>
            <p className="mt-5 max-w-lg text-base leading-7">
              Lay stickers on a printable sheet, bundle sheets into packs, and
              download PDF or PNG — no custom print negotiations.
            </p>
            <Link
              href="/prints"
              className="btn mt-8 bg-on-accent !px-6 text-white hover:scale-[1.03]"
            >
              Explore prints
            </Link>
          </div>
          {previews.length > 0 ? (
            <div className="relative mx-auto flex w-full max-w-md justify-center">
              {previews.map((src, i) => (
                <PrintPaper
                  key={src}
                  src={src}
                  className={
                    i === 0
                      ? "z-10 max-w-[58%] -rotate-6"
                      : "-ml-[16%] mt-10 max-w-[58%] rotate-6"
                  }
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
