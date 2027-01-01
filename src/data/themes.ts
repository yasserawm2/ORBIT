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
    descEn: 'Signature default luminous blue',
    descAr: 'السمة الافتراضية الزرقاء المضيئة',
  },
  {
    id: 'burgundy',
    swatch: '#812D49',
    secondarySwatch: '#E58AA7',
    labelEn: 'Burgundy',
    labelAr: 'عنّابي',
    descEn: 'Warm crimson editorial depth',
    descAr: 'عمق عنّابي دافئ وأنيق',
  },
  {
    id: 'emerald',
    swatch: '#16865C',
    secondarySwatch: '#5DD3A4',
    labelEn: 'Emerald Green',
    labelAr: 'أخضر زمردي',
    descEn: 'Calm analytical emerald glow',
    descAr: 'توهّج زمردي هادئ وواضح',
  },
  {
    id: 'silver',
    swatch: '#B58A32',
    secondarySwatch: '#E8C675',
    labelEn: 'Royal Gold',
    labelAr: 'ذهبي ملكي',
    descEn: 'Sculpted warm metallic luxury',
    descAr: 'فخامة ذهبية معدنية دافئة',
  },
  {
    id: 'violet',
    swatch: '#7955C9',
    secondarySwatch: '#B59CF2',
    labelEn: 'Royal Purple',
    labelAr: 'بنفسجي ملكي',
    descEn: 'Deep amethyst creative balance',
    descAr: 'توازن إبداعي بنفسجي عميق',
  },
  {
    id: 'midnight-black',
    swatch: '#AEB8C7',
    secondarySwatch: '#475569',
    labelEn: 'Midnight Black / Silver',
    labelAr: 'أسود منتصف الليل / فضّي',
    descEn: 'Stark obsidian & brushed silver',
    descAr: 'أسود عميق مع لمسات فضّية نقية',
  },
];

export function isValidOrbitTheme(value: unknown): value is OrbitTheme {
  return ORBIT_THEMES.some((item) => item.id === value);
}

export function isValidOrbitAppearance(value: unknown): value is OrbitAppearance {
  return value === 'dark' || value === 'light';
}
