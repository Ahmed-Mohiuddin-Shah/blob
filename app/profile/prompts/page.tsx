import { PromptsAdmin } from "@/components/prompts-admin";
import { SupportNoteSetting } from "@/components/support-note-setting";
import { requireSuperadmin } from "@/lib/require-user";
import { resultsWithSupportNote } from "@/lib/search/config";
import { loadPromptFormBodies } from "@/lib/search/prompts";

export default async function ProfilePromptsPage() {
  await requireSuperadmin();
  const [bodies, showResults] = await Promise.all([
    loadPromptFormBodies(),
    resultsWithSupportNote(),
  ]);

  return (
    <div>
      <h1 className="section-title">Prompts</h1>
      <p className="mt-1 text-sm text-secondary">
        Fine-tune search metadata enrich and search-agent wording. Test with a
        photo or query before applying — workers pick up applied prompts on the
        next enrich job.
      </p>
      <div className="mt-8 space-y-8">
        <PromptsAdmin initial={bodies} />
        <SupportNoteSetting initial={showResults} />
      </div>
    </div>
  );
}
