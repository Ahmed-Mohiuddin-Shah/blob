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
    <section className="mx-auto grid max-w-7xl gap-8 px-5 pb-28 sm:px-8 lg:grid-cols-2 lg:items-end lg:gap-16">
      <div>
        <h2 className="section-title">Stickers in your pocket.</h2>
        <p className="mt-4 max-w-xl text-base leading-7 text-secondary">
          Grab BLOB from the store, or download the latest build we host for the
          public release.
        </p>
      </div>
      <div>
        <div className="flex flex-wrap gap-3">
          {androidStoreUrl ? (
            <a href={androidStoreUrl} className="btn btn-accent">
              <Smartphone className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              Google Play
            </a>
          ) : null}
          {iosStoreUrl ? (
            <a href={iosStoreUrl} className="btn btn-solid">
              <Apple className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              App Store
            </a>
          ) : null}
          {hasAndroidApk ? (
            <a
              href="/api/app-version/download?platform=android"
              className="btn btn-quiet"
            >
              Download APK
            </a>
          ) : null}
          {hasIosIpa ? (
            <a
              href="/api/app-version/download?platform=ios"
              className="btn btn-quiet"
            >
              Download IPA
            </a>
          ) : null}
          {githubUrl ? (
            <a href={githubUrl} className="btn btn-quiet">
              <FolderGit2 className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              Source on GitHub
            </a>
          ) : null}
        </div>
        {githubUrl ? (
          <p className="mt-4 max-w-lg text-sm leading-6 text-secondary">
            You can build older checkouts yourself if you like. Self-built or
            outdated clients are unsupported — no guarantees they work with this
            site.
          </p>
        ) : null}
      </div>
    </section>
  );
}
