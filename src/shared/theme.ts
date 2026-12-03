export const colors = {
  primary: 0x5865f2,
  brand: 0x0a84ff,
  success: 0x57f287,
  warning: 0xfee75c,
  danger: 0xed4245,
  muted: 0x95a5a6,
} as const;

export type Tone = keyof typeof colors;

export const FOOTER = 'BERTAUT';
