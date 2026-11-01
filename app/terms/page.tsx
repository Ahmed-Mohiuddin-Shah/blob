import type { Metadata } from "next";
import { LegalDocView } from "@/components/legal-doc";
import { termsWeb } from "@/lib/legal/content";

export const metadata: Metadata = {
  title: termsWeb.title,
  description: termsWeb.description,
};

export default function TermsPage() {
  return (
    <LegalDocView
      doc={termsWeb}
      related={{ href: "/privacy", label: "Privacy policy" }}
    />
  );
}
