// Champ de formulaire : libellé, saisie, message d'erreur relié pour les lecteurs d'écran. Un mot de
// passe peut s'afficher : au clavier d'un téléphone, taper à l'aveugle fait échouer.
import { type ComponentProps, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface Props extends ComponentProps<typeof Input> {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
}

export function Field({ id, label, error, hint, ...inputProps }: Props) {
  const messageId = `${id}-message`;
  const secret = inputProps.type === 'password';
  const [shown, setShown] = useState(false);
  const input = (
    <Input
      id={id}
      name={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={error || hint ? messageId : undefined}
      {...inputProps}
      {...(secret && shown && { type: 'text', autoCapitalize: 'none', spellCheck: false })}
    />
  );
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {secret ? (
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">{input}</div>
          <Button type="button" variant="outline" aria-pressed={shown} onClick={() => setShown(!shown)}>
            {shown ? 'Masquer' : 'Afficher'}
          </Button>
        </div>
      ) : (
        input
      )}
      {error ? (
        <p id={messageId} className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        hint && (
          <p id={messageId} className="text-sm text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
