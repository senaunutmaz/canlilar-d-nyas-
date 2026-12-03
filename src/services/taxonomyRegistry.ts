/**
 * Canlı Atlası - Merkezi, Deterministik Taksonomi Kayıt Defteri ve Çözümleme Katmanı
 *
 * Türkçe / İngilizce / Latince tür sözlüklerini, takson grubu profillerini,
 * evcil tür politikalarını, belirsiz genel ad netleştirme kurallarını ve
 * uzunluk öncelikli maskeleme boru hattını tek kaynakta birleştirir.
 */

import {
  ResearchParameters,
  TaxonGroupCandidate,
} from '../types/biodiversity';

export type DomesticPolicy =
  | 'INCLUDE_BY_DEFAULT'
  | 'EXCLUDE_IN_WILD_GROUP_WITH_NOTE'
  | 'SEPARATE_DOMESTIC_OPTION';

export type AmbiguityBehaviorMode =
  | 'CLARIFY_WITH_CANDIDATES'
  | 'TAXON_GROUP_DISCOVERY';

export interface TaxonRegistrySpeciesEntry {
  canonicalName: string;
  usageKey?: number;
  acceptedUsageKey?: number;
  rank: 'SPECIES' | 'SUBSPECIES' | 'VARIETY' | 'FORM';
  taxonomicStatus?: 'ACCEPTED' | 'SYNONYM';
  synonyms?: string[];
  parentSpeciesKey?: number;
  parentSpeciesName?: string;
  kingdom: string;
  family?: string;
  iucn?: string;
  category: string;
  turkishNames: string[];
  englishNames: string[];
  isDomestic: boolean;
  domesticPolicy: DomesticPolicy;
  populationNote?: string;
  alternatives?: Array<{ scientificName: string; turkishName: string }>;
  recognitionPatterns?: RegExp[];
}

export interface TaxonRegistryAmbiguityRule {
  id: string;
  label: string;
  pattern: RegExp;
  qualifierPattern?: RegExp;
  mode: AmbiguityBehaviorMode;
  groupId?: string;
  suggestions: string[];
}

export interface CommonSpeciesEntry {
  scientificName: string;
  turkishName: string;
  englishName?: string;
  iucn?: string;
  category: string;
  isDomestic?: boolean;
  domesticPolicy?: DomesticPolicy;
  usageKey?: number;
  acceptedUsageKey?: number;
  taxonomicStatus?: 'ACCEPTED' | 'SYNONYM';
  synonyms?: string[];
  parentSpeciesKey?: number;
  parentSpeciesName?: string;
  populationNote?: string;
  alternatives?: Array<{ scientificName: string; turkishName: string }>;
}

export interface SpeciesRule {
  scientificName: string;
  turkishName: string;
  family: string;
  patterns: RegExp[];
}

export interface TaxonGroupMemberSpec {
  scientificName: string;
  expectedRank?: string;
  expectedClass?: string;
  expectedFamily?: string;
}

export interface TaxonGroupSubgroupProfile {
  id: string;
  label: string;
  description: string;
  members: TaxonGroupMemberSpec[];
  excludedScientificNames?: string[];
  excludedOrderNames?: string[];
  excludedFamilyNames?: string[];
  excludedGenusNames?: string[];
  excludedClassNames?: string[];
  excludedTaxonKeys?: number[];
  allowedCanonicalNames?: string[];
  mergedEquivalents?: Record<string, string>;
  genusBiologicalLabels?: Record<string, string>;
  allowDomestic?: boolean;
  membershipPolicyNote?: string;
}

export interface TaxonGroupProfile {
  id: string;
  displayName: string;
  aliases: string[];
  subgroups: TaxonGroupSubgroupProfile[];
}

// ============================================================================
// AŞAMA 1: NORMALİZASYON & 1-E-1 HİZALI TÜRKÇE KARAKTER KATLAMASI
// ============================================================================

export function normalizeSearchQuery(raw: string): string {
  return (raw || '')
    .normalize('NFC')
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035']/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036"]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function toTrLower(text: string): string {
  // Combining dot above (\u0307) temizliği 'İ' kaynaklı indeks kaymasını önler
  return normalizeSearchQuery(text)
    .toLocaleLowerCase('tr-TR')
    .replace(/i\u0307/g, 'i');
}

export function foldTurkishChars(text: string): string {
  return toTrLower(text)
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u');
}

export function stripCommonPlurals(lower: string): string[] {
  const candidates = [lower];
  if (lower.length >= 5 && (lower.endsWith('lar') || lower.endsWith('ler'))) {
    candidates.push(lower.slice(0, -3));
  }
  if (lower.length > 4 && lower.endsWith('s') && !lower.endsWith('us') && !lower.endsWith('is')) {
    candidates.push(lower.slice(0, -1));
  }
  return candidates;
}

export function stripTurkishNounSuffixes(word: string): string[] {
  const lower = toTrLower(word);
  const variants = new Set<string>([lower]);

  const suffixes = [
    'larının', 'lerinin', 'larından', 'lerinden', 'larına', 'lerine',
    'ların', 'lerin', 'ları', 'leri', 'lar', 'ler',
    'sının', 'sinin', 'sunun', 'sünün', 'sını', 'sini', 'sunu', 'sünü',
    'nın', 'nin', 'nun', 'nün', 'ın', 'in', 'un', 'ün',
    'daki', 'deki', 'taki', 'teki', 'dan', 'den', 'tan', 'ten',
    'da', 'de', 'ta', 'te', 'ya', 'ye', 'yı', 'yi', 'yu', 'yü',
    'a', 'e', 'ı', 'i', 'u', 'ü', 's',
  ];

  for (const sfx of suffixes) {
    if (lower.length > sfx.length + 2 && lower.endsWith(sfx)) {
      const stem = lower.slice(0, -sfx.length);
      variants.add(stem);
      if (stem.endsWith('ğ')) {
        variants.add(stem.slice(0, -1) + 'k');
      }
      if (stem.endsWith('d')) {
        variants.add(stem.slice(0, -1) + 't');
      }
      if (stem.endsWith('b')) {
        variants.add(stem.slice(0, -1) + 'p');
      }
      if (stem.endsWith('c')) {
        variants.add(stem.slice(0, -1) + 'ç');
      }
    }
  }

  return Array.from(variants);
}

export function formatScientificCandidate(raw: string): string {
  const parts = normalizeSearchQuery(raw).split(' ');
  if (parts.length >= 2 && parts.every(p => /^[a-zA-ZçğıöşüÇĞİÖŞÜ-]+$/.test(p))) {
    const genus = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
    const rest = parts.slice(1).map(p => p.toLowerCase());
    return [genus, ...rest].join(' ');
  }
  return normalizeSearchQuery(raw);
}

export interface ParsedParentheticalQuery {
  hasParentheses: boolean;
  outerText: string;
  innerText: string;
  innerLooksLikeAuthority: boolean;
}

export function extractParentheticalParts(raw: string): ParsedParentheticalQuery {
  const clean = normalizeSearchQuery(raw).replace(/（/g, '(').replace(/）/g, ')');
  const match = clean.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (!match) {
    return {
      hasParentheses: false,
      outerText: clean,
      innerText: '',
      innerLooksLikeAuthority: false,
    };
  }
  const outerText = match[1].trim();
  const innerText = match[2].trim();
  const innerLooksLikeAuthority = /\d{4}|,|\bet\s+al\.?\b|\bL\.$/i.test(innerText);
  return {
    hasParentheses: true,
    outerText,
    innerText,
    innerLooksLikeAuthority,
  };
}

export function isScientificBinomialCandidate(text: string): boolean {
  const parts = normalizeSearchQuery(text).split(' ').filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return false;
  return parts.every(p => /^[a-zA-Z-]+$/.test(p));
}

// ============================================================================
// ALEM, EVCİL TÜR VE DURAK KELİME SABİTLERİ
// ============================================================================

export const DISALLOWED_COMMON_KINGDOMS = new Set([
  'viruses',
  'pararnavirae',
  'shotokuvirae',
  'bamfordvirae',
  'orthornavirae',
  'bacteria',
  'archaea',
  'plantae',
  'fungi',
  'chromista',
  'protozoa',
]);

export const ANIMAL_INAT_ICONIC_TAXA = new Set([
  'animalia',
  'mammalia',
  'aves',
  'reptilia',
  'amphibia',
  'actinopterygii',
  'mollusca',
  'arachnida',
  'insecta',
]);

export const DOMESTIC_CANONICAL_NAMES = new Set([
  'felis catus',
  'canis familiaris',
  'canis lupus familiaris',
  'bos taurus',
  'ovis aries',
  'capra hircus',
  'equus caballus',
  'equus asinus',
  'gallus gallus domesticus',
  'anas platyrhynchos domesticus',
  'columba livia domestica',
  'sus scrofa domesticus',
]);

export const AGENT_STOP_WORDS = new Set([
  've', 'ile', 'veya', 'ya', 'da', 'de', 'ki', 'mi', 'mı', 'mu', 'mü', 'için', 'göre', 'kadar', 'üzerine',
  'hakkında', 'karşı', 'ancak', 'fakat', 'ama', 'ise', 'olan', 'olarak', 'bu', 'şu', 'o', 'bir', 'en', 'çok',
  'fazla', 'az', 'tüm', 'bütün', 'son', 'ilk', 'yeni', 'eski',
  'türkiye', 'türkiyede', 'türkiyedeki', 'turkiye', 'turkiyede', 'turkiyedeki', 'turkey', 'anadolu', 'anadoluda',
  'küresel', 'kuresel', 'dünya', 'dunya', 'dünyada', 'dunyada', 'dünyadaki', 'global', 'worldwide', 'world',
  'tür', 'türü', 'türün', 'türünün', 'türünü', 'türler', 'türleri', 'türlerini', 'türlerin', 'species',
  'canlı', 'canlısı', 'canlısının', 'canlılar', 'canlıların', 'hayvan', 'hayvanı', 'hayvanın', 'hayvanlar',
  'kayıt', 'kaydı', 'kayıtlar', 'kayıtları', 'kayıtlarını', 'kayıtlarında', 'records', 'occurrences',
  'gözlem', 'gözlemi', 'gözlemler', 'gözlemleri', 'gözlemlerini', 'gözlemlerinin', 'gözlemlenen', 'gözlenen', 'gozlenen', 'observations',
  'görülür', 'gorulur', 'yaşar', 'yasar', 'bulunur', 'nerede', 'nasıl', 'nasil', 'hangi', 'nedir', 'kimdir',
  'dağılım', 'dağılımı', 'dağılımını', 'dağılımının', 'yayılış', 'yayılışı', 'yayılışını', 'distribution',
  'analiz', 'analizi', 'analizini', 'incele', 'araştır', 'göster', 'getir', 'bul', 'listele', 'açıkla', 'belirle',
  'ver', 'veri', 'verileri', 'verilerini', 'bilgi', 'rapor', 'raporu', 'özet', 'özeti',
  'karşılaştır', 'kıyasla', 'kıyas', 'fark', 'farkı', 'farkları', 'vs', 'versus', 'arasında',
  'yıl', 'yılı', 'yılın', 'yıllar', 'yıllara', 'yıllık', 'yıllardaki', 'yılda', 'yıldaki', 'yılından', 'sonra', 'itibaren',
  'il', 'ili', 'iller', 'illeri', 'illerde', 'bölge', 'bölgesi', 'bölgeler', 'bölgelerde',
  'yoğunluk', 'yoğunluğu', 'trend', 'değişim', 'değişimi', 'artış', 'azalış', 'sıcak', 'nokta', 'noktalar',
  'gbif', 'inaturalist', 'iucn', 'harita', 'atlas', 'durum', 'durumu', 'koruma', 'statü', 'statüsü',
  'the', 'and', 'for', 'with', 'in', 'of', 'on', 'to', 'show', 'analyze', 'compare', 'data', 'et', 'yap', 'ol',
  'daki', 'deki', 'taki', 'teki', 'nın', 'nin', 'nun', 'nün', 'dan', 'den', 'tan', 'ten', 'lar', 'ler',
  'lara', 'lere', 'ların', 'lerin', 'ları', 'leri', 'ya', 'ye', 'yı', 'yi',
]);

// ============================================================================
// TEK KAYNAKLI TAKSONOMİ KAYIT DEFTERİ (TÜRLER)
// ============================================================================

export const TAXONOMY_SPECIES_REGISTRY: TaxonRegistrySpeciesEntry[] = [
  // --- Ayıgiller (Ursidae) ---
  {
    canonicalName: 'Ursus arctos',
    usageKey: 2433433,
    acceptedUsageKey: 2433433,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Ursidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Bozayı', 'bozayı', 'boz ayı', 'ayı'],
    englishNames: ['Brown Bear', 'brown bear', 'grizzly bear', 'bear'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Ursus americanus', turkishName: 'Amerikan Kara Ayısı' },
      { scientificName: 'Ursus maritimus', turkishName: 'Kutup Ayısı' },
    ],
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(boz\s*ay[ıi]|ursus\s+arctos)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Ursus maritimus',
    usageKey: 2433451,
    acceptedUsageKey: 2433451,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Ursidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Kutup Ayısı', 'kutup ayısı', 'kutup ayisi'],
    englishNames: ['Polar Bear', 'polar bear'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(kutup\s+ay[ıi]s[ıi]|ursus\s+maritimus)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Ailuropoda melanoleuca',
    usageKey: 2433399,
    acceptedUsageKey: 2433399,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Ursidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Dev Panda', 'dev panda', 'panda'],
    englishNames: ['Giant Panda', 'giant panda'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Ailurus fulgens', turkishName: 'Kızıl Panda' },
    ],
  },
  {
    canonicalName: 'Ailurus fulgens',
    usageKey: 5219446,
    acceptedUsageKey: 5219446,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Ailuridae',
    iucn: 'EN',
    category: 'Memeliler',
    turkishNames: ['Kızıl Panda', 'kızıl panda'],
    englishNames: ['Red Panda', 'red panda'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },

  // --- Kedigiller (Felidae) - Evcil & Yabani Türkiye/Dünya Ayrımı ---
  {
    canonicalName: 'Felis catus',
    usageKey: 2435035,
    acceptedUsageKey: 2435035,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    category: 'Memeliler',
    turkishNames: [
      'Evcil Kedi',
      'evcil kedi',
      'sokak kedisi',
      'tekir',
      'tekir kedi',
      'van kedisi',
      'ankara kedisi',
      'kedi',
    ],
    englishNames: ['Domestic Cat', 'domestic cat', 'house cat', 'stray cat', 'cat'],
    isDomestic: true,
    domesticPolicy: 'SEPARATE_DOMESTIC_OPTION',
    alternatives: [
      { scientificName: 'Felis silvestris', turkishName: 'Yaban Kedisi' },
      { scientificName: 'Felis chaus', turkishName: 'Saz Kedisi' },
      { scientificName: 'Lynx lynx', turkishName: 'Bayağı Vaşak' },
      { scientificName: 'Caracal caracal', turkishName: 'Karakulak' },
    ],
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(evcil\s+kedi|sokak\s+kedisi|van\s+kedisi|ankara\s+kedisi|tekir(?:\s+kedi)?|felis\s+catus)(?:ler|lar)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Felis silvestris',
    usageKey: 7964291,
    acceptedUsageKey: 7964291,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Yaban Kedisi', 'yaban kedisi', 'avrupa yaban kedisi', 'anadolu yaban kedisi', 'orman kedisi'],
    englishNames: ['European Wildcat', 'wildcat', 'european wildcat'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(yaban\s+kedisi|avrupa\s+yaban\s+kedisi|anadolu\s+yaban\s+kedisi|felis\s+silvestris)(?:ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Felis chaus',
    usageKey: 2435066,
    acceptedUsageKey: 2435066,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Saz Kedisi', 'saz kedisi', 'sazlık kedisi'],
    englishNames: ['Jungle Cat', 'jungle cat'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(saz\s+kedisi|sazl[ıi]k\s+kedisi|felis\s+chaus)(?:ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Lynx lynx',
    usageKey: 2435240,
    acceptedUsageKey: 2435240,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Bayağı Vaşak', 'bayağı vaşak', 'vaşak'],
    englishNames: ['Eurasian Lynx', 'eurasian lynx', 'lynx'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Lynx rufus', turkishName: 'Kızıl Vaşak' },
      { scientificName: 'Caracal caracal', turkishName: 'Karakulak' },
    ],
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(baya[gğ]ı\s+va[sş]ak|lynx\s+lynx)(?=[^\p{L}\p{N}]|$)/iu,
      /(?:^|[^\p{L}\p{N}])va[sş]a[kğ](?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Caracal caracal',
    usageKey: 2435010,
    acceptedUsageKey: 2435010,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Karakulak', 'karakulak', 'step vaşağı'],
    englishNames: ['Caracal', 'caracal'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(karakulak|caracal\s+caracal)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Panthera pardus',
    usageKey: 5219436,
    acceptedUsageKey: 5219436,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Anadolu Leoparı', 'anadolu leoparı', 'anadolu parsı', 'leopar', 'pars'],
    englishNames: ['Leopard', 'leopard'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b(anadolu\s+leopar[ıi]|anadolu\s+pars[ıi]|panthera\s+pardus)\b/iu,
      /\b(leopar|pars)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Panthera leo',
    usageKey: 5219404,
    acceptedUsageKey: 5219404,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Aslan', 'aslan'],
    englishNames: ['Lion', 'lion', 'african lion'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b(aslan|panthera\s+leo)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Panthera tigris',
    usageKey: 5219416,
    acceptedUsageKey: 5219416,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'EN',
    category: 'Memeliler',
    turkishNames: ['Kaplan', 'kaplan'],
    englishNames: ['Tiger', 'tiger'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b(kaplan|panthera\s+tigris)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Panthera uncia',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Kar Leoparı', 'kar leoparı'],
    englishNames: ['Snow Leopard', 'snow leopard'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Acinonyx jubatus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Çita', 'çita'],
    englishNames: ['Cheetah', 'cheetah'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Panthera onca',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'NT',
    category: 'Memeliler',
    turkishNames: ['Jaguar', 'jaguar'],
    englishNames: ['Jaguar', 'jaguar'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Puma concolor',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Felidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Puma', 'puma'],
    englishNames: ['Cougar', 'cougar', 'mountain lion'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },

  // --- Köpekgiller (Canidae) ---
  {
    canonicalName: 'Canis lupus',
    usageKey: 5219173,
    acceptedUsageKey: 5219173,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Canidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Bozkurt', 'bozkurt', 'kurt'],
    englishNames: ['Gray Wolf', 'wolf', 'gray wolf', 'grey wolf'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(bozkurt|canis\s+lupus(?!\s+familiaris))(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
      /(?:^|[^\p{L}\p{N}])(kurt|kurd)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Canis lupus familiaris',
    usageKey: 6164210,
    acceptedUsageKey: 6164210,
    rank: 'SUBSPECIES',
    taxonomicStatus: 'ACCEPTED',
    parentSpeciesKey: 5219173,
    parentSpeciesName: 'Canis lupus',
    synonyms: ['Canis familiaris'],
    kingdom: 'Animalia',
    family: 'Canidae',
    category: 'Memeliler',
    turkishNames: ['Evcil Köpek', 'evcil köpek', 'evcil kopek', 'sokak köpeği', 'köpek'],
    englishNames: ['Domestic Dog', 'domestic dog', 'dog'],
    isDomestic: true,
    domesticPolicy: 'SEPARATE_DOMESTIC_OPTION',
    alternatives: [
      { scientificName: 'Canis lupus', turkishName: 'Bozkurt' },
      { scientificName: 'Canis aureus', turkishName: 'Altın Çakal' },
    ],
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(evcil\s+k[öo]pek|sokak\s+k[öo]pe[gğ]i|canis\s+lupus\s+familiaris|canis\s+familiaris)(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Vulpes vulpes',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Canidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Kızıl Tilki', 'kızıl tilki', 'tilki'],
    englishNames: ['Red Fox', 'red fox', 'fox'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Vulpes lagopus', turkishName: 'Kutup Tilkisi' },
      { scientificName: 'Vulpes cana', turkishName: 'Afgan Tilkisi' },
    ],
  },
  {
    canonicalName: 'Vulpes lagopus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Canidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Kutup Tilkisi', 'kutup tilkisi'],
    englishNames: ['Arctic Fox', 'arctic fox'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },

  // --- Atgiller (Equidae) & Zebralar ---
  {
    canonicalName: 'Equus quagga',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Equidae',
    iucn: 'NT',
    category: 'Memeliler',
    turkishNames: ['Ova Zebrası', 'ova zebrası', 'ova zebrasi', 'ova zebraları', 'bayağı zebra', 'zebra'],
    englishNames: ['Plains Zebra', 'plains zebra', 'common zebra', 'zebra'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Equus zebra', turkishName: 'Dağ Zebrası' },
      { scientificName: 'Equus grevyi', turkishName: 'Grevy Zebrası' },
    ],
  },
  {
    canonicalName: 'Equus zebra',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Equidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Dağ Zebrası', 'dağ zebrası', 'dağ zebraları', 'dag zebrasi'],
    englishNames: ['Mountain Zebra', 'mountain zebra'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Equus grevyi',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Equidae',
    iucn: 'EN',
    category: 'Memeliler',
    turkishNames: ['Grevy Zebrası', 'grevy zebrası', 'grevy zebrasi', 'grevy zebraları'],
    englishNames: ["Grévy's Zebra", "grévy's zebra", "grevy's zebra", 'imperial zebra'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Equus caballus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Equidae',
    category: 'Memeliler',
    turkishNames: ['At', 'at', 'evcil at'],
    englishNames: ['Domestic Horse', 'horse', 'domestic horse'],
    isDomestic: true,
    domesticPolicy: 'SEPARATE_DOMESTIC_OPTION',
  },
  {
    canonicalName: 'Equus asinus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Equidae',
    category: 'Memeliler',
    turkishNames: ['Eşek', 'eşek', 'evcil eşek'],
    englishNames: ['Donkey', 'donkey'],
    isDomestic: true,
    domesticPolicy: 'SEPARATE_DOMESTIC_OPTION',
    alternatives: [
      { scientificName: 'Equus africanus', turkishName: 'Afrika Yaban Eşeği' },
    ],
  },
  {
    canonicalName: 'Equus kiang',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Equidae',
    category: 'Memeliler',
    turkishNames: ['Tibet Yaban Eşeği (Kiang)', 'tibet yaban eşeği', 'kiang'],
    englishNames: ['Kiang (Tibetan Wild Ass)', 'tibetan wild ass'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },

  // --- Arılar (Apidae / Vespidae) ---
  {
    canonicalName: 'Apis mellifera',
    usageKey: 1341976,
    acceptedUsageKey: 1341976,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Apidae',
    iucn: 'DD',
    category: 'Böcekler',
    turkishNames: ['Bal Arısı', 'bal arısı', 'bal arisi', 'kafkas arısı', 'kafkas arisi', 'anadolu arısı', 'anadolu arisi', 'arı'],
    englishNames: ['Western Honey Bee', 'honey bee', 'honeybee', 'western honey bee', 'bee'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Bombus terrestris', turkishName: 'Toprak Yaban Arısı' },
      { scientificName: 'Vespa crabro', turkishName: 'Eşek Arısı' },
      { scientificName: 'Vespa orientalis', turkishName: 'Doğu Eşek Arısı' },
    ],
  },
  {
    canonicalName: 'Bombus terrestris',
    usageKey: 1340503,
    acceptedUsageKey: 1340503,
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Apidae',
    iucn: 'LC',
    category: 'Böcekler',
    turkishNames: ['Toprak Yaban Arısı', 'bombus', 'bombus arısı', 'bombus arisi', 'toprak yaban arısı', 'toprak yaban arisi', 'yaban arısı', 'yaban arisi'],
    englishNames: ['Buff-tailed Bumblebee', 'bumblebee', 'buff-tailed bumblebee'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Vespa crabro',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Vespidae',
    iucn: 'LC',
    category: 'Böcekler',
    turkishNames: ['Eşek Arısı', 'eşek arısı', 'esek arisi'],
    englishNames: ['European Hornet', 'european hornet', 'hornet'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Vespa orientalis', turkishName: 'Doğu Eşek Arısı' },
    ],
  },
  {
    canonicalName: 'Vespa orientalis',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Vespidae',
    iucn: 'NE',
    category: 'Böcekler',
    turkishNames: ['Doğu Eşek Arısı', 'doğu eşek arısı', 'dogu esek arisi'],
    englishNames: ['Oriental Hornet', 'oriental hornet'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Xylocopa violacea',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Apidae',
    iucn: 'LC',
    category: 'Böcekler',
    turkishNames: ['Mor Marangoz Arısı', 'marangoz arısı', 'marangoz arisi', 'mor marangoz arısı'],
    englishNames: ['Violet Carpenter Bee', 'violet carpenter bee', 'carpenter bee'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },

  // --- Deniz Canlıları & Sürüngenler & Amfibiler & Kuşlar & Diğer Memeliler ---
  {
    canonicalName: 'Monachus monachus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Phocidae',
    iucn: 'EN',
    category: 'Deniz Canlıları',
    turkishNames: ['Akdeniz Foku', 'akdeniz foku', 'deniz foku', 'fok'],
    englishNames: ['Mediterranean Monk Seal', 'monk seal', 'mediterranean monk seal'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(akdeniz\s+foku|monachus\s+monachus|deniz\s+foku)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
      /(?:^|[^\p{L}\p{N}])fok(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Hyaena hyaena',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Hyaenidae',
    iucn: 'NT',
    category: 'Memeliler',
    turkishNames: ['Çizgili Sırtlan', 'çizgili sırtlan', 'sırtlan'],
    englishNames: ['Striped Hyena', 'hyena', 'striped hyena'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b([cç]izgili\s+s[ıi]rtlan|hyaena\s+hyaena)\b/iu,
      /\bs[ıi]rtlan(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Caretta caretta',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Cheloniidae',
    iucn: 'VU',
    category: 'Sürüngenler',
    turkishNames: ['İribaş Deniz Kaplumbağası', 'caretta caretta', 'caretta', 'deniz kaplumbağası', 'iribaş deniz kaplumbağası'],
    englishNames: ['Loggerhead Sea Turtle', 'sea turtle', 'loggerhead', 'loggerhead sea turtle'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Chelonia mydas', turkishName: 'Yeşil Deniz Kaplumbağası' },
    ],
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(caretta(?:\s+caretta)?)(?=[^\p{L}\p{N}]|$)/iu,
      /(?:^|[^\p{L}\p{N}])deniz\s+kaplumba[gğ]as[ıi](?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Chelonia mydas',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Cheloniidae',
    iucn: 'EN',
    category: 'Sürüngenler',
    turkishNames: ['Yeşil Deniz Kaplumbağası', 'yeşil deniz kaplumbağası'],
    englishNames: ['Green Sea Turtle', 'green sea turtle'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b(ye[sş]il\s+deniz\s+kaplumba[gğ]as[ıi]|chelonia\s+mydas)\b/iu,
    ],
  },
  {
    canonicalName: 'Geronticus eremita',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Threskiornithidae',
    iucn: 'EN',
    category: 'Kuşlar',
    turkishNames: ['Kelaynak', 'kelaynak'],
    englishNames: ['Northern Bald Ibis', 'bald ibis', 'northern bald ibis'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(kelayna[kğ]|geronticus\s+eremita)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Aquila chrysaetos',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Accipitridae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Kaya Kartalı', 'kaya kartalı', 'kartal'],
    englishNames: ['Golden Eagle', 'eagle', 'golden eagle'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Aquila heliaca', turkishName: 'Şah Kartal' },
      { scientificName: 'Haliaeetus albicilla', turkishName: 'Ak Kuyruklu Kartal' },
      { scientificName: 'Circaetus gallicus', turkishName: 'Yılan Kartalı' },
    ],
    recognitionPatterns: [
      /\b(kaya\s+kartal[ıi]|aquila\s+chrysaetos)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Aquila heliaca',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Accipitridae',
    iucn: 'VU',
    category: 'Kuşlar',
    turkishNames: ['Şah Kartal', 'şah kartal'],
    englishNames: ['Eastern Imperial Eagle', 'imperial eagle', 'eastern imperial eagle'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b([sş]ah\s+kartal[ıi]?|aquila\s+heliaca)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Haliaeetus leucocephalus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Accipitridae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Kel Kartal', 'kel kartal'],
    englishNames: ['Bald Eagle', 'bald eagle'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Otis tarda',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Otididae',
    iucn: 'VU',
    category: 'Kuşlar',
    turkishNames: ['Toy Kuşu', 'toy', 'toy kuşu'],
    englishNames: ['Great Bustard', 'great bustard'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b(toy(\s+ku[sş]u)?|otis\s+tarda)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Vipera kaznakovi',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Viperidae',
    iucn: 'EN',
    category: 'Sürüngenler',
    turkishNames: ['Kafkas Burunlu Engereği', 'kafkas engereği'],
    englishNames: ['Caucasian Viper'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b(kafkas\s+engere[gğ]i|vipera\s+kaznakovi)(?:ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Rana holtzi',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Ranidae',
    iucn: 'CR',
    category: 'Amfibiler',
    turkishNames: ['Toros Kurbağası', 'toros kurbağası'],
    englishNames: ['Taurus Frog'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /(?:^|[^\p{L}\p{N}])(toros\s+kurba[gğ]as[ıi]|rana\s+holtzi)(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}\p{N}]|$)/iu,
    ],
  },
  {
    canonicalName: 'Mertensiella caucasica',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Salamandridae',
    iucn: 'VU',
    category: 'Amfibiler',
    turkishNames: ['Kafkas Semenderi', 'kafkas semenderi'],
    englishNames: ['Caucasian Salamander'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    recognitionPatterns: [
      /\b(kafkas\s+semenderi|mertensiella\s+caucasica)(?:ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Tursiops truncatus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Delphinidae',
    iucn: 'LC',
    category: 'Deniz Canlıları',
    turkishNames: ['Afalina (Şişeburunlu Yunus)', 'şişeburunlu yunus', 'afalina', 'yunus'],
    englishNames: ['Common Bottlenose Dolphin', 'dolphin', 'bottlenose dolphin'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Delphinus delphis', turkishName: 'Tırtak (Bayağı Yunus)' },
    ],
    recognitionPatterns: [
      /\b([sş]i[sş]eburunlu\s+yunus|tursiops\s+truncatus|afalina)\b/iu,
      /\byunus(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?\b/iu,
    ],
  },
  {
    canonicalName: 'Cervus elaphus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Cervidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Kızıl Geyik', 'kızıl geyik', 'geyik'],
    englishNames: ['Red Deer', 'deer', 'red deer'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Dama dama', turkishName: 'Alageyik' },
      { scientificName: 'Capreolus capreolus', turkishName: 'Karaca' },
    ],
  },
  {
    canonicalName: 'Capreolus capreolus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Cervidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Karaca', 'karaca'],
    englishNames: ['European Roe Deer', 'roe deer'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Dama dama',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Cervidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Alageyik', 'alageyik'],
    englishNames: ['Fallow Deer', 'fallow deer'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Lutra lutra',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Mustelidae',
    iucn: 'NT',
    category: 'Memeliler',
    turkishNames: ['Avrasya Su Samuru', 'su samuru', 'samur'],
    englishNames: ['Eurasian Otter', 'otter', 'eurasian otter', 'river otter'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Enhydra lutris',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Mustelidae',
    iucn: 'EN',
    category: 'Deniz Canlıları',
    turkishNames: ['Deniz Samuru', 'deniz samuru'],
    englishNames: ['Sea Otter', 'sea otter'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Sciurus vulgaris',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Sciuridae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Kızıl Sincap', 'kızıl sincap', 'sincap'],
    englishNames: ['Eurasian Red Squirrel', 'squirrel', 'red squirrel', 'eurasian red squirrel'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Sciurus anomalus', turkishName: 'Anadolu Sincabı' },
      { scientificName: 'Sciurus carolinensis', turkishName: 'Boz Sincap' },
    ],
  },
  {
    canonicalName: 'Phoenicopterus roseus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Phoenicopteridae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Büyük Flamingo', 'büyük flamingo', 'flamingo'],
    englishNames: ['Greater Flamingo', 'greater flamingo'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Phoenicopterus ruber', turkishName: 'Karayip Flamingosu' },
      { scientificName: 'Phoeniconaias minor', turkishName: 'Küçük Flamingo' },
    ],
  },
  {
    canonicalName: 'Erinaceus concolor',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Erinaceidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Doğu Avrupa Kirpisi', 'kirpi'],
    englishNames: ['Southern White-breasted Hedgehog', 'hedgehog'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Ciconia ciconia',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Ciconiidae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Ak Leylek', 'leylek'],
    englishNames: ['White Stork', 'white stork', 'stork'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Giraffa camelopardalis',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Giraffidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Zürafa', 'zürafa'],
    englishNames: ['Giraffe', 'giraffe'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Loxodonta africana',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Elephantidae',
    iucn: 'EN',
    category: 'Memeliler',
    turkishNames: ['Afrika Savan Fili', 'afrika fili', 'fil'],
    englishNames: ['African Bush Elephant', 'elephant', 'african elephant'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Elephas maximus', turkishName: 'Asya Fili' },
    ],
  },
  {
    canonicalName: 'Elephas maximus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Elephantidae',
    iucn: 'EN',
    category: 'Memeliler',
    turkishNames: ['Asya Fili', 'asya fili'],
    englishNames: ['Asian Elephant', 'asian elephant'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Phascolarctos cinereus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Phascolarctidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Koala', 'koala'],
    englishNames: ['Koala'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Spheniscus demersus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Spheniscidae',
    iucn: 'EN',
    category: 'Kuşlar',
    turkishNames: ['Afrika Pengueni', 'penguen'],
    englishNames: ['African Penguin', 'penguin'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Aptenodytes forsteri', turkishName: 'İmparator Penguen' },
      { scientificName: 'Spheniscus magellanicus', turkishName: 'Macellan Pengueni' },
    ],
  },
  {
    canonicalName: 'Megaptera novaeangliae',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Balaenopteridae',
    iucn: 'LC',
    category: 'Deniz Canlıları',
    turkishNames: ['Kambur Balina', 'kambur balina', 'balina'],
    englishNames: ['Humpback Whale', 'whale', 'humpback whale'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
    alternatives: [
      { scientificName: 'Balaenoptera physalus', turkishName: 'Oluklu Balina' },
      { scientificName: 'Orcinus orca', turkishName: 'Katil Balina' },
    ],
  },
  {
    canonicalName: 'Orcinus orca',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Delphinidae',
    iucn: 'DD',
    category: 'Deniz Canlıları',
    turkishNames: ['Katil Balina (Orka)', 'katil balina', 'orka'],
    englishNames: ['Killer Whale', 'orca', 'killer whale'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Castor fiber',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Castoridae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Avrasya Kunduzu', 'kunduz'],
    englishNames: ['Eurasian Beaver', 'beaver'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Meles meles',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Mustelidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Porsuk', 'porsuk'],
    englishNames: ['European Badger', 'badger', 'european badger'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Sus scrofa',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Suidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Yaban Domuzu', 'yaban domuzu'],
    englishNames: ['Wild Boar', 'wild boar', 'boar'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Capra aegagrus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Bovidae',
    iucn: 'NT',
    category: 'Memeliler',
    turkishNames: ['Yaban Keçisi', 'yaban keçisi', 'dağ keçisi'],
    englishNames: ['Wild Goat', 'wild goat', 'ibex'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Gazella subgutturosa',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Bovidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Ceylan', 'ceylan'],
    englishNames: ['Goitered Gazelle', 'gazelle'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Pelecanus onocrotalus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Pelecanidae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Ak Pelikan', 'pelikan'],
    englishNames: ['Great White Pelican', 'pelican'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Grus grus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Gruidae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Bayağı Turna', 'turna'],
    englishNames: ['Common Crane', 'crane'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Gyps fulvus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Accipitridae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Kızıl Akbaba', 'akbaba'],
    englishNames: ['Griffon Vulture', 'vulture'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Falco peregrinus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Falconidae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Gökdoğan', 'gökdoğan'],
    englishNames: ['Peregrine Falcon', 'peregrine falcon', 'falcon'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Buteo buteo',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Accipitridae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Bayağı Şahin', 'şahin'],
    englishNames: ['Common Buzzard', 'buzzard'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Bubo bubo',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Strigidae',
    iucn: 'LC',
    category: 'Kuşlar',
    turkishNames: ['Bayağı Puhu', 'baykuş'],
    englishNames: ['Eurasian Eagle-Owl', 'owl'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Carcharodon carcharias',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Lamnidae',
    iucn: 'VU',
    category: 'Deniz Canlıları',
    turkishNames: ['Büyük Beyaz Köpekbalığı', 'büyük beyaz köpekbalığı', 'köpekbalığı'],
    englishNames: ['Great White Shark', 'shark', 'great white shark'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Octopus vulgaris',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Octopodidae',
    iucn: 'LC',
    category: 'Deniz Canlıları',
    turkishNames: ['Bayağı Ahtapot', 'ahtapot'],
    englishNames: ['Common Octopus', 'octopus'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Lepus europaeus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Leporidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Bayağı Yabani Tavşan', 'tavşan', 'yabani tavşan'],
    englishNames: ['European Hare', 'hare', 'european hare'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Osphranter rufus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Macropodidae',
    iucn: 'LC',
    category: 'Memeliler',
    turkishNames: ['Kızıl Kanguru', 'kanguru'],
    englishNames: ['Red Kangaroo', 'kangaroo'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Diceros bicornis',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Rhinocerotidae',
    iucn: 'CR',
    category: 'Memeliler',
    turkishNames: ['Siyah Gergedan', 'gergedan'],
    englishNames: ['Black Rhinoceros', 'rhinoceros', 'rhino'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Hippopotamus amphibius',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Hippopotamidae',
    iucn: 'VU',
    category: 'Memeliler',
    turkishNames: ['Su Aygırı', 'su aygırı'],
    englishNames: ['Hippopotamus', 'hippopotamus', 'hippo'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Gorilla gorilla',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Hominidae',
    iucn: 'CR',
    category: 'Memeliler',
    turkishNames: ['Batı Gorili', 'goril'],
    englishNames: ['Western Gorilla', 'gorilla'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Pan troglodytes',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Hominidae',
    iucn: 'EN',
    category: 'Memeliler',
    turkishNames: ['Şempanze', 'şempanze'],
    englishNames: ['Chimpanzee', 'chimpanzee', 'chimp'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
  {
    canonicalName: 'Pongo pygmaeus',
    rank: 'SPECIES',
    kingdom: 'Animalia',
    family: 'Hominidae',
    iucn: 'CR',
    category: 'Memeliler',
    turkishNames: ['Borneo Orangutanı', 'orangutan'],
    englishNames: ['Bornean Orangutan'],
    isDomestic: false,
    domesticPolicy: 'INCLUDE_BY_DEFAULT',
  },
];

// ============================================================================
// GERİYE DÖNÜK UYUMLU SÖZLÜK VE KURAL TÜRETMELERİ
// ============================================================================

export const COMMON_TURKISH_SPECIES: Record<string, { scientificName: string; turkishName: string; iucn: string; category: string }> = (() => {
  const map: Record<string, { scientificName: string; turkishName: string; iucn: string; category: string }> = {};
  for (const item of TAXONOMY_SPECIES_REGISTRY) {
    if (item.canonicalName.includes('(')) continue;
    const primaryTr = item.turkishNames[0] || item.canonicalName;
    for (const trAlias of item.turkishNames) {
      const key = toTrLower(trAlias);
      if (!map[key]) {
        map[key] = {
          scientificName: item.canonicalName,
          turkishName: primaryTr,
          iucn: item.iucn || 'NE',
          category: item.category,
        };
      }
    }
  }
  return map;
})();

export const BILINGUAL_SPECIES_ENTRIES: Array<{
  aliases: string[];
  entry: CommonSpeciesEntry;
}> = TAXONOMY_SPECIES_REGISTRY.map((item) => {
  const cleanSci = item.canonicalName.replace(/\s*\([^)]+\)\s*$/, '').trim();
  const aliases = Array.from(
    new Set([
      ...item.turkishNames.map(a => toTrLower(a)),
      ...item.englishNames.map(a => toTrLower(a)),
    ])
  );
  return {
    aliases,
    entry: {
      scientificName: cleanSci,
      turkishName: item.turkishNames[0] || cleanSci,
      englishName: item.englishNames[0],
      iucn: item.iucn,
      category: item.category,
      isDomestic: item.isDomestic,
      domesticPolicy: item.domesticPolicy,
      usageKey: item.usageKey,
      acceptedUsageKey: item.acceptedUsageKey,
      taxonomicStatus: item.taxonomicStatus,
      synonyms: item.synonyms,
      parentSpeciesKey: item.parentSpeciesKey,
      parentSpeciesName: item.parentSpeciesName,
      populationNote: item.populationNote,
      alternatives: item.alternatives,
    },
  };
});

// Uzun ve özgül kurallar genel tekil kurallardan ("ayı", "kedi") önce değerlendirilir
export const SPECIES_RECOGNITION_RULES: SpeciesRule[] = (() => {
  const withPatterns = TAXONOMY_SPECIES_REGISTRY.filter(
    (e) => e.recognitionPatterns && e.recognitionPatterns.length > 0 && !e.canonicalName.includes('(')
  );
  // Spesifik kurallar önce, tekil genel "Ursus arctos" ("ayı") en sonda kalacak şekilde sırala
  const ordered = [
    ...withPatterns.filter(e => e.canonicalName !== 'Ursus arctos'),
    ...withPatterns.filter(e => e.canonicalName === 'Ursus arctos'),
  ];
  const rules: SpeciesRule[] = ordered.map((e) => ({
    scientificName: e.canonicalName,
    turkishName: e.turkishNames[0] || e.canonicalName,
    family: e.family || 'Animalia',
    patterns: e.recognitionPatterns!,
  }));
  // Geriye dönük: genel tekil "ayı" kalıbı son kural olarak korunur
  rules.push({
    scientificName: 'Ursus arctos',
    turkishName: 'Bozayı',
    family: 'Ursidae',
    patterns: [
      /(?:^|[^\p{L}])(ay[ıi])(?:lar|ler)?(?:[ıiuü]|n[ıiuü]|[ıiuü]n|n[ıiuü]n|[ae]|y[ae]|[dt][ae]|[dt][ae]n)?(?=[^\p{L}]|$)/iu,
    ],
  });
  return rules;
})();

const COMMON_SPECIES_INDEX = (() => {
  const exactMap = new Map<string, CommonSpeciesEntry>();
  const foldedMap = new Map<string, CommonSpeciesEntry>();
  for (const item of BILINGUAL_SPECIES_ENTRIES) {
    for (const alias of item.aliases) {
      const exactKey = toTrLower(alias);
      if (!exactMap.has(exactKey)) {
        exactMap.set(exactKey, item.entry);
      }
      const foldedKey = foldTurkishChars(alias);
      if (!foldedMap.has(foldedKey)) {
        foldedMap.set(foldedKey, item.entry);
      }
    }
  }
  return { exactMap, foldedMap };
})();

export function lookupCommonSpeciesEntry(query: string): CommonSpeciesEntry | null {
  const lower = toTrLower(query);
  for (const variant of stripCommonPlurals(lower)) {
    const exact = COMMON_SPECIES_INDEX.exactMap.get(variant);
    if (exact) return exact;
  }
  const folded = foldTurkishChars(query);
  for (const variant of stripCommonPlurals(folded)) {
    const match = COMMON_SPECIES_INDEX.foldedMap.get(variant);
    if (match) return match;
  }
  return null;
}

export function lookupRegistryEntryByScientificName(scientificName: string): CommonSpeciesEntry | null {
  const cleanLower = normalizeSearchQuery(scientificName).toLowerCase();
  return (
    BILINGUAL_SPECIES_ENTRIES.find(
      (e) =>
        e.entry.scientificName.toLowerCase() === cleanLower ||
        Boolean(e.entry.synonyms?.some((s) => s.toLowerCase() === cleanLower))
    )?.entry || null
  );
}

// ============================================================================
// BELİRSİZ GENEL HAYVAN İSİMLERİ & NETLEŞTİRME POLİTİKASI
// ============================================================================

export const AMBIGUOUS_GENERIC_ANIMALS: TaxonRegistryAmbiguityRule[] = [
  {
    id: 'kartal',
    pattern: /(?:^|[^\p{L}])kartal(?:lar|ları|ların|ı|ın|a|da)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(kaya\s+kartal[ıi]?|[sş]ah\s+kartal[ıi]?|bal[ıi]k\s+kartal[ıi]?|y[ıi]lan\s+kartal[ıi]?|bozk[ıi]r\s+kartal[ıi]?|ak\s+kuyruklu\s+kartal|c[üu]ce\s+kartal|alt[ıi]n\s+kartal)(?=[^\p{L}]|$)/iu,
    label: 'Kartal',
    mode: 'CLARIFY_WITH_CANDIDATES',
    groupId: 'kartal',
    suggestions: ['Kaya Kartalı (Aquila chrysaetos)', 'Şah Kartal (Aquila heliaca)'],
  },
  {
    id: 'geyik',
    pattern: /(?:^|[^\p{L}])geyik(?:ler|leri|lerin|i|in|e|te)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(k[ıi]z[ıi]l\s+geyik|ala\s*geyik|ren\s+geyi[gğ]i|kafkas\s+geyi[gğ]i)(?=[^\p{L}]|$)/iu,
    label: 'Geyik',
    mode: 'CLARIFY_WITH_CANDIDATES',
    groupId: 'geyik',
    suggestions: ['Kızıl Geyik (Cervus elaphus)', 'Alageyik (Dama dama)', 'Karaca (Capreolus capreolus)'],
  },
  {
    id: 'ayi',
    pattern: /(?:^|[^\p{L}])ay[ıi](?:lar|ları|ların|y[ıi]|n[ıi]n|da)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(boz\s*ay[ıi]|kutup\s+ay[ıi]s[ıi]|kara\s+ay[ıi]|g[öo]zl[üu]kl[üu]\s+ay[ıi]|malay\s+ay[ıi]s[ıi]|panda\s+ay[ıi]s[ıi])(?=[^\p{L}]|$)/iu,
    label: 'Ayı',
    mode: 'CLARIFY_WITH_CANDIDATES',
    groupId: 'ayi',
    suggestions: ['Bozayı (Ursus arctos)', 'Kutup Ayısı (Ursus maritimus)'],
  },
  {
    id: 'kaplumbaga',
    pattern: /(?:^|[^\p{L}])kaplumba[gğ]a(?:lar|ları|ların|y[ıi]|n[ıi]n|da)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(caretta|deniz\s+kaplumba[gğ]as[ıi]|ye[sş]il\s+deniz\s+kaplumba[gğ]as[ıi]|iriba[sş]|tosba[gğ]a|nil\s+kaplumba[gğ]as[ıi])(?=[^\p{L}]|$)/iu,
    label: 'Kaplumbağa',
    mode: 'CLARIFY_WITH_CANDIDATES',
    groupId: 'kaplumbaga',
    suggestions: ['İribaş Deniz Kaplumbağası (Caretta caretta)', 'Yeşil Deniz Kaplumbağası (Chelonia mydas)', 'Adi Tosbağa (Testudo graeca)'],
  },
  {
    id: 'fok',
    pattern: /(?:^|[^\p{L}])fok(?:lar|ları|ların|u|un|ta)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(akdeniz\s+foku|deniz\s+foku|ke[sş]i[sş]\s+foku)(?=[^\p{L}]|$)/iu,
    label: 'Fok',
    mode: 'CLARIFY_WITH_CANDIDATES',
    suggestions: ['Akdeniz Foku (Monachus monachus)'],
  },
  {
    id: 'ari',
    pattern: /(?:^|[^\p{L}])ar[ıi](?:lar|ları|ların|lara|larda|lardan|y[ıi]|s[ıi]|s[ıi]n[ıi]|s[ıi]n[ıi]n|n[ıi]n|n[ıi]|ya|da|dan)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(bal\s+ar[ıi]s[ıi]|kafkas\s+ar[ıi]s[ıi]|anadolu\s+ar[ıi]s[ıi]|bombus(?:\s+ar[ıi]s[ıi])?|toprak\s+yaban\s+ar[ıi]s[ıi]|yaban\s+ar[ıi]s[ıi]|e[sş]ek\s+ar[ıi]s[ıi]|do[gğ]u\s+e[sş]ek\s+ar[ıi]s[ıi]|marangoz\s+ar[ıi]s[ıi])(?=[^\p{L}]|$)/iu,
    label: 'Arı',
    mode: 'CLARIFY_WITH_CANDIDATES',
    suggestions: [
      'Bal Arısı (Apis mellifera)',
      'Toprak Yaban Arısı (Bombus terrestris)',
      'Eşek Arısı (Vespa crabro)',
      'Doğu Eşek Arısı (Vespa orientalis)',
      'Mor Marangoz Arısı (Xylocopa violacea)',
    ],
  },
  {
    id: 'kopek',
    pattern: /(?:^|[^\p{L}])k[öo]pe(?:k|kler|kleri|klerin|ği|ğin|ğe|kte)(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(evcil\s+k[öo]pek|sokak\s+k[öo]pe[gğ]i|k[öo]pek\s*bal[ıi][gğ][ıi]|asya\s+yaban\s+k[öo]pe[gğ]i|afrika\s+yaban\s+k[öo]pe[gğ]i)(?=[^\p{L}]|$)/iu,
    label: 'Köpek',
    mode: 'CLARIFY_WITH_CANDIDATES',
    suggestions: ['Evcil Köpek (Canis lupus familiaris)', 'Bozkurt (Canis lupus)', 'Altın Çakal (Canis aureus)'],
  },
  {
    id: 'kedi',
    pattern: /(?:^|[^\p{L}])kedi(?:ler|leri|lerin|lere|lerde|lerden|yi|si|sinin|nin|ye|de|den)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(evcil\s+kedi|sokak\s+kedisi|van\s+kedisi|ankara\s+kedisi|tekir(?:\s+kedi)?|yaban\s+kedisi|saz\s+kedisi|sazl[ıi]k\s+kedisi|orman\s+kedisi|karakulak|va[sş]ak)(?=[^\p{L}]|$)/iu,
    label: 'Kedi',
    mode: 'TAXON_GROUP_DISCOVERY',
    groupId: 'kedi',
    suggestions: [
      'Evcil Kedi (Felis catus)',
      'Yaban Kedisi (Felis silvestris)',
      'Saz Kedisi (Felis chaus)',
      'Bayağı Vaşak (Lynx lynx)',
      'Karakulak (Caracal caracal)',
    ],
  },
  {
    id: 'zebra',
    pattern: /(?:^|[^\p{L}])zebra(?:lar|ları|ların|lara|larda|yı|nın|ya|da)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(ova\s+zebras[ıi]|baya[gğ][ıi]\s+zebra|da[gğ]\s+zebras[ıi]|dag\s+zebrasi|grevy\s+zebras[ıi])(?=[^\p{L}]|$)/iu,
    label: 'Zebra',
    mode: 'TAXON_GROUP_DISCOVERY',
    groupId: 'zebra',
    suggestions: [
      'Ova Zebrası (Equus quagga)',
      'Dağ Zebrası (Equus zebra)',
      'Grevy Zebrası (Equus grevyi)',
    ],
  },
  {
    id: 'genel-grup',
    pattern: /(?:^|[^\p{L}])(ku[sş]|bal[ıi]k|y[ıi]lan|b[öo]cek|[öo]r[üu]mcek|kertenkele|kurba[gğ]a)(?:lar|ler|ları|leri|ların|lerin|u|ü|ı|i)?(?=[^\p{L}]|$)/iu,
    qualifierPattern: /(?:^|[^\p{L}])(toy\s+ku[sş]u|toros\s+kurba[gğ]as[ıi]|k[öo]pekbal[ıi][gğ][ıi]|balina\s+k[öo]pekbal[ıi][gğ][ıi]|y[ıi]lan\s+kartal[ıi]?)(?=[^\p{L}]|$)/iu,
    label: 'Genel hayvan grubu',
    mode: 'CLARIFY_WITH_CANDIDATES',
    suggestions: ['Kelaynak (Geronticus eremita)', 'Toros Kurbağası (Rana holtzi)', 'Büyük Beyaz Köpekbalığı (Carcharodon carcharias)'],
  },
];

export function resolveAmbiguityRule(
  normalizedText: string,
  options: { requireClarificationOnly?: boolean } = {}
): TaxonRegistryAmbiguityRule | null {
  const { requireClarificationOnly = false } = options;
  for (const amb of AMBIGUOUS_GENERIC_ANIMALS) {
    if (requireClarificationOnly && amb.mode !== 'CLARIFY_WITH_CANDIDATES') continue;
    if (amb.pattern.test(normalizedText) && (!amb.qualifierPattern || !amb.qualifierPattern.test(normalizedText))) {
      return amb;
    }
  }
  return null;
}

// ============================================================================
// TAKSONOMİK GRUP PROFİLLERİ
// ============================================================================

export const TAXONOMIC_GROUP_PROFILES: TaxonGroupProfile[] = [
  {
    id: 'tilki',
    displayName: 'Tilki Türleri',
    aliases: ['tilki', 'tilkiler', 'tilki türleri', 'fox', 'foxes'],
    subgroups: [
      {
        id: 'tilki-gercek',
        label: 'Tüm Tilki Cinsleri (Vulpes ve İlgili Tilkiler)',
        description: 'Gerçek tilkiler (Vulpes) ve yakın tilki cinslerini (Urocyon, Cerdocyon, Otocyon, Lycalopex) kapsar.',
        members: [
          { scientificName: 'Vulpes', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
          { scientificName: 'Urocyon', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
          { scientificName: 'Cerdocyon', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
          { scientificName: 'Otocyon', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
          { scientificName: 'Lycalopex', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
        ],
        genusBiologicalLabels: {
          vulpes: 'Gerçek Tilki (Vulpes)',
          urocyon: 'Boz Tilki Cinsi (Urocyon)',
          cerdocyon: 'Yengeç Yiyen Tilki (Cerdocyon)',
          otocyon: 'İri Kulaklı Tilki (Otocyon)',
          lycalopex: 'Güney Amerika Tilkisi / Zorro (Lycalopex)',
        },
        membershipPolicyNote: 'Yalnızca yaşayan veya doğrulanmış tilki cinsleri listelenir; doğrulanmamış tarihsel adlar belirsiz olarak işaretlenir.',
      },
      {
        id: 'tilki-vulpes',
        label: 'Gerçek Tilkiler (Vulpes)',
        description: 'Kızıl tilki, kutup tilkisi, çöl tilkisi (fennek) ve korsak gibi Vulpes cinsi türleri.',
        members: [
          { scientificName: 'Vulpes', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
        ],
        genusBiologicalLabels: {
          vulpes: 'Gerçek Tilki (Vulpes)',
        },
      },
    ],
  },
  {
    id: 'kurt',
    displayName: 'Kurt Türleri',
    aliases: ['kurt', 'kurtlar', 'kurt türleri', 'wolf', 'wolves'],
    subgroups: [
      {
        id: 'kurt-gercek',
        label: 'Gerçek Kurtlar (Biyolojik Kurt Türleri)',
        description: 'Bozkurt (Canis lupus), Doğu Kanada kurdu (C. lycaon), Habeş kurdu (C. simensis) ve Afrika altın kurdu (C. lupaster kompleksi). Çakallar, koyote, yeleli kurt, Asya yaban köpeği ve evcil köpek kayıtları hariçtir.',
        members: [
          { scientificName: 'Canis', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
        ],
        allowedCanonicalNames: [
          'Canis lupus',
          'Canis lycaon',
          'Canis simensis',
          'Canis lupaster',
          'Canis anthus',
        ],
        mergedEquivalents: {
          'canis anthus': 'canis lupaster',
        },
        excludedScientificNames: [
          'Canis aureus',
          'Canis adustus',
          'Canis mesomelas',
          'Canis latrans',
          'Canis familiaris',
          'Canis lupus familiaris',
          'Cuon alpinus',
          'Canis alopex',
          'Canis primaevus',
          'Canis niger',
        ],
        excludedTaxonKeys: [6164210, 5219200],
        excludedOrderNames: ['Araneae'],
        excludedFamilyNames: ['Lycosidae'],
        genusBiologicalLabels: {
          canis: 'Biyolojik Kurt Türü (Canis lupus / lycaon / simensis / lupaster)',
        },
        membershipPolicyNote: 'Yalnızca cins adına bakılarak tür kabul edilmez. Çakallar, koyote, Asya yaban köpeği (Cuon alpinus) ve evcil köpek alt türü (Canis lupus familiaris) gerçek kurtlardan ayrılmıştır.',
      },
      {
        id: 'kurt-cakallar',
        label: 'Çakallar (Altın, Çizgili ve Kara Sırtlı Çakal)',
        description: 'Biyolojik olarak kurt değil çakal olan türler: Altın çakal (Canis aureus), Çizgili çakal (C. adustus) ve Kara sırtlı çakal (C. mesomelas).',
        members: [
          { scientificName: 'Canis', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
        ],
        allowedCanonicalNames: ['Canis aureus', 'Canis adustus', 'Canis mesomelas'],
        genusBiologicalLabels: {
          canis: 'Çakal Türü (Kurt Değil)',
        },
        membershipPolicyNote: 'Canis cinsinde yer almalarına rağmen biyolojik ve yaygın ad bakımından kurt değil çakaldır.',
      },
      {
        id: 'kurt-koyote',
        label: 'Koyote / Kır Kurdu (Canis latrans)',
        description: 'Kuzey Amerika kökenli kır kurdu / koyote (Canis latrans). Gerçek bozkurtlardan ve çakallardan ayrı değerlendirilir.',
        members: [
          { scientificName: 'Canis', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
        ],
        allowedCanonicalNames: ['Canis latrans'],
        genusBiologicalLabels: {
          canis: 'Koyote / Kır Kurdu (Canis latrans)',
        },
        membershipPolicyNote: 'Türkçede yaygın olarak kır kurdu adıyla anılsa da biyolojik olarak koyote (prairie wolf) ayrı bir alt grup olarak sunulur.',
      },
      {
        id: 'kurt-yeleli',
        label: 'Yeleli Kurt (Chrysocyon brachyurus)',
        description: 'Güney Amerika savanlarına özgü Chrysocyon cinsinin tek yaşayan türü; gerçek kurtlardan (Canis) evrimsel olarak ayrıdır.',
        members: [
          { scientificName: 'Chrysocyon', expectedRank: 'GENUS', expectedFamily: 'Canidae' },
        ],
        allowedCanonicalNames: ['Chrysocyon brachyurus'],
        genusBiologicalLabels: {
          chrysocyon: 'Yeleli Kurt (Chrysocyon — Güney Amerika Canid)',
        },
        membershipPolicyNote: 'Yaygın adı kurt olsa da Canis cinsi gerçek kurtlarla aynı alt grupta gösterilmez.',
      },
    ],
  },
  {
    id: 'ayi',
    displayName: 'Ayı Türleri',
    aliases: ['ayı', 'ayılar', 'ayı türleri', 'bear', 'bears'],
    subgroups: [
      {
        id: 'ayi-ursidae',
        label: 'Tüm Ayıgiller (Ursidae)',
        description: 'Bozayı, kutup ayısı, Amerikan kara ayısı, Asya kara ayısı, dev panda ve diğer yaşayan Ursidae türleri.',
        members: [
          { scientificName: 'Ursidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
        ],
        genusBiologicalLabels: {
          ursus: 'Ursus Cinsi Ayı',
          tremarctos: 'And Ayısı (Tremarctos)',
          melursus: 'Tembel Ayı (Melursus)',
          helarctos: 'Güneş Ayısı (Helarctos)',
          ailuropoda: 'Dev Panda (Ailuropoda — Ursidae)',
        },
        membershipPolicyNote: 'Fosil türler (ör. Ursus spelaeus) hariç tutulur; yaşayan statüsü doğrulanamayan tarihsel kayıtlar (ör. Ursus ingressus) belirsiz/tarihsel olarak işaretlenir.',
      },
      {
        id: 'ayi-ursus',
        label: 'Bozayı, Kutup & Kara Ayılar (Ursus)',
        description: 'Bozayı (Ursus arctos), kutup ayısı (U. maritimus), Amerikan kara ayısı (U. americanus) ve Asya kara ayısı (U. thibetanus).',
        members: [
          { scientificName: 'Ursus', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
        ],
        genusBiologicalLabels: {
          ursus: 'Gerçek Ursus Ayısı',
        },
      },
      {
        id: 'ayi-panda',
        label: 'Dev Panda (Ailuropoda)',
        description: 'Ayıgiller (Ursidae) familyasının bambu ile beslenen özelleşmiş cinsi: Dev Panda (Ailuropoda melanoleuca).',
        members: [
          { scientificName: 'Ailuropoda', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
        ],
        genusBiologicalLabels: {
          ailuropoda: 'Dev Panda (Ailuropoda — Ursidae)',
        },
      },
      {
        id: 'ayi-tropikal-and',
        label: 'And, Güneş & Tembel Ayıları (Tremarctos, Helarctos, Melursus)',
        description: 'Gözlüklü And ayısı (Tremarctos ornatus), Malaya güneş ayısı (Helarctos malayanus) ve Tembel ayı (Melursus ursinus).',
        members: [
          { scientificName: 'Tremarctos', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
          { scientificName: 'Helarctos', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
          { scientificName: 'Melursus', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
        ],
        genusBiologicalLabels: {
          tremarctos: 'And Ayısı (Tremarctos)',
          helarctos: 'Güneş Ayısı (Helarctos)',
          melursus: 'Tembel Ayı (Melursus)',
        },
      },
    ],
  },
  {
    id: 'panda',
    displayName: 'Panda Türleri (Dev Panda & Kızıl Panda)',
    aliases: ['panda', 'pandalar', 'panda türleri', 'pandas'],
    subgroups: [
      {
        id: 'panda-tumu',
        label: 'Tüm Pandalar (Dev Panda & Kızıl Panda)',
        description: 'Gerçek memeli panda türleri: Ayıgiller (Ursidae) familyasından Dev Panda (Ailuropoda melanoleuca) ve Ailuridae familyasından Kızıl Panda (Ailurus fulgens).',
        members: [
          { scientificName: 'Ailuropoda', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
          { scientificName: 'Ailurus', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
        ],
        allowedCanonicalNames: ['Ailuropoda melanoleuca', 'Ailurus fulgens'],
        excludedClassNames: ['Gastropoda'],
        genusBiologicalLabels: {
          ailuropoda: 'Dev Panda (Ailuropoda melanoleuca — Ursidae)',
          ailurus: 'Kızıl Panda (Ailurus fulgens — Ailuridae)',
        },
        membershipPolicyNote: 'Yalnızca yaşayan gerçek memeli panda türleri (Dev Panda ve Kızıl Panda) sunulur; yaygın ad benzerliği taşıyan ilgisiz taksonlar (ör. Hedleyella kara salyangozları) kapsam dışıdır.',
      },
      {
        id: 'panda-dev',
        label: 'Dev Panda (Ailuropoda)',
        description: "Ayıgiller (Ursidae) familyasının Çin'e özgü bambu ile beslenen türü: Dev Panda (Ailuropoda melanoleuca).",
        members: [
          { scientificName: 'Ailuropoda', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
        ],
        allowedCanonicalNames: ['Ailuropoda melanoleuca'],
        genusBiologicalLabels: {
          ailuropoda: 'Dev Panda (Ailuropoda melanoleuca — Ursidae)',
        },
      },
      {
        id: 'panda-kizil',
        label: 'Kızıl Panda (Ailurus)',
        description: "Doğu Himalayalar ve Güneybatı Çin'e özgü Ailuridae familyasının Kızıl Panda (Ailurus fulgens) türü.",
        members: [
          { scientificName: 'Ailurus', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
        ],
        allowedCanonicalNames: ['Ailurus fulgens'],
        genusBiologicalLabels: {
          ailurus: 'Kızıl Panda (Ailurus fulgens — Ailuridae)',
        },
      },
    ],
  },
  {
    id: 'kartal',
    displayName: 'Kartal Türleri',
    aliases: ['kartal', 'kartallar', 'kartal türleri', 'eagle', 'eagles'],
    subgroups: [
      {
        id: 'kartal-gercek',
        label: 'Gerçek & Tepeli Kartallar (Aquila, Clanga kompleksi, Hieraaetus, Harpia vb.)',
        description: 'Gerçek kartallar (Aquila / Clanga kompleksi, Hieraaetus), tropikal orman/tepeli kartallar (Harpia, Pithecophaga, Morphnus, Harpyopsis) ve atmaca kartalları (Spizaetus, Nisaetus). Şahin, atmaca, akbaba, çaylak, balık kartalı ve yılan kartalları hariçtir.',
        members: [
          { scientificName: 'Aquila', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Hieraaetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Lophaetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Polemaetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Stephanoaetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Ictinaetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Spizaetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Nisaetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Harpia', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Pithecophaga', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Morphnus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Harpyopsis', expectedRank: 'GENUS', expectedClass: 'Aves' },
        ],
        excludedGenusNames: ['Buteo', 'Accipiter', 'Gyps', 'Milvus', 'Circus', 'Pandion', 'Circaetus', 'Terathopius', 'Haliaeetus', 'Icthyophaga'],
        genusBiologicalLabels: {
          aquila: 'Gerçek Kartal (Aquila / Aquilinae)',
          hieraaetus: 'Cüce / Gerçek Kartal (Hieraaetus)',
          lophaetus: 'Sorguçlu Kartal (Lophaetus)',
          polemaetus: 'Dövüşken Kartal (Polemaetus)',
          stephanoaetus: 'Taçlı Kartal (Stephanoaetus)',
          ictinaetus: 'Kara Kartal (Ictinaetus)',
          spizaetus: 'Atmaca Kartalı (Spizaetus)',
          nisaetus: 'Atmaca Kartalı (Nisaetus)',
          harpia: 'Harpi Kartalı (Harpiinae)',
          pithecophaga: 'Filipin Kartalı (Pithecophaga)',
          morphnus: 'Tepeli Orman Kartalı (Morphnus)',
          harpyopsis: 'Papua Kartalı (Harpyopsis)',
        },
        membershipPolicyNote: 'Clanga (Büyük/Küçük Orman Kartalı) GBIF Backbone içinde Aquila altında yer alır. Şahin (Buteo), atmaca (Accipiter), akbaba (Gyps), çaylak (Milvus), delice (Circus), balık kartalı ve yılan kartalları karıştırılmaz.',
      },
      {
        id: 'kartal-deniz',
        label: 'Deniz & Balıkçı Kartalları (Haliaeetus / Icthyophaga)',
        description: 'Ak kuyruklu kartal, kel kartal ve deniz/balıkçı kartalı cinsleri (Haliaeetus, Icthyophaga).',
        members: [
          { scientificName: 'Haliaeetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Icthyophaga', expectedRank: 'GENUS', expectedClass: 'Aves' },
        ],
        genusBiologicalLabels: {
          haliaeetus: 'Deniz Kartalı (Haliaeetus)',
          icthyophaga: 'Balıkçı Kartal (Icthyophaga)',
        },
        membershipPolicyNote: 'Deniz ve balıkçı kartalları (Haliaeetinae) gerçek kara kartallarından (Aquilinae) ayrı alt grupta sunulur.',
      },
      {
        id: 'kartal-yilan',
        label: 'Yılan Kartalları & Cambaz Kartal (Circaetus / Terathopius)',
        description: 'Yılan kartalları (Circaetus) ve ayrı bir Circaetinae türü olan Cambaz Kartal / Bateleur (Terathopius ecaudatus).',
        members: [
          { scientificName: 'Circaetus', expectedRank: 'GENUS', expectedClass: 'Aves' },
          { scientificName: 'Terathopius', expectedRank: 'GENUS', expectedClass: 'Aves' },
        ],
        genusBiologicalLabels: {
          circaetus: 'Yılan Kartalı (Circaetus — Circaetinae)',
          terathopius: 'Cambaz Kartal / Bateleur (Terathopius ecaudatus — gerçek kartal değil)',
        },
        membershipPolicyNote: 'Circaetus türleri yılan kartalıdır; Terathopius ecaudatus ise gerçek Aquila kartalı olarak etiketlenmez, kendi yaygın adı (Cambaz Kartal / Bateleur) ile tanımlanır.',
      },
      {
        id: 'kartal-balik',
        label: 'Balık Kartalı (Pandion — Pandionidae)',
        description: 'Accipitridae dışındaki ayrı Pandionidae familyasına ait balık kartalı (Osprey) türleri.',
        members: [
          { scientificName: 'Pandion', expectedRank: 'GENUS', expectedClass: 'Aves' },
        ],
        genusBiologicalLabels: {
          pandion: 'Balık Kartalı / Osprey (Pandionidae familyası)',
        },
        membershipPolicyNote: 'Biyolojik olarak Accipitridae kartallarından ayrı Pandionidae familyasında yer alır.',
      },
    ],
  },
  {
    id: 'geyik',
    displayName: 'Geyik Türleri',
    aliases: ['geyik', 'geyikler', 'geyik türleri', 'deer'],
    subgroups: [
      {
        id: 'geyik-cervidae',
        label: 'Geyikgiller (Cervidae)',
        description: 'Kızıl geyik, alageyik, karaca, sığın, ren geyiği ve ak kuyruklu geyik türleri.',
        members: [
          { scientificName: 'Cervidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
        ],
        membershipPolicyNote: 'Yaşayan Cervidae türleri esas alınır; fosil cins/türler (ör. Megaceroides, Dicrocerus) varsayılan görünümde filtrelenir, belirsiz kayıtlar işaretlenir.',
      },
    ],
  },
  {
    id: 'kaplumbaga',
    displayName: 'Kaplumbağa Türleri',
    aliases: ['kaplumbağa', 'kaplumbağalar', 'kaplumbağa türleri', 'turtle', 'turtles', 'tortoise', 'tortoises'],
    subgroups: [
      {
        id: 'kaplumbaga-tumu',
        label: 'Tüm Kaplumbağalar (Testudines)',
        description: 'Kara, deniz ve tatlı su kaplumbağalarının tamamını kapsar.',
        members: [
          { scientificName: 'Testudines', expectedRank: 'CLASS' },
        ],
      },
      {
        id: 'kaplumbaga-kara',
        label: 'Kara Kaplumbağaları (Testudinidae)',
        description: 'Adi tosbağa (Testudo graeca), Trakya tosbağası ve diğer kara kaplumbağası türleri.',
        members: [
          { scientificName: 'Testudinidae', expectedRank: 'FAMILY' },
        ],
        genusBiologicalLabels: {
          testudo: 'Kara Kaplumbağası (Testudinidae)',
        },
      },
      {
        id: 'kaplumbaga-deniz',
        label: 'Deniz Kaplumbağaları (Cheloniidae & Dermochelyidae)',
        description: 'Caretta caretta, Yeşil deniz kaplumbağası (Chelonia mydas) ve Deri sırtlı deniz kaplumbağası.',
        members: [
          { scientificName: 'Cheloniidae', expectedRank: 'FAMILY' },
          { scientificName: 'Dermochelyidae', expectedRank: 'FAMILY' },
        ],
        membershipPolicyNote: 'Kretase/Eosen fosil deniz kaplumbağaları (ör. Toxochelys, Tasbacka, Eosphargis) varsayılan görünümde filtrelenir.',
      },
      {
        id: 'kaplumbaga-tatlisu',
        label: 'Tatlı Su & Bataklık Kaplumbağaları',
        description: 'Çizgili kaplumbağa (Mauremys), benekli kaplumbağa (Emys), Fırat kaplumbağası (Rafetus/Trionychidae) ve doğrulanmış tüm tatlı su familyaları.',
        members: [
          { scientificName: 'Geoemydidae', expectedRank: 'FAMILY' },
          { scientificName: 'Emydidae', expectedRank: 'FAMILY' },
          { scientificName: 'Trionychidae', expectedRank: 'FAMILY' },
          { scientificName: 'Pelomedusidae', expectedRank: 'FAMILY' },
          { scientificName: 'Chelidae', expectedRank: 'FAMILY' },
          { scientificName: 'Kinosternidae', expectedRank: 'FAMILY' },
          { scientificName: 'Chelydridae', expectedRank: 'FAMILY' },
          { scientificName: 'Podocnemididae', expectedRank: 'FAMILY' },
          { scientificName: 'Carettochelyidae', expectedRank: 'FAMILY' },
          { scientificName: 'Platysternidae', expectedRank: 'FAMILY' },
          { scientificName: 'Dermatemydidae', expectedRank: 'FAMILY' },
        ],
      },
    ],
  },
  {
    id: 'kedi',
    displayName: 'Kedi Türleri (Evcil & Yabani Ayrımı)',
    aliases: ['kedi', 'kediler', 'yabani kedi', 'yabani kediler', 'kedi türleri', 'kedigiller', 'felidae', 'cat', 'cats', 'wildcat', 'wildcats', 'wild cat', 'wild cats', 'felid', 'felids'],
    subgroups: [
      {
        id: 'kedi-tumu',
        label: 'Tüm Kediler (Evcil & Yabani Felidae)',
        description: 'Seçili kapsamda gözlenen evcil kedi (Felis catus) ile tüm yabani Felidae türlerini (Yaban kedisi, Saz kedisi, Vaşak, Karakulak, Leopar vb.) birlikte listeler.',
        members: [
          { scientificName: 'Felidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
        ],
        allowDomestic: true,
        membershipPolicyNote: 'Evcil kedi (Felis catus) ve yabani Felidae türleri birlikte listelenir; evcil türleri hariç tutmak için "Yabani Kediler (Evcil Kedi Hariç)" sekmesini seçebilirsiniz.',
      },
      {
        id: 'kedi-yabani',
        label: 'Yabani Kediler (Evcil Kedi Hariç)',
        description: 'Yaban kedisi (Felis silvestris), saz kedisi (Felis chaus), karakulak, vaşak, leopar, kaplan, aslan, çita ve tüm yabani Felidae türleri (Felis catus hariç).',
        members: [
          { scientificName: 'Felidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
        ],
        excludedScientificNames: ['Felis catus'],
        excludedTaxonKeys: [2435035],
        allowDomestic: false,
        membershipPolicyNote: 'Evcil kedi (Felis catus) yabani kedi listesinden çıkarılmış ve ayrı "Evcil Kedi" sekmesine ayrılmıştır.',
      },
      {
        id: 'kedi-evcil',
        label: 'Evcil Kedi (Felis catus)',
        description: 'Yalnızca evcilleştirilmiş evcil kedi türünü (Felis catus) yabani kedilerden ayrı olarak gösterir.',
        members: [
          { scientificName: 'Felis', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
        ],
        allowedCanonicalNames: ['Felis catus'],
        allowDomestic: true,
        genusBiologicalLabels: {
          felis: 'Evcil Kedi (Domesticated)',
        },
        membershipPolicyNote: 'Evcil kedi yabani Felidae türleriyle karıştırılmaz.',
      },
      {
        id: 'kedi-kucuk',
        label: 'Küçük & Orta Boy Yabani Kediler',
        description: 'Yaban kedisi (Felis silvestris), saz kedisi (Felis chaus), vaşak, karakulak, ocelot (Leopardus), pars kedisi (Prionailurus), serval (Leptailurus), Asya altın kedisi (Catopuma), mermer kedisi (Pardofelis) ve jaguarundi (Puma yagouaroundi).',
        members: [
          { scientificName: 'Felis', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Lynx', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Caracal', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Leopardus', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Prionailurus', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Leptailurus', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Catopuma', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Pardofelis', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Profelis', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Puma', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
        ],
        excludedScientificNames: ['Felis catus', 'Puma concolor'],
        excludedTaxonKeys: [2435035],
        allowDomestic: false,
        genusBiologicalLabels: {
          felis: 'Küçük Yaban Kedisi (Felis)',
          lynx: 'Vaşak (Lynx)',
          caracal: 'Karakulak (Caracal)',
          leopardus: 'Neotropikal Küçük/Orta Yaban Kedisi (Leopardus)',
          prionailurus: 'Asya Küçük Yaban Kedisi (Prionailurus)',
          leptailurus: 'Serval (Leptailurus)',
          catopuma: 'Katopuma (Catopuma)',
          pardofelis: 'Mermer Kedisi (Pardofelis)',
          profelis: 'Afrika Altın Kedisi (Profelis)',
          puma: 'Jaguarundi — Küçük/Orta Yaban Kedisi (Puma yagouaroundi)',
        },
        membershipPolicyNote: 'Evcil kedi (Felis catus) ve büyük kedi Puma concolor hariç tutulmuştur; Puma yagouaroundi (jaguarundi) büyük kedi değil küçük/orta boy yabani kedi olarak burada sunulur.',
      },
      {
        id: 'kedi-buyuk',
        label: 'Büyük Kediler (Panthera, Uncia, Neofelis, Acinonyx, Puma concolor)',
        description: 'Aslan, kaplan, leopar, jaguar, kar leoparı (Uncia uncia), bulutlu leoparlar (Neofelis), çita (Acinonyx) ve puma (Puma concolor). Jaguarundi (Puma yagouaroundi) hariçtir.',
        members: [
          { scientificName: 'Panthera', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Uncia', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Neofelis', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Acinonyx', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
          { scientificName: 'Puma', expectedRank: 'GENUS', expectedFamily: 'Felidae' },
        ],
        excludedScientificNames: ['Puma yagouaroundi'],
        allowDomestic: false,
        genusBiologicalLabels: {
          panthera: 'Büyük Kedi (Panthera)',
          uncia: 'Kar Leoparı — Büyük Kedi (Uncia)',
          neofelis: 'Bulutlu Leopar — Büyük Kedi (Neofelis)',
          acinonyx: 'Çita — Büyük Kedi (Acinonyx)',
          puma: 'Puma / Dağ Aslanı — Büyük Kedi (Puma concolor)',
        },
        membershipPolicyNote: 'Kar leoparı (Uncia uncia) ve bulutlu leoparlar (Neofelis) dahil edilmiş, jaguarundi (Puma yagouaroundi) büyük kedilerden çıkarılmıştır.',
      },
    ],
  },
  {
    id: 'balina',
    displayName: 'Balina Türleri',
    aliases: ['balina', 'balinalar', 'balina türleri', 'whale', 'whales'],
    subgroups: [
      {
        id: 'balina-buyuk',
        label: 'Balinalar (Çubuklu & Büyük Dişli Balinalar)',
        description: 'Kambur, oluklu, mavi, ispermeçet ve gagalı balina familyalarını içerir (Rhincodon typus balina köpekbalığı kesinlikle hariçtir).',
        members: [
          { scientificName: 'Balaenidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Balaenopteridae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Eschrichtiidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Cetotheriidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Physeteridae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Kogiidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Ziphiidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Monodontidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
        ],
        excludedScientificNames: ['Rhincodon typus'],
        excludedClassNames: ['Elasmobranchii', 'Actinopterygii'],
      },
      {
        id: 'balina-mysticeti',
        label: 'Çubuklu (Dişsiz) Balinalar',
        description: 'Mavi balina, oluklu balina, kambur balina ve gerçek balina familyaları.',
        members: [
          { scientificName: 'Balaenidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Balaenopteridae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Eschrichtiidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Cetotheriidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
        ],
        excludedScientificNames: ['Rhincodon typus'],
        excludedClassNames: ['Elasmobranchii', 'Actinopterygii'],
      },
      {
        id: 'balina-cetacea',
        label: 'Tüm Deniz Memelileri (Cetacea Takımı)',
        description: 'Balinalar ile birlikte yunus ve mutur türlerini de içeren Cetacea takımı.',
        members: [
          { scientificName: 'Cetacea', expectedRank: 'ORDER', expectedClass: 'Mammalia' },
        ],
        excludedScientificNames: ['Rhincodon typus'],
        excludedClassNames: ['Elasmobranchii', 'Actinopterygii'],
      },
    ],
  },
  {
    id: 'kopek-baligi',
    displayName: 'Köpek Balığı Türleri',
    aliases: ['köpek balığı', 'köpekbalığı', 'köpek balıkları', 'köpekbalıkları', 'kopek baligi', 'kopekbaligi', 'shark', 'sharks'],
    subgroups: [
      {
        id: 'kopek-baligi-tumu',
        label: 'Tüm Köpek Balıkları (8 Takım — Vatozlar Hariç)',
        description: 'Yalnızca gerçek köpek balığı takımlarını içerir; vatoz ve tırpana takımları (Rajiformes, Myliobatiformes, Torpediniformes, Rhinopristiformes) hariçtir.',
        members: [
          { scientificName: 'Carcharhiniformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Lamniformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Squaliformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Orectolobiformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Hexanchiformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Heterodontiformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Pristiophoriformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Squatiniformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
        ],
        excludedOrderNames: ['Rajiformes', 'Myliobatiformes', 'Torpediniformes', 'Rhinopristiformes'],
      },
      {
        id: 'kopek-baligi-yuzey',
        label: 'Yüzey, Resif & Büyük Avcı Köpek Balıkları',
        description: 'Büyük beyaz, mako, mavi köpek balığı, çekiç başlılar ve balina köpek balığı (Carcharhiniformes, Lamniformes, Orectolobiformes).',
        members: [
          { scientificName: 'Carcharhiniformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Lamniformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Orectolobiformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
        ],
        excludedOrderNames: ['Rajiformes', 'Myliobatiformes', 'Torpediniformes', 'Rhinopristiformes'],
      },
      {
        id: 'kopek-baligi-derinsu',
        label: 'Camgözler, Melek & Derin Su Köpek Balıkları',
        description: 'Mahmuzlu camgözler, boz camgözler ve keler (melek) köpek balıkları.',
        members: [
          { scientificName: 'Squaliformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Hexanchiformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Squatiniformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Heterodontiformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
          { scientificName: 'Pristiophoriformes', expectedRank: 'ORDER', expectedClass: 'Elasmobranchii' },
        ],
        excludedOrderNames: ['Rajiformes', 'Myliobatiformes', 'Torpediniformes', 'Rhinopristiformes'],
      },
    ],
  },
  {
    id: 'balik',
    displayName: 'Balık Türleri (Kemikli, Kıkırdaklı & Çenesiz Balıklar)',
    aliases: ['balık', 'balıklar', 'balık türleri', 'balık türü', 'fish', 'fishes', 'actinopterygii', 'osteichthyes', 'teleostei', 'chondrichthyes'],
    subgroups: [
      {
        id: 'balik-tumu',
        label: 'Tüm Balık Grupları (Kemikli & Kıkırdaklı Balıklar)',
        description: 'GBIF Backbone üzerindeki kemikli balık takımları (Perciformes, Cypriniformes, Salmoniformes, Clupeiformes vb.) ile kıkırdaklı ve çenesiz balıkları bir arada listeler.',
        members: [
          { scientificName: 'Perciformes', expectedRank: 'ORDER' },
          { scientificName: 'Cypriniformes', expectedRank: 'ORDER' },
          { scientificName: 'Salmoniformes', expectedRank: 'ORDER' },
          { scientificName: 'Siluriformes', expectedRank: 'ORDER' },
          { scientificName: 'Clupeiformes', expectedRank: 'ORDER' },
          { scientificName: 'Gadiformes', expectedRank: 'ORDER' },
          { scientificName: 'Pleuronectiformes', expectedRank: 'ORDER' },
          { scientificName: 'Scorpaeniformes', expectedRank: 'ORDER' },
          { scientificName: 'Syngnathiformes', expectedRank: 'ORDER' },
          { scientificName: 'Tetraodontiformes', expectedRank: 'ORDER' },
          { scientificName: 'Anguilliformes', expectedRank: 'ORDER' },
          { scientificName: 'Cyprinodontiformes', expectedRank: 'ORDER' },
          { scientificName: 'Mugiliformes', expectedRank: 'ORDER' },
          { scientificName: 'Beloniformes', expectedRank: 'ORDER' },
          { scientificName: 'Atheriniformes', expectedRank: 'ORDER' },
          { scientificName: 'Esociformes', expectedRank: 'ORDER' },
          { scientificName: 'Acipenseriformes', expectedRank: 'ORDER' },
          { scientificName: 'Elasmobranchii', expectedRank: 'CLASS' },
          { scientificName: 'Holocephali', expectedRank: 'CLASS' },
          { scientificName: 'Petromyzonti', expectedRank: 'CLASS' },
          { scientificName: 'Myxini', expectedRank: 'CLASS' },
        ],
        membershipPolicyNote: 'GBIF Backbone kemikli balıkları doğrudan Chordata altında takım (Order) düzeyinde sınıflandırır; balık kartalı (Aves) veya balinalar (Mammalia) kesinlikle dahil edilmez.',
      },
      {
        id: 'balik-tatlisu',
        label: 'Tatlı Su & Akarsu Balıkları (Sazan, Alabalık, Yayın, Turna)',
        description: 'Cypriniformes, Salmoniformes, Siluriformes, Esociformes, Cyprinodontiformes ve Characiformes takımları.',
        members: [
          { scientificName: 'Cypriniformes', expectedRank: 'ORDER' },
          { scientificName: 'Salmoniformes', expectedRank: 'ORDER' },
          { scientificName: 'Siluriformes', expectedRank: 'ORDER' },
          { scientificName: 'Esociformes', expectedRank: 'ORDER' },
          { scientificName: 'Cyprinodontiformes', expectedRank: 'ORDER' },
          { scientificName: 'Characiformes', expectedRank: 'ORDER' },
          { scientificName: 'Osteoglossiformes', expectedRank: 'ORDER' },
        ],
      },
      {
        id: 'balik-deniz-kemikli',
        label: 'Deniz Kemikli Balıkları (Levrek, Hamsi, Mezgit, Dil, Denizatı)',
        description: 'Perciformes, Clupeiformes, Gadiformes, Pleuronectiformes, Scorpaeniformes, Mugiliformes, Syngnathiformes ve Tetraodontiformes.',
        members: [
          { scientificName: 'Perciformes', expectedRank: 'ORDER' },
          { scientificName: 'Clupeiformes', expectedRank: 'ORDER' },
          { scientificName: 'Gadiformes', expectedRank: 'ORDER' },
          { scientificName: 'Pleuronectiformes', expectedRank: 'ORDER' },
          { scientificName: 'Scorpaeniformes', expectedRank: 'ORDER' },
          { scientificName: 'Mugiliformes', expectedRank: 'ORDER' },
          { scientificName: 'Syngnathiformes', expectedRank: 'ORDER' },
          { scientificName: 'Tetraodontiformes', expectedRank: 'ORDER' },
          { scientificName: 'Anguilliformes', expectedRank: 'ORDER' },
          { scientificName: 'Beloniformes', expectedRank: 'ORDER' },
          { scientificName: 'Beryciformes', expectedRank: 'ORDER' },
          { scientificName: 'Lophiiformes', expectedRank: 'ORDER' },
        ],
      },
      {
        id: 'balik-kikirdak',
        label: 'Kıkırdaklı Balıklar (Köpek Balıkları, Vatozlar & Deniz Kedileri)',
        description: 'Elasmobranchii ve Holocephali sınıfları.',
        members: [
          { scientificName: 'Elasmobranchii', expectedRank: 'CLASS' },
          { scientificName: 'Holocephali', expectedRank: 'CLASS' },
        ],
      },
      {
        id: 'balik-cenesiz-kadim',
        label: 'Mersin Balıkları, Çenesizler & Akciğerli Balıklar',
        description: 'Acipenseriformes, Petromyzonti (dokuzgözler), Myxini (mukus balıkları), Dipneusti ve Coelacanthi.',
        members: [
          { scientificName: 'Acipenseriformes', expectedRank: 'ORDER' },
          { scientificName: 'Petromyzonti', expectedRank: 'CLASS' },
          { scientificName: 'Myxini', expectedRank: 'CLASS' },
          { scientificName: 'Dipneusti', expectedRank: 'CLASS' },
          { scientificName: 'Coelacanthi', expectedRank: 'CLASS' },
        ],
      },
    ],
  },
  {
    id: 'surungen',
    displayName: 'Sürüngen Türleri',
    aliases: ['sürüngen', 'sürüngenler', 'sürüngen türleri', 'reptile', 'reptiles', 'reptilia'],
    subgroups: [
      {
        id: 'surungen-tumu',
        label: 'Tüm Sürüngenler (Pullular, Kaplumbağalar, Timsahlar)',
        description: 'Squamata (kertenkele & yılanlar), Testudines (kaplumbağalar), Crocodylia (timsahlar) ve Sphenodontia sınıfları.',
        members: [
          { scientificName: 'Squamata', expectedRank: 'CLASS' },
          { scientificName: 'Testudines', expectedRank: 'CLASS' },
          { scientificName: 'Crocodylia', expectedRank: 'CLASS' },
          { scientificName: 'Sphenodontia', expectedRank: 'CLASS' },
        ],
      },
      {
        id: 'surungen-squamata',
        label: 'Kertenkeleler & Yılanlar (Squamata)',
        description: 'Pullular sınıfı altındaki tüm kertenkele ve yılan türleri.',
        members: [{ scientificName: 'Squamata', expectedRank: 'CLASS' }],
      },
      {
        id: 'surungen-testudines',
        label: 'Kaplumbağalar (Testudines)',
        description: 'Kara, deniz ve tatlı su kaplumbağaları.',
        members: [{ scientificName: 'Testudines', expectedRank: 'CLASS' }],
      },
      {
        id: 'surungen-crocodylia',
        label: 'Timsahlar & Alligatörler (Crocodylia)',
        description: 'Gerçek timsahlar, alligatörler, kaymanlar ve gavyaller.',
        members: [{ scientificName: 'Crocodylia', expectedRank: 'CLASS' }],
      },
      {
        id: 'surungen-sphenodontia',
        label: 'Tuatara (Sphenodontia)',
        description: 'Yeni Zelanda kökenli yaşayan kadim sürüngen takımı.',
        members: [{ scientificName: 'Sphenodontia', expectedRank: 'CLASS' }],
      },
    ],
  },
  {
    id: 'yilan',
    displayName: 'Yılan Türleri',
    aliases: ['yılan', 'yılanlar', 'yılan türleri', 'snake', 'snakes', 'serpentes'],
    subgroups: [
      {
        id: 'yilan-tumu',
        label: 'Tüm Yılan Familyaları',
        description: 'Su ve kırbaç yılanları (Colubridae, Natricidae), engerekler (Viperidae), kobralar (Elapidae), boa & pitonlar ve kör yılanlar.',
        members: [
          { scientificName: 'Colubridae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Viperidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Elapidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Boidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Pythonidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Natricidae', expectedRank: 'FAMILY' },
          { scientificName: 'Lamprophiidae', expectedRank: 'FAMILY' },
          { scientificName: 'Psammophiidae', expectedRank: 'FAMILY' },
          { scientificName: 'Dipsadidae', expectedRank: 'FAMILY' },
          { scientificName: 'Homalopsidae', expectedRank: 'FAMILY' },
          { scientificName: 'Typhlopidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Leptotyphlopidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Acrochordidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Atractaspididae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
        ],
      },
      {
        id: 'yilan-colubridae',
        label: 'Su, Kırbaç & Kara Yılanları (Colubridae, Natricidae, Psammophiidae)',
        description: 'Zehirsiz veya yarı zehirli kırbaç yılanları, su yılanları ve çöl yılanları.',
        members: [
          { scientificName: 'Colubridae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Natricidae', expectedRank: 'FAMILY' },
          { scientificName: 'Psammophiidae', expectedRank: 'FAMILY' },
          { scientificName: 'Lamprophiidae', expectedRank: 'FAMILY' },
          { scientificName: 'Dipsadidae', expectedRank: 'FAMILY' },
        ],
      },
      {
        id: 'yilan-viperidae',
        label: 'Engerekler & Çıngıraklı Yılanlar (Viperidae)',
        description: 'Koca engerek, Kafkas engereği, boynuzlu engerek ve çıngıraklı yılanlar.',
        members: [{ scientificName: 'Viperidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' }],
      },
      {
        id: 'yilan-elapidae',
        label: 'Kobralar, Mambalar & Mercan Yılanları (Elapidae)',
        description: 'Nörotoksik zehirli Elapidae familyası ve deniz yılanları.',
        members: [{ scientificName: 'Elapidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' }],
      },
      {
        id: 'yilan-boidae',
        label: 'Boa & Piton Yılanları (Boidae, Pythonidae)',
        description: 'Mahmuzlu yılanlar (Eryx / Boidae) ve pitonlar (Pythonidae).',
        members: [
          { scientificName: 'Boidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Pythonidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
        ],
      },
      {
        id: 'yilan-kor',
        label: 'Kör Yılanlar (Typhlopidae, Leptotyphlopidae)',
        description: 'Toprak altında yaşayan küçük kör yılan familyaları.',
        members: [
          { scientificName: 'Typhlopidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Leptotyphlopidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
        ],
      },
    ],
  },
  {
    id: 'kertenkele',
    displayName: 'Kertenkele Türleri',
    aliases: ['kertenkele', 'kertenkeleler', 'kertenkele türleri', 'lizard', 'lizards'],
    subgroups: [
      {
        id: 'kertenkele-tumu',
        label: 'Tüm Kertenkele Familyaları',
        description: 'Asıl kertenkeleler (Lacertidae), agamalar, gekolar, bukalemunlar, skinkler, varanlar ve iguanalar.',
        members: [
          { scientificName: 'Lacertidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Agamidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Gekkonidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Phyllodactylidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Sphaerodactylidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Scincidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Chamaeleonidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Anguidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Varanidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Iguanidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Dactyloidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
        ],
      },
      {
        id: 'kertenkele-lacertidae',
        label: 'Asıl Kertenkeleler (Lacertidae)',
        description: 'Yeşil kertenkele, duvar kertenkelesi ve Anadolu dağ kertenkeleleri.',
        members: [{ scientificName: 'Lacertidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' }],
      },
      {
        id: 'kertenkele-geko',
        label: 'Gekolar (Gekkonidae, Phyllodactylidae, Sphaerodactylidae)',
        description: 'Süleymancık, yarımparmaklı geko ve gececi geko türleri.',
        members: [
          { scientificName: 'Gekkonidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Phyllodactylidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Sphaerodactylidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
        ],
      },
      {
        id: 'kertenkele-agama',
        label: 'Agamalar & İguanalar (Agamidae, Iguanidae, Dactyloidae)',
        description: 'Dikenli keler (Stellagama), kırkbenek ve iguanalar.',
        members: [
          { scientificName: 'Agamidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Iguanidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Dactyloidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
        ],
      },
      {
        id: 'kertenkele-bukalemun-skink',
        label: 'Bukalemun, Skink & Körkertenkeleler',
        description: 'Chamaeleonidae, Scincidae ve Anguidae familyaları.',
        members: [
          { scientificName: 'Chamaeleonidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Scincidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
          { scientificName: 'Anguidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' },
        ],
      },
      {
        id: 'kertenkele-varan',
        label: 'Varangiller / Dev Kertenkeleler (Varanidae)',
        description: 'Çöl varanı (Varanus griseus) ve Komodo ejderi dahil Varanidae familyası.',
        members: [{ scientificName: 'Varanidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' }],
      },
    ],
  },
  {
    id: 'baykus',
    displayName: 'Baykuş Türleri',
    aliases: ['baykuş', 'baykuşlar', 'baykuş türleri', 'owl', 'owls', 'strigiformes'],
    subgroups: [
      {
        id: 'baykus-tumu',
        label: 'Tüm Baykuşlar (Strigiformes)',
        description: 'Gerçek baykuşlar (Strigidae) ve peçeli baykuşları (Tytonidae) kapsayan baykuş takımı.',
        members: [{ scientificName: 'Strigiformes', expectedRank: 'ORDER', expectedClass: 'Aves' }],
      },
      {
        id: 'baykus-strigidae',
        label: 'Gerçek Baykuşlar (Strigidae)',
        description: 'Puhu (Bubo bubo), kukumav (Athene noctua), kulaklı orman baykuşu ve ishak kuşu türleri.',
        members: [{ scientificName: 'Strigidae', expectedRank: 'FAMILY', expectedClass: 'Aves' }],
      },
      {
        id: 'baykus-tytonidae',
        label: 'Peçeli Baykuşlar (Tytonidae)',
        description: 'Kalp yüzlü peçeli baykuş (Tyto alba) ve yakın türler.',
        members: [{ scientificName: 'Tytonidae', expectedRank: 'FAMILY', expectedClass: 'Aves' }],
      },
    ],
  },
  {
    id: 'yunus',
    displayName: 'Yunus Türleri',
    aliases: ['yunus', 'yunuslar', 'yunus türleri', 'dolphin', 'dolphins', 'delphinidae'],
    subgroups: [
      {
        id: 'yunus-okyanus',
        label: 'Okyanus & Deniz Yunusları (Delphinidae)',
        description: 'Afalina / Şişeburunlu yunus (Tursiops truncatus), Tırtak (Delphinus delphis), Çizgili yunus ve Orka.',
        members: [{ scientificName: 'Delphinidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' }],
      },
      {
        id: 'yunus-nehir',
        label: 'Nehir Yunusları (Iniidae, Platanistidae, Pontoporiidae)',
        description: 'Amazon, Ganj/İndus ve La Plata tatlı su yunusları.',
        members: [
          { scientificName: 'Iniidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Platanistidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
          { scientificName: 'Pontoporiidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' },
        ],
      },
      {
        id: 'yunus-mutur',
        label: 'Muturlar (Phocoenidae)',
        description: 'Karadeniz ve kuzey denizlerinde yaşayan küçük dişli balinalar (Phocoena phocoena).',
        members: [{ scientificName: 'Phocoenidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' }],
      },
    ],
  },
  {
    id: 'amfibi',
    displayName: 'Amfibi / İki Yaşamlı Türleri',
    aliases: ['amfibi', 'amfibiler', 'iki yaşamlı', 'iki yaşamlılar', 'amphibian', 'amphibians', 'amphibia'],
    subgroups: [
      {
        id: 'amfibi-tumu',
        label: 'Tüm Amfibiler (Amphibia)',
        description: 'Kurbağalar, semenderler ve ayaksız amfibilerin tamamı.',
        members: [{ scientificName: 'Amphibia', expectedRank: 'CLASS' }],
      },
      {
        id: 'amfibi-anura',
        label: 'Kurbağalar & Kara Kurbağaları (Anura)',
        description: 'Kuyruksuz amfibiler (ova kurbağası, ağaç kurbağası, siğilli kurbağa, Toros kurbağası).',
        members: [{ scientificName: 'Anura', expectedRank: 'ORDER', expectedClass: 'Amphibia' }],
      },
      {
        id: 'amfibi-caudata',
        label: 'Semenderler & Kuyruklu Amfibiler (Caudata)',
        description: 'Lekeli semender, Kafkas semenderi, Likya semenderi ve taraklı semenderler.',
        members: [{ scientificName: 'Caudata', expectedRank: 'ORDER', expectedClass: 'Amphibia' }],
      },
      {
        id: 'amfibi-gymnophiona',
        label: 'Ayaksız Amfibiler / Sesilyalar (Gymnophiona)',
        description: 'Tropikal toprak altı ayaksız amfibi takımı.',
        members: [{ scientificName: 'Gymnophiona', expectedRank: 'ORDER', expectedClass: 'Amphibia' }],
      },
    ],
  },
  {
    id: 'fil',
    displayName: 'Fil Türleri (Elephantidae)',
    aliases: ['fil', 'filler', 'fil türleri', 'elephant', 'elephants', 'elephantidae'],
    subgroups: [
      {
        id: 'fil-tumu',
        label: 'Tüm Filler (Elephantidae — Afrika & Asya)',
        description: 'Yaşayan Afrika savan fili (Loxodonta africana), Afrika orman fili (L. cyclotis) ve Asya fili (Elephas maximus) türlerini kapsar. Fosil mamut/Palaeoloxodon kayıtları yalnızca fosil filtresi açıldığında gösterilir.',
        members: [{ scientificName: 'Elephantidae', expectedRank: 'FAMILY', expectedClass: 'Mammalia' }],
        genusBiologicalLabels: {
          loxodonta: 'Afrika Fili (Loxodonta — Elephantidae)',
          elephas: 'Asya Fili (Elephas — Elephantidae)',
        },
        membershipPolicyNote: 'Varsayılan görünümde yalnızca yaşayan Elephantidae türleri listelenir; soyu tükenmiş fosil filler (Palaeoloxodon, Mammuthus) yalnızca fosil filtresi etkinleştirildiğinde gösterilir.',
      },
      {
        id: 'fil-afrika',
        label: 'Afrika Filleri (Loxodonta)',
        description: 'Afrika savan fili (Loxodonta africana) ve Afrika orman fili (Loxodonta cyclotis).',
        members: [{ scientificName: 'Loxodonta', expectedRank: 'GENUS', expectedFamily: 'Elephantidae' }],
        genusBiologicalLabels: {
          loxodonta: 'Afrika Fili (Loxodonta)',
        },
      },
      {
        id: 'fil-asya',
        label: 'Asya Fili (Elephas)',
        description: 'Asya ve Hindistan ekosistemlerine özgü Elephas maximus ve yakın taksonlar.',
        members: [{ scientificName: 'Elephas', expectedRank: 'GENUS', expectedFamily: 'Elephantidae' }],
        genusBiologicalLabels: {
          elephas: 'Asya Fili (Elephas)',
        },
      },
    ],
  },
  {
    id: 'bukalemun',
    displayName: 'Bukalemun Türleri (Chamaeleonidae)',
    aliases: ['bukalemun', 'bukalemunlar', 'bukalemun türleri', 'chameleon', 'chameleons', 'chamaeleonidae'],
    subgroups: [
      {
        id: 'bukalemun-tumu',
        label: 'Tüm Bukalemunlar (Chamaeleonidae)',
        description: 'Bayağı bukalemun (Chamaeleo chamaeleon), peçeli bukalemun, panter bukalemun (Furcifer), Madagaskar yaprak bukalemunları (Brookesia) ve tüm Chamaeleonidae familyası.',
        members: [{ scientificName: 'Chamaeleonidae', expectedRank: 'FAMILY', expectedClass: 'Squamata' }],
      },
      {
        id: 'bukalemun-chamaeleo',
        label: 'Akdeniz & Afrika Bukalemunları (Chamaeleo & Trioceros)',
        description: 'Türkiye ve Akdeniz havzasında da yaşayan Chamaeleo ile boynuzlu Trioceros cinsleri.',
        members: [
          { scientificName: 'Chamaeleo', expectedRank: 'GENUS', expectedFamily: 'Chamaeleonidae' },
          { scientificName: 'Trioceros', expectedRank: 'GENUS', expectedFamily: 'Chamaeleonidae' },
        ],
      },
      {
        id: 'bukalemun-madagaskar',
        label: 'Madagaskar & Cüce Bukalemunlar (Furcifer, Calumma, Brookesia, Bradypodion)',
        description: 'Panter bukalemun (Furcifer), Calumma, yaprak bukalemunu (Brookesia) ve güney Afrika cüce bukalemunları.',
        members: [
          { scientificName: 'Furcifer', expectedRank: 'GENUS', expectedFamily: 'Chamaeleonidae' },
          { scientificName: 'Calumma', expectedRank: 'GENUS', expectedFamily: 'Chamaeleonidae' },
          { scientificName: 'Brookesia', expectedRank: 'GENUS', expectedFamily: 'Chamaeleonidae' },
          { scientificName: 'Bradypodion', expectedRank: 'GENUS', expectedFamily: 'Chamaeleonidae' },
        ],
      },
    ],
  },
  {
    id: 'deniz-yildizi',
    displayName: 'Deniz Yıldızı Türleri (Asteroidea)',
    aliases: ['deniz yıldızı', 'deniz yıldızları', 'deniz yıldızı türleri', 'starfish', 'sea star', 'sea stars', 'asteroidea'],
    subgroups: [
      {
        id: 'deniz-yildizi-tumu',
        label: 'Tüm Deniz Yıldızları (Asteroidea)',
        description: 'Derisidikenliler şubesindeki tüm yaşayan deniz yıldızı takımlarını ve familyalarını kapsar.',
        members: [{ scientificName: 'Asteroidea', expectedRank: 'CLASS' }],
      },
      {
        id: 'deniz-yildizi-valvatida',
        label: 'Yastık & Mercan Deniz Yıldızları (Valvatida)',
        description: 'Akdeniz ve mercan resiflerinde yaygın yastık yıldızı (Asterina), dikenli taç deniz yıldızı vb.',
        members: [{ scientificName: 'Valvatida', expectedRank: 'ORDER', expectedClass: 'Asteroidea' }],
      },
      {
        id: 'deniz-yildizi-forcipulatida',
        label: 'Kıskaçlı Deniz Yıldızları (Forcipulatida)',
        description: 'Bayağı deniz yıldızı (Asterias rubens), Marthasterias glacialis ve kıyı deniz yıldızları.',
        members: [{ scientificName: 'Forcipulatida', expectedRank: 'ORDER', expectedClass: 'Asteroidea' }],
      },
      {
        id: 'deniz-yildizi-paxillosida',
        label: 'Kum & Taraklı Deniz Yıldızları (Paxillosida)',
        description: 'Kumluk deniz tabanında yaşayan Astropecten ve Luidia deniz yıldızları.',
        members: [{ scientificName: 'Paxillosida', expectedRank: 'ORDER', expectedClass: 'Asteroidea' }],
      },
      {
        id: 'deniz-yildizi-diger',
        label: 'Dikenli & Derin Deniz Yıldızları (Spinulosida, Velatida, Brisingida)',
        description: 'Echinasteridae, Solasteridae ve derin deniz kol yıldızları.',
        members: [
          { scientificName: 'Spinulosida', expectedRank: 'ORDER', expectedClass: 'Asteroidea' },
          { scientificName: 'Velatida', expectedRank: 'ORDER', expectedClass: 'Asteroidea' },
          { scientificName: 'Brisingida', expectedRank: 'ORDER', expectedClass: 'Asteroidea' },
        ],
      },
    ],
  },
  {
    id: 'deniz-kestanesi',
    displayName: 'Deniz Kestanesi Türleri (Echinoidea)',
    aliases: ['deniz kestanesi', 'deniz kestaneleri', 'deniz kestanesi türleri', 'sea urchin', 'sea urchins', 'echinoidea'],
    subgroups: [
      {
        id: 'deniz-kestanesi-tumu',
        label: 'Tüm Deniz Kestaneleri (Echinoidea)',
        description: 'Akdeniz mor ve siyah deniz kestaneleri, kalem kestaneleri ve kum dolarları dahil Echinoidea sınıfı.',
        members: [{ scientificName: 'Echinoidea', expectedRank: 'CLASS' }],
      },
      {
        id: 'deniz-kestanesi-camarodonta',
        label: 'Kıyı & Kaya Deniz Kestaneleri (Camarodonta & Arbacioida)',
        description: 'Paracentrotus lividus, Arbacia lixula ve Echinus türleri.',
        members: [
          { scientificName: 'Camarodonta', expectedRank: 'ORDER', expectedClass: 'Echinoidea' },
          { scientificName: 'Arbacioida', expectedRank: 'ORDER', expectedClass: 'Echinoidea' },
        ],
      },
      {
        id: 'deniz-kestanesi-uzun-dikenli',
        label: 'Uzun Dikenli & Kalem Kestaneleri (Diadematoida & Cidaroida)',
        description: 'Centrostephanus longispinus, Diadema ve ilkel kalem dikenli deniz kestaneleri.',
        members: [
          { scientificName: 'Diadematoida', expectedRank: 'ORDER', expectedClass: 'Echinoidea' },
          { scientificName: 'Cidaroida', expectedRank: 'ORDER', expectedClass: 'Echinoidea' },
        ],
      },
      {
        id: 'deniz-kestanesi-duz',
        label: 'Kalp Kestaneleri & Kum Dolarları (Spatangoida & Clypeasteroida)',
        description: 'Kumluk tabanda yaşayan yassı kum dolarları ve düzensiz deniz kestaneleri.',
        members: [
          { scientificName: 'Spatangoida', expectedRank: 'ORDER', expectedClass: 'Echinoidea' },
          { scientificName: 'Clypeasteroida', expectedRank: 'ORDER', expectedClass: 'Echinoidea' },
        ],
      },
    ],
  },
  {
    id: 'suluk',
    displayName: 'Sülük Türleri (Hirudinea / Clitellata)',
    aliases: ['sülük', 'sülükler', 'sülük türleri', 'leech', 'leeches'],
    subgroups: [
      {
        id: 'suluk-tumu',
        label: 'Tüm Sülükler (Arhynchobdellida & Rhynchobdellida)',
        description: 'Tıbbi sülükler (Hirudinidae), yabani sülükler (Haemopidae, Erpobdellidae) ve tatlı su/deniz hortumlu sülükleri (Glossiphoniidae, Piscicolidae). Sülükayaklı kabuklular (Cirripedia) hariçtir.',
        members: [
          { scientificName: 'Arhynchobdellida', expectedRank: 'ORDER', expectedClass: 'Clitellata' },
          { scientificName: 'Rhynchobdellida', expectedRank: 'ORDER', expectedClass: 'Clitellata' },
        ],
        excludedClassNames: ['Hexanauplia', 'Thecostraca'],
      },
      {
        id: 'suluk-arhynchobdellida',
        label: 'Tıbbi & Yabani Sülükler (Arhynchobdellida)',
        description: 'Hirudo medicinalis, Hirudo verbana, Haemopis ve Erpobdella sülük familyaları.',
        members: [{ scientificName: 'Arhynchobdellida', expectedRank: 'ORDER', expectedClass: 'Clitellata' }],
      },
      {
        id: 'suluk-rhynchobdellida',
        label: 'Hortumlu & Balık Sülükleri (Rhynchobdellida)',
        description: 'Glossiphoniidae (yassı tatlı su sülükleri) ve Piscicolidae (balık sülükleri).',
        members: [{ scientificName: 'Rhynchobdellida', expectedRank: 'ORDER', expectedClass: 'Clitellata' }],
      },
    ],
  },
  {
    id: 'zebra',
    displayName: 'Zebra Türleri (Equus)',
    aliases: ['zebra', 'zebralar', 'zebra türleri', 'zebras'],
    subgroups: [
      {
        id: 'zebra-tumu',
        label: 'Tüm Zebra Türleri (Ova, Dağ & Grevy Zebraları)',
        description: 'Yaşayan üç biyolojik zebra türünü birlikte keşfedin: Ova zebrası (Equus quagga), Dağ zebrası (Equus zebra) ve Grevy zebrası (Equus grevyi).',
        members: [
          { scientificName: 'Equus', expectedRank: 'GENUS', expectedClass: 'Mammalia' },
        ],
        allowedCanonicalNames: ['Equus quagga', 'Equus zebra', 'Equus grevyi'],
        genusBiologicalLabels: {
          equus: 'Zebra Türü (Equus — Equidae)',
        },
        membershipPolicyNote: 'Yalnızca yaşayan üç biyolojik zebra türü (Equus quagga, Equus zebra ve Equus grevyi) listelenir; at (Equus caballus) ve eşek (Equus asinus) türleri kapsam dışıdır.',
      },
      {
        id: 'zebra-ova',
        label: 'Ova Zebrası (Equus quagga)',
        description: 'Doğu ve Güney Afrika savanlarında yaşayan Bayağı / Ova Zebrası (Equus quagga).',
        members: [{ scientificName: 'Equus', expectedRank: 'GENUS', expectedClass: 'Mammalia' }],
        allowedCanonicalNames: ['Equus quagga'],
        genusBiologicalLabels: { equus: 'Ova Zebrası (Equus quagga)' },
      },
      {
        id: 'zebra-dag',
        label: 'Dağ Zebrası (Equus zebra)',
        description: 'Güneybatı Afrika dağlık ve kayalık alanlarına özgü Dağ Zebrası (Equus zebra).',
        members: [{ scientificName: 'Equus', expectedRank: 'GENUS', expectedClass: 'Mammalia' }],
        allowedCanonicalNames: ['Equus zebra'],
        genusBiologicalLabels: { equus: 'Dağ Zebrası (Equus zebra)' },
      },
      {
        id: 'zebra-grevy',
        label: 'Grevy Zebrası (Equus grevyi)',
        description: 'Kenya ve Etiyopya yarı kurak savanlarında yaşayan, tehlike altındaki en iri zebra türü (Equus grevyi).',
        members: [{ scientificName: 'Equus', expectedRank: 'GENUS', expectedClass: 'Mammalia' }],
        allowedCanonicalNames: ['Equus grevyi'],
        genusBiologicalLabels: { equus: 'Grevy Zebrası (Equus grevyi)' },
      },
    ],
  },
  {
    id: 'at-sinegi',
    displayName: 'At Sineği Türleri (Tabanidae)',
    aliases: ['at sineği', 'at sinekleri', 'at sineği türleri', 'horsefly', 'horseflies', 'horse fly', 'horse flies', 'tabanidae'],
    subgroups: [
      {
        id: 'at-sinegi-tabanus',
        label: 'Gerçek At Sinekleri (Tabanus Cinsi)',
        description: 'Sığır ve at sineği olarak bilinen Tabanus cinsine ait gerçek at sineği türleri.',
        members: [{ scientificName: 'Tabanus', expectedRank: 'GENUS', expectedClass: 'Insecta' }],
        genusBiologicalLabels: { tabanus: 'Gerçek At Sineği (Tabanus — Tabanidae)' },
      },
      {
        id: 'at-sinegi-tumu',
        label: 'Tüm At Sineğigiller (Tabanidae Familyası)',
        description: 'Tabanus, Chrysops ve Haematopota dahil tüm Tabanidae at/geyik sineği türleri.',
        members: [{ scientificName: 'Tabanidae', expectedRank: 'FAMILY', expectedClass: 'Insecta' }],
      },
    ],
  },
];

const GROUP_PROFILE_INDEX = (() => {
  const exactMap = new Map<string, TaxonGroupProfile>();
  const foldedMap = new Map<string, TaxonGroupProfile>();
  for (const profile of TAXONOMIC_GROUP_PROFILES) {
    for (const alias of profile.aliases) {
      exactMap.set(toTrLower(alias), profile);
      foldedMap.set(foldTurkishChars(alias), profile);
    }
  }
  return { exactMap, foldedMap };
})();

export function lookupTaxonGroupProfile(query: string): TaxonGroupProfile | null {
  const lower = toTrLower(query);
  const direct = GROUP_PROFILE_INDEX.exactMap.get(lower);
  if (direct) return direct;
  const folded = foldTurkishChars(query);
  return GROUP_PROFILE_INDEX.foldedMap.get(folded) || null;
}

export function resolvePreferredSubgroupIdForQuery(
  profile: TaxonGroupProfile,
  normalizedInput: string,
  verifiedGroups: TaxonGroupCandidate[]
): string {
  if (profile.id === 'kedi') {
    const folded = foldTurkishChars(normalizedInput);
    if (/\byabani\s+kedi|\bwild\s*cat/i.test(folded)) {
      const wildGroup = verifiedGroups.find(g => g.id === 'kedi-yabani');
      if (wildGroup) return wildGroup.id;
    }
  }
  return verifiedGroups[0]?.id || '';
}

export const GENERAL_GROUP_PRIORITY_ALIASES = new Set(
  [
    'hayvan', 'hayvanlar', 'animal', 'animals', 'animalia',
    'memeli', 'memeliler', 'mammal', 'mammals',
    'kuş', 'kuşlar', 'bird', 'birds',
    'sürüngen', 'sürüngenler', 'reptile', 'reptiles',
    'amfibi', 'amfibiler', 'iki yaşamlı', 'iki yaşamlılar', 'amphibian', 'amphibians',
    'balık', 'balıklar', 'fish', 'fishes',
    'böcek', 'böcekler', 'insect', 'insects',
    'kelebek', 'kelebekler', 'butterfly', 'butterflies', 'güve', 'moth', 'moths',
    'örümcek', 'örümcekler', 'spider', 'spiders',
    'yılan', 'yılanlar', 'snake', 'snakes',
    'kertenkele', 'kertenkeleler', 'lizard', 'lizards',
    'kurbağa', 'kurbağalar', 'frog', 'frogs', 'toad', 'toads',
    'semender', 'semenderler', 'salamander', 'salamanders', 'newt',
    'baykuş', 'baykuşlar', 'owl', 'owls',
    'papağan', 'papağanlar', 'parrot', 'parrots',
    'penguen', 'penguenler', 'penguin', 'penguins',
    'yunus', 'yunuslar', 'dolphin', 'dolphins',
    'şahin', 'şahinler', 'buzzard', 'hawk', 'hawks',
    'doğan', 'doğanlar', 'falcon', 'falcons',
    'akbaba', 'akbabalar', 'vulture', 'vultures',
    'pelikan', 'pelikanlar', 'pelican', 'pelicans',
    'turna', 'turnalar', 'crane', 'cranes',
    'leylek', 'leylekler', 'stork', 'storks',
    'flamingo', 'flamingolar', 'flamingos',
    'ördek', 'ördekler', 'duck', 'ducks',
    'kaz', 'kazlar', 'goose', 'geese',
    'kuğu', 'kuğular', 'swan', 'swans',
    'martı', 'martılar', 'gull', 'gulls',
    'karga', 'kargalar', 'crow', 'crows',
    'ağaçkakan', 'ağaçkakanlar', 'woodpecker', 'woodpeckers',
    'serçe', 'serçeler', 'sparrow', 'sparrows',
    'güvercin', 'güvercinler', 'pigeon', 'dove', 'doves',
    'sincap', 'sincaplar', 'squirrel', 'squirrels',
    'kirpi', 'kirpiler', 'hedgehog', 'hedgehogs',
    'tavşan', 'tavşanlar', 'hare', 'hares', 'rabbit', 'rabbits',
    'yarasa', 'yarasalar', 'bat', 'bats',
    'maymun', 'maymunlar', 'monkey', 'monkeys', 'primate', 'primates', 'primat',
    'fok', 'foklar', 'seal', 'seals',
    'sırtlan', 'sırtlanlar', 'hyena', 'hyenas',
    'vaşak', 'vaşaklar', 'lynx', 'lynxes',
    'porsuk', 'porsuklar', 'badger', 'badgers',
    'ceylan', 'ceylanlar', 'gazelle', 'gazelles',
    'kunduz', 'kunduzlar', 'beaver', 'beavers',
    'samur', 'samurlar', 'otter', 'otters',
    'panda', 'pandalar',
    'fil', 'filler', 'elephant', 'elephants',
    'gergedan', 'gergedanlar', 'rhino', 'rhinoceros',
    'kanguru', 'kangurular', 'kangaroo', 'kangaroos',
    'timsah', 'timsahlar', 'crocodile', 'crocodiles',
    'ahtapot', 'ahtapotlar', 'octopus', 'octopuses',
    'kalamar', 'kalamarlar', 'squid', 'squids',
    'yengeç', 'yengeçler', 'crab', 'crabs',
    'ıstakoz', 'istakoz', 'lobster',
    'karides', 'shrimp',
    'yumuşakça', 'yumuşakçalar', 'mollusk', 'mollusca',
    'salyangoz', 'salyangozlar', 'snail', 'snails',
    'denizanası', 'denizanaları', 'jellyfish',
    'mercan', 'mercanlar', 'coral', 'corals',
    'arı', 'arılar', 'bee', 'bees',
    'karınca', 'karıncalar', 'ant', 'ants',
    'yusufçuk', 'yusufçuklar', 'dragonfly', 'dragonflies',
    'çekirge', 'çekirgeler', 'grasshopper', 'locust',
    'sinek', 'sinekler', 'fly', 'flies',
    'akrep', 'akrepler', 'scorpion', 'scorpions',
    'kene', 'keneler', 'tick', 'ticks',
    'bukalemun', 'bukalemunlar', 'chameleon', 'chameleons',
    'deniz yıldızı', 'deniz yıldızları', 'starfish', 'sea star', 'sea stars',
    'deniz kestanesi', 'deniz kestaneleri', 'sea urchin', 'sea urchins',
    'sülük', 'sülükler', 'leech', 'leeches',
    'peygamberdevesi', 'peygamberdeveleri', 'mantis', 'praying mantis',
    'zebra', 'zebralar', 'zebras',
    'at sineği', 'at sinekleri', 'horsefly', 'horseflies', 'horse fly', 'horse flies',
    'kedi', 'kediler', 'cat', 'cats', 'kedigiller', 'felidae',
  ].map(s => foldTurkishChars(s))
);

export function isGeneralGroupAliasQuery(query: string): boolean {
  const folded = foldTurkishChars(query);
  for (const variant of stripCommonPlurals(folded)) {
    if (GENERAL_GROUP_PRIORITY_ALIASES.has(variant)) return true;
  }
  return false;
}

// ============================================================================
// ORTAK AŞAMA 1 ÇÖZÜMLEYİCİ: UZUNLUK ÖNCELİKLİ İFADE EŞLEŞTİRME & MASKELEME
// ============================================================================

interface PhraseMatchDescriptor {
  phraseLower: string;
  phraseFolded: string;
  trRegex: RegExp;
  foldRegex: RegExp;
  entry: CommonSpeciesEntry;
}

const REGISTRY_PHRASE_MATCHERS: PhraseMatchDescriptor[] = (() => {
  const seen = new Set<string>();
  const rawList: Array<{ phrase: string; entry: CommonSpeciesEntry }> = [];

  for (const item of BILINGUAL_SPECIES_ENTRIES) {
    for (const alias of item.aliases) {
      const key = toTrLower(alias);
      if (key.length < 2 || seen.has(key)) continue;
      seen.add(key);
      rawList.push({ phrase: key, entry: item.entry });
    }
  }

  // En uzun ifadeler önce gelir ("dağ zebraları" > "zebra", "kutup ayısı" > "ayı", "yaban kedisi" > "kedi")
  rawList.sort((a, b) => b.phrase.length - a.phrase.length);

  return rawList.map(({ phrase, entry }) => {
    const phraseLower = toTrLower(phrase);
    const phraseFolded = foldTurkishChars(phrase);
    const escapedTr = phraseLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedFold = phraseFolded.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const trRegex = new RegExp(
      `(?:^|[^\\p{L}])(${escapedTr}(?:lar|ler|ları|leri|larına|lerine|ların|lerin|nın|nin|nun|nün|ın|in|un|ün|yı|yi|yu|yü|ya|ye|da|de|ta|te|dan|den|tan|ten|u|ü|ı|i|a|e|s)?)(?=[^\\p{L}]|$)`,
      'iu'
    );
    const foldRegex = new RegExp(
      `(?:^|[^\\p{L}])(${escapedFold}(?:lar|ler|lari|leri|larina|lerine|larin|lerin|nin|nun|in|un|yi|yu|ya|ye|da|de|ta|te|dan|den|tan|ten|u|i|a|e|s)?)(?=[^\\p{L}]|$)`,
      'iu'
    );

    return {
      phraseLower,
      phraseFolded,
      trRegex,
      foldRegex,
      entry,
    };
  });
})();

export interface RegistryPhraseHit {
  matchedPhrase: string;
  scientificName: string;
  turkishName: string;
  entry: CommonSpeciesEntry;
}

/**
 * Verilen metin içinde kayıt defterindeki tür ifadelerini uzunluk öncelikli olarak bulur
 * ve eşleşen bölgeleri maskeleyerek alt-dize sızıntısını engeller.
 */
export function resolveRegistryPhrasesInText(rawText: string): RegistryPhraseHit[] {
  let maskedLower = toTrLower(rawText);
  let maskedFolded = foldTurkishChars(rawText);
  const hits: RegistryPhraseHit[] = [];
  const seenScientific = new Set<string>();

  for (const matcher of REGISTRY_PHRASE_MATCHERS) {
    const trExec = matcher.trRegex.exec(maskedLower);
    const foldExec = trExec ? null : matcher.foldRegex.exec(maskedFolded);
    const execMatch = trExec || foldExec;

    if (!execMatch) continue;

    const fullSlice = execMatch[0];
    const tokenSlice = execMatch[1] || fullSlice;
    const tokenOffset = fullSlice.indexOf(tokenSlice);
    const maskStart = execMatch.index + Math.max(0, tokenOffset);
    const maskLen = tokenSlice.length;
    const blank = ' '.repeat(maskLen);

    maskedLower =
      maskedLower.slice(0, maskStart) +
      blank +
      maskedLower.slice(maskStart + maskLen);
    maskedFolded =
      maskedFolded.slice(0, maskStart) +
      blank +
      maskedFolded.slice(maskStart + maskLen);

    const sciKey = matcher.entry.scientificName.toLowerCase();
    if (!seenScientific.has(sciKey)) {
      seenScientific.add(sciKey);
      hits.push({
        matchedPhrase: matcher.phraseLower,
        scientificName: matcher.entry.scientificName,
        turkishName: matcher.entry.turkishName,
        entry: matcher.entry,
      });
    }
  }

  return hits;
}

export function extractLatinBinomials(text: string): string[] {
  const tokens = text
    .replace(/["`.,;:!?()[\]{}]/g, ' ')
    .split(/\s+/)
    .map(t => t.trim())
    .filter(Boolean);

  const candidates: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < tokens.length - 1; i++) {
    const w1 = tokens[i];
    const w2Raw = tokens[i + 1];
    const w2 = w2Raw.replace(/['’][a-zA-ZçğıöşüÇĞİÖŞÜ]+$/u, '');
    if (!/^[a-zA-Z]{3,25}$/.test(w1) || !/^[a-zA-Z]{3,25}$/.test(w2)) continue;
    const l1 = w1.toLowerCase();
    const l2 = w2.toLowerCase();
    if (AGENT_STOP_WORDS.has(l1) || AGENT_STOP_WORDS.has(l2)) continue;

    const formatted = `${l1.charAt(0).toUpperCase()}${l1.slice(1)} ${l2}`;
    if (!seen.has(formatted)) {
      seen.add(formatted);
      candidates.push(formatted);
    }
  }

  return candidates;
}

export function extractSegmentCandidatesFromRegistry(segment: string): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const addCandidate = (c: string) => {
    const clean = c.trim();
    if (!clean || clean.length < 2) return;
    const key = toTrLower(clean);
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(clean);
    }
  };

  // 1. Latince binominal adayları
  for (const b of extractLatinBinomials(segment)) {
    addCandidate(b);
  }

  // 2. Uzunluk öncelikli maskeli kayıt defteri eşleşmeleri ("dağ zebraları" -> sadece Equus zebra)
  const phraseHits = resolveRegistryPhrasesInText(segment);
  for (const hit of phraseHits) {
    addCandidate(hit.scientificName);
  }

  // 3. Kural tabanlı doğal dil eşleşmesi (ek güvenlik)
  const ruleHint = extractSpeciesAndParametersFromRegistry(segment, 'TR');
  if (ruleHint.foundSpecies && ruleHint.resolvedScientificName) {
    addCandidate(ruleHint.resolvedScientificName);
  }

  // 4. Durak kelimeleri ve çekim eklerini temizleyerek dinamik adaylar üret
  const rawTokens = segment
    .replace(/['’"`.,;:!?()[\]{}]/g, ' ')
    .split(/\s+/)
    .map(t => t.trim())
    .filter(t => t.length >= 2 && !/^\d+$/.test(t));

  const contentTokens: string[] = [];
  for (const token of rawTokens) {
    const lowerToken = toTrLower(token);
    if (AGENT_STOP_WORDS.has(lowerToken)) continue;
    const stems = stripTurkishNounSuffixes(lowerToken);
    if (stems.some(st => AGENT_STOP_WORDS.has(st))) continue;
    contentTokens.push(token);
  }

  if (contentTokens.length > 0) {
    if (contentTokens.length <= 4) {
      addCandidate(contentTokens.join(' '));
    }
    for (let len = Math.min(3, contentTokens.length); len >= 1; len--) {
      for (let i = 0; i <= contentTokens.length - len; i++) {
        const slice = contentTokens.slice(i, i + len);
        if (len === 1) {
          for (const stem of stripTurkishNounSuffixes(slice[0])) {
            if (!AGENT_STOP_WORDS.has(stem) && stem.length >= 3) {
              addCandidate(stem);
            }
          }
        } else {
          const lastStems = stripTurkishNounSuffixes(slice[slice.length - 1]);
          addCandidate(slice.join(' '));
          for (const ls of lastStems) {
            if (!AGENT_STOP_WORDS.has(ls)) {
              addCandidate([...slice.slice(0, -1), ls].join(' '));
            }
          }
        }
      }
    }
  }

  return candidates;
}

export function extractSpeciesAndParametersFromRegistry(
  rawQuery: string,
  defaultCountry: string = 'TR'
): {
  foundSpecies: boolean;
  parameters?: ResearchParameters;
  resolvedScientificName?: string;
  error?: string;
} {
  const text = (rawQuery || '').trim();
  if (!text) {
    return {
      foundSpecies: false,
      error: 'Lütfen bir araştırma görevi veya soru girin.',
    };
  }

  const normalized = normalizeSearchQuery(text);

  let scientificName: string | undefined;
  let turkishName: string | undefined;

  // 1. Uzunluk öncelikli maskeli kayıt defteri eşleşmesi (ör. "kutup ayısı", "dağ zebraları", "sokak kedisi")
  const phraseHits = resolveRegistryPhrasesInText(normalized);
  if (phraseHits.length > 0) {
    scientificName = phraseHits[0].scientificName;
    turkishName = phraseHits[0].turkishName;
  }

  // 2. Özel çekimli Türkçe biyolojik tanıma kuralları (ör. "vaşağın", "kurdun", "kelaynağı")
  if (!scientificName) {
    for (const rule of SPECIES_RECOGNITION_RULES) {
      for (const pattern of rule.patterns) {
        if (pattern.test(normalized)) {
          scientificName = rule.scientificName;
          turkishName = rule.turkishName;
          break;
        }
      }
      if (scientificName) break;
    }
  }

  // 3. Latince ikili ad yakalama (ör. "Ursus arctos", "Lutra lutra")
  if (!scientificName) {
    const latinCandidates = extractLatinBinomials(normalized);
    if (latinCandidates.length > 0) {
      scientificName = latinCandidates[0];
      turkishName = latinCandidates[0];
    }
  }

  if (!scientificName) {
    return {
      foundSpecies: false,
      error:
        'Araştırılacak canlı türü tespit edilemedi. Lütfen araştırmak istediğiniz canlı türünün adını (Türkçe veya bilimsel adıyla) belirtin (Örn: Bozayı, Vaşak, Bozkurt, Caretta caretta, Akdeniz Foku veya Ursus arctos).',
    };
  }

  // 4. Tarih aralığı
  const currentYear = new Date().getFullYear();
  let startYear: number | undefined;
  let endYear: number | undefined;
  let dateRangeText = 'Tüm Tarihsel Kayıtlar (GBIF Arşivi)';

  const lastNYearsMatch = normalized.match(/\bson\s+(\d+|on|beş|yirmi|üç|iki)\s+yıl(?:lık|da|daki|dan|den|ın|in|ı|i)?\b/iu);
  if (lastNYearsMatch) {
    let numYears = 10;
    const word = toTrLower(lastNYearsMatch[1]);
    if (word === 'on') numYears = 10;
    else if (word === 'beş') numYears = 5;
    else if (word === 'yirmi') numYears = 20;
    else if (word === 'üç') numYears = 3;
    else if (word === 'iki') numYears = 2;
    else numYears = parseInt(word, 10);

    if (!isNaN(numYears) && numYears > 0) {
      startYear = currentYear - numYears;
      endYear = currentYear;
      dateRangeText = `Son ${numYears} yıl (${startYear} – ${endYear})`;
    }
  }

  if (!startYear) {
    const rangeMatch = normalized.match(/\b(19\d\d|20\d\d)\s*(?:[-–—/]|ile|ve)\s*(19\d\d|20\d\d)\b/iu);
    if (rangeMatch) {
      startYear = parseInt(rangeMatch[1], 10);
      endYear = parseInt(rangeMatch[2], 10);
      if (startYear > endYear) [startYear, endYear] = [endYear, startYear];
      dateRangeText = `${startYear} – ${endYear} Yılları Arası`;
    }
  }

  if (!startYear) {
    const afterMatch = normalized.match(/\b(19\d\d|20\d\d)\s*(?:yılından\s+sonra|sonrası|itibaren)\b/iu);
    if (afterMatch) {
      startYear = parseInt(afterMatch[1], 10);
      endYear = currentYear;
      dateRangeText = `${startYear} Yılından Günümüze`;
    }
  }

  // 5. Ülke / Coğrafya
  let country = defaultCountry === 'TR' ? 'Türkiye' : 'Küresel / Tüm Dünya';
  let countryCode = defaultCountry;

  if (/\b(küresel|kuresel|dünya|dunya|dünyada|dunyada|dünya\s+genelinde|global)\b/iu.test(normalized)) {
    country = 'Küresel / Tüm Dünya';
    countryCode = '';
  } else if (/\b(türkiye(?:'deki|deki|'de|de)?|turkiye(?:'deki|deki|'de|de)?|turkey|anadolu(?:'da|da)?)\b/iu.test(normalized)) {
    country = 'Türkiye';
    countryCode = 'TR';
  }

  // 6. Analiz tipi ve coğrafi kapsam
  const analysisType = /\b(yıllara\s+göre|zamansal|yıllık|değişim|trend|artış|azalış)\b/iu.test(normalized)
    ? 'Yıllık gözlem sayıları ve zamansal trend analizi'
    : 'Genel biyoçeşitlilik ve arşiv kayıt analizi';

  const geographicScope = /\b(il|iller|bölge|bölgeler|dağılım|nerede|yoğunluk|sıcak\s+nokta)\b/iu.test(normalized)
    ? 'En fazla kayıt bulunan iller ve coğrafi sıcak noktalar'
    : 'Ulusal ve bölgesel coğrafi dağılım';

  return {
    foundSpecies: true,
    resolvedScientificName: scientificName,
    parameters: {
      speciesName: turkishName || scientificName,
      scientificName,
      country,
      countryCode,
      startYear,
      endYear,
      dateRangeText,
      analysisType,
      geographicScope,
    },
  };
}

export function extractComparisonSpeciesFromRegistry(
  rawQuery: string
): { isComparison: boolean; speciesA?: string; speciesB?: string } {
  const text = (rawQuery || '').trim();
  if (!text) return { isComparison: false };

  const isCompareIntent =
    /\b(karşılaştır|kıyasla|kıyas|farkı|farkları|vs|versus)\b/iu.test(text) ||
    /\b(ile|ve)\b/iu.test(text);

  if (!isCompareIntent) return { isComparison: false };

  const matchedScientifics: string[] = [];
  const phraseHits = resolveRegistryPhrasesInText(text);
  for (const hit of phraseHits) {
    if (!matchedScientifics.includes(hit.scientificName)) {
      matchedScientifics.push(hit.scientificName);
    }
    if (matchedScientifics.length >= 2) break;
  }

  if (matchedScientifics.length < 2) {
    for (const rule of SPECIES_RECOGNITION_RULES) {
      for (const pattern of rule.patterns) {
        if (pattern.test(text)) {
          if (!matchedScientifics.includes(rule.scientificName)) {
            matchedScientifics.push(rule.scientificName);
          }
          break;
        }
      }
      if (matchedScientifics.length >= 2) break;
    }
  }

  if (matchedScientifics.length >= 2) {
    return {
      isComparison: true,
      speciesA: matchedScientifics[0],
      speciesB: matchedScientifics[1],
    };
  }

  return { isComparison: false };
}
