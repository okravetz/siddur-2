// Hebrew fonts on offer. Chosen from the Open Siddur Project's list
// (https://opensiddur.org/help/fonts/) for full niqqud and t'amim with few
// positioning errors. Files and licences are in public/fonts/; @font-face
// rules are in style.css.

export interface HebrewFont {
  id: string;
  family: string; // CSS font-family name from style.css
  name: string; // shown in settings
  note: string;
}

export const FONTS: HebrewFont[] = [
  { id: 'ezra-sil', family: 'Ezra SIL SR', name: 'Ezra SIL', note: 'Serif · SIL' },
  { id: 'shlomo', family: 'Shlomo', name: 'Shlomo', note: 'Serif · based on Ezra, with bold' },
  { id: 'taamey-frank', family: 'Taamey Frank CLM', name: 'Taamey Frank', note: 'Classic Frank Ruehl · Culmus' },
  { id: 'taamey-ashkenaz', family: 'Taamey Ashkenaz', name: 'Taamey Ashkenaz', note: 'Ashkenazi siddur style · Culmus' },
  { id: 'keter-yg', family: 'Keter YG', name: 'Keter YG', note: 'Aleppo Codex, modernized · Culmus' },
  { id: 'hadassah', family: 'Hadassah Sofer', name: 'Hadassah', note: 'Hadassah · Sofer Books' },
  { id: 'taamey-david', family: 'Taamey David CLM', name: 'Taamey David', note: 'Sans-serif · Culmus' },
];

export const DEFAULT_FONT = 'ezra-sil';

export function fontStack(id: string): string {
  const f = FONTS.find((x) => x.id === id) ?? FONTS[0];
  return `'${f.family}', 'Ezra SIL SR', 'SBL Hebrew', 'Times New Roman', serif`;
}
