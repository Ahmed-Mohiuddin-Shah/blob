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
    <div className="rounded-card bg-surface p-6 sm:p-7">
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-accent-gradient text-on-accent">
        <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
      </span>
      <h2 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
        {title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-secondary max-w-[70ch]">{children}</p>
    </div>
  );
}

export default function AboutPage() {
  const doc = aboutWeb;
  return (
    <section className="relative overflow-x-clip">
      <div className="relative mx-auto max-w-5xl px-5 pb-20 pt-8 sm:px-8 sm:pt-12">
        <h1 className="zune-title !whitespace-normal !text-[clamp(3.5rem,11vw,8rem)]">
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

        <div className="mt-12 rounded-card bg-foreground p-8 text-background sm:p-12">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-accent-gradient text-on-accent">
            <Scale className="h-5 w-5" strokeWidth={1.75} aria-hidden />
          </span>
          <h2 className="mt-5 text-3xl font-light tracking-tight">
            {doc.copyrightHeading}
          </h2>
          <div className="mt-4 max-w-[70ch] space-y-4 text-sm leading-relaxed text-background/80 sm:text-base">
            {doc.copyrightParagraphs.map((p) => (
              <p key={p.slice(0, 40)}>
                <LegalRichText
                  text={p}
                  strongClassName="font-semibold text-background"
                />
              </p>
            ))}
            <p>
              Details are in the{" "}
              <Link
                href="/terms"
                className="font-semibold underline"
              >
                Terms
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="mt-10 rounded-card bg-surface p-6 sm:flex sm:items-start sm:gap-5 sm:p-8">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-gradient text-on-accent">
            <Heart className="h-5 w-5" strokeWidth={1.75} aria-hidden />
          </span>
          <div className="mt-4 sm:mt-0">
            <h2 className="text-lg font-semibold tracking-tight">
              {doc.whyHeading}
            </h2>
            {doc.whyParagraphs.map((p) => (
              <p
                key={p.slice(0, 40)}
                className="mt-2 max-w-[70ch] text-sm leading-relaxed text-secondary"
              >
                {p}
              </p>
            ))}
            <p className="mt-3 inline-flex items-center gap-2 text-sm text-secondary">
              <Layers className="h-4 w-4 text-pink-text" strokeWidth={1.75} />
              {doc.whyAside}
            </p>
          </div>
        </div>

        <div className="mt-12 flex flex-wrap gap-3">
          <Link
            href="/stickers"
            className="btn btn-accent"
          >
            Browse stickers
          </Link>
          <Link
            href="/prints"
            className="btn btn-quiet"
          >
            Explore prints
          </Link>
          <Link
            href="/terms"
            className="btn bg-badge"
          >
            Terms
          </Link>
          <Link
            href="/privacy"
            className="btn bg-badge"
          >
            Privacy
          </Link>
        </div>
      </div>
    </section>
  );
}
