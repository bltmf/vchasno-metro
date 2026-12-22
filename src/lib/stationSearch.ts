import type { Station } from '../types';

const STATION_ALIASES: Record<string, string[]> = {
  'kholodna-hora': ['холодна гора', 'холодная гора', 'хг', 'kholodna hora'],
  vokzalna: ['вокзальна', 'вокзальная', 'південний вокзал', 'южный вокзал', 'южд', 'vokzalna'],
  'tsentralnyi-rynok': ['центральний ринок', 'центральный рынок', 'цр', 'рынок', 'ринок', 'tsentralnyi rynok'],
  'maidan-konstytutsii': [
    'майдан конституції',
    'площадь конституции',
    'конституции',
    'конституції',
    'советская',
    'радянська',
    'maidan konstytutsii',
  ],
  levada: ['левада', 'проспект гагаріна', 'проспект гагарина', 'гагарина', 'гагаріна', 'levada'],
  sportyvna: ['спортивна', 'спортивная', 'металлист', 'металіст', 'sportyvna'],
  zavodska: ['заводська', 'заводская', 'малишева', 'малышева', 'завод малышева', 'zavodska'],
  turboatom: ['турбоатом', 'московский проспект', 'московський проспект', 'turboatom'],
  'palats-sportu': ['палац спорту', 'дворец спорта', 'маршала жукова', 'жукова', 'palats sportu'],
  armiiska: ['армійська', 'армейская', 'советской армии', 'радянської армії', 'armiiska'],
  maselskoho: ['ім. о.с. масельського', 'масельського', 'масельского', 'индустриальная старая', 'maselskoho'],
  'traktornyi-zavod': ['тракторний завод', 'тракторный завод', 'хтз', 'traktornyi zavod'],
  industrialna: ['індустріальна', 'индустриальная', 'пролетарская', 'пролетарська', 'пролет', 'industrialna'],

  'istorychnyi-muzei': ['історичний музей', 'исторический музей', 'музей', 'istorychnyi muzei'],
  universytet: ['університет', 'университет', 'универ', 'універ', 'стекляшка', 'universytet'],
  'yaroslava-mudroho': ['ярослава мудрого', 'пушкінська', 'пушкинская', 'пушка', 'yaroslava mudroho'],
  kyivska: ['київська', 'киевская', 'kyivska'],
  'akademika-barabashova': ['академіка барабашова', 'академика барабашова', 'барабашова', 'барабан', 'barabashova'],
  'akademika-pavlova': ['академіка павлова', 'академика павлова', 'павлова', 'pavlova'],
  studentska: ['студентська', 'студенческая', 'студ', 'studentska'],
  saltivska: ['салтівська', 'салтовская', 'героїв праці', 'героев труда', 'гт', 'saltivska'],

  peremoha: ['перемога', 'победа', 'победы', 'peremoha'],
  oleksiivska: ['олексіївська', 'алексеевская', 'алексеевка', 'олексіївка', 'oleksiivska'],
  '23-serpnia': ['23 серпня', '23 августа', 'серпня', 'августа', '23 serpnia'],
  'botanichnyi-sad': ['ботанічний сад', 'ботанический сад', 'ботсад', 'бот сад', 'botanichnyi sad'],
  naukova: ['наукова', 'научная', 'научка', 'naukova'],
  derzhprom: ['держпром', 'госпром', 'derzhprom'],
  'arkhitektora-beketova': ['архітектора бекетова', 'архитектора бекетова', 'бекетова', 'beketova'],
  'zakhysnykiv-ukrainy': [
    'захисників україни',
    'защитников украины',
    'площадь восстания',
    'повстання',
    'конный рынок',
    'zakhysnykiv ukrainy',
  ],
  metrobudivnykiv: ['метробудівників', 'метростроителей', 'метробуд', 'metrobudivnykiv'],
};

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ё]/g, 'е')
    .replace(/[’'`"«».,-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scoreStationMatch(station: Station, rawQuery: string): number {
  const q = norm(rawQuery);
  if (!q) return 1;

  const aliases = [station.name, ...(STATION_ALIASES[station.id] ?? [])].map(norm);
  let best = 0;

  for (const text of aliases) {
    if (text === q) return 100;
    if (text.startsWith(q)) {
      best = Math.max(best, 90);
      continue;
    }
    const words = text.split(' ');
    if (words.some((w) => w.startsWith(q))) {
      best = Math.max(best, 80);
      continue;
    }
    if (text.includes(q)) {
      best = Math.max(best, 60);
    }
  }
  return best;
}

export function searchStations(stations: Station[], rawQuery: string): Station[] {
  const q = norm(rawQuery);
  if (!q) return stations;

  return stations
    .map((st) => ({ st, score: scoreStationMatch(st, q) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.st);
}
