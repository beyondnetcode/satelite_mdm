import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { expect } from 'vitest';

/**
 * Elige `name` en un campo con lista desplegable de `@suite/ui` (`MasterDataSelect`, p. ej. el país de `CountrySelect`): lo abre
 * con un clic y pulsa la opción. La lista existe solo abierta (`aria-controls`), así que se busca allí y, sin ella, en la página.
 */
export async function chooseOption(user: UserEvent, combobox: HTMLElement, name: string | RegExp): Promise<void> {
  await waitFor(() => expect(combobox).not.toHaveAttribute('aria-busy', 'true'));
  await user.click(combobox);
  const listId = combobox.getAttribute('aria-controls');
  const list = listId === null ? null : combobox.ownerDocument.getElementById(listId);
  await user.click(await (list === null ? screen.findByRole('option', { name }) : within(list).findByRole('option', { name })));
}

/** Los textos de las opciones que ofrece hoy el campo, con la lista abierta. */
export function optionTexts(combobox: HTMLElement): readonly string[] {
  const listId = combobox.getAttribute('aria-controls');
  const list = listId === null ? null : combobox.ownerDocument.getElementById(listId);
  return list === null ? [] : within(list).queryAllByRole('option').map((option) => option.textContent);
}
