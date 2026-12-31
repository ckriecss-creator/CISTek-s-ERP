import React, { createContext, useContext, useMemo } from 'react';
import { buildUploadUrl } from '../lib/api';

export interface DirectoryUser {
  id?: string;
  nombre: string;
  foto?: string;
  role?: string;
}

interface UserDirectoryContextValue {
  companyId: string;
  byName: Map<string, DirectoryUser>;
  byId: Map<string, DirectoryUser>;
}

const UserDirectoryContext = createContext<UserDirectoryContextValue>({
  companyId: '',
  byName: new Map(),
  byId: new Map(),
});

export const UserDirectoryProvider: React.FC<{
  companyId: string;
  users: DirectoryUser[];
  children: React.ReactNode;
}> = ({ companyId, users, children }) => {
  const value = useMemo<UserDirectoryContextValue>(() => {
    const byName = new Map<string, DirectoryUser>();
    const byId = new Map<string, DirectoryUser>();
    for (const u of users) {
      if (!u) continue;
      if (u.nombre) byName.set(u.nombre.trim().toLowerCase(), u);
      if (u.id) byId.set(u.id, u);
    }
    return { companyId, byName, byId };
  }, [companyId, users]);

  return <UserDirectoryContext.Provider value={value}>{children}</UserDirectoryContext.Provider>;
};

export function useUserDirectory(): UserDirectoryContextValue {
  return useContext(UserDirectoryContext);
}

const AVATAR_BG = [
  'bg-blue-600 text-white',
  'bg-emerald-600 text-white',
  'bg-amber-600 text-white',
  'bg-indigo-600 text-white',
  'bg-rose-600 text-white',
  'bg-cyan-600 text-white',
  'bg-purple-600 text-white',
  'bg-teal-600 text-white',
];

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function pickColorClass(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_BG[h % AVATAR_BG.length];
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', string> = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-6 w-6 text-[10px]',
  md: 'h-8 w-8 text-xs',
  lg: 'h-10 w-10 text-sm',
  xl: 'h-20 w-20 text-2xl',
};

interface UserAvatarProps {
  name?: string;
  userId?: string;
  foto?: string;
  companyId?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  title?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name = '',
  userId,
  foto,
  companyId,
  size = 'sm',
  className = '',
  title,
}) => {
  const dir = useUserDirectory();
  const resolvedUser =
    (userId ? dir.byId.get(userId) : undefined) ||
    (name ? dir.byName.get(name.trim().toLowerCase()) : undefined);
  const resolvedFoto = (foto !== undefined ? foto : resolvedUser?.foto) || '';
  const resolvedCompanyId = companyId || dir.companyId;
  const label = name || resolvedUser?.nombre || 'Usuario';
  const sizeCls = SIZE_CLASSES[size];

  if (resolvedFoto && resolvedCompanyId) {
    return (
      <img
        src={buildUploadUrl(resolvedCompanyId, resolvedFoto)}
        alt={label}
        title={title || label}
        className={`shrink-0 rounded-full border border-[var(--cistek-accent)]/40 object-cover shadow-xs ${sizeCls} ${className}`}
      />
    );
  }

  return (
    <span
      title={title || label}
      aria-label={label}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold shadow-xs ${pickColorClass(label)} ${sizeCls} ${className}`}
    >
      {getInitials(label)}
    </span>
  );
};
