import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  BadgeCheck,
  BookOpen,
  Heart,
  Layers,
  Printer,
  Scale,
  Smartphone,
  Sparkles,
  Square,
  type LucideIcon,
} from "lucide-react";
import { LegalRichText } from "@/components/legal-rich-text";
import { aboutWeb } from "@/lib/legal/content";

export const metadata: Metadata = {
  title: aboutWeb.title,
  description: aboutWeb.description,
};

const FEATURE_ICONS: Record<string, LucideIcon> = {
  "Proper squares": Square,
  "A common library": BookOpen,
  "Credit that sticks": BadgeCheck,
  "Sheets & packs": Printer,
  "Mobile app": Smartphone,
  "As-is": Sparkles,
};

function Feature({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-[2rem] border border-divider bg-surface p-6 sm:p-7">
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-accent-gradient text-white">
        <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
      </span>
      <h2 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
        {title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-secondary">{children}</p>
    </div>
  );
}

export default function AboutPage() {
  const doc = aboutWeb;
  return (
    <section className="relative overflow-x-clip">
      <div
        className="pointer-events-none absolute -right-24 -top-16 h-72 w-72 rounded-[48%_52%_60%_40%/55%_45%_55%_45%] bg-accent-gradient opacity-20 blur-2xl sm:h-96 sm:w-96"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-20 left-0 h-56 w-56 rounded-full bg-accent-pink/15 blur-3xl"
        aria-hidden
      />

      <div className="relative mx-auto max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent-pink">
          About
        </p>
        <h1 className="mt-3 overflow-visible text-5xl font-light lowercase leading-[0.95] tracking-tight text-foreground sm:text-7xl">
          {doc.tagline.map((line, i) => (
            <span key={line}>
              {i > 0 ? <br /> : null}
              {line}
            </span>
          ))}
        </h1>
        <p className="mt-6 max-w-xl text-base leading-relaxed text-secondary sm:text-lg">
          {doc.lead}
        </p>

        <div className="mt-14 grid gap-4 sm:grid-cols-2">
          {doc.features.map((f) => {
            const Icon = FEATURE_ICONS[f.title] ?? Sparkles;
            return (
              <Feature key={f.title} icon={Icon} title={f.title}>
                {f.body}
              </Feature>
            );
          })}
        </div>

        <div className="mt-12 overflow-hidden rounded-[2.5rem] border border-divider bg-quickplay p-8 text-white sm:p-10">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-accent-gradient">
            <Scale className="h-5 w-5" strokeWidth={1.75} aria-hidden />
          </span>
          <h2 className="mt-5 text-2xl font-semibold tracking-tight sm:text-3xl">
            {doc.copyrightHeading}
          </h2>
          <div className="mt-4 space-y-4 text-sm leading-relaxed text-white/70 sm:text-base">
            {doc.copyrightParagraphs.map((p) => (
              <p key={p.slice(0, 40)}>
                <LegalRichText
                  text={p}
                  strongClassName="font-semibold text-white"
                />
              </p>
            ))}
            <p>
              Details are in the{" "}
              <Link
                href="/terms"
                className="font-semibold text-accent-pink hover:underline"
              >
                Terms
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="mt-10 rounded-[2rem] border border-divider bg-surface p-6 sm:flex sm:items-start sm:gap-5 sm:p-8">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-gradient text-white">
            <Heart className="h-5 w-5" strokeWidth={1.75} aria-hidden />
          </span>
          <div className="mt-4 sm:mt-0">
            <h2 className="text-lg font-semibold tracking-tight">
              {doc.whyHeading}
            </h2>
            {doc.whyParagraphs.map((p) => (
              <p
                key={p.slice(0, 40)}
                className="mt-2 text-sm leading-relaxed text-secondary"
              >
                {p}
              </p>
            ))}
            <p className="mt-3 inline-flex items-center gap-2 text-sm text-secondary">
              <Layers className="h-4 w-4 text-accent-pink" strokeWidth={1.75} />
              {doc.whyAside}
            </p>
          </div>
        </div>

        <div className="mt-12 flex flex-wrap gap-3">
          <Link
            href="/stickers"
            className="rounded-full bg-accent-gradient px-5 py-2.5 text-sm font-semibold text-white"
          >
            Browse stickers
          </Link>
          <Link
            href="/prints"
            className="rounded-full border border-divider bg-surface px-5 py-2.5 text-sm font-semibold hover:border-accent-pink/40"
          >
            Explore prints
          </Link>
          <Link
            href="/terms"
            className="rounded-full border border-divider px-5 py-2.5 text-sm font-semibold text-secondary hover:text-foreground"
          >
            Terms
          </Link>
          <Link
            href="/privacy"
            className="rounded-full border border-divider px-5 py-2.5 text-sm font-semibold text-secondary hover:text-foreground"
          >
            Privacy
          </Link>
        </div>
      </div>
    </section>
  );
}
