import React, { useEffect, useState } from 'react';
import { BrandLogoBubbles } from './BrandLogoBubbles';
import { UserAvatar } from './UserAvatar';

interface DailyBootSplashProps {
  visible: boolean;
  companyId: string;
  companyName: string;
  companyLogo?: string;
  userName: string;
  userRole: string;
  userFoto?: string;
  onFinish: () => void;
}

const GREETING_BY_HOUR = (hour: number): string => {
  if (hour >= 5 && hour < 12) return '¡Buenos días!';
  if (hour >= 12 && hour < 19) return '¡Buenas tardes!';
  return '¡Buenas noches!';
};

const DAYS_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTHS_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

export const DailyBootSplash: React.FC<DailyBootSplashProps> = ({
  visible,
  companyId,
  companyName,
  companyLogo,
  userName,
  userRole,
  userFoto,
  onFinish,
}) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const fadeTimer = window.setTimeout(() => setFading(true), 2900);
    const doneTimer = window.setTimeout(() => onFinish(), 3550);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible, onFinish]);

  if (!visible) return null;

  const now = new Date();
  const greeting = GREETING_BY_HOUR(now.getHours());
  const dateLabel = `${DAYS_ES[now.getDay()]}, ${now.getDate()} de ${MONTHS_ES[now.getMonth()]}`;

  const handleSkip = () => {
    setFading(true);
    window.setTimeout(() => onFinish(), 320);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={handleSkip}
      className={`fixed inset-0 z-[9999] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-slate-950 text-white transition-opacity duration-500 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Ambient Windows-11 style layered radial bloom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 55% at 50% 42%, color-mix(in srgb, var(--cistek-accent) 42%, transparent) 0%, transparent 72%), radial-gradient(45% 40% at 20% 80%, rgba(14,165,233,0.22) 0%, transparent 70%), radial-gradient(45% 40% at 82% 20%, rgba(99,102,241,0.18) 0%, transparent 70%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        {/* Twin Brand Bubbles */}
        <div className="cistek-boot-rise mb-7">
          <BrandLogoBubbles
            companyId={companyId}
            companyName={companyName}
            companyLogo={companyLogo}
            size="lg"
            layout="row"
            surface="accent"
          />
        </div>

        {/* User Avatar Halo */}
        <div className="cistek-boot-rise-delay mb-5 rounded-full bg-white/10 p-1.5 shadow-2xl ring-2 ring-white/25 backdrop-blur-md">
          <UserAvatar
            name={userName}
            foto={userFoto}
            companyId={companyId}
            size="xl"
            className="ring-2 ring-[var(--cistek-accent)]"
          />
        </div>

        <p className="cistek-boot-rise-delay text-xs font-semibold uppercase tracking-[0.28em] text-sky-200/90">
          {greeting}
        </p>
        <h1 className="cistek-boot-rise-delay mt-1.5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Hola, {userName}
        </h1>
        <p className="cistek-boot-rise-delay mt-1 text-sm font-medium text-slate-300">
          {companyName} · <span className="uppercase text-sky-300/90">{userRole}</span>
        </p>
        <p className="cistek-boot-rise-delay mt-1 text-xs text-slate-400">{dateLabel}</p>

        {/* Windows-style orbiting progress dots */}
        <div className="mt-9 flex flex-col items-center gap-4">
          <div className="relative h-10 w-10" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((idx) => (
              <span
                key={idx}
                className="cistek-boot-dot absolute inset-0"
                style={{ animationDelay: `${idx * 130}ms` }}
              >
                <span className="block h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]" />
              </span>
            ))}
          </div>

          <div className="h-1 w-48 overflow-hidden rounded-full bg-white/15">
            <div
              className="cistek-boot-shimmer h-full w-2/5 rounded-full"
              style={{ backgroundColor: 'var(--cistek-accent)' }}
            />
          </div>

          <span className="text-[11px] font-medium tracking-wide text-slate-300/80">
            Preparando tu espacio de trabajo...
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleSkip();
        }}
        className="absolute bottom-7 right-7 z-20 rounded-xl border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/90 backdrop-blur-sm transition-colors hover:bg-white/20"
      >
        Omitir
      </button>
    </div>
  );
};
