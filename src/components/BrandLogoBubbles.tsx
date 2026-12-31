import React, { useState } from 'react';
import { buildUploadUrl } from '../lib/api';

interface BrandLogoBubblesProps {
  companyId: string;
  companyName: string;
  companyLogo?: string;
  size?: 'sm' | 'md' | 'lg';
  layout?: 'row' | 'overlap' | 'stacked';
  surface?: 'accent' | 'panel';
  onClick?: () => void;
  title?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'h-8 w-8', pad: 'p-0.5', text: 'text-[10px]' },
  md: { box: 'h-10 w-10', pad: 'p-[2px]', text: 'text-xs' },
  lg: { box: 'h-12 w-12', pad: 'p-[3px]', text: 'text-sm' },
} as const;

export const BrandLogoBubbles: React.FC<BrandLogoBubblesProps> = ({
  companyId,
  companyName,
  companyLogo,
  size = 'md',
  layout = 'row',
  surface = 'panel',
  onClick,
  title,
  className = '',
}) => {
  const [companyImgError, setCompanyImgError] = useState(false);
  const [systemImgError, setSystemImgError] = useState(false);

  const dims = SIZE_MAP[size];
  const trimmedLogo = (companyLogo || '').trim();
  const isSameAsSystemLogo =
    !trimmedLogo ||
    /^(?:\/)?(?:cistek-logo|company-logo)\.png(?:\?.*)?$/i.test(trimmedLogo);
  const hasDistinctCompanyLogo = Boolean(trimmedLogo) && !isSameAsSystemLogo;
  const showCompanyBubble =
    hasDistinctCompanyLogo || (companyId !== 'master' && isSameAsSystemLogo);
  const companySrc = hasDistinctCompanyLogo
    ? buildUploadUrl(companyId, trimmedLogo)
    : '';

  const initials = (companyName || 'EM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const ringClass =
    surface === 'accent'
      ? 'bg-white ring-2 ring-white/95 shadow-[0_3px_12px_rgba(15,23,42,0.28)]'
      : 'cistek-logo-bubble bg-white ring-2 ring-[var(--cistek-accent)]/40 shadow-[0_4px_14px_var(--cistek-accent-soft)]';

  const bubbleBase = `relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full transition-transform duration-150 hover:scale-105 ${dims.box} ${dims.pad} ${ringClass}`;

  const layoutClass =
    layout === 'stacked'
      ? 'flex-col items-center -space-y-2'
      : layout === 'overlap'
        ? 'flex-row items-center -space-x-2'
        : 'flex-row items-center gap-2';

  const content = (
    <span className={`inline-flex shrink-0 ${layoutClass} ${className}`}>
      {/* Bubble 1: Company Logo (hidden when identical to CISTek logo on master) */}
      {showCompanyBubble && (
        <span
          className={`${bubbleBase} z-10`}
          title={companyName}
        >
          {hasDistinctCompanyLogo && !companyImgError ? (
            <img
              src={companySrc}
              alt={companyName}
              onError={() => setCompanyImgError(true)}
              className="h-full w-full rounded-full object-contain"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span
              className={`flex h-full w-full items-center justify-center rounded-full font-extrabold text-white ${dims.text}`}
              style={{
                background:
                  'linear-gradient(135deg, var(--cistek-accent) 0%, var(--cistek-accent-hover) 100%)',
              }}
            >
              {initials || 'EM'}
            </span>
          )}
        </span>
      )}

      {/* Bubble 2: System (CISTek) Logo */}
      <span
        className={`${bubbleBase} z-20`}
        title="CISTek ERP"
      >
        {!systemImgError ? (
          <img
            src="/cistek-logo.png"
            alt="CISTek ERP"
            onError={() => setSystemImgError(true)}
            className="h-full w-full rounded-full object-cover"
          />
        ) : (
          <span
            className={`flex h-full w-full items-center justify-center rounded-full bg-slate-900 font-extrabold text-cyan-300 ${dims.text}`}
          >
            CI
          </span>
        )}
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || `${companyName} · CISTek ERP`}
        className="inline-flex shrink-0 items-center rounded-full focus:outline-none focus:ring-2 focus:ring-[var(--cistek-accent)]"
      >
        {content}
      </button>
    );
  }

  return content;
};
