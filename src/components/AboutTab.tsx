import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ExternalLink,
  Info,
  Maximize2,
  Monitor,
  Moon,
  Play,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../types';
import { hapticSelect } from '../lib/telegram';
import { ShowcaseLightbox, type LightboxItem } from './ShowcaseLightbox';

interface AboutTabProps {
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  bufferMin: number;
  onChangeBuffer: (val: number) => void;
  updatedAt?: string;
}

const BASE = `${import.meta.env.BASE_URL}showcase/`;

const THEME_OPTIONS = [
  { id: 'light', label: 'Світла', Icon: Sun },
  { id: 'dark', label: 'Темна', Icon: Moon },
  { id: 'system', label: 'Системна', Icon: Monitor },
] as const;

const BUFFER_OPTIONS = [
  { val: 0, label: '0 хв (перон)' },
  { val: 3, label: '+3 хв' },
  { val: 5, label: '+5 хв' },
] as const;

// Exact normalized vector morph vertices from bltmf/kharkiv-metro
const LINES_GEO = {
  red: [
    [0.22, 0.54],
    [0.278, 0.504],
    [0.32, 0.486],
    [0.348, 0.485],
    [0.352, 0.49],
    [0.378, 0.556],
    [0.433, 0.575],
    [0.468, 0.585],
    [0.514, 0.605],
    [0.562, 0.638],
    [0.618, 0.669],
    [0.682, 0.706],
    [0.734, 0.742],
    [0.788, 0.783],
  ],
  blue: [
    [0.352, 0.49],
    [0.348, 0.452],
    [0.36, 0.422],
    [0.386, 0.415],
    [0.414, 0.437],
    [0.454, 0.443],
    [0.528, 0.443],
    [0.558, 0.438],
    [0.588, 0.402],
    [0.612, 0.362],
    [0.632, 0.32],
  ],
  green: [
    [0.286, 0.098],
    [0.294, 0.152],
    [0.308, 0.204],
    [0.329, 0.246],
    [0.335, 0.296],
    [0.342, 0.356],
    [0.36, 0.422],
    [0.376, 0.446],
    [0.402, 0.472],
    [0.436, 0.498],
    [0.441, 0.53],
    [0.433, 0.575],
  ],
};

const LINES_SCHEM = {
  red: [
    [0.12, 0.356],
    [0.185, 0.356],
    [0.258, 0.356],
    [0.295, 0.368],
    [0.355, 0.462],
    [0.392, 0.528],
    [0.435, 0.595],
    [0.498, 0.595],
    [0.556, 0.595],
    [0.676, 0.595],
    [0.725, 0.63],
    [0.785, 0.73],
    [0.804, 0.78],
    [0.72, 0.933],
  ],
  blue: [
    [0.355, 0.462],
    [0.385, 0.433],
    [0.415, 0.383],
    [0.45, 0.356],
    [0.505, 0.356],
    [0.568, 0.356],
    [0.675, 0.356],
    [0.729, 0.33],
    [0.783, 0.225],
    [0.804, 0.175],
    [0.752, 0.088],
  ],
  green: [
    [0.381, 0.032],
    [0.421, 0.1],
    [0.462, 0.17],
    [0.502, 0.24],
    [0.542, 0.31],
    [0.558, 0.338],
    [0.568, 0.356],
    [0.605, 0.42],
    [0.632, 0.48],
    [0.617, 0.515],
    [0.589, 0.56],
    [0.556, 0.595],
  ],
};

const HUB_COORDS = [
  { geo: [0.36, 0.422], schem: [0.568, 0.356] },
  { geo: [0.352, 0.49], schem: [0.355, 0.462] },
  { geo: [0.433, 0.575], schem: [0.556, 0.595] },
];

const CAR_CHAPTERS = [
  {
    tab: 'Денна',
    muted: 'Денна версія',
    bright: 'для панелей салону.',
    text: 'Світлий варіант зберігає чисту 60-градусну геометрію та актуальну топоніміку міста — «Вокзальна», «Левада», «Заводська», «Ярослава Мудрого», «Салтівська».',
  },
  {
    tab: 'Віконна',
    muted: 'Одна схема для салону',
    bright: 'й темного скла в тунелі.',
    text: 'У віконній темній версії кожна гілка має тонку білу обводку, щоб кольори ліній залишались безпомилково контрастними на склі на фоні темного тунелю.',
  },
  {
    tab: 'Безпека',
    muted: 'Фокус на людяність:',
    bright: 'укриття й блекаути.',
    text: 'Прямо на схемі інтегровано чітку пам’ятку для Харкова: укриття під час повітряної тривоги, питна вода, термопоти, підігрів дитячого харчування та зарядка гаджетів.',
  },
];

const LOBBY_CHAPTERS = [
  {
    tab: 'Повна',
    transform: 'scale(1) translate(0%, 0%)',
    muted: 'Вестибюльна схема:',
    bright: 'інший сценарій читання.',
    text: 'На відміну від лаконічної салонної версії, вестибюльна схема розрахована на спокійне планування поїздки: вона об’єднує карту метро з міським контекстом, наземним транспортом і розширеною довідкою.',
  },
  {
    tab: 'Місто',
    transform: 'scale(2.05) translate(16%, 4%)',
    muted: 'Міський контекст:',
    bright: 'парки, річки та пам’ятки.',
    text: 'Тут додано делікатну географічну підкладку — річки Лопань і Харків, Центральний парк, Саржин Яр, Сад Шевченка та знакові будівлі, що допомагають миттєво співвіднести станцію з містом.',
  },
  {
    tab: 'Станції',
    transform: 'scale(1.75) translate(-22%, 5%)',
    muted: 'Список станцій:',
    bright: 'іконки та наземний транспорт.',
    text: 'Права колонка поєднує два завдання: біля кожної станції винесено маршрути трамваїв і тролейбусів, а також чинні піктограми самого метрополітену — охайно вписані у довідник у кольорах ліній.',
  },
  {
    tab: 'Легенда',
    transform: 'scale(1.62) translate(0%, -31%)',
    muted: 'Нижня панель:',
    bright: 'легенда, контакти та QR.',
    text: 'Уся службова навігація згрупована внизу стенду: умовні позначення пересадок, інклюзивності й терміналів, графік роботи 5:30–22:00, контакти метрополітену та QR-код актуального розкладу руху.',
  },
];

const DOOR_CHAPTERS = [
  {
    tab: 'ХЗЛ',
    aura: 'rgba(211, 44, 51, 0.24)',
    src: `${BASE}strip-hzl-2.webp`,
    muted: 'Наддверна навігація:',
    bright: 'Холодногірсько-Заводська.',
    text: 'Лінійна схема на білому тлі на всю ширину дверей: 13 станцій, чіткі вертикалі пересадок та номери трамваїв, тролейбусів і вокзалів під кожною зупинкою.',
  },
  {
    tab: 'Салтівська',
    aura: 'rgba(13, 121, 175, 0.26)',
    src: `${BASE}strip-sl-1.webp`,
    muted: 'Салтівська лінія',
    bright: 'у чистому ритмі.',
    text: '8 станцій від «Салтівської» до «Історичного музею» з миттєво зчитуваними вузлами переходу на Олексіївську та Холодногірсько-Заводську лінії.',
  },
  {
    tab: 'Олексіїв.',
    aura: 'rgba(0, 145, 77, 0.24)',
    src: `${BASE}strip-al-1.webp`,
    muted: 'Олексіївська лінія:',
    bright: 'від «Перемоги» до «Метробудівників».',
    text: '9 станцій із вузлами переходу «Держпром / Університет» і «Метробудівників / Спортивна». Усі три наддверні схеми витримані в єдиній пропорційній висоті.',
  },
  {
    tab: 'Силуети',
    aura: 'rgba(130, 168, 190, 0.2)',
    src: `${BASE}strip-al-1.webp`,
    muted: 'Архітектурні',
    bright: 'силуети Харкова.',
    text: 'У верхньому фризі наддверних схем розміщено білі векторні силуети знакових пам’яток міста — від Саржиного Яру та Держпрому до Благовіщенського собору, Будинку зі шпилем і стадіону «Металіст».',
  },
];

const TRAIN_SLIDES = [
  {
    tab: 'Еж3',
    color: '#D32C33',
    label: 'Холодногірсько-Заводська лінія · Вагон Еж3',
    src: `${BASE}car-ezh3.webp`,
  },
  {
    tab: '81-7036',
    color: '#0D79AF',
    label: 'Салтівська лінія · Вагон 81-7036',
    src: `${BASE}car-817036.webp`,
  },
  {
    tab: '81-718.2',
    color: '#00914D',
    label: 'Олексіївська лінія · Вагон 81-718.2',
    src: `${BASE}car-817182.webp`,
  },
];

const FAQ_ITEMS = [
  {
    q: 'Чому на стандартних схемах центр пересадок зміщений і як це вирішує сітка 60°?',
    a: 'Географічний центр Харкова не збігається з фактичним центром міста, де сходяться три лінії метро. 60-градусна сітка вирівнює гілки навколо рівностороннього трикутника пересадок і повертає його в композиційний центр схеми.',
  },
  {
    q: 'Звідки взялись іконки станцій у списку вестибюльної схеми?',
    a: 'Це чинні піктограми самого Харківського метрополітену. Хоча візуально вони є рудиментом, у цій системі вони впорядковані в правому списку станцій у кольорах ліній поруч із номерами трамваїв і тролейбусів.',
  },
  {
    q: 'Чому на салонних схемах інтегровано блок про тривоги й блекаути?',
    a: 'Для Харкова метро — це щоденне надійне укриття. Пам’ятка про укриття на станціях, питну воду, термопоти, підігрів дитячого харчування та підзарядку гаджетів робить навігацію по-справньому корисною для містян.',
  },
];

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(t: number) {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function buildSmoothPath(pts: number[][]): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const xc = (pts[i][0] + pts[i + 1][0]) * 0.5;
    const yc = (pts[i][1] + pts[i + 1][1]) * 0.5;
    d += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${xc.toFixed(1)} ${yc.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

export function AboutTab({
  themeMode,
  onChangeTheme,
  bufferMin,
  onChangeBuffer,
  updatedAt,
}: AboutTabProps) {
  const [morphVal, setMorphVal] = useState<number>(0); // 0..100
  const [carStep, setCarStep] = useState<number>(0);
  const [lobbyStep, setLobbyStep] = useState<number>(0);
  const [doorStep, setDoorStep] = useState<number>(0);
  const [trainStep, setTrainStep] = useState<number>(0);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);

  const morphRafRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (morphRafRef.current) cancelAnimationFrame(morphRafRef.current);
    };
  }, []);

  const animateMorphTo = (target: number) => {
    if (morphRafRef.current) cancelAnimationFrame(morphRafRef.current);
    const start = morphVal;
    const diff = target - start;
    if (Math.abs(diff) < 0.5) {
      setMorphVal(target);
      return;
    }
    const duration = 760;
    const t0 = performance.now();
    const tick = (now: number) => {
      const elapsed = clamp01((now - t0) / duration);
      const eased = smoothstep(elapsed);
      setMorphVal(start + diff * eased);
      if (elapsed < 1) {
        morphRafRef.current = requestAnimationFrame(tick);
      } else {
        morphRafRef.current = 0;
      }
    };
    morphRafRef.current = requestAnimationFrame(tick);
  };

  // Compute live SVG morph paths inside normalized 400x400 square stage
  const morphGeometry = useMemo(() => {
    const p = morphVal / 100;
    const morphT = smoothstep((p - 0.08) / 0.84);
    const cartoOpacity = 1 - smoothstep((p - 0.04) / 0.28);
    const lobbyOpacity = smoothstep((p - 0.68) / 0.26);
    const vecIn = smoothstep((p - 0.02) / 0.14);
    const vecOut = 1 - smoothstep((p - 0.8) / 0.18);
    const vecOpacity = vecIn * vecOut;

    // Cartographic image aspect 2000/1415 contained in 400x400
    const cartoW = 400;
    const cartoH = 400 / (2000 / 1415);
    const cartoX = 0;
    const cartoY = (400 - cartoH) / 2;

    // Lobby square contained in 400x400 with slight 10px breathing inset
    const lobbySide = 384;
    const lobbyX = 8;
    const lobbyY = 8;

    const interp = (key: 'red' | 'blue' | 'green') => {
      const g = LINES_GEO[key];
      const s = LINES_SCHEM[key];
      return g.map((gp, i) => {
        const sp = s[i];
        const gx = cartoX + gp[0] * cartoW;
        const gy = cartoY + gp[1] * cartoH;
        const sx = lobbyX + sp[0] * lobbySide;
        const sy = lobbyY + sp[1] * lobbySide;
        return [lerp(gx, sx, morphT), lerp(gy, sy, morphT)];
      });
    };

    const hubs = HUB_COORDS.map((h) => ({
      cx: lerp(cartoX + h.geo[0] * cartoW, lobbyX + h.schem[0] * lobbySide, morphT),
      cy: lerp(cartoY + h.geo[1] * cartoH, lobbyY + h.schem[1] * lobbySide, morphT),
    }));

    const triCx = lobbyX + ((0.568 + 0.355 + 0.556) / 3) * lobbySide;
    const triCy = lobbyY + ((0.356 + 0.462 + 0.595) / 3) * lobbySide;

    return {
      morphT,
      cartoOpacity,
      lobbyOpacity,
      vecOpacity,
      dRed: buildSmoothPath(interp('red')),
      dBlue: buildSmoothPath(interp('blue')),
      dGreen: buildSmoothPath(interp('green')),
      hubs,
      triCx,
      triCy,
    };
  }, [morphVal]);

  const makeSwipeHandlers = (current: number, max: number, setter: (v: number) => void) => ({
    onTouchStart: (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!touchStartRef.current || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
      const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
      touchStartRef.current = null;
      if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      if (dx < 0 && current < max) {
        hapticSelect();
        setter(current + 1);
      } else if (dx > 0 && current > 0) {
        hapticSelect();
        setter(current - 1);
      }
    },
  });

  const formattedDate = updatedAt
    ? new Date(updatedAt).toLocaleDateString('uk-UA', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '—';

  const themeIdx = Math.max(
    0,
    THEME_OPTIONS.findIndex((t) => t.id === themeMode)
  );
  const bufferIdx = Math.max(
    0,
    BUFFER_OPTIONS.findIndex((b) => b.val === bufferMin)
  );

  const activeCar = CAR_CHAPTERS[carStep];
  const activeLobby = LOBBY_CHAPTERS[lobbyStep];
  const activeDoor = DOOR_CHAPTERS[doorStep];
  const activeTrain = TRAIN_SLIDES[trainStep];

  return (
    <div className="sc-stack">
      {/* 1. HERO CARD */}
      <section className="sc-hero" aria-label="Вступ">
        <img
          src={`${BASE}map-dark.webp`}
          alt=""
          className="sc-hero-bg"
          aria-hidden="true"
        />
        <div className="sc-hero-vignette" aria-hidden="true" />

        <div className="sc-hero-content">
          <div className="sc-hero-badge">
            <span className="sc-tri-dots" aria-hidden="true">
              <span style={{ background: '#D32C33' }} />
              <span style={{ background: '#0D79AF' }} />
              <span style={{ background: '#00914D' }} />
            </span>
            <span>Концепт навігації · v7.3</span>
          </div>

          <h1 className="sc-display">
            <span className="sc-tone-muted">Нова навігація</span>
            <br />
            <span className="sc-tone-bright">Харківського метро.</span>
          </h1>

          <p className="sc-lead">
            Ініціативний концепт єдиної візуальної мови для вестибюлів, салонів і дверей вагонів —
            3 лінії, 30 станцій та актуальна географія міста в одній безперервній системі.
          </p>

          <div className="sc-spec-grid">
            <div className="sc-spec-cell">
              <div className="sc-spec-k">Типографіка</div>
              <div className="sc-spec-v">Montserrat · UKR / ENG</div>
            </div>
            <div className="sc-spec-cell">
              <div className="sc-spec-k">Дизайн</div>
              <div className="sc-spec-v">Тимофій Б. (bl.tmf) · 2026</div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. LIVE INTERACTIVE VECTOR LINE MORPH: CARTOGRAPHY -> 60° SQUARE */}
      <section className="glass-card sc-chapter" aria-label="Від географії міста до геометрії 60°">
        <div className="sc-stage sc-stage-morph">
          <img
            src={`${BASE}map-carto.jpg`}
            alt="Картографічна схема Харківського метрополітену"
            className="sc-morph-img sc-morph-carto"
            style={{ opacity: morphGeometry.cartoOpacity }}
            loading="lazy"
          />
          <img
            src={`${BASE}map-lobby-core.webp`}
            alt="Квадрат вестибюльної схеми на 60-градусній сітці"
            className="sc-morph-img sc-morph-core"
            style={{ opacity: morphGeometry.lobbyOpacity }}
            loading="lazy"
          />

          <svg
            className="sc-morph-svg"
            viewBox="0 0 400 400"
            aria-hidden="true"
            style={{ opacity: morphGeometry.vecOpacity }}
          >
            {/* Subtle 60° reticle centered on equilateral transfer triangle */}
            <circle
              cx={morphGeometry.triCx}
              cy={morphGeometry.triCy}
              r="58"
              fill="none"
              stroke="rgba(255,255,255,0.18)"
              strokeDasharray="3 5"
              strokeWidth="1"
            />
            <path
              d={morphGeometry.dRed}
              fill="none"
              stroke="#D32C33"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={morphGeometry.dBlue}
              fill="none"
              stroke="#0D79AF"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={morphGeometry.dGreen}
              fill="none"
              stroke="#00914D"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {morphGeometry.hubs.map((h, i) => (
              <circle
                key={i}
                cx={h.cx}
                cy={h.cy}
                r="5.5"
                fill="#FFFFFF"
                stroke="#101316"
                strokeWidth="2.4"
              />
            ))}
          </svg>

          <button
            type="button"
            className="sc-play-pill"
            onClick={() => {
              hapticSelect();
              animateMorphTo(morphVal < 50 ? 100 : 0);
            }}
          >
            <Play size={12} fill="currentColor" />
            <span>{morphVal < 50 ? 'У сітку 60°' : 'У географію'}</span>
          </button>
        </div>

        <div className="sc-morph-controls">
          <div className="sc-morph-labels">
            <span>Географія</span>
            <span className="sc-morph-status">
              {morphVal < 25
                ? 'Реальне трасування'
                : morphVal < 82
                  ? 'Трансформація у сітку 60°'
                  : 'Трикутник у центрі'}
            </span>
            <span>Сітка 60°</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(morphVal)}
            onChange={(e) => {
              if (morphRafRef.current) {
                cancelAnimationFrame(morphRafRef.current);
                morphRafRef.current = 0;
              }
              setMorphVal(Number(e.target.value));
            }}
            className="sc-range"
            aria-label="Перехід від географії до 60-градусної сітки"
          />
        </div>

        <div className="sc-narrative">
          {morphVal < 48 ? (
            <>
              <h2 className="sc-h2">
                <span className="sc-m">Від географії міста</span>{' '}
                <span className="sc-b">до чистої геометрії 60°.</span>
              </h2>
              <p className="sc-p">
                Географічний центр Харкова зміщений відносно фактичного центру міста. Через це
                пересадковий трикутник ліній на всіх стандартних схемах опиняється не по центру й
                порушує композиційний баланс.
              </p>
            </>
          ) : (
            <>
              <h2 className="sc-h2">
                <span className="sc-m">60-градусна сітка</span>{' '}
                <span className="sc-b">повертає вузол у центр.</span>
              </h2>
              <p className="sc-p">
                Саме цю проблему вирішує 60-градусна сітка: під час переходу лінії плавно
                випрямляються з реального трасування у рівносторонній трикутник пересадок у центрі
                композиції, зберігаючи впізнавану географію Харкова.
              </p>
            </>
          )}
        </div>
      </section>

      {/* 3. CABIN & TUNNEL GLASS: DAYLIGHT / DARK WINDOW / SHELTER SPOTLIGHT */}
      <section className="glass-card sc-chapter" aria-label="Салон і темне скло в тунелі">
        <div
          className={`sc-stage sc-stage-car ${carStep === 0 ? 'is-day' : ''} ${
            carStep === 2 ? 'is-shelter' : ''
          }`}
          {...makeSwipeHandlers(carStep, CAR_CHAPTERS.length - 1, setCarStep)}
        >
          <div className="sc-car-layer sc-car-dark">
            <img
              src={`${BASE}map-dark.webp`}
              alt="Темна віконна схема Харківського метрополітену"
              className="sc-car-img"
              loading="lazy"
            />
          </div>
          <div className="sc-car-layer sc-car-light">
            <img
              src={`${BASE}map-light.webp`}
              alt="Світла салонна схема Харківського метрополітену"
              className="sc-car-img"
              loading="lazy"
            />
          </div>

          <button
            type="button"
            className={`sc-expand-btn ${carStep === 0 ? 'on-light' : ''}`}
            onClick={() => {
              hapticSelect();
              setLightbox({
                src: carStep === 0 ? `${BASE}map-light.webp` : `${BASE}map-dark.webp`,
                title: carStep === 0 ? 'Денна салонна схема' : 'Темна віконна схема',
                bg: carStep === 0 ? '#ffffff' : '#000000',
              });
            }}
            aria-label="Відкрити на весь екран"
          >
            <Maximize2 size={15} />
          </button>
        </div>

        <div className="sc-seg-shell">
          <div
            className="sc-seg-track"
            style={{ gridTemplateColumns: `repeat(${CAR_CHAPTERS.length}, 1fr)` }}
          >
            <span
              className="seg-lens"
              style={{
                width: `${100 / CAR_CHAPTERS.length}%`,
                transform: `translate3d(${carStep * 100}%, 0, 0)`,
              }}
            />
            {CAR_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.tab}
                type="button"
                className={`sc-seg-btn ${carStep === idx ? 'active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  setCarStep(idx);
                }}
              >
                {ch.tab}
              </button>
            ))}
          </div>
        </div>

        <div className="sc-narrative">
          <h2 className="sc-h2">
            <span className="sc-m">{activeCar.muted}</span>{' '}
            <span className="sc-b">{activeCar.bright}</span>
          </h2>
          <p className="sc-p">{activeCar.text}</p>
        </div>
      </section>

      {/* 4. LOBBY MAP: 4 FOCAL CHAPTERS + FULLSCREEN ZOOM INSPECTOR */}
      <section className="glass-card sc-chapter" aria-label="Вестибюльна схема">
        <div
          className="sc-stage sc-stage-lobby"
          {...makeSwipeHandlers(lobbyStep, LOBBY_CHAPTERS.length - 1, setLobbyStep)}
        >
          <div className="sc-lobby-plane" style={{ transform: activeLobby.transform }}>
            <img
              src={`${BASE}map-lobby.webp`}
              alt="Вестибюльна схема Харківського метрополітену"
              className="sc-lobby-img"
              loading="lazy"
            />
          </div>

          <button
            type="button"
            className="sc-expand-btn on-light"
            onClick={() => {
              hapticSelect();
              setLightbox({
                src: `${BASE}map-lobby.webp`,
                title: 'Вестибюльна схема (1:1)',
                bg: '#eeede0',
              });
            }}
            aria-label="Роздивитися вестибюльну схему"
          >
            <Maximize2 size={15} />
          </button>
        </div>

        <div className="sc-seg-shell">
          <div
            className="sc-seg-track"
            style={{ gridTemplateColumns: `repeat(${LOBBY_CHAPTERS.length}, 1fr)` }}
          >
            <span
              className="seg-lens"
              style={{
                width: `${100 / LOBBY_CHAPTERS.length}%`,
                transform: `translate3d(${lobbyStep * 100}%, 0, 0)`,
              }}
            />
            {LOBBY_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.tab}
                type="button"
                className={`sc-seg-btn ${lobbyStep === idx ? 'active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  setLobbyStep(idx);
                }}
              >
                {ch.tab}
              </button>
            ))}
          </div>
        </div>

        <div className="sc-narrative">
          <h2 className="sc-h2">
            <span className="sc-m">{activeLobby.muted}</span>{' '}
            <span className="sc-b">{activeLobby.bright}</span>
          </h2>
          <p className="sc-p">{activeLobby.text}</p>
        </div>
      </section>

      {/* 5. ABOVE-DOOR STRIPS + SKYLINE PANORAMA */}
      <section className="glass-card sc-chapter" aria-label="Наддверні схеми у вагонах">
        <div
          className="sc-stage-doors"
          style={{
            background: `radial-gradient(ellipse 85% 70% at 50% 50%, ${activeDoor.aura}, var(--glass-bg-inner) 78%)`,
          }}
        >
          {doorStep < 3 ? (
            <div className="sc-door-scroll" key={`door-${doorStep}`}>
              <img
                src={activeDoor.src}
                alt={`Наддверна схема: ${activeDoor.bright}`}
                className="sc-door-strip-img"
                loading="lazy"
              />
            </div>
          ) : (
            <div className="sc-door-scroll sc-door-skyline" key="door-skyline">
              <img
                src={`${BASE}strip-al-1.webp`}
                alt="Силуети Олексіївської лінії"
                className="sc-skyline-img"
                loading="lazy"
              />
              <img
                src={`${BASE}strip-hzl-2.webp`}
                alt="Силуети Холодногірсько-Заводської лінії"
                className="sc-skyline-img"
                loading="lazy"
              />
            </div>
          )}

          <div className="sc-door-hint">Прокрутіть горизонтально →</div>

          <button
            type="button"
            className="sc-expand-btn"
            onClick={() => {
              hapticSelect();
              setLightbox({
                src: activeDoor.src,
                title: `${activeDoor.muted} ${activeDoor.bright}`,
                bg: '#121317',
              });
            }}
            aria-label="Відкрити схему на весь екран"
          >
            <Maximize2 size={15} />
          </button>
        </div>

        <div className="sc-seg-shell">
          <div
            className="sc-seg-track"
            style={{ gridTemplateColumns: `repeat(${DOOR_CHAPTERS.length}, 1fr)` }}
          >
            <span
              className="seg-lens"
              style={{
                width: `${100 / DOOR_CHAPTERS.length}%`,
                transform: `translate3d(${doorStep * 100}%, 0, 0)`,
              }}
            />
            {DOOR_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.tab}
                type="button"
                className={`sc-seg-btn ${doorStep === idx ? 'active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  setDoorStep(idx);
                }}
              >
                {ch.tab}
              </button>
            ))}
          </div>
        </div>

        <div className="sc-narrative">
          <h2 className="sc-h2">
            <span className="sc-m">{activeDoor.muted}</span>{' '}
            <span className="sc-b">{activeDoor.bright}</span>
          </h2>
          <p className="sc-p">{activeDoor.text}</p>
        </div>
      </section>

      {/* 6. PHOTOREALISTIC TRAIN INTERIORS CAROUSEL */}
      <section className="glass-card sc-chapter" aria-label="У салоні поїзда">
        <div
          className="sc-stage sc-stage-train"
          {...makeSwipeHandlers(trainStep, TRAIN_SLIDES.length - 1, setTrainStep)}
        >
          <div
            className="sc-train-track"
            style={{ transform: `translate3d(-${trainStep * 100}%, 0, 0)` }}
          >
            {TRAIN_SLIDES.map((tr) => (
              <div key={tr.tab} className="sc-train-slide">
                <img src={tr.src} alt={tr.label} className="sc-train-img" loading="lazy" />
              </div>
            ))}
          </div>

          <button
            type="button"
            className="sc-expand-btn"
            onClick={() => {
              hapticSelect();
              setLightbox({
                src: activeTrain.src,
                title: activeTrain.label,
                bg: '#0b0c10',
              });
            }}
            aria-label="Відкрити фото салону"
          >
            <Maximize2 size={15} />
          </button>
        </div>

        <div className="sc-seg-shell">
          <div
            className="sc-seg-track"
            style={{ gridTemplateColumns: `repeat(${TRAIN_SLIDES.length}, 1fr)` }}
          >
            <span
              className="seg-lens"
              style={{
                width: `${100 / TRAIN_SLIDES.length}%`,
                transform: `translate3d(${trainStep * 100}%, 0, 0)`,
              }}
            />
            {TRAIN_SLIDES.map((tr, idx) => (
              <button
                key={tr.tab}
                type="button"
                className={`sc-seg-btn ${trainStep === idx ? 'active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  setTrainStep(idx);
                }}
              >
                {tr.tab}
              </button>
            ))}
          </div>
        </div>

        <div className="sc-narrative">
          <h2 className="sc-h2">
            <span className="sc-m">У салоні поїзда:</span>{' '}
            <span className="sc-b">двері та темне вікно.</span>
          </h2>
          <div className="sc-train-meta">
            <span className="sc-train-dot" style={{ background: activeTrain.color }} />
            <span>{activeTrain.label}</span>
          </div>
        </div>
      </section>

      {/* 7. DESIGN RATIONALE FAQ ACCORDION */}
      <section className="glass-card sc-chapter" aria-label="Логіка рішень у деталях">
        <div className="sc-narrative" style={{ marginBottom: 2 }}>
          <h2 className="sc-h2">
            <span className="sc-m">Логіка рішень</span>{' '}
            <span className="sc-b">у деталях.</span>
          </h2>
          <p className="sc-p">
            Короткі відповіді про геометрію 60°, піктограми метрополітену та адаптацію під Харків.
          </p>
        </div>

        <div className="sc-faq-list">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="sc-faq-card">
                <button
                  type="button"
                  className="sc-faq-btn"
                  onClick={() => {
                    hapticSelect();
                    setOpenFaq(isOpen ? -1 : idx);
                  }}
                >
                  <span>{item.q}</span>
                  <ChevronDown size={16} className={`sc-faq-chev ${isOpen ? 'open' : ''}`} />
                </button>
                <div className={`collapse-grid ${isOpen ? 'open' : ''}`}>
                  <div className="collapse-grid-inner">
                    <p className="sc-faq-ans">{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 8. AUTHOR & MONUMENTAL ХАРКІВ WORDMARK FOOTER */}
      <section className="sc-footer-card" aria-label="Автор концепту">
        <div className="sc-author-grid">
          <div>
            <div className="sc-f-k">Автор концепту</div>
            <div className="sc-f-v">Тимофій Б. (bl.tmf)</div>
            <div className="sc-f-s">Графічний і бренд-дизайнер · 8 років досвіду</div>
          </div>
          <div>
            <div className="sc-f-k">Інструменти</div>
            <div className="sc-f-v">Illustrator · Photoshop · Figma</div>
            <div className="sc-f-s">Montserrat · Харків, 2026</div>
          </div>
        </div>

        <div className="sc-social-row">
          <a
            href="https://www.behance.net/bl-tmf"
            target="_blank"
            rel="noreferrer"
            className="sc-social-pill"
          >
            <span>Behance</span>
            <ExternalLink size={12} />
          </a>
          <a
            href="https://www.instagram.com/bl.tmf/"
            target="_blank"
            rel="noreferrer"
            className="sc-social-pill"
          >
            <span>Instagram</span>
            <ExternalLink size={12} />
          </a>
          <a
            href="https://t.me/BLTMF"
            target="_blank"
            rel="noreferrer"
            className="sc-social-pill"
          >
            <span>Telegram</span>
            <ExternalLink size={12} />
          </a>
        </div>

        <div className="sc-wordmark" aria-hidden="true">
          ХАРКІВ
        </div>

        <div className="sc-horizon-tri" aria-hidden="true">
          <span style={{ background: '#D32C33' }} />
          <span style={{ background: '#0D79AF' }} />
          <span style={{ background: '#00914D' }} />
        </div>
      </section>

      {/* 9. MINI APP SETTINGS & SCHEDULE SOURCE */}
      <section className="glass-card sc-settings-card" aria-label="Налаштування додатку">
        <div className="sc-settings-title">
          <SlidersHorizontal size={15} />
          <span>Налаштування «Вчасно»</span>
        </div>

        <div>
          <div className="sc-setting-label">Тема оформлення</div>
          <div className="pill-toggle-wrap">
            <div className="pill-toggle">
              <span
                className="seg-lens"
                style={{
                  width: '33.3333%',
                  transform: `translate3d(${themeIdx * 100}%, 0, 0)`,
                }}
              />
              {THEME_OPTIONS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={themeMode === id ? 'active' : ''}
                  onClick={() => {
                    hapticSelect();
                    onChangeTheme(id);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <Icon size={14} />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="sc-setting-label">Запас часу на вестибюль та ескалатор</div>
          <div className="pill-toggle-wrap">
            <div className="pill-toggle">
              <span
                className="seg-lens"
                style={{
                  width: '33.3333%',
                  transform: `translate3d(${bufferIdx * 100}%, 0, 0)`,
                }}
              />
              {BUFFER_OPTIONS.map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={bufferMin === opt.val ? 'active' : ''}
                  onClick={() => {
                    hapticSelect();
                    onChangeBuffer(opt.val);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="sc-source-note">
          <div className="sc-source-head">
            <Info size={14} />
            <span>Джерело розкладу · оновлено {formattedDate}</span>
          </div>
          <p>
            Графіки синхронізовано з офіційним сайтом КП «Харківський метрополітен»
            (metro.kharkiv.ua). У зв’язку з воєнним станом можливі оперативні зміни у русі поїздів.
            Додаток є незалежним авторським проєктом.
          </p>
        </div>
      </section>

      <ShowcaseLightbox item={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}
