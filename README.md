<div align="center">

<img src="public/logo.png" alt="Вчасно — Метро Харків" width="84" height="84" />

# Вчасно · Метро Харків

**Telegram Mini App і бот для точного планування поїздок у Харківському метрополітені**  
*Розрахунок маршруту від часу прибуття або виїзду · Live-поїзди на схемі · Нагадування у чат 24/7*

[![Telegram Bot](https://img.shields.io/badge/Telegram-@vchasno__khmetro__bot-26A5E4?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/vchasno_khmetro_bot)
[![Live App](https://img.shields.io/badge/Mini_App-GitHub_Pages-181717?style=for-the-badge&logo=github&logoColor=white)](https://bltmf.github.io/vchasno-metro/)
[![Design Concept](https://img.shields.io/badge/Концепт_навігації-kharkiv--metro-D32C33?style=for-the-badge)](https://github.com/bltmf/kharkiv-metro)

![React 19](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers_+_Durable_Objects-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Daily Sync](https://img.shields.io/badge/Schedule_Sync-Daily_GitHub_Actions-00914D?style=flat-square&logo=githubactions&logoColor=white)

</div>

---

## Про проєкт

**«Вчасно»** допомагає приїжджати у потрібне місце рівно на призначений час — без ручного звіряння таблиць і зайвого очікування на платформі. Замість приблизних середніх інтервалів планувальник рахує маршрути за **офіційним похвилинним розкладом** [metro.kharkiv.ua](https://www.metro.kharkiv.ua/hkrafiky-krukhu-poizdiv/) для буднів та вихідних.

Мінідодаток створений у візуальній системі ініціативного дизайн-концепту нової навігації Харківського метрополітену ([bltmf/kharkiv-metro](https://github.com/bltmf/kharkiv-metro)) — з фірмовою вертикальною векторною схемою, піктограмами станцій та вбудованою мобільною презентацією проєкту.

---

## Основні можливості

### 1. Планувальник поїздок («Спланувати»)
- **Два взаємовиключні режими (`АБО`):** розрахунок від заданого часу виїзду або **зворотний розрахунок до точного часу прибуття** на кінцеву станцію.
- **Альтернативи рейсів:** швидке перемикання свайпами між варіантами *«Раніше»*, *«Оптимально»* та *«Наступний»*.
- **Розумна маршрутизація:**
  - враховує реальний час пішого переходу на пересадках (*Історичний музей ↔ Майдан Конституції — 2 хв*, *Університет ↔ Держпром — 3 хв*, *Спортивна ↔ Метробудівників — 4 хв*);
  - автоматично підказує, якщо маршрут із двома пересадками (наприклад, через Салтівську лінію) виходить швидшим за одну пересадку;
  - коректно обробляє пересадочні вузли без зайвих кіл і попереджає про закриття входу до вестибюлів о `22:00`;
  - усі розрахунки прив’язані до **київського часу (`Europe/Kiev`)** незалежно від часового поясу пристрою.
- **Нагадування перед виходом:** вибір інтервалу (`1–120 хв`) кінетичним барабаном + опція **подвійного нагадування (+5 хв «час збиратися»)**, редагування та скасування з мінідодатка або чату.
- **Збереження стану** у `localStorage` + `Telegram CloudStorage` і перемикання світлої / темної теми (Liquid Glass, Montserrat).

### 2. Інтерактивна схема метро («Схема»)
- **Векторна вертикальна схема** на 3 лінії й 30 станцій із плавною анімацією прокладання маршруту та підсвічуванням активних станцій.
- **Live-Поїзди:** відображення орієнтовного руху поїздів уздовж ліній у реальному часі за чинним графіком (включно з пізніми пересадочними рейсами після 22:00).
- **Картка станції (подвійний тап):**
  - найближчі поїзди в обох напрямках та повний розклад по годинах;
  - офіційне фото станції та піктограма з вестибюльної схеми;
  - маршрути трамваїв, тролейбусів, поруч розташовані автостанції, вокзали та пам’ятки;
  - горизонтальний свайп між сусідніми станціями вздовж лінії.

### 3. Презентація дизайн-концепту («Про проєкт»)
- Адаптована мобільна версія презентації нової навігації Харківського метрополітену:
  - інтерактивний векторний морфінг від географії міста до 60-градусної сітки;
  - салонні (денна / віконна темна), вестибюльна та наддверні схеми ліній;
  - огляд інтеграції в інтер’єри вагонів **Еж3**, **81-7036** та **81-718.2**;
  - повноекранний переглядач схем із нативним **вільним зумом двома пальцями** (до 600%).

### 4. Telegram-бот (`@vchasno_khmetro_bot`)
- **Надійні нагадування 24/7** на базі **Cloudflare Durable Object (SQLite)** з Alarm API, повторними спробами при 429/збоях мережі та лімітом до 5 активних нагадувань на користувача.
- **Керування прямо в чаті:** кнопка `❌ Скасувати нагадування` під підтвердженням та команда `/reminders` зі списком активних рейсів.
- **Система баг-репортів (`/bug`):** підтримка довгих текстів і мультифото-альбомів, антиспам-кулдаун 60 с, відповіді автора звичайним Reply у Telegram (текст і медіа) та модерація (`/ban`, `/unban`, `/banned`).

---

## Архітектура

```mermaid
flowchart LR
  Site["metro.kharkiv.ua<br/>(офіційні графіки)"] -->|щодня 03:00 UTC| GHA["GitHub Actions<br/>fetch-schedule.mjs + валідація"]
  GHA -->|schedule.json + build| GHP["GitHub Pages<br/>React 19 + Vite Mini App"]
  TG["Telegram Client<br/>(iOS / Android / Desktop)"] <-->|WebApp SDK + initData| GHP
  GHP <-->|POST /api/reminders| CFW["Cloudflare Worker<br/>HMAC + auth_date"]
  CFW <-->|SQLite + Alarm API| DO["Durable Object<br/>ReminderQueue"]
  CFW <-->|Users / Bug state / Bans| KV["Cloudflare KV"]
  DO -->|push у потрібну хвилину| BotAPI["Telegram Bot API"]
  CFW <-->|Webhook /start /reminders /bug| BotAPI
  BotAPI <--> TG
```

---

## Технологічний стек

| Шар | Технології |
| --- | --- |
| **Frontend (Mini App)** | React 19, TypeScript, Vite 6, Motion (`motion/react`), Lucide Icons, Telegram WebApp SDK |
| **Backend (Bot & Reminders)** | Cloudflare Workers, Durable Objects (SQLite Free + Alarm API), Cloudflare KV, Web Crypto HMAC-SHA256 |
| **Синхронізація даних & CI/CD** | Node.js ESM-скрипти, GitHub Actions (щоденний парсинг + перевірка повноти всіх 30 станцій + автодеплой на GitHub Pages) |
| **Дизайн і графіка** | Авторська 60°-навігація, SVG-вектор, Montserrat, адаптація під Telegram Fullscreen & safe-area |

---

## Структура репозиторію

```text
vchasno-metro/
├── .github/workflows/
│   └── sync-schedule.yml        # Щоденна синхронізація розкладу та автодеплой
├── public/
│   ├── data/schedule.json       # Актуальний розклад (3 лінії, 30 станцій, будні/вихідні)
│   ├── showcase/                # Оптимізовані візуали презентації навігації (.webp)
│   ├── logo.png
│   └── manifest.webmanifest
├── scripts/
│   ├── fetch-schedule.mjs       # Парсер metro.kharkiv.ua з автовиправленням одруківок і валідацією
│   ├── deploy-pages.mjs         # Публікація dist/ у гілку gh-pages
│   ├── prepare-vertical-map.mjs # Підготовка інтерактивних шарів вертикальної SVG-схеми
│   ├── extract-decorations.mjs  # Екстракція іконок терміналів та орієнтирів
│   └── extract-pictograms.mjs   # Екстракція 30 піктограм станцій
├── src/
│   ├── components/              # PlanTab, MapTab, AboutTab, DateTimeBlock, IosTimeWheel, ReminderModal, StationInfoModal, ShowcaseLightbox
│   ├── lib/                     # router.ts, liveTrains.ts, kyivTime.ts, reminders.ts, mapGeometry.ts, stationInfo.ts, telegram.ts
│   └── styles/                  # theme.css (Liquid Glass) + kharkiv-presentation.css (editorial)
└── worker/
    ├── reminder-worker.js       # HTTP API (/api/reminders) + Telegram Webhook (/start, /reminders, /bug, адмін-команди)
    ├── reminder-queue.js        # Durable Object ReminderQueue (SQLite + Alarm + атомарні альбоми)
    ├── reminder-text.js         # Форматування повідомлень нагадувань (київський час)
    ├── telegram.js              # Обгортка Telegram Bot API + escapeHtml
    └── wrangler.toml            # Конфігурація Cloudflare Worker, KV та міграції Durable Object
```

---

## Локальний запуск та деплой

### 1. Фронтенд (Mini App)

```bash
npm install
npm run dev              # локальний сервер розробки (http://localhost:5173)
npm run sync:schedule    # оновити public/data/schedule.json із metro.kharkiv.ua
npm run build            # перевірка TypeScript + production-збірка у dist/
npm run deploy           # збірка та публікація на GitHub Pages
```

### 2. Бекенд (Cloudflare Worker)

Секрети зберігаються виключно в Cloudflare Secrets і ніколи не потрапляють у Git:

```bash
npx wrangler secret put BOT_TOKEN -c worker/wrangler.toml
npx wrangler secret put WEBHOOK_SECRET -c worker/wrangler.toml
npx wrangler secret put ADMIN_CHAT_ID -c worker/wrangler.toml

npx wrangler deploy -c worker/wrangler.toml
```

Після першого деплою потрібно прив’язати webhook Telegram Bot API на `https://<your-worker>.workers.dev/webhook` із тим самим `secret_token` (`WEBHOOK_SECRET`).

---

## Автор та джерела

- **Ідея, дизайн навігації та проєкт:** Тимофій Б. (`bl.tmf`) — [GitHub](https://github.com/bltmf) · [Behance](https://www.behance.net/bl-tmf) · [@vchasno_khmetro_bot](https://t.me/vchasno_khmetro_bot)
- **Офіційний розклад і фотографії станцій:** КП «Харківський метрополітен» ([metro.kharkiv.ua](https://www.metro.kharkiv.ua/)). Усі права на фотографії станцій та офіційні графіки належать їхнім правовласникам.

> **Примітка:** «Вчасно» — незалежний ініціативний проєкт. У зв’язку з воєнним станом можливі оперативні зміни у графіку руху поїздів.
