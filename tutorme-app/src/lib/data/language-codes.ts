/**
 * Maps the language names listed in tutor-categories to the language codes stored in
 * `Profile.preferredLanguages` (the same format tutor registration saves).
 */
const LANGUAGE_CODES: Record<string, string> = {
  Afrikaans: 'af',
  Arabic: 'ar',
  'Chinese (Cantonese)': 'zh-HK',
  'Chinese (Mandarin)': 'zh-CN',
  Chinese: 'zh-CN',
  Czech: 'cs',
  Dutch: 'nl',
  English: 'en',
  Filipino: 'fil',
  French: 'fr',
  German: 'de',
  Greek: 'el',
  Hebrew: 'he',
  Hindi: 'hi',
  Hungarian: 'hu',
  Indonesian: 'id',
  Irish: 'ga',
  Italian: 'it',
  Japanese: 'ja',
  Korean: 'ko',
  Malay: 'ms',
  Maori: 'mi',
  Ndebele: 'nr',
  Polish: 'pl',
  Portuguese: 'pt',
  Romanian: 'ro',
  Sotho: 'st',
  Spanish: 'es',
  Swahili: 'sw',
  Swati: 'ss',
  Tamil: 'ta',
  Thai: 'th',
  Tsonga: 'ts',
  Tswana: 'tn',
  Turkish: 'tr',
  Venda: 've',
  Vietnamese: 'vi',
  Xhosa: 'xh',
  Zulu: 'zu',
}

export function getLanguageCode(name: string): string | undefined {
  return LANGUAGE_CODES[name]
}
