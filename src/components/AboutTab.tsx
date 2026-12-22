import { motion } from 'motion/react';
import { Compass, ExternalLink, Info, Moon, Monitor, Sun } from 'lucide-react';
import type { ThemeMode } from '../types';
import { hapticSelect } from '../lib/telegram';

const LENS_SPRING = { type: 'spring' as const, stiffness: 450, damping: 34, mass: 0.75 };

interface AboutTabProps {
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  bufferMin: number;
  onChangeBuffer: (val: number) => void;
  updatedAt?: string;
}

export function AboutTab({
  themeMode,
  onChangeTheme,
  bufferMin,
  onChangeBuffer,
  updatedAt,
}: AboutTabProps) {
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
      <div className="glass-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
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

        <p
          style={{
            margin: '0 0 12px',
            fontSize: 13.5,
            lineHeight: 1.5,
            color: 'var(--text-secondary)',
          }}
        >
          «Вчасно» створено у візуальній системі концепту оновленої навігації Харківського
          метрополітену: чиста геометрія ліній, власні піктограми для кожної з 30 станцій,
          інклюзивність та зручні пересадки на наземний транспорт.
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a
            href="https://t.me/BLTMF"
            target="_blank"
            rel="noreferrer"
            className="chip-btn"
            style={{ textDecoration: 'none' }}
          >
            Автор проєкту (@BLTMF)
            <ExternalLink size={13} />
          </a>
        </div>
      </div>

      {/* Theme & Buffer settings */}
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>Тема оформлення</div>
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
            ).map(({ id, label, Icon }) => {
              const isActive = themeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={isActive ? 'active' : ''}
                  onClick={() => {
                    hapticSelect();
                    onChangeTheme(id);
                  }}
                >
                  {isActive && (
                    <motion.span
                      layoutId="about-theme-lens"
                      className="glass-lens"
                      transition={LENS_SPRING}
                    />
                  )}
                  <span
                    className="lens-content"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                    }}
                  >
                    <Icon size={14} />
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>
            Запас часу на вестибюль та ескалатор
          </div>
          <div
            className="pill-toggle"
            style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}
          >
            {[
              { val: 0, label: '0 хв (перон)' },
              { val: 3, label: '+3 хв' },
              { val: 5, label: '+5 хв' },
            ].map((opt) => {
              const isActive = bufferMin === opt.val;
              return (
                <button
                  key={opt.val}
                  type="button"
                  className={isActive ? 'active' : ''}
                  onClick={() => {
                    hapticSelect();
                    onChangeBuffer(opt.val);
                  }}
                >
                  {isActive && (
                    <motion.span
                      layoutId="about-buffer-lens"
                      className="glass-lens"
                      transition={LENS_SPRING}
                    />
                  )}
                  <span className="lens-content">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Schedule status & disclaimer */}
      <div
        className="glass-card"
        style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.48 }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontWeight: 600,
            color: 'var(--text-primary)',
            marginBottom: 6,
          }}
        >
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
