/**
 * Enlaces a Spotify para una canción. Si conocemos el ID de la pista se puede
 * reproducir dentro de la página (reproductor embebido) y abrir directamente;
 * si no, se abre la búsqueda de Spotify con el título y el artista.
 */
export interface SpotifyLinks {
  readonly trackId: string | null;
  /** Abre la pista (o la búsqueda) en la app o la web de Spotify. */
  readonly openUrl: string;
  /** Reproductor para un iframe; null si no hay ID. */
  readonly embedUrl: string | null;
}

export const songKey = (title: string): string =>
  title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function spotifyLinks(
  trackIds: Readonly<Record<string, string>>,
  title: string,
  artist: string,
  knownTrackId?: string | undefined,
): SpotifyLinks {
  const byKey = new Map(Object.entries(trackIds).map(([t, id]) => [songKey(t), id]));
  const trackId = knownTrackId ?? byKey.get(songKey(title)) ?? null;
  if (trackId) {
    return {
      trackId,
      openUrl: `https://open.spotify.com/track/${trackId}`,
      embedUrl: `https://open.spotify.com/embed/track/${trackId}?utm_source=generator`,
    };
  }
  const query = encodeURIComponent(`${title.replace(/\s*\(w\/[^)]*\)/i, '')} ${artist}`);
  return { trackId: null, openUrl: `https://open.spotify.com/search/${query}`, embedUrl: null };
}
