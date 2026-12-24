// Écran ou liste vide : dire ce qui manque et proposer le geste suivant (même socle que Rhyzom).
import type { ReactNode } from 'react';

export function EmptyState({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 border border-dashed px-4 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {description && <p className="max-w-md text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
