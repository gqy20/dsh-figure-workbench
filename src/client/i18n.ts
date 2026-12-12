/**
 * Visible UI text for the workbench. Dictionaries are registered on the Client
 * locale service; `createTranslate` falls back to the built-in table when the
 * service returns nothing for a key.
 */
export const NS = 'dsh-figure-workbench';

export type Dictionary = Record<string, string>;
export type Translate = (key: string, params?: Record<string, string | number>) => string;

export const DICTIONARIES: Record<'zh' | 'en', Dictionary> = {
  zh: {
    'panel.label': '交互改图',
    'receipt.button': '统计回执',
    'receipt.input': '原表',
    'receipt.groups': '分组统计',
    'receipt.pairs': 'Welch 两两比较',
    'receipt.samples': '样本清单',
  },
  en: {
    'panel.label': 'Figure workbench',
    'receipt.button': 'Statistics receipt',
    'receipt.input': 'Source table',
    'receipt.groups': 'Group statistics',
    'receipt.pairs': 'Pairwise Welch',
    'receipt.samples': 'Sample list',
  },
};

export interface LocaleLike {
  getLocale?: () => unknown;
  bind?: (namespace: string) => (key: string, params?: Record<string, string | number>) => string;
  register?: (namespace: string, locale: string, dictionary: Dictionary) => unknown;
}

export function languageOf(snapshot: unknown): 'zh' | 'en' {
  let raw = '';
  if (typeof snapshot === 'string') raw = snapshot;
  else if (typeof snapshot === 'object' && snapshot !== null) {
    const record = snapshot as Record<string, unknown>;
    raw = String(record.id ?? record.locale ?? record.language ?? '');
  }
  return raw.toLowerCase().startsWith('en') ? 'en' : 'zh';
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (params === undefined) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export function createTranslate(locale: LocaleLike | undefined): Translate {
  let bound: ((key: string, params?: Record<string, string | number>) => string) | undefined;
  if (locale !== undefined && typeof locale.bind === 'function') {
    try {
      const candidate = locale.bind(NS);
      if (typeof candidate === 'function') bound = candidate;
    } catch {
      bound = undefined;
    }
  }
  return (key, params) => {
    if (bound !== undefined) {
      try {
        const value = bound(key, params);
        if (typeof value === 'string' && value.length > 0 && value !== key) return value;
      } catch {
        // Fall through to the built-in table.
      }
    }
    const language = languageOf(locale?.getLocale?.());
    const template = DICTIONARIES[language][key] ?? DICTIONARIES.zh[key] ?? key;
    return interpolate(template, params);
  };
}
