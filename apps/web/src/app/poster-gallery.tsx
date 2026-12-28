'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import styles from './landing.module.css';

export function PosterGallery({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host || !window.matchMedia || !window.IntersectionObserver) return;
    const media = window.matchMedia(
      '(min-width: 900px) and (hover: hover) and (prefers-reduced-motion: no-preference)',
    );
    let near = false;
    let controller: AbortController | undefined;
    function update() {
      if (!media.matches || !near) {
        controller?.abort();
        controller = undefined;
        return;
      }
      if (controller || !host) return;
      controller = new AbortController();
      const { signal } = controller;
      void import('./poster-scene')
        .then(({ mountScene }) => mountScene(host, signal))
        .catch((error: unknown) => {
          if (!signal.aborted) {
            controller?.abort();
            window.reportError(new Error('Using static campaign artwork.', { cause: error }));
          }
        });
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        near = entry?.isIntersecting ?? false;
        if (near) observer.disconnect();
        update();
      },
      { rootMargin: '240px' },
    );
    observer.observe(host);
    media.addEventListener('change', update);
    return () => {
      controller?.abort();
      observer.disconnect();
      media.removeEventListener('change', update);
    };
  }, []);
  return (
    <div className={styles.fan} ref={ref}>
      {children}
    </div>
  );
}
