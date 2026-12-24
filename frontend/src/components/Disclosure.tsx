// Détail replié : la réponse se lit d'abord, le reste s'ouvre à la demande.
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

export function Disclosure({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <details className="group border bg-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{title}</span>
            {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
          </span>
          <ChevronDown className="size-5 shrink-0 text-primary transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-3 border-t p-3">{children}</div>
      </details>
    </section>
  );
}
