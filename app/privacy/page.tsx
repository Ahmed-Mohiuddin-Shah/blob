import type { Metadata } from "next";
import { LegalDocView } from "@/components/legal-doc";
import { privacyWeb } from "@/lib/legal/content";

export const metadata: Metadata = {
  title: privacyWeb.title,
  description: privacyWeb.description,
};

export default function PrivacyPage() {
  return (
    <LegalDocView
      doc={privacyWeb}
      related={{ href: "/terms", label: "Terms of use" }}
    />
  );
}
