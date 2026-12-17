'use client';

import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import type { ReactNode } from 'react';

/**
 * One place for motion settings. `reducedMotion="user"` makes every Motion animation honour the
 * visitor's operating-system setting: movement is removed and only gentle fades remain.
 * The features bundle loads once; components use the small `m.*` elements.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
      <LazyMotion features={domMax} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
