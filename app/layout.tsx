import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { FloatingBlobs } from "@/components/floating-blobs";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { GooFilter } from "@/components/liquid";
import { MobileBrowseNav } from "@/components/mobile-browse-nav";
import { PageTransition } from "@/components/page-transition";
import { Providers } from "@/components/providers";
import { ThemeScript } from "@/components/theme-script";
import { getSession } from "@/lib/auth";
import { canManageUsers, canUpload } from "@/lib/capabilities";
import { MODERATION_STATUS } from "@/lib/moderation";
import { prisma } from "@/lib/prisma";
import { publicSiteUrl } from "@/lib/site-url";
import "./globals.css";

const siteDescription =
  "A public sticker library — find something sticky.";

/** Cross-origin Glass host for preconnect (thumbs 302 here). */
function glassPreconnectOrigin(): string | null {
  const raw = process.env.GLASS_API_URL?.replace(/\/$/, "");
  if (!raw) return null;
  try {
    const glass = new URL(raw);
    const site = new URL(publicSiteUrl());
    if (glass.origin === site.origin) return null;
    if (glass.protocol !== "http:" && glass.protocol !== "https:") return null;
    return glass.origin;
  } catch {
    return null;
  }
}

export const metadata: Metadata = {
  metadataBase: new URL(publicSiteUrl()),
  title: {
    default: "BLOB Sticker Library",
    template: "%s · BLOB",
  },
  description: siteDescription,
  applicationName: "BLOB",
  appleWebApp: {
    capable: true,
    title: "BLOB",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    type: "website",
    siteName: "BLOB",
    title: "BLOB Sticker Library",
    description: siteDescription,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "BLOB Sticker Library",
    description: siteDescription,
  },
  icons: {
    icon: [{ url: "/icon.png", type: "image/png" }],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const glassOrigin = glassPreconnectOrigin();
  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );

  let user: {
    name?: string | null;
    username?: string | null;
    displayName?: string | null;
  } | null = null;
  let canUploadFlag = false;
  let pendingApprovalCount = 0;

  if (session?.user?.id) {
    // session.user already loaded via authUser — skip redundant user-by-id.
    user = {
      name: session.user.name,
      username: session.user.username,
      displayName: session.user.displayName,
    };
    const caps = {
      role: session.user.role,
      accountStatus: session.user.accountStatus,
    };
    canUploadFlag = canUpload(caps);
    if (canManageUsers(caps)) {
      const pending = { moderationStatus: MODERATION_STATUS.pendingReview };
      pendingApprovalCount =
        (await prisma.sticker.count({ where: pending })) +
        (await prisma.poster.count({ where: pending })) +
        (await prisma.clip.count({ where: pending })) +
        (await prisma.post.count({ where: pending }));
    } else {
      const pending = {
        moderationStatus: MODERATION_STATUS.needsEdit,
        uploadedById: BigInt(session.user.id),
      };
      pendingApprovalCount =
        (await prisma.sticker.count({ where: pending })) +
        (await prisma.poster.count({ where: pending })) +
        (await prisma.clip.count({ where: pending })) +
        (await prisma.post.count({ where: pending }));
    }
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {glassOrigin ? (
          <>
            <link rel="preconnect" href={glassOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={glassOrigin} />
          </>
        ) : null}
        <link
          rel="preload"
          href="/fonts/selawik-regular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/selawik-light.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <ThemeScript />
      </head>
      <body className="bg-background font-sans text-foreground antialiased">
        <Providers>
          <GooFilter />
          <div className="site-frame min-h-screen overflow-x-clip pb-16 sm:pb-0">
            <Header
              user={user}
              canUpload={canUploadFlag}
              pendingApprovalCount={pendingApprovalCount}
            />
            <main>
              <PageTransition>{children}</PageTransition>
            </main>
            <Footer />
            <MobileBrowseNav />
            <FloatingBlobs canUpload={canUploadFlag} />
          </div>
        </Providers>
      </body>
    </html>
  );
}
