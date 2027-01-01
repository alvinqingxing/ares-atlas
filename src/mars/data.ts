/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Canonical cartographic, historical, and atmospheric dataset for
 * Kim Stanley Robinson's Mars trilogy (Red Mars, Green Mars, Blue Mars).
 * Coordinates use planetographic latitude (-90..90) and East longitude (0..360).
 */

export type MarsEra = 'red' | 'green' | 'blue';
export type MapViewMode = 'natural' | 'elevation' | 'temperature' | 'water';
export type LightingMode = 'terminator' | 'daylight' | 'night';
export type HydroStatus = 'dry' | 'coastal' | 'submerged';

export function getSeaLevelThreshold(seaLevelNorm: number): number {
  return 0.04 + seaLevelNorm * (0.445 - 0.04);
}

export function getHydroStatus(elevation: number, seaLevelNorm: number): HydroStatus {
  if (seaLevelNorm <= 0.02) return 'dry';
  const seaThresh = getSeaLevelThreshold(seaLevelNorm);
  if (elevation < seaThresh) return 'submerged';
  if (elevation - seaThresh < 0.038) return 'coastal';
  return 'dry';
}

export interface EraMeta {
  id: MarsEra;
  title: string;
  range: string;
  accent: string;
  accentSoft: string;
  summary: string;
}

export const ERAS: Record<MarsEra, EraMeta> = {
  red: {
    id: 'red',
    title: 'Red Mars',
    range: '2027–2061',
    accent: '#C85A32',
    accentSoft: 'rgba(200, 90, 50, 0.22)',
    summary:
      'From the landing of the First Hundred and the founding of Underhill through moholes, ice asteroids, the first space elevator, and the catastrophic First Martian Revolution.',
  },
  green: {
    id: 'green',
    title: 'Green Mars',
    range: '2062–2127',
    accent: '#4F8A5B',
    accentSoft: 'rgba(79, 138, 91, 0.22)',
    summary:
      'Hidden sanctuaries at Zygote and Sabishii, the rebuilt New Clarke elevator, ignition of the soletta in 2101, the Dorsa Brevia Congress, spreading tundra, and the Second Revolution.',
  },
  blue: {
    id: 'blue',
    title: 'Blue Mars',
    range: '2128–2212',
    accent: '#3D7EA6',
    accentSoft: 'rgba(61, 126, 166, 0.22)',
    summary:
      'From the Pavonis Constitutional Congress and Red elevation preserves to the Hellas Sea, Marineris fjord, Borealis Ocean, outer-system expansion, and the peaceful equilibrium of 2212.',
  },
};

export const YEAR_MIN = 2027;
export const YEAR_MAX = 2212;

export interface MarsEnvironmentState {
  year: number;
  mYear: number;
  era: MarsEra;
  seaLevelNorm: number; // 0 (bone dry) -> 1 (full Blue Mars oceans)
  seaLevelMeters: number; // relative to MOLA datum
  bioLevel: number; // 0 (barren regolith) -> 1 (forests & tundra)
  iceMelt: number; // 0 (thick caps) -> 1 (reduced warm-era caps)
  cloudLevel: number; // 0 (dust haze) -> 1 (swirling water clouds)
  atmoLevel: number; // 0 (thin amber sky) -> 1 (blue breathable sky)
  pressureMbar: number;
  pressureBar: number;
  meanTempC: number;
  waterCoveragePct: number;
  biospherePct: number;
  co2Pct: number;
  n2Pct: number;
  o2Pct: number;
  cityGlow: number; // 0 -> 1 night-side settlement illumination
  dustOpacity: number; // Red-era suspended dust
  population: string;
  phobosIntact: boolean;
  phobosFalling: boolean; // 2060.5 - 2062 dramatic event
  firstElevatorActive: boolean;
  secondElevatorActive: boolean;
  cableScarVisible: boolean; // 2061 - 2088 equatorial scar
  solettaActive: boolean;
  solettaIntensity: number; // 0 -> 1
  moholesIntensity: number; // 0 -> 1
  floodSurge: number; // 0 -> 1 peak around 2101
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function getEraForYear(year: number): MarsEra {
  if (year < 2062) return 'red';
  if (year < 2128) return 'green';
  return 'blue';
}

export function formatPopulation(year: number): string {
  if (year < 2028) return '100';
  if (year < 2035) {
    const n = Math.round(100 + ((year - 2027) / 8) * 1400);
    return n.toLocaleString('en-US');
  }
  if (year < 2061) {
    const n = Math.round(1500 + smoothstep(2035, 2061, year) * 48500);
    return `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k`;
  }
  if (year < 2127) {
    const n = Math.round(50000 + smoothstep(2061, 2127, year) * 4950000);
    return n >= 1000000 ? `${(n / 1000000).toFixed(1)}M` : `${Math.round(n / 1000)}k`;
  }
  const n = 5 + smoothstep(2127, 2212, year) * 14;
  return `${n.toFixed(1)}M`;
}

export function getMarsStateForYear(year: number): MarsEnvironmentState {
  const y = Math.max(YEAR_MIN, Math.min(YEAR_MAX, year));
  const era = getEraForYear(y);

  // Martian Year (M-Year) anchored to 2027 = M-01
  const mYear = Math.max(1, Math.floor((y - 2027) / 1.8808) + 1);

  // Sea level surges in canonical stages: 2061 aquifer ruptures -> post-2101 Soletta melt -> Blue Mars ocean
  const revWater = smoothstep(2056, 2068, y) * 0.14;
  const solettaMelt = smoothstep(2101, 2132, y) * 0.44;
  const blueOcean = smoothstep(2132, 2212, y) * 0.42;
  const seaLevelNorm = clamp01(revWater + solettaMelt + blueOcean);
  const seaLevelMeters = Math.round(-6800 + seaLevelNorm * 5800);

  // Biosphere expands from pioneer lichens (2052) -> tundra (2110) -> alpine forests (2168+)
  const bioEarly = smoothstep(2050, 2101, y) * 0.24;
  const bioMid = smoothstep(2101, 2152, y) * 0.41;
  const bioLate = smoothstep(2148, 2212, y) * 0.35;
  const bioLevel = clamp01(bioEarly + bioMid + bioLate);

  // Polar ice retreats noticeably once the Soletta lights in 2101
  const iceMelt = smoothstep(2095, 2208, y) * 0.72;

  // Clouds grow from wispy dust/ice trails to dense oceanic systems
  const cloudLevel = clamp01(smoothstep(2052, 2212, y));

  // Atmosphere transitions from amber thin CO2 to rich blue N2/O2 sky
  const atmoLevel = clamp01(smoothstep(2042, 2195, y));

  // Surface pressure (mbar & bar): 0.006 bar -> 0.781 bar
  const pressureMbar = Math.round(
    6 +
      smoothstep(2040, 2101, y) * 105 +
      smoothstep(2101, 2150, y) * 320 +
      smoothstep(2150, 2212, y) * 350
  );
  const pressureBar = pressureMbar / 1000;

  // Mean global temperature (°C): -63°C -> +4°C
  const meanTempC = Math.round(
    -63 + smoothstep(2040, 2101, y) * 26 + smoothstep(2101, 2212, y) * 41
  );

  // Surface water percentage (0% bone dry -> ~41.5% Northern Ocean + Hellas/Argyre/Marineris seas)
  const waterCoveragePct = Math.round(Math.pow(seaLevelNorm, 1.35) * 415) / 10;

  // Biosphere vegetated land percentage (0% -> ~34%)
  const biospherePct = Math.round(bioLevel * 340) / 10;

  // Atmospheric composition progression (CO2 dominated -> breathable N2/O2 mix)
  const atmShift = smoothstep(2050, 2212, y);
  const o2Pct = Math.round((0.1 + Math.pow(atmShift, 1.55) * 20.4) * 10) / 10;
  const n2Pct = Math.round((2.7 + atmShift * 74.8) * 10) / 10;
  const co2Pct = Math.max(0.1, Math.round((100 - o2Pct - n2Pct) * 10) / 10);

  // Night-side city illumination
  const cityGlow = clamp01(smoothstep(2028, 2205, y));

  // Dust haze fades as water locks down regolith
  const dustOpacity = clamp01(1.0 - smoothstep(2095, 2170, y));

  // Key canonical orbital & infrastructure states
  const phobosIntact = y < 2061;
  const phobosFalling = y >= 2060.5 && y <= 2062.5;
  const firstElevatorActive = y >= 2057 && y < 2061;
  const secondElevatorActive = y >= 2084;
  const cableScarVisible = y >= 2061 && y <= 2094;
  const solettaActive = y >= 2101;
  const solettaIntensity = clamp01(smoothstep(2101, 2120, y));
  const moholesIntensity =
    clamp01(smoothstep(2041, 2065, y)) * (1 - 0.55 * smoothstep(2130, 2212, y));

  // Catastrophic 2061 aquifer flood during First Revolution + secondary Soletta meltwater surge (~2116)
  const revFlood = Math.max(0, 1 - Math.abs(y - 2061.5) / 5.5);
  const meltFlood = Math.max(0, 1 - Math.abs(y - 2116) / 12) * 0.72;
  const floodSurge = clamp01(Math.max(revFlood, meltFlood));

  return {
    year: y,
    mYear,
    era,
    seaLevelNorm,
    seaLevelMeters,
    bioLevel,
    iceMelt,
    cloudLevel,
    atmoLevel,
    pressureMbar,
    pressureBar,
    meanTempC,
    waterCoveragePct,
    biospherePct,
    co2Pct,
    n2Pct,
    o2Pct,
    cityGlow,
    dustOpacity,
    population: formatPopulation(y),
    phobosIntact,
    phobosFalling,
    firstElevatorActive,
    secondElevatorActive,
    cableScarVisible,
    solettaActive,
    solettaIntensity,
    moholesIntensity,
    floodSurge,
  };
}

const seriesCache = new Map<number, MarsEnvironmentState[]>();

/** Precomputed historical timeline samples (2026..2212) for trajectory charts */
export function getTerraformingSeries(steps = 48): MarsEnvironmentState[] {
  const cached = seriesCache.get(steps);
  if (cached) return cached;
  const out: MarsEnvironmentState[] = [];
  for (let i = 0; i <= steps; i++) {
    const yr = YEAR_MIN + (i / steps) * (YEAR_MAX - YEAR_MIN);
    out.push(getMarsStateForYear(yr));
  }
  seriesCache.set(steps, out);
  return out;
}

export type OrbitalStatusTone = 'active' | 'warning' | 'destroyed' | 'pending' | 'natural';

export interface OrbitalMechanicalStatus {
  label: string;
  tone: OrbitalStatusTone;
  orbitSummary: string;
  systems: { label: string; value: string }[];
  note: string;
}

export function getOrbitalMechanicalStatus(
  id: string,
  year: number
): OrbitalMechanicalStatus | null {
  const y = Math.max(YEAR_MIN, Math.min(YEAR_MAX, year));

  if (id === 'phobos') {
    if (y < 2042) {
      return {
        label: 'Natural Orbit',
        tone: 'natural',
        orbitSummary: '9,376 km altitude · 7h 39m period',
        systems: [
          { label: 'Structural integrity', value: 'Intact (Stickney crater)' },
          { label: 'Surface installations', value: 'Early relay beacons' },
        ],
        note: 'Mars’s larger inner moon drifts stably above the equator, serving as a survey landmark and low-gravity fuel cache.',
      };
    }
    if (y < 2060.5) {
      return {
        label: 'Militarized Garrison',
        tone: 'active',
        orbitSummary: '9,376 km altitude · UNTA command post',
        systems: [
          { label: 'Structural integrity', value: 'Intact' },
          { label: 'Surface installations', value: 'UNTA orbital base & dock' },
        ],
        note: 'Fortified by Earth’s United Nations Transitional Authority with mass drivers and barracks overlooking the equatorial elevator.',
      };
    }
    if (y <= 2062.5) {
      return {
        label: 'De-orbiting — Critical Failure',
        tone: 'warning',
        orbitSummary: 'Decaying below Roche limit',
        systems: [
          { label: 'Structural integrity', value: 'Fragmenting under tidal stress' },
          { label: 'Orbital velocity', value: 'Breaking up in upper atmosphere' },
        ],
        note: 'During the climax of the First Martian Revolution, sabotaged engines drop Phobos from orbit, igniting a massive meteor storm across the Martian sky.',
      };
    }
    return {
      label: 'Destroyed (2061)',
      tone: 'destroyed',
      orbitSummary: 'Former inner orbit · cleared debris ring',
      systems: [
        { label: 'Structural integrity', value: '0% — lost in 2061 fall' },
        { label: 'Remnants', value: 'Scattered high-altitude ejecta' },
      ],
      note: 'No longer intact. Mars now orbits with only a single natural moon, Deimos, after Phobos burned up during the First Revolution.',
    };
  }

  if (id === 'deimos') {
    if (y < 2062) {
      return {
        label: 'Natural Orbit',
        tone: 'natural',
        orbitSummary: '23,463 km altitude · 30h 18m period',
        systems: [
          { label: 'Structural integrity', value: 'Intact' },
          { label: 'Surface installations', value: 'Automated relay dish' },
        ],
        note: 'Quiet outer moon undisturbed by the early colonization disputes near the inner equatorial corridor.',
      };
    }
    return {
      label: 'Operational Observatory',
      tone: 'active',
      orbitSummary: '23,463 km altitude · Sole surviving moon',
      systems: [
        { label: 'Structural integrity', value: 'Intact' },
        { label: 'Surface installations', value: 'Deep-space observatory & transit dock' },
      ],
      note: 'After the fall of Phobos, Deimos becomes a peaceful scientific outpost, solar-system relay hub, and heritage sky marker.',
    };
  }

  if (id === 'elevator-1') {
    if (y < 2057) {
      const pct = Math.max(0, Math.round(smoothstep(2047, 2057, y) * 100));
      return {
        label: pct > 0 ? `Under Construction (${pct}%)` : 'Planned Infrastructure',
        tone: 'pending',
        orbitSummary: 'Pavonis Mons → Areostationary orbit',
        systems: [
          { label: 'Tether cable', value: pct > 0 ? 'Lowering from Clarke asteroid' : 'Not yet spun' },
          { label: 'Anchor city', value: 'Sheffield Socket prep' },
        ],
        note: 'Captured asteroid Clarke is stationed above Pavonis Mons while carbon-nanotube strands are extruded down toward the summit caldera.',
      };
    }
    if (y < 2061) {
      return {
        label: 'Operational',
        tone: 'active',
        orbitSummary: '17,032 km sync node · 37,000 km tether',
        systems: [
          { label: 'Tether tension', value: 'Nominal · 2 climber cars active' },
          { label: 'Counterweight', value: 'Clarke asteroid station online' },
        ],
        note: 'Primary artery between Earth-bound cyclers and Sheffield. Continually lifts mineral exports and lowers new immigrants down Pavonis Mons.',
      };
    }
    return {
      label: 'Severed & Lost (2061)',
      tone: 'destroyed',
      orbitSummary: 'Cable snapped at Clarke counterweight',
      systems: [
        { label: 'Tether tension', value: '0% — wrapped twice around equator' },
        { label: 'Counterweight', value: 'Clarke ejected outward toward Jupiter' },
      ],
      note: 'Cut by Bogdanovist saboteurs during the First Martian Revolution. The falling cable carved an incandescent scar around the equator before being replaced by New Clarke.',
    };
  }

  if (id === 'elevator-2') {
    if (y < 2084) {
      const pct = Math.max(0, Math.round(smoothstep(2074, 2084, y) * 100));
      return {
        label: pct > 0 ? `Under Construction (${pct}%)` : 'Unbuilt',
        tone: 'pending',
        orbitSummary: 'New Sheffield → New Clarke anchor',
        systems: [
          { label: 'Tether cable', value: pct > 0 ? 'Dual-strand fabrication' : 'Not yet started' },
          { label: 'Counterweight', value: pct > 0 ? 'New Clarke asteroid positioning' : 'Pending' },
        ],
        note: 'Engineered with thicker armored cables and redundant tension anchors on Pavonis Mons following the collapse of the first elevator.',
      };
    }
    const popPhase = y >= 2127 ? 'Free Martian Port Authority' : 'Transnat–UNTA Operations';
    return {
      label: y >= 2127 ? 'Operational · Sovereign Port' : 'Operational',
      tone: 'active',
      orbitSummary: '17,032 km sync node · Dual-cable tether',
      systems: [
        { label: 'Tether system', value: 'Nominal · 3 express climbers active' },
        { label: 'Control authority', value: popPhase },
      ],
      note: 'Anchoring New Sheffield to the bustling counterweight city of New Clarke, complete with a spinning habitat torus and four solar power wings.',
    };
  }

  if (id === 'soletta') {
    if (y < 2101) {
      const pct = Math.max(0, Math.round(smoothstep(2090, 2101, y) * 100));
      return {
        label: pct > 0 ? `Orbital Assembly (${pct}%)` : 'Unbuilt',
        tone: 'pending',
        orbitSummary: 'Sunward Lagrange-linked mirror ring',
        systems: [
          { label: 'Mirror array', value: pct > 0 ? 'Deploying gold-Mylar petals' : 'Design phase' },
          { label: 'Solar output', value: '0% (unlit)' },
        ],
        note: 'A monumental thin-film reflector planned by Subarashii and transnat consortia to focus additional solar radiation onto Mars and deepen the greenhouse effect.',
      };
    }
    const outputPct = Math.round(45 + smoothstep(2101, 2126, y) * 55);
    return {
      label: `Operational · ${outputPct}% Output`,
      tone: 'active',
      orbitSummary: 'Sunward Lagrange-linked orbital ring',
      systems: [
        { label: 'Mirror array', value: '12 parabolic reflector petals aligned' },
        { label: 'Thermal flux', value: outputPct > 90 ? 'Sustained planetary warming' : 'Ramping polar sublimation' },
      ],
      note: 'Redirects concentrated golden sunlight onto the Martian atmosphere and polar caps, sustaining warmth and driving the hydrological cycle of Green and Blue Mars.',
    };
  }

  return null;
}

export interface TimelineMilestone {
  id: string;
  year: number;
  title: string;
  shortLabel: string;
  era: MarsEra;
  book: string;
  summary: string;
  detail: string;
  focusTargetId: string;
  cameraLat: number;
  cameraLon: number;
  cameraDist: number;
}

export const POLITICAL_MILESTONE_IDS = new Set([
  'first-revolution',
  'dorsa-brevia',
  'second-revolution',
  'pavonis-congress',
  'blue-mars-reunion',
]);

export const MILESTONES: TimelineMilestone[] = [
  // ---- RED MARS (6) ----
  {
    id: 'underhill-founded',
    year: 2027,
    title: 'Landing of the First Hundred & Underhill',
    shortLabel: 'Underhill',
    era: 'red',
    book: 'Red Mars',
    summary: 'The Ares touches down in Chryse Planitia and the First Hundred build Underhill.',
    detail:
      'Departing Earth orbit in December 2026 aboard the cycler Ares, one hundred scientists and engineers land on Mars in 2027. Automated brick-making rovers raise sintered regolith domes at Underhill—the birthplace of both the Red conservationist and Green terraforming movements.',
    focusTargetId: 'underhill',
    cameraLat: 15,
    cameraLon: 317,
    cameraDist: 2.85,
  },
  {
    id: 'red-green-split',
    year: 2033,
    title: 'Aquifers, Windmills & the Red–Green Split',
    shortLabel: 'Red vs Green',
    era: 'red',
    book: 'Red Mars',
    summary: 'Subsurface aquifers are tapped and heating windmills ignite the battle over Mars’s fate.',
    detail:
      'Ann Clayborne’s surveys confirm deep frozen aquifers, while Sax Russell disperses thousands of black-body heater windmills across the plains. The clash over whether Mars should stay pristine or be transformed splits the First Hundred as equatorial hubs like Cairo expand.',
    focusTargetId: 'cairo',
    cameraLat: -4,
    cameraLon: 298,
    cameraDist: 3.15,
  },
  {
    id: 'moholes-acheron',
    year: 2042,
    title: 'The Great Moholes & Acheron',
    shortLabel: 'Moholes',
    era: 'red',
    book: 'Red Mars',
    summary: 'Deep planetary boreholes vent mantle heat while Acheron pioneers human longevity.',
    detail:
      'Excavated up to eighteen kilometers deep in Hellas and near Tharsis, the moholes act as glowing geothermal chimneys warming the thin air. Meanwhile, Vlad Taneev and Ursula Kohl’s clinic at Acheron unveils the longevity treatment that lets the First Hundred witness centuries of change.',
    focusTargetId: 'mohole-hellas',
    cameraLat: -39,
    cameraLon: 68,
    cameraDist: 2.9,
  },
  {
    id: 'ice-asteroids-lichens',
    year: 2052,
    title: 'Ice Asteroids & Pioneer Lichens',
    shortLabel: 'Lichens',
    era: 'red',
    book: 'Red Mars',
    summary: 'Aerobraked ice asteroids streak the sky as engineered lichens darken deep canyons.',
    detail:
      'Captured ice asteroids burn through the upper atmosphere, injecting water vapor and nitrogen while frost-hardy lichens engineered by Sax Russell and Hiroko Ai’s hidden biological teams cling to Valles Marineris walls, darkening regolith to absorb sunlight.',
    focusTargetId: 'valles-marineris',
    cameraLat: -12,
    cameraLon: 300,
    cameraDist: 2.85,
  },
  {
    id: 'first-elevator',
    year: 2057,
    title: 'First Space Elevator (Clarke)',
    shortLabel: '1st Elevator',
    era: 'red',
    book: 'Red Mars',
    summary: 'A 37,000 km carbon cable links Sheffield on Pavonis Mons to asteroid Clarke.',
    detail:
      'Built over a decade by Phyllis Boyle and Earth’s transnat consortia, the space elevator slashes orbital transit costs, unleashing a surge of corporate mining and immigration that turns Sheffield into a boomtown and pushes Martian resentment to the brink.',
    focusTargetId: 'elevator-1',
    cameraLat: 6,
    cameraLon: 247,
    cameraDist: 4.35,
  },
  {
    id: 'first-revolution',
    year: 2061,
    title: 'First Revolution: Cable, Phobos & Flood',
    shortLabel: '1st Revolution',
    era: 'red',
    book: 'Red Mars',
    summary: 'Clarke’s cable whips around Mars, Phobos burns from orbit, and aquifer floods drown Chryse.',
    detail:
      'Open rebellion against UNTA erupts into planetary catastrophe. Bogdanovists sever the tether above Clarke, wrapping it twice around the equator; Nadia triggers Arkady’s hidden mass drivers to drop Phobos into the sky; and ruptured aquifer domes send colossal floods down Kasei and Ares Valles, destroying Underhill.',
    focusTargetId: 'phobos',
    cameraLat: 12,
    cameraLon: 285,
    cameraDist: 3.85,
  },

  // ---- GREEN MARS (5) ----
  {
    id: 'underground-sanctuaries',
    year: 2074,
    title: 'The Underground: Zygote & Sabishii',
    shortLabel: 'Sanctuaries',
    era: 'green',
    book: 'Green Mars',
    summary: 'Survivors of 2061 vanish into polar ice vaults and hidden canyon towns.',
    detail:
      'Under UNTA crackdown, surviving members of the First Hundred and Mars-born natives shelter inside Hiroko Ai’s sub-glacial south polar refuge Zygote and hidden cliff cities like Sabishii, nurturing both secret ecosystems and a new Martian culture.',
    focusTargetId: 'zygote',
    cameraLat: -72,
    cameraLon: 155,
    cameraDist: 3.1,
  },
  {
    id: 'second-elevator',
    year: 2084,
    title: 'New Clarke (Second Space Elevator)',
    shortLabel: '2nd Elevator',
    era: 'green',
    book: 'Green Mars',
    summary: 'A thicker dual-cable tether rises from New Sheffield to counterweight New Clarke.',
    detail:
      'Engineered with armored dual strands and redundant summit anchors after the 2061 collapse, the second space elevator re-establishes transnat control over orbital traffic while New Clarke grows into a bustling zero-gravity port city.',
    focusTargetId: 'elevator-2',
    cameraLat: 5,
    cameraLon: 247,
    cameraDist: 4.5,
  },
  {
    id: 'soletta-lit',
    year: 2101,
    title: 'Ignition of the Soletta',
    shortLabel: 'Soletta',
    era: 'green',
    book: 'Green Mars',
    summary: 'A colossal orbiting solar mirror pours amplified sunlight across Mars.',
    detail:
      'Stationed sunward of Mars by Subarashii and transnat engineers, the gleaming soletta array intensifies solar flux across the poles and lowlands, rapidly sublimating ice caps, thickening cloud decks, and filling young seas in Hellas and the northern plains.',
    focusTargetId: 'soletta',
    cameraLat: 22,
    cameraLon: 195,
    cameraDist: 4.8,
  },
  {
    id: 'dorsa-brevia',
    year: 2107,
    title: 'The Dorsa Brevia Congress',
    shortLabel: 'Dorsa Brevia',
    era: 'green',
    book: 'Green Mars',
    summary: 'Hidden underground towns convene to forge the Martian resistance charter.',
    detail:
      'Delegates from Zygote, Sabishii, Red preservationists, and Green terraforming networks gather inside the subterranean lava tubes of Dorsa Brevia, drafting a unified political and ecological platform for an independent Mars.',
    focusTargetId: 'dorsa-brevia',
    cameraLat: -48,
    cameraLon: 120,
    cameraDist: 3.15,
  },
  {
    id: 'second-revolution',
    year: 2127,
    title: 'Second Martian Revolution',
    shortLabel: '2nd Revolution',
    era: 'green',
    book: 'Green Mars',
    summary: 'As Earth’s West Antarctic ice collapses, a coordinated uprising wins Martian independence.',
    detail:
      'Timed with a sudden sea-level catastrophe on Earth, underground networks across Burroughs, Sabishii, and New Clarke seize key infrastructure in a largely bloodless uprising, ending transnat rule and opening the path to Martian sovereignty.',
    focusTargetId: 'burroughs',
    cameraLat: -16,
    cameraLon: 324,
    cameraDist: 2.9,
  },

  // ---- BLUE MARS (5) ----
  {
    id: 'pavonis-congress',
    year: 2129,
    title: 'Pavonis Constitutional Congress',
    shortLabel: 'Constitution',
    era: 'blue',
    book: 'Blue Mars',
    summary: 'Delegates ratify the Martian Constitution and protect high-altitude Red preserves.',
    detail:
      'Meeting in Sheffield atop Pavonis Mons, representatives from every Martian faction ratify a cooperative constitution, elect Nadia Cherneshevsky as first president, and enshrine elevation limits preserving Olympus Mons and the highest volcanic peaks as wild Red territory.',
    focusTargetId: 'sheffield',
    cameraLat: 3,
    cameraLon: 247,
    cameraDist: 3.15,
  },
  {
    id: 'hellas-green-earth',
    year: 2148,
    title: 'Hellas Sea & the "Green Earth" Mission',
    shortLabel: 'Hellas Sea',
    era: 'blue',
    book: 'Blue Mars',
    summary: 'Port cities flourish around the Hellas Sea while Martian envoys return to flooded Earth.',
    detail:
      'Meltwater and rainfall transform Hellas Planitia into a stormy emerald inland sea ringed by maritime towns like Odessa. Meanwhile, Nirgal, Maya, and Michel travel back to Earth to negotiate immigration and aid with the flood-stricken homeworld.',
    focusTargetId: 'odessa',
    cameraLat: -36,
    cameraLon: 64,
    cameraDist: 3.1,
  },
  {
    id: 'marineris-borealis',
    year: 2168,
    title: 'Marineris Strait & Borealis Ocean',
    shortLabel: 'Borealis Sea',
    era: 'blue',
    book: 'Blue Mars',
    summary: 'Valles Marineris floods into a grand fjord as the Borealis Ocean reshapes the north.',
    detail:
      'The Great Escarpment matures into a sweeping archipelago coastline. Deep blue water fills Valles Marineris past cliff cities like Da Vinci, moisture feeds alpine conifer forests, and Olympus Caldera rises high above the clouds.',
    focusTargetId: 'da-vinci',
    cameraLat: -12,
    cameraLon: 304,
    cameraDist: 2.85,
  },
  {
    id: 'outer-system-crisis',
    year: 2194,
    title: 'Immigration Crisis & Outer System Hub',
    shortLabel: 'Outer System',
    era: 'blue',
    book: 'Blue Mars',
    summary: 'Earth refugee pressures strain Mars as it becomes the gateway to Jupiter and Saturn.',
    detail:
      'As Elysium rises as an island continent from the Borealis Ocean, Mars serves as the cultural and logistical hub for expanding colonies across the Jovian and Saturnian moons—even as mounting Earth immigration tests the limits of Martian society.',
    focusTargetId: 'elysium',
    cameraLat: 24,
    cameraLon: 147,
    cameraDist: 3.4,
  },
  {
    id: 'blue-mars-reunion',
    year: 2212,
    title: 'Third Revolution & Underhill Reunion',
    shortLabel: 'Rev III',
    era: 'blue',
    book: 'Blue Mars',
    summary: 'A peaceful political settlement opens a living ocean world as the founders reunite.',
    detail:
      'After a tense cable and immigration crisis resolves peacefully into a wider solar-system compact, Sax Russell and Ann Clayborne sail across the sunlit Blue Mars sea and reunite with surviving founders along the drowned shore of Underhill—reconciling Red and Blue Mars.',
    focusTargetId: 'underhill',
    cameraLat: 16,
    cameraLon: 314,
    cameraDist: 3.45,
  },
];

export type MarkerKind = 'settlement' | 'geography' | 'orbital' | 'mohole';

export interface MapMarker {
  id: string;
  name: string;
  kind: MarkerKind;
  lat: number;
  lon: number; // East degrees 0..360
  appearedYear: number;
  endedYear?: number;
  elevationNote?: string;
  book: string;
  subtitle: string;
  description: string;
  priority: number; // 1 = always show when labels on, 2 = medium, 3 = subtle
}

export const MAP_MARKERS: MapMarker[] = [
  // ---- HUMAN SETTLEMENTS ----
  {
    id: 'underhill',
    name: 'Underhill',
    kind: 'settlement',
    lat: 14.2,
    lon: 317.5,
    appearedYear: 2027,
    elevationNote: '-3,800 m (submerged coast by 2140)',
    book: 'Red Mars',
    subtitle: 'First Hundred Habitat',
    description:
      'Mars’s first permanent settlement, built from sintered regolith brick near the Ares landing site on the Chryse plain. As the northern ocean rises in Blue Mars, old Underhill becomes a historic coastal and submarine landmark.',
    priority: 1,
  },
  {
    id: 'burroughs',
    name: 'Burroughs',
    kind: 'settlement',
    lat: -18.5,
    lon: 326.0,
    appearedYear: 2040,
    elevationNote: '-2,400 m (Great Escarpment)',
    book: 'Green Mars',
    subtitle: 'Constitutional Capital',
    description:
      'Perched along the southern rim of the Great Escarpment overlooking the rising Borealis Sea, Burroughs serves as the vibrant political capital of independent Mars and a focal point of the Second Revolution.',
    priority: 1,
  },
  {
    id: 'sheffield',
    name: 'Sheffield',
    kind: 'settlement',
    lat: 1.5,
    lon: 247.0,
    appearedYear: 2044,
    elevationNote: '+14,000 m (Pavonis Mons)',
    book: 'Red–Blue Mars',
    subtitle: 'Elevator Anchor & Constitutional City',
    description:
      'Built on Pavonis Mons to anchor the space elevator cable. Devastated when the first tether wrapped around the equator in 2061, it was rebuilt as New Sheffield for the 2084 elevator and hosted the historic 2128–2129 Pavonis Constitutional Congress.',
    priority: 1,
  },
  {
    id: 'cairo',
    name: 'Cairo',
    kind: 'settlement',
    lat: -4.0,
    lon: 296.5,
    appearedYear: 2033,
    elevationNote: '+2,800 m',
    book: 'Red Mars',
    subtitle: 'Equatorial Hub',
    description:
      'A major early city established by Arab and transnational engineers along the northern rim approaches to Valles Marineris, serving as a crossroads for trade and diplomacy during the early colonization era.',
    priority: 2,
  },
  {
    id: 'sabishii',
    name: 'Sabishii',
    kind: 'settlement',
    lat: -10.5,
    lon: 280.0,
    appearedYear: 2052,
    elevationNote: '-1,200 m (Chasma Floor)',
    book: 'Green Mars',
    subtitle: 'Canyon Cliff City',
    description:
      'A Japanese-founded mountain and canyon settlement embedded in the soaring terraced cliffs above the Marineris trough, renowned for its botanical domes and role in underground Martian culture.',
    priority: 2,
  },
  {
    id: 'dorsa-brevia',
    name: 'Dorsa Brevia',
    kind: 'settlement',
    lat: -52.0,
    lon: 118.0,
    appearedYear: 2065,
    elevationNote: '+2,100 m (Southern Highlands)',
    book: 'Green Mars',
    subtitle: 'Resistance Sanctuary',
    description:
      'A hidden subterranean stronghold carved into ancient lava tubes of the southern highlands. Site of the historic 2107 Dorsa Brevia Congress that united Mars’s disparate factions behind a shared independence charter.',
    priority: 1,
  },
  {
    id: 'zygote',
    name: 'Zygote',
    kind: 'settlement',
    lat: -82.0,
    lon: 155.0,
    appearedYear: 2058,
    elevationNote: 'Sub-glacial ice vault',
    book: 'Red Mars',
    subtitle: 'Hidden Polar Refuge',
    description:
      'Hiroko Ai’s secret sanctuary beneath the South Polar layered ice cap, preserving rare Earth flora, endangered Martian ideals, and survivors fleeing the crackdown of the First Revolution.',
    priority: 2,
  },
  {
    id: 'nicosia',
    name: 'Nicosia',
    kind: 'settlement',
    lat: 16.0,
    lon: 292.0,
    appearedYear: 2050,
    elevationNote: '-2,000 m (Kasei Vallis)',
    book: 'Green Mars',
    subtitle: 'Kasei Outflow City',
    description:
      'A sunlit Mediterranean-style town anchored near the colossal outflow channel of Kasei Vallis, later becoming a dramatic coastal town as floodwaters carve into the northern plains.',
    priority: 3,
  },
  {
    id: 'odessa',
    name: 'Odessa',
    kind: 'settlement',
    lat: -32.0,
    lon: 54.0,
    appearedYear: 2092,
    elevationNote: '-1,600 m (Hellas Shore)',
    book: 'Blue Mars',
    subtitle: 'Hellas Sea Port',
    description:
      'One of Mars’s premier maritime cities overlooking the vast emerald-blue Hellas Sea, thriving with fishing fleets, ferry lanes, and terraced olive and pine groves.',
    priority: 1,
  },
  {
    id: 'da-vinci',
    name: 'Da Vinci',
    kind: 'settlement',
    lat: -14.0,
    lon: 306.0,
    appearedYear: 2110,
    elevationNote: '-1,800 m (Marineris Strait)',
    book: 'Blue Mars',
    subtitle: 'Marineris Strait City',
    description:
      'A dramatic Blue Mars cliff and floating harbor city rising above the flooded strait of Valles Marineris, bridging towering red canyon walls and glistening deep blue water.',
    priority: 2,
  },
  {
    id: 'acheron',
    name: 'Acheron',
    kind: 'settlement',
    lat: 37.5,
    lon: 224.0,
    appearedYear: 2042,
    elevationNote: '+1,400 m (North Tharsis)',
    book: 'Red–Green Mars',
    subtitle: 'Genetics & Longevity Center',
    description:
      'Located north of Olympus Mons near Alba Patera, Acheron houses Vlad Taneev and Ursula Kohl’s longevity clinics, atmospheric laboratories, and high-altitude biological preserves.',
    priority: 2,
  },
  {
    id: 'hiranyagarbha',
    name: 'Hiranyagarbha',
    kind: 'settlement',
    lat: -25.0,
    lon: 192.0,
    appearedYear: 2075,
    elevationNote: '+3,200 m (Daedalia)',
    book: 'Green Mars',
    subtitle: 'Southern Sanctuary',
    description:
      'An Indian-founded subterranean town whose gardens and philosophical schools deeply shaped the cooperative culture of post-revolutionary Mars.',
    priority: 3,
  },
  {
    id: 'olympus-city',
    name: 'Olympus Caldera',
    kind: 'settlement',
    lat: 17.2,
    lon: 227.6,
    appearedYear: 2135,
    elevationNote: '+21,229 m (Summit)',
    book: 'Blue Mars',
    subtitle: 'High-Altitude Preserve',
    description:
      'A thin-air observatory and Red heritage sanctuary perched on the volcanic rim of Olympus Mons, far above the Blue Mars cloud deck and oxygen-rich lowlands.',
    priority: 2,
  },

  // ---- NATURAL GEOGRAPHY ----
  {
    id: 'olympus-mons',
    name: 'Olympus Mons',
    kind: 'geography',
    lat: 18.6,
    lon: 226.2,
    appearedYear: 2027,
    elevationNote: '+21.2 km above datum',
    book: 'Red–Blue Mars',
    subtitle: 'Shield Volcano',
    description:
      'The tallest volcano in the Solar System. Even at the height of Blue Mars, its towering summit protrudes far into the thin stratosphere—protected forever under the Martian Constitution’s elevation limits.',
    priority: 1,
  },
  {
    id: 'valles-marineris',
    name: 'Valles Marineris',
    kind: 'geography',
    lat: -13.9,
    lon: 300.8,
    appearedYear: 2027,
    elevationNote: '-7 km canyon floor',
    book: 'Red–Blue Mars',
    subtitle: 'Grand Rift Canyon',
    description:
      'A tectonic canyon system stretching over 4,000 kilometers along the equator. In Red Mars it is a barren chasm; by Blue Mars it floods into a breathtaking deep-water fjord lined with cliff cities.',
    priority: 1,
  },
  {
    id: 'hellas',
    name: 'Hellas Planitia',
    kind: 'geography',
    lat: -42.4,
    lon: 70.5,
    appearedYear: 2027,
    elevationNote: '-8.2 km basin floor',
    book: 'Red–Blue Mars',
    subtitle: 'Impact Basin / Hellas Sea',
    description:
      'The deepest large impact basin on Mars. Because surface pressure is highest here, Hellas hosts the earliest moholes, first stable liquid water, and eventually a vast, stormy inland sea.',
    priority: 1,
  },
  {
    id: 'argyre',
    name: 'Argyre Planitia',
    kind: 'geography',
    lat: -49.7,
    lon: 316.0,
    appearedYear: 2027,
    elevationNote: '-5.2 km basin floor',
    book: 'Green–Blue Mars',
    subtitle: 'Southern Basin / Sea',
    description:
      'A classic ring-walled southern impact crater ringed by jagged Charitum mountains. Filled by polar meltwater and aquifer channels, it matures into a tranquil cold-water sea in Blue Mars.',
    priority: 2,
  },
  {
    id: 'borealis',
    name: 'Vastitas Borealis',
    kind: 'geography',
    lat: 64.0,
    lon: 15.0,
    appearedYear: 2027,
    elevationNote: '-4.5 km northern plains',
    book: 'Blue Mars',
    subtitle: 'Northern Ocean Basin',
    description:
      'Covering Mars’s northern hemisphere dichotomy, this vast lowland basin becomes the planet-spanning Borealis Ocean, turning Alba Patera and Elysium into sweeping maritime peninsulas.',
    priority: 2,
  },
  {
    id: 'syrtis-major',
    name: 'Syrtis Major',
    kind: 'geography',
    lat: 8.4,
    lon: 69.5,
    appearedYear: 2027,
    elevationNote: '+1.5 km basalt shield',
    book: 'Red–Blue Mars',
    subtitle: 'Ancient Dark Shield',
    description:
      'A dark volcanic basalt plateau north of Isidis and Hellas, long recognizable through Earth telescopes and overlooking the expanding shoreline of Isidis Bay.',
    priority: 3,
  },
  {
    id: 'elysium',
    name: 'Elysium Mons',
    kind: 'geography',
    lat: 25.0,
    lon: 147.2,
    appearedYear: 2027,
    elevationNote: '+13.9 km volcano',
    book: 'Blue Mars',
    subtitle: 'Volcanic Island Province',
    description:
      'An isolated volcanic rise in the eastern hemisphere that transforms into a monumental dramatic island continent rising out of the Borealis Ocean during Blue Mars.',
    priority: 2,
  },

  // ---- MOHOLE VENTS ----
  {
    id: 'mohole-hellas',
    name: 'Hellas Mohole',
    kind: 'mohole',
    lat: -41.5,
    lon: 66.0,
    appearedYear: 2041,
    endedYear: 2150,
    elevationNote: 'Depth ~40 km shaft',
    book: 'Red–Green Mars',
    subtitle: 'Thermal Vent Shaft',
    description:
      'One of the deepest excavated shafts on Mars, tapping mantle heat to warm the surrounding basin floor and release pressurized greenhouse gases before being flooded by the rising Hellas Sea.',
    priority: 3,
  },
  {
    id: 'mohole-olympus',
    name: 'Tharsis Mohole',
    kind: 'mohole',
    lat: 30.0,
    lon: 245.0,
    appearedYear: 2043,
    endedYear: 2170,
    elevationNote: 'Geothermal chimney',
    book: 'Green Mars',
    subtitle: 'Thermal Vent Shaft',
    description:
      'A monumental shaft bored near Alba Patera emitting a faint orange glow on the Martian nightside as it pumps deep geothermal heat into the thickening northern atmosphere.',
    priority: 3,
  },

  // ---- ORBITAL ENTITIES ----
  {
    id: 'phobos',
    name: 'Phobos',
    kind: 'orbital',
    lat: 0,
    lon: 0,
    appearedYear: 2027,
    endedYear: 2061,
    elevationNote: 'Orbit ~9,376 km',
    book: 'Red Mars',
    subtitle: 'Inner Moon & Garrison',
    description:
      'Mars’s larger inner moon, marked by the deep Stickney crater. Militarized by Earth’s UNTA during Red Mars, Phobos is driven from orbit by Arkady Bogdanov’s hidden mass drivers at the climax of the First Martian Revolution in 2061, burning away in a catastrophic meteor rain.',
    priority: 1,
  },
  {
    id: 'deimos',
    name: 'Deimos',
    kind: 'orbital',
    lat: 0,
    lon: 0,
    appearedYear: 2027,
    elevationNote: 'Orbit ~23,463 km',
    book: 'Red–Blue Mars',
    subtitle: 'Outer Moon',
    description:
      'The smaller, smoother outer moon of Mars. Spared during the First Revolution, Deimos becomes Mars’s sole surviving natural satellite and hosts deep-space observatories and peaceful transit docks.',
    priority: 1,
  },
  {
    id: 'elevator-1',
    name: 'Clarke (1st Elevator)',
    kind: 'orbital',
    lat: 1.5,
    lon: 247.0,
    appearedYear: 2057,
    endedYear: 2061,
    elevationNote: 'Areostationary tether',
    book: 'Red Mars',
    subtitle: 'Space Elevator Anchor',
    description:
      'The captured carbonaceous asteroid Clarke anchors humanity’s first space elevator above Pavonis Mons and Sheffield. Cut loose in the 2061 revolution, Clarke swings outward toward Jupiter while the falling cable whips twice around Mars’s equator.',
    priority: 1,
  },
  {
    id: 'elevator-2',
    name: 'New Clarke (2nd Elevator)',
    kind: 'orbital',
    lat: 1.5,
    lon: 247.0,
    appearedYear: 2084,
    elevationNote: 'Areostationary tether',
    book: 'Green–Blue Mars',
    subtitle: 'Rebuilt Elevator Station',
    description:
      'Constructed after the First Revolution with reinforced carbon-nanotube cables, New Clarke serves as Mars’s primary orbital port, immigration gateway, and bustling zero-gravity city.',
    priority: 1,
  },
  {
    id: 'soletta',
    name: 'The Soletta',
    kind: 'orbital',
    lat: 0,
    lon: 0,
    appearedYear: 2101,
    elevationNote: 'Sunward Lagrange mirror ring',
    book: 'Green–Blue Mars',
    subtitle: 'Orbital Solar Mirror',
    description:
      'A colossal articulated mirror array deployed in 2101 by Subarashii and transnat engineers, focusing amplified sunlight onto Mars’s polar caps and atmosphere to dramatically accelerate planetary terraforming.',
    priority: 1,
  },
];
