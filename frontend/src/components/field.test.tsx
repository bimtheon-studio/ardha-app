import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Field } from '@/components/Field';

describe('Field', () => {
  it('un mot de passe peut s’afficher puis se remasquer ; un autre champ n’a pas le bouton', async () => {
    render(
      <>
        <Field id="motDePasse" label="Mot de passe" type="password" />
        <Field id="email" label="Adresse e-mail" type="email" />
      </>,
    );
    const input = screen.getByLabelText('Mot de passe');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Afficher' }));
    expect(input).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Masquer' }));
    expect(input).toHaveAttribute('type', 'password');
  });
});
