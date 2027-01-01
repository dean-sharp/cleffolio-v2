import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import enGB from './en-GB.json';
import { formatNumber } from './formats.ts';

declare module 'i18next' {
  // What lets the type checker refuse a message that doesn’t exist. Lint checks the values.
  interface CustomTypeOptions {
    resources: { translation: typeof enGB };
  }
}

// So that screen readers and the browser treat the words as what they are.
i18next.on('languageChanged', (language) => {
  if (typeof document !== 'undefined') document.documentElement.lang = language;
});

void i18next.use(initReactI18next).init({
  resources: { 'en-GB': { translation: enGB } },
  lng: 'en-GB',
  // For anything that a translation lacks.
  fallbackLng: 'en-GB',
  // The messages are already here, so nothing has to wait for them.
  initAsync: false,
  // React does this itself.
  interpolation: { escapeValue: false },
});

// For `{{count, number}}` in a message.
i18next.services.formatter?.add('number', (value: number, language) =>
  formatNumber(value, language),
);
