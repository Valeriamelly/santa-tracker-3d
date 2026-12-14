// Lectura de las páginas de charts diarios de Spotify en kworb.net y
// detección de canciones navideñas por su título. Sin dependencias, para
// poder ejecutarlo en GitHub Actions y probarlo con Vitest.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

const stripTags = (html) =>
  decodeEntities(html.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Lee una página de chart diario de kworb.
 * Devuelve { chartDate: 'YYYY/MM/DD' | null, rows: [{ pos, artist, title, trackId }] }.
 */
export function parseKworbChart(html) {
  const dateMatch = /Spotify Daily Chart[^<]*?(\d{4}\/\d{2}\/\d{2})/.exec(html);
  const rows = [];
  for (const rowHtml of html.split(/<tr\b[^>]*>/i).slice(1)) {
    const cells = rowHtml
      .split(/<td\b[^>]*>/i)
      .slice(1)
      .map((c) => c.split(/<\/td\s*>/i)[0] ?? '');
    const pos = Number.parseInt(stripTags(cells[0] ?? ''), 10);
    if (!Number.isFinite(pos)) continue;

    const cell = cells.find((c) => /\.\.\/track\//.test(c));
    if (!cell) continue;
    const trackLink =
      /<a[^>]*href="\.\.\/track\/([A-Za-z0-9]{22})\.html"[^>]*>([\s\S]*?)<\/a\s*>/i.exec(cell);
    if (!trackLink) continue;

    const before = cell.slice(0, trackLink.index);
    const after = cell.slice(trackLink.index + trackLink[0].length);
    const artists = [
      ...before.matchAll(/<a[^>]*href="\.\.\/artist\/[^"]+"[^>]*>([\s\S]*?)<\/a\s*>/gi),
    ].map((m) => stripTags(m[1]));
    const extra = stripTags(after); // por ejemplo "(w/ Kirsty MacColl)"
    const title = [stripTags(trackLink[2]), extra].filter(Boolean).join(' ');
    rows.push({ pos, artist: artists.join(', '), title, trackId: trackLink[1] });
  }
  return { chartDate: dateMatch?.[1] ?? null, rows };
}

/**
 * Palabras que delatan una canción navideña en muchos idiomas. Se evita
 * a propósito "santa" o "snow" sueltas: hay éxitos que no son navideños
 * con esos títulos.
 */
const CHRISTMAS_PATTERNS = [
  /christmas|xmas|x-mas/i,
  /navidad|navideñ|nochebuena|villancico|aguinaldo|burrito sabanero|peces en el r[ií]o|campana sobre campana/i,
  /\bnatal\b|papai noel|pap[áa] noel/i,
  /\bno[eë]l\b/i,
  /\bnatale\b/i,
  /weihnacht|tannenbaum|stille nacht|heilige nacht/i,
  /\bkerst/i,
  /\bjul(e|en|ens|et|i|aften)?\b|julsång|nissen|jule/i,
  /joulu/i,
  /\bjól|jóla|snjó/i,
  /wigilia|kolęd|święta/i,
  /v[áa]noc|vianoc/i,
  /karácsony/i,
  /crăciun|craciun/i,
  /χριστούγενν/i,
  /рождеств/i,
  /クリスマス|크리스마스|聖誕|圣诞/,
  /santa claus|santa tell me|santa baby|santa can|santa's|\bsanta,|sinterklaas/i,
  /jingle|sleigh|mistletoe|reindeer|rudolph|snowman|snowflake|let it snow|winter wonderland|holly jolly|deck the hall|silent night|holy night|carol of the bells|feliz navidad|underneath the tree|frosty the|little drummer|happy holidays|most wonderful time of the year|fairytale of new york/i,
];

/** ¿Es navideña por el título? `known` permite añadir títulos ya conocidos. */
export function isChristmasSong(title, known = new Set()) {
  if (known.has(normalizeTitle(title))) return true;
  return CHRISTMAS_PATTERNS.some((re) => re.test(title));
}

export const normalizeTitle = (title) => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
