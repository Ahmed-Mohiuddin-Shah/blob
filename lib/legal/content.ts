/** Shared legal / about copy for website pages and Flutter JSON APIs.
 *  Paragraphs may use **bold** and *italic* (rendered on web; kept in app JSON).
 */

export type LegalSection = {
  heading: string;
  paragraphs: string[];
};

export type LegalDoc = {
  slug: "about" | "terms" | "privacy";
  title: string;
  description: string;
  updatedAt: string;
  sections: LegalSection[];
};

export type AboutFeature = {
  title: string;
  body: string;
};

export type AboutDoc = LegalDoc & {
  slug: "about";
  tagline: string[];
  lead: string;
  features: AboutFeature[];
  copyrightHeading: string;
  copyrightParagraphs: string[];
  whyHeading: string;
  whyParagraphs: string[];
  whyAside: string;
};

const UPDATED = "2026-11-01";

export const aboutWeb: AboutDoc = {
  slug: "about",
  title: "About",
  description:
    "What BLOB is — a public sticker library with search, collections, print sheets, and a Flutter app.",
  updatedAt: UPDATED,
  tagline: ["a library", "of stickers"],
  lead:
    "BLOB is a shared place for stickers that actually fit — proper squares, clean exports, and a library you can browse, remix, and print from. Built so we can keep our favourites in one nice format. Use it on the web or in the BLOB Flutter app. Stickers are meant to be credited to creators (Blobbers), not left as anonymous dumps.",
  features: [
    {
      title: "Proper squares",
      body: "Stickers live as composition documents at 1024×1024 with chat, thumbnail, and full derivatives. Squares first — not stretched phone screenshots pretending to be stickers.",
    },
    {
      title: "A common library",
      body: "Browse, search, favourite, and collect. Members upload and remix; everyone can download what the library publishes. One place for the stickers we actually use — on the website and in the app.",
    },
    {
      title: "Credit that sticks",
      body: "Every upload can credit a Blobber — you, unknown, or another creator. If they are not on BLOB yet, an unlinked Blobber keeps their work under one public name, with room for socials and merch links so credit also points people back to them.",
    },
    {
      title: "Sheets & packs",
      body: "Lay stickers on printable pages, bundle sheets into packs, and take PDF or PNG home. Same stickers you browse — ready for paper.",
    },
    {
      title: "Mobile app",
      body: "The Flutter app covers member browsing, create/edit/remix, prints, favourites, and collections. You can also export a selection as a WhatsApp sticker pack on your device. Admin tools stay on the website.",
    },
    {
      title: "As-is",
      body: "The site and app are offered as-is. Features may change, break, or take a nap. No warranty — just stickers and questionable decisions.",
    },
  ],
  copyrightHeading: "Copyright & takedowns",
  copyrightParagraphs: [
    "I do **not** claim copyright over content hosted on BLOB. Stickers, sheets, packs, and collections remain with whoever contributed them (or their respective rights holders). Crediting a Blobber shows who made the work — it is **not** a licence from that creator.",
    "As the site operator I do not assert ownership of user uploads, and I will not remove content on the basis that *I* own it. Uploaders are responsible for what they share. Rights holders and creators can still report unauthorized use; BLOB may remove or restrict content and accounts after human review. Creators can also ask to associate an account with an unlinked Blobber profile, or fix sticker credit, through admin-reviewed flows.",
  ],
  whyHeading: "Why it exists",
  whyParagraphs: [
    "Mostly so I — and anyone else who wants in — can keep a common, tidy sticker library: consistent squares, remixable documents, favourites and collections, and prints when we need a sheet. Less hunting through chat archives. More stickers that look right — with neat credit and links back to creators, not a dump without names.",
  ],
  whyAside: "Pixels, pink-to-orange, and a bit of chaos.",
  sections: [],
};

export const aboutApp: AboutDoc = {
  ...aboutWeb,
  description:
    "BLOB Flutter app — sticker library, editor, prints, and on-device WhatsApp pack export.",
  lead:
    "BLOB is a shared sticker library: proper 1024×1024 compositions, search, favourites, collections, remix, and printable sheets. This app is the member client. Admin moderation and fleet tools stay on the website.",
  features: [
    {
      title: "Browse & create",
      body: "Browse the public library, favourite stickers and prints, build collections, and — if you are a member — upload, compose, remix, and make sheets or packs.",
    },
    {
      title: "Proper squares",
      body: "Stickers live as composition documents at 1024×1024 with chat, thumbnail, and full derivatives.",
    },
    {
      title: "Credit that sticks",
      body: "Every upload can credit a Blobber. Crediting someone is **not** a licence from them. Uploaders stay responsible for what they share.",
    },
    {
      title: "WhatsApp export",
      body: "Select stickers and build a WhatsApp sticker pack on your device. Pack encoding happens locally; BLOB does not store WhatsApp-specific pack files on the server. You must follow WhatsApp's rules.",
    },
    {
      title: "Sheets & packs",
      body: "Lay stickers on printable pages, bundle sheets into packs, and download PDF or PNG.",
    },
    {
      title: "As-is",
      body: "The app is offered as-is. Features may change or break. No warranty. Updates may be required when your build falls below the minimum supported version for your cohort.",
    },
  ],
  sections: [
    {
      heading: "Copyright & takedowns",
      paragraphs: [
        "The operator does **not** claim copyright over content hosted on BLOB. Crediting a Blobber is **not** a licence from that creator. Uploaders are responsible for what they share. Rights holders can still report unauthorized use; BLOB may remove or restrict content after human review. See Terms.",
      ],
    },
    {
      heading: "Updates",
      paragraphs: [
        "On launch the app may check BLOB for minimum and latest supported versions. Builds below the minimum must update before continuing.",
      ],
    },
  ],
};

/** Original protective terms + Flutter additions. Do not drop indemnity / credit≠licence / prints / ads. */
export const termsWeb: LegalDoc = {
  slug: "terms",
  title: "Terms of use",
  description: "Terms of use for the BLOB sticker library (website and Flutter app).",
  updatedAt: UPDATED,
  sections: [
    {
      heading: "The service",
      paragraphs: [
        "BLOB is a public sticker library and related tools (browse, upload, prints, Blobber profiles, and attribution), available on the website and the BLOB Flutter app. You use it **as-is**. We may change or interrupt features without notice.",
        "Admin and superadmin tools (moderation queues, user management, workers, landing CMS, app version cohorts) are website-only.",
      ],
    },
    {
      heading: "Your uploads",
      paragraphs: [
        "Only upload content you have the right to share — you own it, you have permission, or you have another lawful basis. Do not upload illegal, abusive, or others' copyrighted material without that right. By uploading, you represent that your submission does not infringe others' rights. You are responsible for what you submit.",
        "Prefer attributing every upload (yourself, another Blobber, or unknown). Crediting another creator — including creating an unlinked Blobber by name or adding a source URL — is credit only. It is **not** permission or a licence from them, and it does not imply they uploaded the work. If you lack the right to share it, do not upload it — even with perfect credit.",
        "If your upload or misattribution infringes someone's rights or breaks these terms, you agree to cover losses we reasonably incur as a result.",
      ],
    },
    {
      heading: "Blobbers & attribution",
      paragraphs: [
        "A Blobber is a public credit identity, separate from a private BLOB account. Stickers can credit a linked Blobber (tied to an account) or an unlinked Blobber (credit-only, for creators who are not on BLOB yet). Unlinked profiles let their work sit under one name, with optional social and merch links, so credit can point people back to the creator.",
        "The uploader of a sticker is not necessarily the credited Blobber. Members may find or create an unlinked Blobber when attributing an upload. Attribution claims (fix sticker credit) and association requests (link an account to an unlinked Blobber) are reviewed by human admins; approving them may re-point sticker credit or attach an account to that profile.",
        "Do not invent fake creators, spam unlinked names, or misattribute on purpose. Abuse can get content and accounts moderated.",
      ],
    },
    {
      heading: "User content & operator role",
      paragraphs: [
        "BLOB hosts user-contributed stickers and related materials. Hosting, displaying, indexing, or offering downloads does **not** mean the operator verified that every upload is authorized, original, or non-infringing. Credit on a sticker is cataloging information only.",
        "The operator does **not** claim copyright over user uploads. Making content available on BLOB does not transfer ownership to the operator. Rights holders retain their rights and may seek removal as described below.",
      ],
    },
    {
      heading: "Flutter app & WhatsApp export",
      paragraphs: [
        "The Flutter app may let you export selected stickers as a WhatsApp sticker pack. Conversion and pack assembly happen on your device. You must comply with WhatsApp's sticker and platform terms. BLOB does not install packs into WhatsApp for you beyond what the OS/WhatsApp APIs allow, and does not store WhatsApp pack artifacts on our servers.",
        "Downloading sticker media to your device for export is subject to each sticker's visibility and download rules. Do not redistribute others' work outside those rules. BLOB is not responsible for how you use exported packs outside the service.",
      ],
    },
    {
      heading: "App versions",
      paragraphs: [
        "We may require a minimum app version. Builds below that minimum may be blocked until you update. Soft update suggestions may appear when a newer build is available. Cohort (app group) assignment can change which minimum/latest applies to your account.",
      ],
    },
    {
      heading: "Copyright complaints",
      paragraphs: [
        "Rights holders (or their agents) may report unauthorized content through the admin contact channel published for this instance. After human review, we may remove or restrict the content, related print or sheet visibility where applicable, and/or the uploader's account — without needing the uploader's agreement. Attribution on a sticker does not block removal.",
      ],
    },
    {
      heading: "Human moderation",
      paragraphs: [
        "Moderation is done by **human admins**, not automated content classifiers. Admins review submissions to keep the library clean and to avoid spam and bombardment.",
        "While a sticker is awaiting review or an edit request, admins may view it — including if you marked it private or unlisted — so they can decide. After approval, **private** stickers are visible only to you. **Unlisted** stickers stay reachable by anyone with the link (same as any visitor).",
        "Rejecting a sticker may permanently delete its media from our storage and remove it from BLOB.",
      ],
    },
    {
      heading: "Physical prints and sticker sheets",
      paragraphs: [
        "We may offer for sale physical sticker sheets (prints) produced from stickers and collections that are publicly available on BLOB. Any such sale is limited to recovery of costs associated with manufacture, packaging, hosting and related infrastructure, and shipping or other transport — not a claim of ownership over the underlying creative works.",
        "Digital sticker sheets and sticker packs you create on BLOB are always public. If you include private or unlisted stickers in a sheet, their artwork will appear on that public printable download (PDF/PNG) even though the original sticker page may remain private or unlisted. Confirm this when creating a sheet that mixes visibility.",
        "Except where we expressly state otherwise, we do not claim copyright or other intellectual-property rights in individual stickers, print layouts, or pack compositions contributed by users or third parties. Rights in those materials remain with their respective owners. By making a sticker public on BLOB, you grant us a non-exclusive licence to reproduce it on physical sheets solely for the print offerings described above (and for operating the online library). Digital downloads and on-site display remain governed by the visibility and attribution settings of each sticker, except as described for sheets and packs above.",
      ],
    },
    {
      heading: "Advertising",
      paragraphs: [
        "We may display advertisements on the website and/or in the app. We do not sell your personal data to advertisers. How advertising relates to personal information is described in our Privacy policy.",
      ],
    },
    {
      heading: "Accounts",
      paragraphs: [
        "We may suspend or ban accounts that break these terms or harm the community. Role and status are managed by admins.",
      ],
    },
    {
      heading: "Disclaimer of warranties",
      paragraphs: [
        "THE SERVICE IS PROVIDED **AS IS** AND **AS AVAILABLE**, WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED, OR STATUTORY — INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, AND NON-INFRINGEMENT — TO THE MAXIMUM EXTENT PERMITTED BY LAW.",
        "We do not warrant that the service will be uninterrupted, error-free, secure, or that content (including user uploads, search results, prints, or app exports) will be accurate, complete, or lawful to use in your jurisdiction.",
      ],
    },
    {
      heading: "Limitation of liability",
      paragraphs: [
        "To the maximum extent permitted by law, the operator and contributors to running BLOB are not liable for any indirect, incidental, special, consequential, exemplary, or punitive damages, or for loss of profits, data, goodwill, or other intangible losses, arising from your use of (or inability to use) the service, user content, downloads, prints, advertising, or third-party services such as WhatsApp.",
        "If liability cannot be excluded, it is limited to the greater of (a) fees you paid us for the specific paid print or service giving rise to the claim in the three months before the claim, or (b) zero if you paid nothing — except where law forbids that limit.",
      ],
    },
    {
      heading: "Changes",
      paragraphs: [
        "We may update these terms. Continued use after a change means you accept the new version. See also our Privacy policy.",
      ],
    },
  ],
};

export const termsApp: LegalDoc = {
  ...termsWeb,
  description: "Terms of use for the BLOB Flutter app.",
  sections: [
    {
      heading: "The service",
      paragraphs: [
        "These terms cover your use of the BLOB Flutter app and the same BLOB sticker library APIs used by the website. You use it **as-is**. We may change or interrupt features without notice.",
        "Admin tools (moderation of others, fleet, CMS) are not part of this app — use the website.",
      ],
    },
    ...termsWeb.sections.filter((s) => s.heading !== "The service"),
  ],
};

export const privacyWeb: LegalDoc = {
  slug: "privacy",
  title: "Privacy policy",
  description: "Privacy policy for the BLOB sticker library (website and Flutter app).",
  updatedAt: UPDATED,
  sections: [
    {
      heading: "What we store",
      paragraphs: [
        "Sign-in uses Zitadel. We keep account details such as email, display name, and a local username, role, and account status. Stickers, metadata, and media references live in our database; binary files live in GLASS object storage. Profile pictures for accounts are generated from your username via blobatar — we do not use identity-provider photos.",
        "Blobber (credit) profiles may include a display name, bio, banner and avatar media references, section toggles, and social or merch link handles and URLs. Stickers may store a credited Blobber and an optional source URL. Attribution claims and Blobber association requests store messages and contact details for admin review.",
        "Unlinked Blobber profiles and their social or merch links are **public** even when no account is linked — anyone who can browse the library can see that credit identity.",
        "For the Flutter app we may also store your app cohort (app group) used for version gating, and process version-check requests that include platform and app version. Access tokens for the app are held on your device; the website uses httpOnly cookies instead.",
      ],
    },
    {
      heading: "Human moderation (not bots)",
      paragraphs: [
        "Content review is **manual**. There is no automated system scanning uploads for approval. Human admins review submissions so the library stays clean and is not flooded with junk.",
        "Admins can see pending and edit-requested uploads — including private and unlisted ones — for that purpose only. After a private sticker is approved, admins can no longer open its page or media; only you can. Unlisted approved stickers remain available to anyone who has the link. Moderation history may still keep titles, notes, and actions even after media is gone or private.",
      ],
    },
    {
      heading: "How we use data",
      paragraphs: [
        "We use account and content data to run BLOB: authentication, library browse, uploads, moderation, prints, public Blobber credit pages, attribution and association queues, app version checks, and responding to rights or abuse reports. We do not sell your personal data.",
      ],
    },
    {
      heading: "On-device processing (Flutter)",
      paragraphs: [
        "WhatsApp sticker-pack export runs on your device. Selected sticker media may be downloaded to the device, converted locally (for example to WebP), and passed to WhatsApp via platform APIs. That local processing is under your control and WhatsApp's policies; we do not receive the resulting pack file back to BLOB storage.",
      ],
    },
    {
      heading: "Advertising",
      paragraphs: [
        "We may serve advertisements on BLOB (including through third-party ad networks on web and/or app). We do not sell or rent your personal data to advertisers. Ad partners may receive limited technical information necessary to deliver and measure ads (for example device or browser signals), subject to their own policies; we do not provide them with your account profile for their independent marketing use.",
      ],
    },
    {
      heading: "Questions",
      paragraphs: [
        "For privacy questions, contact a BLOB admin through the channels published for this instance. Related: Terms of use.",
      ],
    },
  ],
};

export const privacyApp: LegalDoc = {
  ...privacyWeb,
  description: "Privacy policy for the BLOB Flutter app.",
  sections: privacyWeb.sections,
};

export function legalDocFor(
  slug: "about" | "terms" | "privacy",
  audience: "web" | "app",
): AboutDoc | LegalDoc {
  if (slug === "about") return audience === "app" ? aboutApp : aboutWeb;
  if (slug === "terms") return audience === "app" ? termsApp : termsWeb;
  return audience === "app" ? privacyApp : privacyWeb;
}
