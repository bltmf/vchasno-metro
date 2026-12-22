import { Compass, ExternalLink, Info, Moon, Monitor, Sun } from 'lucide-react';
import type { ThemeMode } from '../types';
import { hapticSelect } from '../lib/telegram';

interface AboutTabProps {
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  updatedAt?: string;
}

export function AboutTab({ themeMode, onChangeTheme, updatedAt }: AboutTabProps) {
  const formattedDate = updatedAt
    ? new Date(updatedAt).toLocaleDateString('uk-UA', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '—';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Concept showcase card */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'var(--accent-soft)',
              color: 'var(--accent-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Compass size={20} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>Нова навігація метро Харкова</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Авторський дизайн-проєкт · @BLTMF
            </div>
          </div>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: 13.5, lineHeight: 1.48, color: 'var(--text-secondary)' }}>
          «Вчасно» створено у візуальній системі концепту оновленої навігації Харківського
          метрополітену: чиста геометрія ліній, тепла палітра, власні піктограми для кожної з 30
          станцій, інклюзивність та зручні пересадки на наземний транспорт.
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a
            href="https://t.me/BLTMF"
            target="_blank"
            rel="noreferrer"
            className="chip-btn"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
            }}
          >
            Автор проєкту (@BLTMF)
            <ExternalLink size={13} />
          </a>
        </div>
      </div>

      {/* Theme switcher card */}
      <div className="card">
        <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 10 }}>Тема оформлення</div>
        <div
          className="pill-toggle"
          style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}
        >
          {(
            [
              { id: 'light', label: 'Світла', Icon: Sun },
              { id: 'dark', label: 'Темна', Icon: Moon },
              { id: 'system', label: 'Системна', Icon: Monitor },
            ] as const
          ).map(({ id, label, Icon }) => (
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
                padding: '8px 6px',
              }}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Schedule status & disclaimer */}
      <div className="card" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
          <Info size={15} />
          Джерело розкладу та застереження
        </div>
        <div>
          Графіки синхронізовано з офіційним сайтом КП «Харківський метрополітен» (
          <code>metro.kharkiv.ua</code>). Оновлено: <strong>{formattedDate}</strong>.
        </div>
        <div style={{ marginTop: 8 }}>
          У зв’язку з воєнним станом можливі оперативні зміни у графіку руху поїздів із незалежних
          від метрополітену причин. Додаток є незалежним авторським проєктом.
        </div>
      </div>
    </div>
  );
}
