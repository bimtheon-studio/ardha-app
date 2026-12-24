import { Link } from 'react-router';

import { Button } from '@/components/ui/button';

export function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 text-center">
      <div className="space-y-4">
        <p className="eyebrow text-primary">Adresse inconnue</p>
        <h1 className="text-4xl">Page introuvable</h1>
        <p className="text-muted-foreground">Cette adresse ne mène à aucune page d’Ardha.</p>
        <Button asChild>
          <Link to="/">Retour à mes études</Link>
        </Button>
      </div>
    </main>
  );
}
