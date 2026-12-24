// Page qui n'a rien à montrer : étude introuvable (404), ou panne passagère qu'on peut réessayer.
// Le message dit toujours quoi faire.
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';

import { CallError } from '@/api/client';
import { Button } from '@/components/ui/button';

/** Vrai s’il n’y a plus rien à montrer : une étude purgée (404) efface aussi ce qui était déjà lu. */
export function mustShowError(q: { isError: boolean; error: Error | null; data?: unknown }): boolean {
  return q.isError && (!q.data || (q.error instanceof CallError && q.error.status === 404));
}

export function PageError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const notFound = error instanceof CallError && error.status === 404;
  return (
    <div className="mx-auto max-w-3xl space-y-3 px-4 py-12">
      <h1 className="text-2xl">{notFound ? 'Étude introuvable' : 'La page n’a pas pu être chargée'}</h1>
      <p className="text-muted-foreground">{error.message}</p>
      <div className="flex flex-wrap gap-2">
        {!notFound && (
          <Button onClick={onRetry}>
            <RefreshCw /> Réessayer
          </Button>
        )}
        <Button variant="outline" asChild>
          <Link to="/">
            <ArrowLeft /> Retour à mes études
          </Link>
        </Button>
      </div>
    </div>
  );
}
