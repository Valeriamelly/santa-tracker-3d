import { RealClock, SimulatedClock, type Clock } from './core/clock';
import {
  buildHubs,
  buildRoute,
  christmasYearFor,
  journeyStateAt,
  journeyWindow,
  type ZoneHub,
} from './domain/route';
import { openAdventDoors } from './domain/advent';
import { resolveChart, songMap } from './domain/charts';
import { latLngToVec3, surfaceDistanceKm } from './domain/geo';
import { giftsDelivered } from './domain/gifts';
import { countryFromUrl, shareText, urlForCountry } from './domain/share';
import { formatInZone, zonedTimeToUtc } from './domain/timezone';
import type { CountryShapeInput } from './domain/countryShapes';
import type { ChartDataset, ChristmasFood, Country, Stop } from './domain/types';
import { santaFlightAt } from './scene/santaPath';
import { WorldScene } from './scene/WorldScene';
import { Color } from 'three';
import { AdventCalendar } from './ui/AdventCalendar';
import { LiveStats } from './ui/LiveStats';
import { ShareMenu } from './ui/ShareMenu';
import { LEADER_COLORS, NONE_YET_COLOR, OTHERS_COLOR, SongMapPanel } from './ui/SongMapPanel';
import { CountdownPanel } from './ui/CountdownPanel';
import { CountryCard } from './ui/CountryCard';
import { setupCountrySearch } from './ui/CountrySearch';
import { JourneyPanel } from './ui/JourneyPanel';
import { TimeControls, type TimeMode } from './ui/TimeControls';
import { WaitingExtras } from './ui/WaitingExtras';
import { byId } from './ui/dom';

/** Si el salto de entregas entre dos fotogramas supera esto, no se animan los regalos. */
const MAX_ANIMATED_DELIVERIES_PER_FRAME = 6;

export interface AppDependencies {
  readonly countries: readonly Country[];
  readonly shapes: readonly CountryShapeInput[];
  readonly charts: ChartDataset;
  readonly food: Readonly<Record<string, ChristmasFood>>;
  readonly spotifyTrackIds: Readonly<Record<string, string>>;
  readonly sceneContainer: HTMLElement;
  readonly now?: () => number;
}

/**
 * Raíz de composición: crea el modelo (ruta), los relojes, la escena y la UI,
 * y los conecta en el bucle de animación. No contiene lógica de dominio propia.
 */
export class App {
  private readonly route: readonly Stop[];
  private readonly hubs: readonly ZoneHub[];
  private readonly countryIndexByRoute: number[];
  private awaitingHub = -2;
  private readonly stopByCountryIndex: Stop[];
  private readonly routeIndexByCountryIndex: number[];
  private readonly realClock: RealClock;
  private readonly simClock: SimulatedClock;
  private mode: TimeMode;
  private readonly scene: WorldScene;
  private readonly countdown: CountdownPanel;
  private readonly journey: JourneyPanel;
  private readonly card: CountryCard;
  private readonly extras: WaitingExtras;
  private readonly controls: TimeControls;
  private readonly visitorTimeZone: string;
  private readonly window: { start: number; end: number };
  private markersDeliveredUpTo = 0;
  private selectedIndex: number;
  private lastCardKey = '';
  private readonly liveStats: LiveStats;
  private readonly shareMenu = new ShareMenu();
  private readonly visitorMidnightUtc: number;
  /** Dónde está el visitante: su ubicación exacta si la dio, o el centro de su país. */
  private userPlace: { lat: number; lng: number; label: string } | null = null;

  constructor(private readonly deps: AppDependencies) {
    const realNow = deps.now ?? Date.now;
    const { countries } = deps;
    this.visitorTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    const year = christmasYearFor(realNow());
    this.route = buildRoute(countries, year);
    this.window = journeyWindow(this.route);
    this.hubs = buildHubs(this.route);
    this.countryIndexByRoute = this.route.map((s) => countries.indexOf(s.country));

    const routeIndexByCode = new Map(this.route.map((s, i) => [s.country.code, i]));
    this.routeIndexByCountryIndex = countries.map((c) => routeIndexByCode.get(c.code) ?? -1);
    this.stopByCountryIndex = this.routeIndexByCountryIndex.map((i) => this.route[i] as Stop);

    this.realClock = new RealClock(realNow);
    this.controls = new TimeControls({
      onModeChange: (mode) => this.setMode(mode),
      onPauseChange: (paused) => this.simClock.setPaused(paused),
      onDurationChange: (ms) => this.simClock.setDuration(ms),
      onSeek: (progress) => this.simClock.seek(progress),
      onFollowChange: (following) => this.scene.setFollowing(following),
    });
    this.simClock = new SimulatedClock(
      this.window.start,
      this.window.end,
      this.controls.durationMs(),
    );

    // Se abre siempre en vivo (la hora real): antes del 24, Santa espera en el
    // Polo Norte con la cuenta regresiva; la simulación queda a un toque.
    this.mode = 'live';

    this.scene = new WorldScene({
      container: deps.sceneContainer,
      countries,
      shapes: deps.shapes,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      onCountryClick: (index) => this.selectCountry(index, true),
    });
    this.scene.setFollowListener((following) => this.controls.setFollowing(following));
    this.scene.setFollowing(true);

    this.countdown = new CountdownPanel(
      byId('countdown'),
      byId('countdown-note'),
      zonedTimeToUtc(this.visitorTimeZone, year, 11, 25),
      this.visitorTimeZone,
    );
    this.journey = new JourneyPanel(
      byId('journey-status'),
      byId('journey-bar'),
      byId('journey-progress'),
      byId('journey-count'),
      byId('continents'),
      this.route,
      this.hubs,
    );
    this.card = new CountryCard(
      byId('country-card'),
      deps.charts,
      deps.food,
      deps.spotifyTrackIds,
      this.visitorTimeZone,
      (stop, anchor) => this.shareCountry(stop, anchor),
    );
    this.extras = new WaitingExtras({
      root: byId('waiting-extras'),
      charts: deps.charts,
      food: deps.food,
      trackIds: deps.spotifyTrackIds,
      countries,
      onShowCountry: (index) => this.selectCountry(index, true),
    });
    setupCountrySearch(countries, (index) => this.selectCountry(index, true));

    // Mapa de villancicos: un color por canción n.º 1.
    const map = songMap(
      deps.charts,
      countries.map((c) => c.code),
    );
    const leaderColor = new Map(
      map.leaders.map((e, i) => [e.key, LEADER_COLORS[i] ?? OTHERS_COLOR]),
    );
    const palette = countries.map((c) => {
      const n = map.byCountry[c.code];
      if (!n || n.kind === 'no-chart') return null;
      if (n.kind === 'none-yet') return new Color(NONE_YET_COLOR);
      return new Color(leaderColor.get(n.key) ?? OTHERS_COLOR);
    });
    new SongMapPanel(
      {
        toggle: byId<HTMLButtonElement>('song-map-toggle'),
        legend: byId('song-map-legend'),
        trackIds: deps.spotifyTrackIds,
        onChange: (active) => {
          this.scene.markers.setPalette(active ? palette : null, performance.now());
          if (active) {
            this.scene.setFollowing(false);
            this.revealGlobeOnSmallScreens();
          }
        },
      },
      map,
    );

    new AdventCalendar({
      dialog: byId<HTMLDialogElement>('advent'),
      openButton: byId<HTMLButtonElement>('advent-open'),
      countries,
      charts: deps.charts,
      food: deps.food,
      trackIds: deps.spotifyTrackIds,
      openDoors: () => openAdventDoors(this.realClock.now(), this.visitorTimeZone),
      onShowCountry: (index) => this.selectCountry(index, true),
    });

    this.visitorMidnightUtc = zonedTimeToUtc(this.visitorTimeZone, year, 11, 25);
    this.liveStats = new LiveStats(byId('live-stats'), () => this.locateVisitor());

    // Selección inicial: el país pedido en la URL (?pais=PE) o el del visitante,
    // deducido de su zona horaria.
    const visitorCountry = countries.findIndex((c) => c.timeZone === this.visitorTimeZone);
    const home = countries[visitorCountry];
    if (home) {
      this.setUserPlace(home.lat, home.lng, `de ${home.name}`);
    }
    const fromUrl = countryFromUrl(window.location.search, new Set(countries.map((c) => c.code)));
    const requested = fromUrl ? countries.findIndex((c) => c.code === fromUrl) : -1;
    this.selectedIndex =
      requested >= 0
        ? requested
        : visitorCountry >= 0
          ? visitorCountry
          : countries.indexOf(this.route[0]!.country);
    this.selectCountry(this.selectedIndex, requested >= 0, false);

    this.setMode(this.mode);
  }

  /** En el celular los paneles van bajo el globo: se sube hasta él para ver el cambio. */
  private revealGlobeOnSmallScreens(): void {
    if (!window.matchMedia('(max-width: 900px)').matches) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.deps.sceneContainer.scrollIntoView({
      behavior: smooth ? 'smooth' : 'auto',
      block: 'start',
    });
  }

  private setUserPlace(lat: number, lng: number, label: string): void {
    this.userPlace = { lat, lng, label };
    this.scene.setUserLocation(lat, lng);
  }

  /** Pide la ubicación exacta al navegador (solo cuando el visitante lo pulsa). */
  private locateVisitor(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        reject(new Error('sin geolocalización'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          this.setUserPlace(position.coords.latitude, position.coords.longitude, 'de ti');
          resolve();
        },
        reject,
        { maximumAge: 600_000, timeout: 15_000 },
      );
    });
  }

  /** Comparte la Navidad de un país: menú nativo del teléfono o WhatsApp / copiar enlace. */
  private shareCountry(stop: Stop, anchor: HTMLElement): void {
    const { country } = stop;
    const resolution = resolveChart(this.deps.charts, country.code);
    const topSong = resolution.kind === 'global' ? null : (resolution.local.songs[0] ?? null);
    const url = urlForCountry(window.location.href, country.code);
    const text = shareText({
      country,
      arrival: formatInZone(stop.midnightUtc, country.timeZone),
      topSong,
      food: this.deps.food[country.code] ?? null,
      url,
    });
    this.shareMenu.open(anchor, { title: `La Navidad de ${country.name}`, text, url });
  }

  start(): void {
    const frame = (): void => {
      this.tick();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private get activeClock(): Clock {
    return this.mode === 'live' ? this.realClock : this.simClock;
  }

  private setMode(mode: TimeMode): void {
    this.mode = mode;
    this.controls.setMode(mode, true);
    this.scene.clearGifts();
  }

  private selectCountry(index: number, moveCamera: boolean, updateUrl = true): void {
    this.selectedIndex = index;
    const country = this.deps.countries[index];
    if (updateUrl && country) {
      // La URL siempre apunta al país que se está viendo, lista para compartir.
      window.history.replaceState(null, '', urlForCountry(window.location.href, country.code));
    }
    this.scene.setSelectedCountry(index);
    if (moveCamera) {
      this.scene.flyTo(this.scene.markers.positionOf(index));
      if (updateUrl) this.revealGlobeOnSmallScreens();
    }
    this.lastCardKey = '';
  }

  private tick(): void {
    const realNow = this.realClock.now();
    const worldNow = this.activeClock.now();
    const state = journeyStateAt(this.route, worldNow);

    const flight = santaFlightAt(this.hubs, worldNow, performance.now() / 1000);

    this.syncDeliveries(state.deliveredCount);
    this.syncAwaiting(flight.hubIndex);
    this.scene.setWorldTime(worldNow);
    this.scene.setSantaPose(flight);
    this.scene.render();

    const christmasArrived = this.countdown.update(realNow);
    this.extras.setVisible(!christmasArrived);
    this.journey.update(state, flight);
    this.updateTimeline(worldNow);
    this.updateCard(worldNow);
    this.updateLiveStats(state, flight.position, worldNow);
  }

  private updateLiveStats(
    state: ReturnType<typeof journeyStateAt>,
    santa: { x: number; y: number; z: number },
    worldNow: number,
  ): void {
    const place = this.userPlace;
    this.liveStats.update({
      gifts: state.phase === 'waiting' ? null : giftsDelivered(state, this.route.length),
      distanceKm: place ? surfaceDistanceKm(santa, latLngToVec3(place.lat, place.lng)) : null,
      placeLabel: place?.label ?? '',
      untilArrivalMs: place ? this.visitorMidnightUtc - worldNow : null,
      simulated: this.mode === 'simulation',
    });
  }

  /**
   * Mantiene los marcadores al día. En avances pequeños se lanza un regalo por
   * país (el marcador cambia al aterrizar); en saltos (línea de tiempo, bucle)
   * se actualiza todo de golpe.
   */
  private syncDeliveries(deliveredCount: number): void {
    const now = performance.now();
    const diff = deliveredCount - this.markersDeliveredUpTo;
    if (diff === 0) return;

    if (diff > 0 && diff <= MAX_ANIMATED_DELIVERIES_PER_FRAME) {
      for (let i = this.markersDeliveredUpTo; i < deliveredCount; i++) {
        const countryIndex = this.countryIndexByRoute[i] ?? -1;
        this.scene.dropGift(countryIndex, () =>
          this.scene.markers.setDelivered(countryIndex, true, performance.now()),
        );
      }
    } else {
      this.scene.clearGifts();
      this.deps.countries.forEach((_, countryIndex) => {
        const routeIndex = this.routeIndexByCountryIndex[countryIndex] ?? -1;
        this.scene.markers.setDelivered(countryIndex, routeIndex < deliveredCount, now, false);
      });
    }
    this.markersDeliveredUpTo = deliveredCount;
  }

  /** Los países de la zona hacia la que va Santa (o que sobrevuela) laten mientras esperan. */
  private syncAwaiting(hubIndex: number): void {
    if (hubIndex === this.awaitingHub) return;
    this.awaitingHub = hubIndex;
    const hub = this.hubs[hubIndex];
    const indices = hub
      ? this.countryIndexByRoute.slice(hub.firstStop, hub.firstStop + hub.stopCount)
      : [];
    this.scene.markers.setAwaiting(indices, performance.now());
  }

  private updateTimeline(worldNow: number): void {
    const { start, end } = this.window;
    const progress = Math.min(1, Math.max(0, (worldNow - start) / (end - start)));
    const prefix = this.mode === 'live' ? '🔴 En vivo' : '🎬 Simulación';
    this.controls.update(
      progress,
      `${prefix} · ${formatInZone(worldNow, 'UTC')} UTC · ${formatInZone(worldNow, this.visitorTimeZone)} en tu hora`,
    );
  }

  private updateCard(worldNow: number): void {
    const stop = this.stopByCountryIndex[this.selectedIndex];
    if (!stop) return;
    const delivered =
      (this.routeIndexByCountryIndex[this.selectedIndex] ?? -1) < this.markersDeliveredUpTo;
    const minute = Math.floor(worldNow / 60_000);
    const key = `${this.selectedIndex}:${delivered}:${minute}`;
    if (key === this.lastCardKey) return;
    this.lastCardKey = key;
    this.card.show(stop, delivered, worldNow);
  }
}
