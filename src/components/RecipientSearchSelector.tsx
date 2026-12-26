import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, X } from 'lucide-react';

interface RecipientSearchSelectorProps {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  compact?: boolean;
  label?: string;
}

export const RecipientSearchSelector: React.FC<RecipientSearchSelectorProps> = ({
  options,
  selected,
  onChange,
  compact = false,
  label = 'Asignar a:',
}) => {
  const [query, setQuery] = useState('');
  const [showList, setShowList] = useState(false);

  const userOptions = useMemo(
    () => options.filter((opt) => opt !== 'GENERAL'),
    [options]
  );

  const isGeneral = selected.length === 0 || selected.includes('GENERAL');

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return userOptions.filter((name) => {
      if (!isGeneral && selected.includes(name)) return false;
      if (!q) return true;
      return name.toLowerCase().includes(q);
    });
  }, [userOptions, selected, isGeneral, query]);

  const addUser = (name: string) => {
    if (!name) return;
    if (name === 'GENERAL') {
      onChange(['GENERAL']);
      setQuery('');
      return;
    }
    const withoutGeneral = selected.filter((item) => item !== 'GENERAL');
    if (withoutGeneral.includes(name)) {
      setQuery('');
      return;
    }
    onChange([...withoutGeneral, name]);
    setQuery('');
  };

  const removeUser = (name: string) => {
    if (name === 'GENERAL') return;
    const next = selected.filter((item) => item !== name && item !== 'GENERAL');
    onChange(next.length > 0 ? next : ['GENERAL']);
  };

  const toggleUser = (name: string) => {
    if (name === 'GENERAL') {
      onChange(['GENERAL']);
      return;
    }
    if (isGeneral) {
      onChange([name]);
      return;
    }
    if (selected.includes(name)) {
      removeUser(name);
    } else {
      onChange([...selected.filter((x) => x !== 'GENERAL'), name]);
    }
  };

  const handleAddFromInput = () => {
    const q = query.trim().toLowerCase();
    if (!q) {
      if (suggestions.length > 0) addUser(suggestions[0]);
      return;
    }
    const exact = userOptions.find((u) => u.toLowerCase() === q);
    if (exact) {
      addUser(exact);
      return;
    }
    if (suggestions.length > 0) {
      addUser(suggestions[0]);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {label}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange(['GENERAL'])}
            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
              isGeneral
                ? 'border-red-500 bg-red-500/15 text-red-600 dark:text-red-300'
                : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            TODOS
          </button>
          <button
            type="button"
            onClick={() => setShowList((v) => !v)}
            className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <span>{showList ? 'Ocultar' : `Lista (${userOptions.length})`}</span>
            {showList ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
        </div>
      </div>

      {/* Direct search + Agregar */}
      <div className="relative">
        <div className="flex gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddFromInput();
                }
              }}
              placeholder="Buscar usuario para agregar..."
              className={`${
                compact ? 'min-h-[34px] text-xs' : 'min-h-[38px] text-xs'
              } w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-slate-900 focus:border-red-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100`}
            />
          </div>
          <button
            type="button"
            onClick={handleAddFromInput}
            disabled={suggestions.length === 0}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-600 px-3 font-semibold text-white hover:bg-red-700 disabled:opacity-40 ${
              compact ? 'min-h-[34px] text-[11px]' : 'min-h-[38px] text-xs'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Agregar</span>
          </button>
        </div>

        {/* Autocomplete dropdown while typing */}
        {query.trim().length > 0 && (
          <div className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            {suggestions.length === 0 ? (
              <div className="px-3 py-2 text-[11px] text-slate-500">
                Sin coincidencias disponibles.
              </div>
            ) : (
              suggestions.slice(0, 12).map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => addUser(name)}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-red-50 hover:text-red-700 dark:text-slate-200 dark:hover:bg-red-950/30 dark:hover:text-red-300"
                >
                  <span className="truncate font-medium">{name}</span>
                  <span className="ml-2 shrink-0 text-[10px] font-bold text-red-600 dark:text-red-400">
                    + Agregar
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Selected chips */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-950">
        {isGeneral ? (
          <span className="inline-flex items-center rounded-md border border-red-500/40 bg-red-500/12 px-2 py-0.5 text-[11px] font-bold text-red-600 dark:text-red-300">
            TODOS (General)
          </span>
        ) : (
          selected.map((name) => (
            <span
              key={name}
              className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/12 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:text-red-300"
            >
              <span className="max-w-[140px] truncate">{name}</span>
              <button
                type="button"
                onClick={() => removeUser(name)}
                aria-label={`Quitar ${name}`}
                className="rounded hover:bg-red-500/20"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))
        )}
        {!isGeneral && (
          <button
            type="button"
            onClick={() => onChange(['GENERAL'])}
            className="ml-auto px-1.5 text-[10px] font-semibold text-slate-500 underline-offset-2 hover:text-red-600 hover:underline"
          >
            Cambiar a TODOS
          </button>
        )}
      </div>

      {/* Optional quick list */}
      {showList && (
        <div className="grid max-h-28 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => toggleUser('GENERAL')}
            className={`min-h-[28px] truncate rounded-md border px-2 text-[11px] font-medium ${
              isGeneral
                ? 'border-red-500 bg-red-500/15 font-bold text-red-600 dark:text-red-300'
                : 'border-transparent bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            TODOS
          </button>
          {userOptions.map((opt) => {
            const active = !isGeneral && selected.includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => toggleUser(opt)}
                className={`min-h-[28px] truncate rounded-md border px-2 text-[11px] font-medium ${
                  active
                    ? 'border-red-500 bg-red-500/15 font-bold text-red-600 dark:text-red-300'
                    : 'border-transparent bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
