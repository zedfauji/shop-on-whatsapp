export type ThemeFont = 'Inter' | 'Outfit' | 'Poppins' | 'Montserrat';

export interface TenantTheme {
  primary_color: string;
  accent_color: string;
  bg_color: string;
  font: ThemeFont;
}

export const DEFAULT_THEME: TenantTheme = {
  primary_color: '#C84B31',
  accent_color: '#F5A623',
  bg_color: '#FFF8F0',
  font: 'Inter',
};

export const FONT_OPTIONS: { value: ThemeFont; label: string }[] = [
  { value: 'Inter',       label: 'Inter'       },
  { value: 'Outfit',      label: 'Outfit'      },
  { value: 'Poppins',     label: 'Poppins'     },
  { value: 'Montserrat',  label: 'Montserrat'  },
];
