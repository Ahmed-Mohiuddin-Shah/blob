import { Apple, FolderGit2, Smartphone } from "lucide-react";

export type HomeAppDownloadsProps = {
  androidStoreUrl: string | null;
  iosStoreUrl: string | null;
  hasAndroidApk: boolean;
  hasIosIpa: boolean;
  githubUrl: string | null;
};

export function AppDownloads({
  androidStoreUrl,
  iosStoreUrl,
  hasAndroidApk,
  hasIosIpa,
  githubUrl,
}: HomeAppDownloadsProps) {
  const hasAnything =
    androidStoreUrl ||
    iosStoreUrl ||
    hasAndroidApk ||
    hasIosIpa ||
    githubUrl;
  if (!hasAnything) return null;

  return (
    <section className="relative mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-lg font-bold uppercase tracking-[0.18em] text-accent-pink">
          Get the app
        </p>
        <h2 className="mt-2 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
          Stickers in your pocket.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-secondary sm:text-base">
          Grab BLOB from the store, or download the latest build we host for the
          public release.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {androidStoreUrl ? (
            <a
              href={androidStoreUrl}
              className="inline-flex items-center gap-2 rounded-full bg-accent-gradient px-5 py-3 text-sm font-semibold text-white"
            >
              <Smartphone className="h-4 w-4" strokeWidth={1.75} />
              Google Play
            </a>
          ) : null}
          {iosStoreUrl ? (
            <a
              href={iosStoreUrl}
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background"
            >
              <Apple className="h-4 w-4" strokeWidth={1.75} />
              App Store
            </a>
          ) : null}
          {hasAndroidApk ? (
            <a
              href="/api/app-version/download?platform=android"
              className="inline-flex items-center gap-2 rounded-full border border-divider bg-surface px-5 py-3 text-sm font-semibold"
            >
              Download APK
            </a>
          ) : null}
          {hasIosIpa ? (
            <a
              href="/api/app-version/download?platform=ios"
              className="inline-flex items-center gap-2 rounded-full border border-divider bg-surface px-5 py-3 text-sm font-semibold"
            >
              Download IPA
            </a>
          ) : null}
        </div>

        {githubUrl ? (
          <div className="mt-8 rounded-[2rem] border border-divider/40 bg-surface/70 px-5 py-5 text-left sm:px-7">
            <a
              href={githubUrl}
              className="inline-flex items-center gap-2 text-sm font-semibold text-foreground"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-gradient text-white">
                <FolderGit2 className="h-4 w-4" strokeWidth={1.75} />
              </span>
              Source on GitHub
            </a>
            <p className="mt-3 text-sm leading-6 text-secondary">
              You can build older checkouts yourself if you like. Self-built or
              outdated clients are unsupported — no guarantees they work with
              this site.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
