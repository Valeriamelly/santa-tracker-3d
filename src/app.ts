import { RealClock, SimulatedClock, type Clock } from './core/clock';
import {
  buildHubs,
  buildRoute,
  christmasYearFor,
  journeyStateAt,
  journeyWindow,
  type ZoneHub,
} from './domain/route';
import { formatInZone, zonedTimeToUtc } from './domain/timezone';
import type { ChartDataset, ChristmasFood, Country, Stop } from './domain/types';
import { santaFlightAt } from './scene/santaPath';
import { WorldScene } from './scene/WorldScene';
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

    const now = realNow();
    this.mode = now >= this.window.start && now <= this.window.end ? 'live' : 'simulation';

    this.scene = new WorldScene({
      container: deps.sceneContainer,
      countries,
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

    // Selección inicial: el país del visitante si se deduce de su zona horaria.
    const visitorCountry = countries.findIndex((c) => c.timeZone === this.visitorTimeZone);
    this.selectedIndex =
      visitorCountry >= 0 ? visitorCountry : countries.indexOf(this.route[0]!.country);
    this.selectCountry(this.selectedIndex, false);

    this.setMode(this.mode);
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

  private selectCountry(index: number, moveCamera: boolean): void {
    this.selectedIndex = index;
    this.scene.markers.setSelected(index);
    if (moveCamera) this.scene.flyTo(this.scene.markers.positionOf(index));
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
