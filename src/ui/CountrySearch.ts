import type { Country } from '../domain/types';
import { byId, el } from './dom';

/** Buscador con autocompletado nativo (datalist) para saltar a un país. */
export function setupCountrySearch(
  countries: readonly Country[],
  onSelect: (index: number) => void,
): void {
  const input = byId<HTMLInputElement>('country-search');
  const list = byId('country-list');
  const label = (c: Country): string => `${c.flag} ${c.name}`;
  const sorted = [...countries].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  list.replaceChildren(...sorted.map((c) => el('option', { attrs: { value: label(c) } })));

  const normalize = (s: string): string =>
    s
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();

  input.addEventListener('change', () => {
    const query = normalize(input.value);
    if (!query) return;
    const index = countries.findIndex(
      (c) => normalize(label(c)) === query || normalize(c.name) === query,
    );
    if (index >= 0) {
      onSelect(index);
      input.value = '';
      input.blur();
    }
  });
}
