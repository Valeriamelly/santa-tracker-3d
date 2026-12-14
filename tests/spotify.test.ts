import { describe, expect, it } from 'vitest';
import { spotifyLinks } from '../src/domain/spotify';
import { spotifyTrackIds } from '../src/data';

describe('spotifyLinks', () => {
  it('usa el reproductor embebido cuando conoce la pista', () => {
    const links = spotifyLinks(spotifyTrackIds, 'Last Christmas', 'Wham!');
    expect(links.embedUrl).toContain('/embed/track/2FRnf9qhLbvw8fu4IBXx78');
    expect(links.openUrl).toBe('https://open.spotify.com/track/2FRnf9qhLbvw8fu4IBXx78');
  });

  it('reconoce el título aunque cambien mayúsculas o signos', () => {
    expect(
      spotifyLinks(spotifyTrackIds, "Rockin' Around the Christmas Tree", 'Brenda Lee').trackId,
    ).toBe('2EjXfH91m7f8HiJN1yQg97');
  });

  it('si no la conoce, abre la búsqueda sin el "(w/ …)" del título', () => {
    const links = spotifyLinks(
      spotifyTrackIds,
      'Joulun kanssas jaan (w/ Cantores Minores)',
      'Haloo Helsinki!',
    );
    expect(links.embedUrl).toBeNull();
    expect(links.openUrl).toBe(
      `https://open.spotify.com/search/${encodeURIComponent('Joulun kanssas jaan Haloo Helsinki!')}`,
    );
  });
});
