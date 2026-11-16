export const STADIUM_NAME_LIMIT = 48;

export const TURF_OPTIONS = Object.freeze([
  { id: 'green', label: 'Stadium green', light: '#39794b', dark: '#29633b', border: '#1b4232' },
  { id: 'blue', label: 'Royal blue', light: '#285c99', dark: '#224c80', border: '#152e55' },
  { id: 'purple', label: 'Violet', light: '#655092', dark: '#514078', border: '#352a55' },
  { id: 'red', label: 'Crimson', light: '#a6474e', dark: '#8b3843', border: '#5b2933' },
  { id: 'teal', label: 'Deep teal', light: '#297c79', dark: '#246765', border: '#173f46' },
  { id: 'charcoal', label: 'Charcoal', light: '#4d5666', dark: '#3d4553', border: '#272f3d' },
].map(Object.freeze));

export const ROOF_OPTIONS = Object.freeze([
  { id: 'open', label: 'Open air' },
  { id: 'canopy', label: 'Covered stands' },
  { id: 'dome', label: 'Full roof' },
].map(Object.freeze));

const fields = new Map(TURF_OPTIONS.map(option => [option.id, option]));
const roofs = new Set(ROOF_OPTIONS.map(option => option.id));

const standard = {
  id: 'standard',
  name: 'Gridiron Stadium',
  country: 'United States',
  architecture: 'Two-tier bowl',
  feature: 'Floodlit grandstands',
  description: 'A two-tier bowl with open corners and floodlights above the stands.',
  turf: 'green',
  roof: 'open',
  palette: { structure: '#28384a', trim: '#516e83', accent: '#a9bdd2', sky: '#223a51' },
};

// Fictional venues. The motifs refer to regional building traditions and landscapes.
const expansionVenues = {
  bobov: {
    name: 'Boro Park Grounds',
    country: 'United States',
    location: 'Borough Park, Brooklyn',
    architecture: 'Community bleachers',
    feature: 'Packed wooden bleachers and amber string lights',
    description: 'Standing crowds clap, sway, and dance on steep wooden bleachers under warm lights inspired by Simchas Beis HaShoeva.',
    turf: 'green',
    roof: 'dome',
    palette: { structure: '#46382d', trim: '#806950', accent: '#e8dbbd', sky: '#303948' },
  },
  breslov: {
    name: 'Uman Celebration Grounds',
    country: 'Ukraine',
    location: 'Uman, Ukraine',
    architecture: 'Open-air Breslov gathering',
    feature: 'Colorful Uman vans, flags, and lively terraces',
    description: 'A bright Uman gathering ground with colorful Breslov minibuses beyond the end zones, cobalt, gold, and crimson banners, open sky, and animated fans who clap, sway, and dance through the game.',
    turf: 'teal',
    roof: 'open',
    palette: { structure: '#24489f', trim: '#f1c33c', accent: '#ee554d', sky: '#394779' },
  },
  'hilltop-youth': {
    name: 'Judean Ridge Field',
    country: 'Israel',
    location: 'Judean Hills, Israel',
    architecture: 'Open Judean ridge',
    feature: 'Layered limestone hills, red earth, and open sky',
    description: 'A field cut into the Judean hills, surrounded by sunlit limestone ridges, dry grass, scattered olive scrub, and open desert sky. There are no built stands or roof.',
    turf: 'green',
    roof: 'open',
    palette: { structure: '#9b7955', trim: '#c8a36d', accent: '#edd29b', sky: '#a97954' },
  },
  madrid: {
    name: 'Castellana Stadium',
    country: 'Spain',
    architecture: 'Brick arcades',
    feature: 'Terracotta arches and ceramic tile bands',
    description: 'Repeating brick arches ring the open bowl, with terracotta walls and patterned tile panels along the concourse.',
    turf: 'green',
    roof: 'open',
    palette: { structure: '#8b4f40', trim: '#d18d60', accent: '#ebbc79', sky: '#4b3248' },
  },
  london: {
    name: 'Thames Stadium',
    country: 'United Kingdom',
    architecture: 'Railway vaults',
    feature: 'Iron ribs above royal-blue turf',
    description: 'Dark iron ribs span the stands like a Victorian train shed. The two end terraces open onto the night sky.',
    turf: 'blue',
    roof: 'canopy',
    palette: { structure: '#283c50', trim: '#56738b', accent: '#c7a16d', sky: '#29384d' },
  },
  jerusalem: {
    name: 'Judea Stadium',
    country: 'Israel',
    architecture: 'Limestone terraces',
    feature: 'Pale stone steps and warm-lit arches',
    description: 'Stepped terraces in pale Jerusalem stone rise around the field. Warm lighting picks out the arches under the upper deck.',
    turf: 'green',
    roof: 'open',
    palette: { structure: '#a48b70', trim: '#d6bea0', accent: '#f0cc85', sky: '#454057' },
  },
  paris: {
    name: 'Seine Stadium',
    country: 'France',
    architecture: 'Glass exhibition hall',
    feature: 'Glazed roof and champagne-colored ribs',
    description: 'Slender metal ribs carry a glazed roof inspired by the city’s exhibition halls, with warm light tracing the curves over the bowl.',
    turf: 'green',
    roof: 'dome',
    palette: { structure: '#454755', trim: '#859daa', accent: '#ddbd8a', sky: '#34334f' },
  },
  beijing: {
    name: 'Imperial Stadium',
    country: 'China',
    architecture: 'Layered eaves',
    feature: 'Vermilion columns, gold rooflines, and crimson turf',
    description: 'Vermilion columns support layered rooflines over each stand. Gold trim follows the eaves along the bowl.',
    turf: 'red',
    roof: 'canopy',
    palette: { structure: '#712c35', trim: '#b14c43', accent: '#e4b85d', sky: '#433247' },
  },
  tokyo: {
    name: 'Tokyo Bay Stadium',
    country: 'Japan',
    architecture: 'Timber lattice',
    feature: 'Cedar screens above violet turf',
    description: 'Horizontal cedar slats screen the upper deck. Overlapping timber eaves shelter the stands.',
    turf: 'purple',
    roof: 'canopy',
    palette: { structure: '#54423e', trim: '#a97555', accent: '#eed2ad', sky: '#303653' },
  },
  lagos: {
    name: 'Lagos Lagoon Stadium',
    country: 'Nigeria',
    architecture: 'Lagoon crossing',
    feature: 'Illuminated bridge pylons and deep-teal turf',
    description: 'Bridge pylons and strings of waterfront lights frame the open end of the bowl.',
    turf: 'teal',
    roof: 'open',
    palette: { structure: '#244a58', trim: '#4f8790', accent: '#ffcb77', sky: '#25384e' },
  },
  accra: {
    name: 'Golden Coast Stadium',
    country: 'Ghana',
    architecture: 'Shaded courtyards',
    feature: 'Gold-trimmed geometric screens and charcoal turf',
    description: 'Shaded concourses open into courtyards behind the stands. Warm gold light picks out geometric screens along the upper deck.',
    turf: 'charcoal',
    roof: 'canopy',
    palette: { structure: '#57463c', trim: '#a47854', accent: '#f5cb5b', sky: '#3c3450' },
  },
};

export function normalizeStadiumSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('Choose valid stadium settings.');
  }
  const result = {};
  if (Object.hasOwn(settings, 'name')) {
    const name = typeof settings.name === 'string' ? settings.name.trim() : '';
    if (!name || name.length > STADIUM_NAME_LIMIT || /[\p{Cc}]/u.test(name)) {
      throw new Error(`Enter a stadium name between 1 and ${STADIUM_NAME_LIMIT} characters.`);
    }
    result.name = name;
  }
  if (Object.hasOwn(settings, 'turf')) {
    if (!fields.has(settings.turf)) throw new Error('Choose a listed turf color.');
    result.turf = settings.turf;
  }
  if (Object.hasOwn(settings, 'roof')) {
    if (!roofs.has(settings.roof)) throw new Error('Choose a listed roof type.');
    result.roof = settings.roof;
  }
  return result;
}

export function getStadium(team) {
  const id = team?.id;
  const profile = Object.hasOwn(expansionVenues, id) ? { id, ...expansionVenues[id] } : standard;
  const venue = team?.venue;
  const turf = fields.has(venue?.turf) ? venue.turf : profile.turf;
  const roof = roofs.has(venue?.roof) ? venue.roof : profile.roof;
  const customName = typeof venue?.name === 'string' ? venue.name.trim() : '';
  const name = customName || team?.stadium || profile.name;
  const { light, dark, border } = fields.get(turf);
  return { ...profile, name, turf, roof, palette: { ...profile.palette }, field: { light, dark, border } };
}
