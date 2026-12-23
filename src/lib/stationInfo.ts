import type { MAP_DECOR_ICONS } from './mapDecorations';

export interface StationTerminal {
  name: string;
  type: 'bus' | 'rail';
}

export type LandmarkLucideIcon = 'university' | 'zoo' | 'park' | 'tree' | 'market';

export interface StationLandmark {
  name: string;
  iconKey?: keyof typeof MAP_DECOR_ICONS;
  pictogramId?: string;
  lucideIcon?: LandmarkLucideIcon;
}

export interface StationMetadata {
  photoUrl: string;
  trams: string[];
  trolleybuses: string[];
  terminals?: StationTerminal[];
  landmarks?: StationLandmark[];
}

const PHOTO_BASE = 'https://www.metro.kharkiv.ua/assets/cache_image/all-images/gallery/station';

/**
 * Station metadata:
 * - Tram & trolleybus routes from Вестибюль.svg (v7.3) with user corrections
 * - Bus terminals, rail stations & landmarks
 * - Official station photos from https://www.metro.kharkiv.ua/stanczii/
 */
export const STATION_INFO: Record<string, StationMetadata> = {
  // === 1. Холодногірсько-заводська лінія ===
  'kholodna-hora': {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/01-kholodna-hora/kholodna-hora_550x360_6b9.jpg`,
    trams: ['3'],
    trolleybuses: ['27'],
    terminals: [{ name: 'Пасажирський термінал «Холодна гора»', type: 'bus' }],
  },
  vokzalna: {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/02-vokzalna/vokzalna_550x360_6b9.jpg`,
    trams: ['1', '5', '6', '7', '12', '20', '30'],
    trolleybuses: [],
    terminals: [{ name: 'Залізничний вокзал «Харків-Пасажирський»', type: 'rail' }],
    landmarks: [{ name: 'Привокзальна площа та Південний вокзал', iconKey: 'railwayStation' }],
  },
  'tsentralnyi-rynok': {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/03-tsentralnyi-rynok/tsentralnyi-rynok_550x360_6b9.jpg`,
    trams: ['12', '20'],
    trolleybuses: [],
    terminals: [{ name: 'Автостанція «Центральний ринок» (АС-2)', type: 'bus' }],
    landmarks: [{ name: 'Благовіщенський кафедральний собор', iconKey: 'cathedral' }],
  },
  'maidan-konstytutsii': {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/04-maidan-konstytutsii/maidan-konstytutsii_550x360_6b9.jpg`,
    trams: ['5', '6', '30'],
    trolleybuses: ['11', '40', '55', '58'],
    landmarks: [{ name: 'Будинок зі шпилем', iconKey: 'spireHouse' }],
  },
  levada: {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/05-levada/levada_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['3', '6', '49', '58', '59'],
    terminals: [
      { name: 'Центральний автовокзал (АС-1)', type: 'bus' },
      { name: 'Приміський вокзал «Харків-Левада»', type: 'rail' },
    ],
  },
  sportyvna: {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/06-sportyvna/sportyvna_550x360_6b9.jpg`,
    trams: ['5', '8'],
    trolleybuses: [],
    landmarks: [{ name: 'Стадіон «Металіст»', iconKey: 'metalistStadium' }],
  },
  zavodska: {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/07-zavodska/zavodska_550x360_6b9.jpg`,
    trams: ['5', '8'],
    trolleybuses: [],
  },
  turboatom: {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/08-turboatom/turboatom_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['13', '19', '20', '31', '35', '57'],
  },
  'palats-sportu': {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/09-palats-sportu/palats-sportu_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['1', '13', '25', '57'],
    landmarks: [{ name: 'Палац спорту', iconKey: 'palatsSportu' }],
  },
  armiiska: {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/10-armiiska/armiiska_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['7'],
  },
  maselskoho: {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/11-imeni-o-s-maselskoho/imeni-o-s-maselskoho_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: [],
  },
  'traktornyi-zavod': {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/12-traktornyi-zavod/traktornyi-zavod_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: [],
    terminals: [{ name: 'Автостанція «Тракторний завод»', type: 'bus' }],
  },
  industrialna: {
    photoUrl: `${PHOTO_BASE}/kholodnohirsko-zavodska-line/13-industrialna/industrialna_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['7', '45', '46', '51', '53'],
    terminals: [{ name: 'Автостанція «Індустріальна» (АС-6)', type: 'bus' }],
  },

  // === 2. Салтівська лінія ===
  'istorychnyi-muzei': {
    photoUrl: `${PHOTO_BASE}/saltivska-line/21-istorychnyi-muzei/istorychnyi-muzei_550x360_6b9.jpg`,
    trams: ['5', '6', '30'],
    trolleybuses: ['11', '40', '55', '58'],
    landmarks: [{ name: 'Харківський історичний музей', pictogramId: 'istorychnyi-muzei' }],
  },
  universytet: {
    photoUrl: `${PHOTO_BASE}/saltivska-line/22-universytet/universytet_550x360_6b9.jpg`,
    trams: ['12'],
    trolleybuses: ['2', '18', '40', '55', '58'],
    landmarks: [
      { name: 'Дзеркальний струмінь', iconKey: 'mirrorStream' },
      { name: 'ХНУ імені В. Н. Каразіна', lucideIcon: 'university' },
      { name: 'Сад імені Т. Г. Шевченка', lucideIcon: 'park' },
      { name: 'Новорічна ялинка на станції', lucideIcon: 'tree' },
    ],
  },
  'yaroslava-mudroho': {
    photoUrl: `${PHOTO_BASE}/saltivska-line/23-jaroslava-mudrogo/jaroslava-mudrogo_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: [],
    landmarks: [{ name: 'Палац студентів НЮУ', iconKey: 'studentsPalace' }],
  },
  kyivska: {
    photoUrl: `${PHOTO_BASE}/saltivska-line/24-kyivska/kyivska_550x360_6b9.jpg`,
    trams: ['16', '16А'],
    trolleybuses: [],
  },
  'akademika-barabashova': {
    photoUrl: `${PHOTO_BASE}/saltivska-line/25-akademika-barabashova/akademika-barabashova_550x360_6b9.jpg`,
    trams: ['16', '16А', '27', '30'],
    trolleybuses: ['24', '56', '57'],
  },
  'akademika-pavlova': {
    photoUrl: `${PHOTO_BASE}/saltivska-line/26-akademika-pavlova/akademika-pavlova_550x360_6b9.jpg`,
    trams: ['16', '16А', '27', '30'],
    trolleybuses: [],
  },
  studentska: {
    photoUrl: `${PHOTO_BASE}/saltivska-line/27-studentska/studentska_550x360_6b9.jpg`,
    trams: ['16', '16А', '27', '30'],
    trolleybuses: ['34'],
  },
  saltivska: {
    photoUrl: `${PHOTO_BASE}/saltivska-line/28-saltivska/saltivska_550x360_6b9.jpg`,
    trams: ['16', '16А', '27', '30'],
    trolleybuses: [],
    terminals: [{ name: 'Автостанція «Салтівська»', type: 'bus' }],
  },

  // === 3. Олексіївська лінія ===
  metrobudivnykiv: {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/31-metrobudivnykiv/metrobudivnykiv_550x360_6b9.jpg`,
    trams: ['5', '8'],
    trolleybuses: [],
    landmarks: [{ name: 'Стадіон «Металіст»', iconKey: 'metalistStadium' }],
  },
  'zakhysnykiv-ukrainy': {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/32-zakhysnykiv-ukrainy/zakhysnykiv-ukrainy_550x360_6b9.jpg`,
    trams: ['5', '6', '8', '27', '30'],
    trolleybuses: ['13', '20'],
    landmarks: [
      { name: 'Палац культури ХЕМЗ', iconKey: 'khemzPalace' },
      { name: 'Кінний ринок', lucideIcon: 'market' },
    ],
  },
  'arkhitektora-beketova': {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/33-arkhitektora-beketova/arkhitektora-beketova_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: [],
    landmarks: [{ name: 'Арка закоханих', iconKey: 'loversArch' }],
  },
  derzhprom: {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/34-derzhprom/derzhprom_550x360_6b9.jpg`,
    trams: ['12'],
    trolleybuses: ['2', '18', '40', '55', '58'],
    landmarks: [
      { name: 'Будівля Держпрому', pictogramId: 'derzhprom' },
      { name: 'Харківський зоопарк', lucideIcon: 'zoo' },
      { name: 'ХНУ імені В. Н. Каразіна', lucideIcon: 'university' },
    ],
  },
  naukova: {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/35-naukova/naukova_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['2', '18', '58'],
  },
  'botanichnyi-sad': {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/36-botanichnyi-sad/botanichnyi-sad_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['2', '18', '58'],
    landmarks: [{ name: 'Парк «Саржин яр»', pictogramId: 'botanichnyi-sad' }],
  },
  '23-serpnia': {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/37-23-serpnia/23-serpnia_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['2', '12', '18', '58'],
    landmarks: [{ name: "Пам'ятник Воїну-визволителю", pictogramId: '23-serpnia' }],
  },
  oleksiivska: {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/38-oleksiivska/oleksiivska_550x360_6b9.jpg`,
    trams: [],
    trolleybuses: ['2', '40', '58'],
  },
  peremoha: {
    photoUrl: `${PHOTO_BASE}/oleksiivska-line/39-peremoha/peremoha_550x360_6b9.jpg`,
    trams: ['20'],
    trolleybuses: ['2', '40', '58'],
  },
};
