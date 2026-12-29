/**
 * Design tokens for shared UI primitives. Keep values aligned with
 * `tokens.css` (CSS custom properties used by the `.hmp-*` classes).
 */
export const designTokens = {
  color: {
    background: '#f8fafc',
    surface: '#ffffff',
    text: '#0f172a',
    textMuted: '#475569',
    primary: '#0b4fd6',
    primaryHover: '#083fae',
    primaryText: '#ffffff',
    secondaryHover: '#e2e8f0',
    danger: '#b42318',
    dangerHover: '#912018',
    dangerText: '#ffffff',
    focus: '#b45309',
    border: '#cbd5e1',
  },
  radius: {
    md: '0.5rem',
    full: '9999px',
  },
  space: {
    xs: '0.25rem',
    sm: '0.5rem',
    md: '0.75rem',
    lg: '1rem',
  },
  font: {
    family: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    sizeSm: '0.875rem',
    sizeMd: '1rem',
  },
} as const;

export type DesignTokens = typeof designTokens;
