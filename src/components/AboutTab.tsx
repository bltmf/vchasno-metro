import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Maximize2, Moon, Play, Sun } from 'lucide-react';
import type { ThemeMode } from '../types';
import { hapticSelect } from '../lib/telegram';
import { ShowcaseLightbox, type LightboxItem } from './ShowcaseLightbox';
import '../styles/kharkiv-presentation.css';

interface AboutTabProps {
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  updatedAt?: string;
}

const BASE = `${import.meta.env.BASE_URL}showcase/`;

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
    tab: 'Денна салонна',
    muted: 'Денна версія',
    bright: 'для панелей салону.',
    text: 'Світлий варіант зберігає чисту 60-градусну геометрію та актуальну топоніміку міста — «Вокзальна», «Левада», «Заводська», «Ярослава Мудрого», «Салтівська».',
  },
  {
    tab: 'Віконна темна',
    muted: 'Одна схема для салону',
    bright: 'й темного скла в тунелі.',
    text: 'У віконній темній версії кожна гілка має тонку білу обводку, щоб кольори ліній залишались безпомилково контрастними на склі на фоні темного тунелю.',
  },
  {
    tab: 'Блок безпеки',
    muted: 'Фокус на людяність:',
    bright: 'укриття й блекаути.',
    text: 'Прямо на схемі інтегровано чітку пам’ятку для Харкова: укриття під час повітряної тривоги, питна вода, термопоти, підігрів дитячого харчування та зарядка гаджетів.',
  },
];

const LOBBY_CHAPTERS = [
  {
    tab: 'Повний кадр',
    transform: 'scale(1) translate(0%, 0%)',
    muted: 'Вестибюльна схема:',
    bright: 'інший сценарій читання.',
    text: 'На відміну від лаконічної салонної версії, вестибюльна схема розрахована на спокійне планування поїздки: вона об’єднує карту метро з міським контекстом, наземним транспортом і розширеною довідкою.',
  },
  {
    tab: 'Парки і пам’ятки',
    transform: 'scale(2.05) translate(16%, 4%)',
    muted: 'Міський контекст:',
    bright: 'парки, річки та пам’ятки.',
    text: 'На відміну від салонної схеми, тут додано делікатну географічну підкладку — річки Лопань і Харків, Центральний парк, Саржин Яр, Сад Шевченка та знакові будівлі, що допомагають миттєво співвіднести станцію з містом.',
  },
  {
    tab: 'Список станцій',
    transform: 'scale(1.75) translate(-22%, 5%)',
    muted: 'Список станцій:',
    bright: 'іконки та наземний транспорт.',
    text: 'Права колонка поєднує два завдання: біля кожної станції винесено маршрути трамваїв і тролейбусів, а також чинні піктограми самого метрополітену — я вважаю їх візуальним рудиментом, але знайшов спосіб охайно вписати їх у довідник у кольорах ліній.',
  },
  {
    tab: 'Нижня панель',
    transform: 'scale(1.62) translate(0%, -31%)',
    muted: 'Нижня панель:',
    bright: 'легенда, контакти та QR.',
    text: 'Уся службова навігація згрупована внизу стенду: умовні позначення пересадок, інклюзивності й терміналів, графік роботи 5:30–22:00, контакти метрополітену та QR-код актуального розкладу руху.',
  },
];

const DOOR_CHAPTERS = [
  {
    tab: 'Лінія 1 · ХЗЛ',
    aura: 'rgba(211, 44, 51, 0.24)',
    src: `${BASE}strip-hzl-2.webp`,
    muted: 'Наддверна навігація:',
    bright: 'Холодногірсько-Заводська.',
    text: 'Лінійна схема на білому тлі на всю ширину дверей: 13 станцій, чіткі вертикалі пересадок та номери трамваїв, тролейбусів і вокзалів під кожною зупинкою.',
  },
  {
    tab: 'Лінія 2 · Салтівська',
    aura: 'rgba(13, 121, 175, 0.26)',
    src: `${BASE}strip-sl-1.webp`,
    muted: 'Салтівська лінія',
    bright: 'у чистому ритмі.',
    text: '8 станцій від «Салтівської» до «Історичного музею» з миттєво зчитуваними вузлами переходу на Олексіївську та Холодногірсько-Заводську лінії.',
  },
  {
    tab: 'Лінія 3 · Олексіївська',
    aura: 'rgba(0, 145, 77, 0.24)',
    src: `${BASE}strip-al-1.webp`,
    muted: 'Олексіївська лінія:',
    bright: 'від «Перемоги» до «Метробудівників».',
    text: '9 станцій із вузлами переходу «Держпром / Університет» і «Метробудівників / Спортивна». Усі три наддверні схеми витримані в єдиній пропорційній висоті.',
  },
  {
    tab: 'Силуети Харкова',
    aura: 'rgba(130, 168, 190, 0.16)',
    src: `${BASE}strip-al-1.webp`,
    muted: 'Архітектурні',
    bright: 'силуети Харкова.',
    text: 'У верхньому фризі наддверних схем розміщено білі векторні силуети знакових пам’яток міста — від Саржиного Яру та Держпрому до Благовіщенського собору, Будинку зі шпилем і стадіону «Металіст».',
  },
];

const TRAIN_SLIDES = [
  {
    tab: 'Лінія 1 · Еж3',
    color: '#D32C33',
    label: 'Холодногірсько-Заводська лінія · Вагон Еж3',
    src: `${BASE}car-ezh3.webp`,
  },
  {
    tab: 'Лінія 2 · 81-7036',
    color: '#0D79AF',
    label: 'Салтівська лінія · Вагон 81-7036',
    src: `${BASE}car-817036.webp`,
  },
  {
    tab: 'Лінія 3 · 81-718.2',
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
    a: 'Для Харкова метро — це щоденне надійне укриття. Пам’ятка про укриття на станціях, питну воду, термопоти, підігрів дитячого харчування та підзарядку гаджетів робить навігацію по-справжньому корисною для містян.',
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

/** Static procedural Bayer halftone wave canvas (0% ongoing GPU cost on mobile) */
function StaticBayerDither({ mode }: { mode: 'hero' | 'footer' }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bayer4 = [
      [0, 8, 2, 10],
      [12, 4, 14, 6],
      [3, 11, 1, 9],
      [15, 7, 13, 5],
    ];

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);

      const cell = 6;
      const cols = Math.ceil(w / cell);
      const rows = Math.ceil(h / cell);
      for (let y = 0; y < rows; y++) {
        const ny = y / rows;
        for (let x = 0; x < cols; x++) {
          const nx = x / cols;
          const wave =
            mode === 'hero'
              ? Math.max(
                  0,
                  1 - Math.abs(ny - (0.68 + 0.14 * Math.sin(nx * 5.2) + 0.08 * Math.cos(nx * 9.5))) * 4.4
                ) *
                (0.35 + 0.65 * nx)
              : Math.max(0, 1 - Math.max(0, 0.62 + 0.12 * Math.sin(nx * 6.0) - ny) * 2.8) * 0.62;
          const threshold = (bayer4[y & 3][x & 3] + 0.5) / 16;
          if (wave > threshold) {
            let fill = 'rgba(220, 228, 236, 0.24)';
            if (nx < 0.33 && wave > 0.55) fill = 'rgba(211, 44, 51, 0.34)';
            else if (nx >= 0.33 && nx < 0.66 && wave > 0.55) fill = 'rgba(13, 121, 175, 0.34)';
            else if (nx >= 0.66 && wave > 0.55) fill = 'rgba(0, 145, 77, 0.34)';
            ctx.fillStyle = fill;
            ctx.fillRect(x * cell, y * cell, 2.2, 2.2);
          }
        }
      }
    };

    draw();
  }, [mode]);

  return <canvas ref={canvasRef} className="kh-dither" aria-hidden="true" />;
}

export function AboutTab({ themeMode, onChangeTheme, updatedAt }: AboutTabProps) {
  const [morphVal, setMorphVal] = useState<number>(0);
  const [carStep, setCarStep] = useState<number>(0);
  const [lobbyStep, setLobbyStep] = useState<number>(0);
  const [doorStep, setDoorStep] = useState<number>(0);
  const [trainStep, setTrainStep] = useState<number>(0);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);

  const heroSectionRef = useRef<HTMLElement | null>(null);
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

  // Exact SVG morph geometry inside normalized 400x384 coordinate box
  const morphGeometry = useMemo(() => {
    const p = morphVal / 100;
    const morphT = smoothstep((p - 0.08) / 0.84);
    const cartoOpacity = 1 - smoothstep((p - 0.04) / 0.28);
    const lobbyOpacity = smoothstep((p - 0.68) / 0.26);
    const vecIn = smoothstep((p - 0.02) / 0.14);
    const vecOut = 1 - smoothstep((p - 0.8) / 0.18);
    const vecOpacity = vecIn * vecOut;

    const vw = 400;
    const vh = 384;
    const cartoW = vw;
    const cartoH = vw / (2000 / 1415);
    const cartoX = 0;
    const cartoY = (vh - cartoH) / 2;

    const lobbySide = vh - 16;
    const lobbyX = (vw - lobbySide) / 2;
    const lobbyY = 8;

    const interp = (key: 'red' | 'blue' | 'green') => {
      const g = LINES_GEO[key];
      const s = LINES_SCHEM[key];
      return g.map((gp, i) => {
        const sp = s[i];
        return [
          lerp(cartoX + gp[0] * cartoW, lobbyX + sp[0] * lobbySide, morphT),
          lerp(cartoY + gp[1] * cartoH, lobbyY + sp[1] * lobbySide, morphT),
        ];
      });
    };

    const hubs = HUB_COORDS.map((h) => ({
      cx: lerp(cartoX + h.geo[0] * cartoW, lobbyX + h.schem[0] * lobbySide, morphT),
      cy: lerp(cartoY + h.geo[1] * cartoH, lobbyY + h.schem[1] * lobbySide, morphT),
    }));

    const triCxPct = ((lobbyX + ((0.568 + 0.355 + 0.556) / 3) * lobbySide) / vw) * 100;
    const triCyPct = ((lobbyY + ((0.356 + 0.462 + 0.595) / 3) * lobbySide) / vh) * 100;

    return {
      cartoOpacity,
      lobbyOpacity,
      vecOpacity,
      dRed: buildSmoothPath(interp('red')),
      dBlue: buildSmoothPath(interp('blue')),
      dGreen: buildSmoothPath(interp('green')),
      hubs,
      triCxPct,
      triCyPct,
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

  const activeCar = CAR_CHAPTERS[carStep];
  const activeLobby = LOBBY_CHAPTERS[lobbyStep];
  const activeDoor = DOOR_CHAPTERS[doorStep];
  const activeTrain = TRAIN_SLIDES[trainStep];

  return (
    <div className="kh-site">
      {/* 0. INTRO SLIDE — ABOUT «ВЧАСНО» BOT & MINI APP */}
      <section className="kh-intro-slide" aria-label="Про бота та мінідодаток Вчасно">
        <div className="kh-intro-glow" aria-hidden="true" />
        <div className="kh-frame">
          <div className="kh-intro-brand">
            <div className="kh-intro-logo">
              <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Вчасно" />
            </div>
            <div className="kh-intro-tag">
              <span className="kh-intro-name">Вчасно · @vchasno_khmetro_bot</span>
              <span className="kh-intro-sub">Telegram Mini App · Харківський метрополітен</span>
            </div>
          </div>

          <h1 className="kh-display">
            <span className="kh-muted">Розумний планувальник</span>
            <br />
            <span className="kh-bright">поїздок «Вчасно».</span>
          </h1>

          <p className="kh-lead">
            Бот і мінідодаток розраховують точний час поїздки метрополітеном за офіційним графіком
            — щоб ви знали, о котрій виходити та приїжджали на місце без зайвого очікування.
          </p>

          <div className="kh-intro-features">
            <div className="kh-intro-feat">
              <div className="kh-feat-k">Планувальник</div>
              <div className="kh-feat-v">Розрахунок до часу прибуття чи виїзду</div>
            </div>
            <div className="kh-intro-feat">
              <div className="kh-feat-k">Жива схема</div>
              <div className="kh-feat-v">Рух поїздів у реальному часі за графіком</div>
            </div>
            <div className="kh-intro-feat">
              <div className="kh-feat-k">30 станцій</div>
              <div className="kh-feat-v">Найближчі поїзди, трамваї, тролейбуси, фото</div>
            </div>
            <div className="kh-intro-feat">
              <div className="kh-feat-k">Нагадування</div>
              <div className="kh-feat-v">Сповіщення у чат перед виходом (+5 хв)</div>
            </div>
          </div>

          <div className="kh-intro-bridge">
            <strong>«Вчасно» — це частина більшого дизайн-проєкту.</strong> Мінідодаток створено у
            візуальній системі ініціативного концепту нової навігації Харківського метрополітену.
            Нижче можна детально ознайомитись із самим проєктом.
          </div>

          <button
            type="button"
            className="kh-intro-cta"
            onClick={() => {
              hapticSelect();
              heroSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          >
            <span>Ознайомитись із проєктом</span>
            <ArrowDown size={14} />
          </button>
        </div>
      </section>

      {/* 1. ORIGINAL HERO (bltmf/kharkiv-metro) */}
      <section ref={heroSectionRef} className="kh-hero" aria-label="Вступ до концепту навігації">
        <StaticBayerDither mode="hero" />
        <div className="kh-hero-map" aria-hidden="true">
          <img src={`${BASE}map-dark.webp`} alt="" />
        </div>
        <div className="kh-hero-vignette" aria-hidden="true" />

        <div className="kh-hero-body">
          <div className="kh-frame">
            <div className="kh-brand-tri" aria-hidden="true">
              <span style={{ background: 'var(--kh-red)' }} />
              <span style={{ background: 'var(--kh-blue)' }} />
              <span style={{ background: 'var(--kh-green)' }} />
            </div>

            <h2 className="kh-display">
              <span className="kh-muted">Нова навігація</span>
              <br />
              <span className="kh-bright">Харківського метро.</span>
            </h2>
            <p className="kh-lead">
              Ініціативний концепт єдиної візуальної мови для вестибюлів, салонів і дверей вагонів —
              3 лінії, 30 станцій та актуальна географія міста в одній безперервній системі.
            </p>
          </div>
        </div>
      </section>

      {/* SPEC STRIP */}
      <div className="kh-spec-strip" aria-label="Ключові параметри проєкту">
        <div className="kh-frame">
          <div className="kh-spec-grid">
            <div className="kh-spec-cell">
              <div className="kh-spec-k">Типографіка</div>
              <div className="kh-spec-v">Montserrat · UKR / ENG</div>
            </div>
            <div className="kh-spec-cell">
              <div className="kh-spec-k">Дизайн</div>
              <div className="kh-spec-v">Тимофій Б. (bl.tmf) · 2026</div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. GRAPHIC VECTOR LINE MORPH: CARTOGRAPHY -> LOBBY 60° SQUARE */}
      <section className="kh-sec-morph" aria-label="Від географії міста до чистої геометрії 60°">
        <div className="kh-morph-stage">
          <div
            className="kh-morph-carto-bg"
            style={{ opacity: morphGeometry.cartoOpacity }}
            aria-hidden="true"
          />
          <img
            src={`${BASE}map-carto.jpg`}
            alt="Картографічна схема Харківського метрополітену з реальним трасуванням ліній"
            className="kh-morph-img"
            style={{ opacity: morphGeometry.cartoOpacity }}
            loading="lazy"
          />
          <img
            src={`${BASE}map-lobby-core.webp`}
            alt="Квадрат вестибюльної схеми на 60-градусній сітці"
            className="kh-morph-img kh-morph-core"
            style={{ opacity: morphGeometry.lobbyOpacity }}
            loading="lazy"
          />
          <div
            className="kh-morph-reticle"
            style={
              {
                '--cx': `${morphGeometry.triCxPct.toFixed(1)}%`,
                '--cy': `${morphGeometry.triCyPct.toFixed(1)}%`,
              } as React.CSSProperties
            }
            aria-hidden="true"
          />
          <svg
            className="kh-morph-svg"
            viewBox="0 0 400 384"
            style={{ opacity: morphGeometry.vecOpacity }}
            aria-hidden="true"
          >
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
                strokeWidth="2.5"
              />
            ))}
          </svg>
        </div>

        <div className="kh-morph-hud">
          <div className="kh-morph-hud-top">
            <span className="kh-morph-status">
              {morphVal < 25
                ? 'Реальне трасування · центр зміщено'
                : morphVal < 85
                  ? 'Трансформація ліній у сітку 60°...'
                  : 'Сітка 60° · трикутник у центрі'}
            </span>
            <button
              type="button"
              className="kh-chip on-light is-active"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={() => {
                hapticSelect();
                animateMorphTo(morphVal < 50 ? 100 : 0);
              }}
            >
              <Play size={11} fill="currentColor" />
              {morphVal < 50 ? 'У сітку 60°' : 'У географію'}
            </button>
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
            className="kh-morph-range"
            aria-label="Перехід від географії до 60-градусної сітки"
          />
        </div>

        <div className="kh-frost-bottom">
          {morphVal < 48 ? (
            <>
              <h2 className="kh-stage-h">
                <span className="kh-muted">Від географії міста</span>
                <br />
                <span className="kh-bright">до чистої геометрії 60°.</span>
              </h2>
              <p>
                Географічний центр Харкова зміщений відносно фактичного центру міста. Через це
                пересадковий трикутник ліній на всіх стандартних схемах опиняється не по центру й
                порушує композиційний баланс.
              </p>
            </>
          ) : (
            <>
              <h2 className="kh-stage-h">
                <span className="kh-muted">60-градусна сітка</span>
                <br />
                <span className="kh-bright">повертає вузол у центр.</span>
              </h2>
              <p>
                Саме цю проблему вирішує 60-градусна сітка: під час переходу лінії плавно
                випрямляються з реального трасування у рівносторонній трикутник пересадок у центрі
                композиції, зберігаючи впізнавану географію Харкова.
              </p>
            </>
          )}
        </div>
      </section>

      {/* 3. CABIN & TUNNEL GLASS */}
      <section
        className={`kh-sec-car ${carStep === 0 ? 'is-day' : ''} ${
          carStep === 2 ? 'is-shelter' : ''
        }`}
        aria-label="Схема для салону й темного скла в тунелі"
      >
        <div
          className="kh-car-stage"
          {...makeSwipeHandlers(carStep, CAR_CHAPTERS.length - 1, setCarStep)}
        >
          <div className="kh-car-layer kh-car-dark">
            <img
              src={`${BASE}map-dark.webp`}
              alt="Темна віконна схема Харківського метрополітену"
              className="kh-car-img"
              loading="lazy"
            />
          </div>
          <div className="kh-car-layer kh-car-light">
            <img
              src={`${BASE}map-light.webp`}
              alt="Світла салонна схема Харківського метрополітену"
              className="kh-car-img"
              loading="lazy"
            />
          </div>

          <button
            type="button"
            className={`kh-expand-btn ${carStep === 0 ? 'on-light' : ''}`}
            onClick={() => {
              hapticSelect();
              setLightbox({
                src: carStep === 0 ? `${BASE}map-light.webp` : `${BASE}map-dark.webp`,
                title: carStep === 0 ? 'Денна салонна схема' : 'Темна віконна схема',
                bg: carStep === 0 ? '#ffffff' : '#000000',
              });
            }}
            aria-label="Відкрити схему на весь екран"
          >
            <Maximize2 size={15} />
          </button>
        </div>

        <div className="kh-car-panel">
          <div className="kh-hud-bar">
            {CAR_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.tab}
                type="button"
                className={`kh-chip ${carStep === 0 ? 'on-light' : ''} ${
                  carStep === idx ? 'is-active' : ''
                }`}
                onClick={() => {
                  hapticSelect();
                  setCarStep(idx);
                }}
              >
                {ch.tab}
              </button>
            ))}
          </div>

          <div className={`kh-frost ${carStep === 0 ? 'is-light' : ''}`}>
            <h2 className="kh-stage-h">
              <span className="kh-muted">{activeCar.muted}</span>
              <br />
              <span className="kh-bright">{activeCar.bright}</span>
            </h2>
            <p>{activeCar.text}</p>
          </div>
        </div>
      </section>

      {/* 4. LOBBY MAP (4 CHAPTERS) */}
      <section className="kh-sec-lobby" aria-label="Вестибюльна схема">
        <div
          className="kh-lobby-stage"
          {...makeSwipeHandlers(lobbyStep, LOBBY_CHAPTERS.length - 1, setLobbyStep)}
        >
          <div className="kh-lobby-plane" style={{ transform: activeLobby.transform }}>
            <img
              src={`${BASE}map-lobby.webp`}
              alt="Вестибюльна схема Харківського метрополітену"
              loading="lazy"
            />
          </div>

          <button
            type="button"
            className="kh-expand-btn on-light"
            onClick={() => {
              hapticSelect();
              setLightbox({
                src: `${BASE}map-lobby.webp`,
                title: 'Вестибюльна схема (1:1)',
                bg: '#fdfdf3',
              });
            }}
            aria-label="Роздивитися вестибюльну схему"
          >
            <Maximize2 size={15} />
          </button>
        </div>

        <div className="kh-lobby-panel">
          <div className="kh-hud-bar">
            {LOBBY_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.tab}
                type="button"
                className={`kh-chip on-light ${lobbyStep === idx ? 'is-active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  setLobbyStep(idx);
                }}
              >
                {ch.tab}
              </button>
            ))}
          </div>

          <div className="kh-frost is-light">
            <h2 className="kh-stage-h">
              <span className="kh-muted">{activeLobby.muted}</span>
              <br />
              <span className="kh-bright">{activeLobby.bright}</span>
            </h2>
            <p>{activeLobby.text}</p>
          </div>
        </div>
      </section>

      {/* 5. ABOVE-DOOR STRIPS + ARCHITECTURAL SKYLINE */}
      <section className="kh-sec-doors" aria-label="Наддверні схеми у вагонах">
        <div
          className="kh-doors-aura"
          style={{
            background: `radial-gradient(ellipse 80% 55% at 50% 58%, ${activeDoor.aura}, transparent 72%)`,
          }}
          aria-hidden="true"
        />

        <div className="kh-frame kh-doors-head">
          <h2 className="kh-stage-h">
            <span className="kh-muted">{activeDoor.muted}</span>
            <br />
            <span className="kh-bright">{activeDoor.bright}</span>
          </h2>
          <p>{activeDoor.text}</p>
        </div>

        <div className="kh-doors-ribbon-wrap">
          {doorStep < 3 ? (
            <div className="kh-doors-scroll" key={`door-${doorStep}`}>
              <img
                src={activeDoor.src}
                alt={`Наддверна схема: ${activeDoor.bright}`}
                className="kh-door-img"
                loading="lazy"
              />
            </div>
          ) : (
            <div className="kh-doors-scroll is-skyline" key="door-skyline">
              <img
                src={`${BASE}strip-al-1.webp`}
                alt="Наддверна схема Олексіївської лінії"
                className="kh-skyline-img"
                loading="lazy"
              />
              <img
                src={`${BASE}strip-hzl-2.webp`}
                alt="Наддверна схема Холодногірсько-Заводської лінії"
                className="kh-skyline-img"
                loading="lazy"
              />
            </div>
          )}

          <button
            type="button"
            className="kh-expand-btn"
            style={{ top: 10 }}
            onClick={() => {
              hapticSelect();
              setLightbox({
                src: activeDoor.src,
                title: `${activeDoor.muted} ${activeDoor.bright}`,
                bg: '#06080a',
              });
            }}
            aria-label="Відкрити наддверну схему"
          >
            <Maximize2 size={15} />
          </button>
        </div>

        <div className="kh-frame kh-doors-foot">
          <span className="kh-scroll-cue">Прокрутіть схему горизонтально →</span>
          <div className="kh-hud-bar">
            {DOOR_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.tab}
                type="button"
                className={`kh-chip ${doorStep === idx ? 'is-active' : ''}`}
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
      </section>

      {/* 6. ARCHITECTURAL ENVIRONMENT — TILED WALL LOBBY + 3-TRAIN INTERIORS */}
      <section aria-label="У просторі станцій і вагонів">
        <div className="kh-env-lobby">
          <div
            className="kh-wall-frame"
            onClick={() => {
              hapticSelect();
              setLightbox({
                src: `${BASE}map-lobby.webp`,
                title: 'Вестибюльна схема у рамці на стіні',
                bg: '#fdfdf3',
              });
            }}
          >
            <img
              src={`${BASE}map-lobby.webp`}
              alt="Вестибюльна схема у квадратній рамці на стіні"
              loading="lazy"
            />
            <div className="kh-wall-sheen" aria-hidden="true" />
            <div className="kh-wall-hint">Торкніться для огляду · до 360%</div>
          </div>

          <div className="kh-frost">
            <h2 className="kh-stage-h">
              <span className="kh-muted">У просторі станції:</span>
              <br />
              <span className="kh-bright">квадратна рамка на стіні.</span>
            </h2>
            <p>
              Квадратний формат 1:1 у настінній рамці працює як спокійний центр орієнтації перед
              спуском на платформу. Торкніться схеми, щоб роздивитися деталі у збільшенні.
            </p>
          </div>
        </div>

        <div className="kh-env-trains">
          <div
            className="kh-train-viewport"
            {...makeSwipeHandlers(trainStep, TRAIN_SLIDES.length - 1, setTrainStep)}
          >
            <div
              className="kh-train-track"
              style={{ transform: `translate3d(-${trainStep * 100}%, 0, 0)` }}
            >
              {TRAIN_SLIDES.map((tr) => (
                <div key={tr.tab} className="kh-train-slide">
                  <img src={tr.src} alt={tr.label} loading="lazy" />
                </div>
              ))}
            </div>

            <button
              type="button"
              className="kh-expand-btn"
              onClick={() => {
                hapticSelect();
                setLightbox({
                  src: activeTrain.src,
                  title: activeTrain.label,
                  bg: '#07090b',
                });
              }}
              aria-label="Відкрити фото салону"
            >
              <Maximize2 size={15} />
            </button>
          </div>

          <div className="kh-train-panel">
            <div className="kh-frost">
              <h2 className="kh-stage-h">
                <span className="kh-muted">У салоні поїзда:</span>
                <br />
                <span className="kh-bright">двері та темне вікно.</span>
              </h2>
              <div className="kh-train-meta">
                <span
                  className="kh-train-dot"
                  style={{ background: activeTrain.color }}
                  aria-hidden="true"
                />
                <span>{activeTrain.label}</span>
              </div>
            </div>

            <div className="kh-hud-bar">
              {TRAIN_SLIDES.map((tr, idx) => (
                <button
                  key={tr.tab}
                  type="button"
                  className={`kh-chip ${trainStep === idx ? 'is-active' : ''}`}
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
        </div>
      </section>

      {/* 7. DESIGN RATIONALE ACCORDION */}
      <section className="kh-sec-faq" aria-label="Логіка рішень у деталях">
        <div className="kh-frame">
          <h2 className="kh-stage-h">
            <span className="kh-muted">Логіка рішень</span>
            <br />
            <span className="kh-bright">у деталях.</span>
          </h2>
          <p className="kh-lead" style={{ marginTop: 10 }}>
            Короткі відповіді про геометрію 60°, піктограми метрополітену та адаптацію під Харків.
          </p>

          <div className="kh-faq-list">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className={`kh-faq-item ${isOpen ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="kh-faq-btn"
                    onClick={() => {
                      hapticSelect();
                      setOpenFaq(isOpen ? -1 : idx);
                    }}
                  >
                    <span>{item.q}</span>
                    <span className="kh-faq-plus" aria-hidden="true">
                      +
                    </span>
                  </button>
                  <div className={`collapse-grid ${isOpen ? 'open' : ''}`}>
                    <div className="collapse-grid-inner">
                      <p className="kh-faq-ans">{item.a}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. MONUMENTAL WORDMARK FOOTER */}
      <footer className="kh-footer">
        <StaticBayerDither mode="footer" />

        <div className="kh-frame">
          <div className="kh-footer-grid">
            <div>
              <div className="kh-f-k">Автор концепту</div>
              <div className="kh-f-v">Тимофій Б. (bl.tmf)</div>
              <div className="kh-f-s">Графічний і бренд-дизайнер · 8 років досвіду</div>
            </div>
            <div>
              <div className="kh-f-k">Інструменти</div>
              <div className="kh-f-v">Illustrator · Photoshop</div>
              <div className="kh-f-s">Figma · Montserrat</div>
            </div>
            <div>
              <div className="kh-f-k">Портфоліо</div>
              <div className="kh-f-v">
                <a
                  className="kh-f-link"
                  href="https://www.behance.net/bl-tmf"
                  target="_blank"
                  rel="noreferrer"
                >
                  behance.net/bl-tmf
                </a>
              </div>
              <div className="kh-f-s">be.net/bl-tmf</div>
            </div>
            <div>
              <div className="kh-f-k">Зв’язок</div>
              <div className="kh-f-v">
                <a
                  className="kh-f-link"
                  href="https://www.instagram.com/bl.tmf/"
                  target="_blank"
                  rel="noreferrer"
                >
                  @bl.tmf
                </a>{' '}
                ·{' '}
                <a
                  className="kh-f-link"
                  href="https://t.me/BLTMF"
                  target="_blank"
                  rel="noreferrer"
                >
                  Telegram
                </a>
              </div>
              <div className="kh-f-s">Харків, Україна · 2026</div>
            </div>
          </div>
        </div>

        <div className="kh-wordmark-stage">
          <div className="kh-wordmark-text" aria-hidden="true">
            ХАРКІВ
          </div>
        </div>

        <div className="kh-horizon-tri" aria-hidden="true">
          <span style={{ background: 'var(--kh-red)' }} />
          <span style={{ background: 'var(--kh-blue)' }} />
          <span style={{ background: 'var(--kh-green)' }} />
        </div>

        <div className="kh-build-stamp">
          ХАРКІВСЬКИЙ МЕТРОПОЛІТЕН · ІНІЦІАТИВНИЙ КОНЦЕПТ НАВІГАЦІЇ · ТИМОФІЙ Б. (BL.TMF)
        </div>

        {/* Compact editorial app theme & schedule bar */}
        <div className="kh-app-bar">
          <div className="kh-app-bar-row">
            <span className="kh-app-bar-label">Тема «Вчасно»</span>
            <div className="kh-theme-pair">
              <button
                type="button"
                className={`kh-theme-btn ${themeMode === 'light' ? 'is-active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  onChangeTheme('light');
                }}
              >
                <Sun size={13} />
                Світла
              </button>
              <button
                type="button"
                className={`kh-theme-btn ${themeMode === 'dark' ? 'is-active' : ''}`}
                onClick={() => {
                  hapticSelect();
                  onChangeTheme('dark');
                }}
              >
                <Moon size={13} />
                Темна
              </button>
            </div>
          </div>

          <div className="kh-source-stamp">
            Розклад синхронізовано з metro.kharkiv.ua (оновлено {formattedDate}). У зв’язку з
            воєнним станом можливі оперативні зміни у графіку руху. Незалежний авторський проєкт.
          </div>
        </div>
      </footer>

      <ShowcaseLightbox item={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}
