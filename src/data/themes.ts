import { OrbitAppearance, OrbitTheme } from '../types/orbit';

export interface OrbitThemeDefinition {
  id: OrbitTheme;
  swatch: string;
  secondarySwatch: string;
  labelEn: string;
  labelAr: string;
  descEn: string;
  descAr: string;
}

export const DEFAULT_ORBIT_THEME: OrbitTheme = 'ocean-blue';
export const DEFAULT_ORBIT_APPEARANCE: OrbitAppearance = 'dark';

export const ORBIT_THEMES: OrbitThemeDefinition[] = [
  {
    id: 'ocean-blue',
    swatch: '#2563EB',
    secondarySwatch: '#60A5FA',
    labelEn: 'Ocean Blue',
    labelAr: 'أزرق المحيط',
    descEn: 'Signature default palette',
    descAr: 'السمة الافتراضية الرسمية',
  },
  {
    id: 'midnight-black',
    swatch: '#090D16',
    secondarySwatch: '#94A3B8',
    labelEn: 'Midnight Black',
    labelAr: 'أسود منتصف الليل',
    descEn: 'Focused monochrome contrast',
    descAr: 'تباين أحادي هادئ ومركّز',
  },
  {
    id: 'burgundy',
    swatch: '#812D49',
    secondarySwatch: '#E58AA7',
    labelEn: 'Burgundy',
    labelAr: 'عنّابي',
    descEn: 'Warm editorial depth',
    descAr: 'عمق تحريري دافئ',
  },
  {
    id: 'emerald',
    swatch: '#16865C',
    secondarySwatch: '#5DD3A4',
    labelEn: 'Emerald',
    labelAr: 'زمردي',
    descEn: 'Calm analytical clarity',
    descAr: 'وضوح تحليلي هادئ',
  },
  {
    id: 'violet',
    swatch: '#7955C9',
    secondarySwatch: '#B59CF2',
    labelEn: 'Violet',
    labelAr: 'بنفسجي',
    descEn: 'Refined creative balance',
    descAr: 'توازن إبداعي متزن',
  },
  {
    id: 'silver',
    swatch: '#AEB8C7',
    secondarySwatch: '#475569',
    labelEn: 'Silver',
    labelAr: 'فضّي',
    descEn: 'Clean neutral precision',
    descAr: 'دقة محايدة ونظيفة',
  },
];

export function isValidOrbitTheme(value: unknown): value is OrbitTheme {
  return ORBIT_THEMES.some((item) => item.id === value);
}

export function isValidOrbitAppearance(value: unknown): value is OrbitAppearance {
  return value === 'dark' || value === 'light';
}
