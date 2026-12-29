import type { HTMLAttributes } from 'react';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

/** Accessible status badge primitive backed by `.hmp-badge` design-token classes. */
export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  const classes = ['hmp-badge', `hmp-badge--${tone}`, className].filter(Boolean).join(' ');

  return <span {...props} className={classes} />;
}
