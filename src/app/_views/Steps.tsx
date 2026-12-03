import { ClayIcon, type ClayKind } from "@/components/ui/ClayIcon";

const STEPS: readonly { kind: ClayKind; title: string; text: string }[] = [
  { kind: "slip", title: "Add", text: "Photos, PDFs and a voice note" },
  {
    kind: "question",
    title: "Cross-check",
    text: "Agreement and conflicts, with sources",
  },
  { kind: "heart", title: "Hand over", text: "One printed page and a FHIR file" },
];

export function Steps() {
  return (
    <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {STEPS.map((step) => (
        <li key={step.title} className="clay-card flex gap-3 p-3 sm:flex-col">
          <ClayIcon kind={step.kind} size={40} />
          <p>
            <span className="text-label block">{step.title}</span>
            <span className="text-meta text-ink-muted">{step.text}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}
