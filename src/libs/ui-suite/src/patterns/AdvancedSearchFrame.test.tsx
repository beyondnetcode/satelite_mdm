import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useId, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TextField } from '../Fields.tsx';
import { SearchBar } from '../SearchBar.tsx';
import { AdvancedSearchFrame } from './AdvancedSearchFrame.tsx';

/**
 * Una lista con su barra de búsqueda y el botón `tune`, que abre la búsqueda avanzada sobre un borrador (como las de MDM y
 * SIL). `onApply` es la consulta: solo «Buscar» la lanza.
 */
function ListWithAdvancedSearch({ onApply, variant = 'basic' }: { readonly onApply: (text: string) => void; readonly variant?: 'basic' | 'bottom-sheet' | 'full-screen' }) {
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [applied, setApplied] = useState('');
  const [draft, setDraft] = useState('');
  return (
    <>
      <SearchBar
        label="Buscar organizaciones"
        value=""
        onSearch={() => undefined}
        options={{
          label: 'Opciones de búsqueda',
          applied: applied === '' ? 0 : 1,
          expanded: open,
          onOpen: () => {
            setDraft(applied);
            setOpen(true);
          },
        }}
      />
      <AdvancedSearchFrame
        open={open}
        onClose={() => setOpen(false)}
        variant={variant}
        title="Opciones de búsqueda"
        formId={formId}
        submitLabel="Buscar"
        resetLabel="Restablecer"
        onReset={() => setDraft('')}
      >
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            setApplied(draft);
            onApply(draft);
            setOpen(false);
          }}
        >
          <TextField label="Contiene" value={draft} onChange={(event) => setDraft(event.target.value)} data-autofocus="" />
        </form>
      </AdvancedSearchFrame>
    </>
  );
}

async function openAndType(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  const tune = screen.getByRole('button', { name: 'Opciones de búsqueda' });
  await user.click(tune);
  await user.type(screen.getByRole('textbox', { name: 'Contiene' }), 'naviera');
  return tune;
}

async function expectClosedWithoutApplying(user: ReturnType<typeof userEvent.setup>, tune: HTMLElement, onApply: ReturnType<typeof vi.fn>): Promise<void> {
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(onApply).not.toHaveBeenCalled();
  expect(tune).toHaveFocus();
  // Lo escrito se descarta: al volver a abrir, el borrador parte de lo aplicado (nada).
  await user.click(tune);
  expect(screen.getByRole('textbox', { name: 'Contiene' })).toHaveValue('');
}

describe('AdvancedSearchFrame: la búsqueda avanzada del botón `tune` se puede cerrar sin filtrar', () => {
  it('la X «Cerrar» cierra sin aplicar y devuelve el foco al botón `tune`', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<ListWithAdvancedSearch onApply={onApply} />);
    const tune = await openAndType(user);
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await expectClosedWithoutApplying(user, tune, onApply);
  });

  it('«Cancelar» cierra sin aplicar, descarta lo escrito y devuelve el foco', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<ListWithAdvancedSearch onApply={onApply} />);
    const tune = await openAndType(user);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await expectClosedWithoutApplying(user, tune, onApply);
  });

  it('Escape cierra sin aplicar y devuelve el foco', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<ListWithAdvancedSearch onApply={onApply} />);
    const tune = await openAndType(user);
    await user.keyboard('{Escape}');
    await expectClosedWithoutApplying(user, tune, onApply);
  });

  it('en la hoja inferior de `compact` también hay título visible, X y «Cancelar»', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<ListWithAdvancedSearch onApply={onApply} variant="bottom-sheet" />);
    const tune = await openAndType(user);
    expect(screen.getByRole('dialog', { name: 'Opciones de búsqueda' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Opciones de búsqueda' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await expectClosedWithoutApplying(user, tune, onApply);
  });

  it('«Buscar» sigue aplicando lo escrito y cierra', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<ListWithAdvancedSearch onApply={onApply} />);
    const tune = await openAndType(user);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(onApply).toHaveBeenCalledExactlyOnceWith('naviera');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tune).toHaveFocus();
  });
});
