/**
 * What changed, newest first. Add an entry here with every release: the newest version
 * becomes the app version, and everyone sees the "what's new" popup once.
 */
export interface Release {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  changes: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '1.1.0',
    date: '2026-12-09',
    changes: [
      'Приключване на месец: сумите отиват в годишния раздел, а дните в „Общи“ се изчистват. Първо виждаш преглед.',
      'Повтарящи се плащания: наем, лизинг, абонаменти. Таблото показва кои са платени и кои предстоят, и ги добавя с едно натискане.',
      'Нова страница „Година“: сравнение с миналата година и спестяванията от 2021 насам.',
      'Приложението вече е на български.',
      'Тъмна тема: бутонът с луната горе, или Настройки → Тема.',
      'Този прозорец с новостите. Пак го има в Настройки.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-08',
    changes: [
      'Приложението работи директно с раздела „Общи“: добавеното тук се появява в таблицата и обратно.',
      'Табло с приходи, разходи, предупреждения и история от декември 2021.',
    ],
  },
];

export const APP_VERSION = CHANGELOG[0].version;
