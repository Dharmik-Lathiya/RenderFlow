import Link from 'next/link';
import type { ReactNode } from 'react';

import { BrandLogo } from './brand-logo';

import { ThemeToggle } from './theme-toggle';
import styles from './auth-shell.module.css';

export function AuthShell({
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="RenderFlow home">
          <BrandLogo />
        </Link>
        <ThemeToggle />
      </header>
      <main id="main" className={styles.main}>
        <div className={styles.formWrap}>
          <div className={styles.formHead}>
            <p className={styles.eyebrow}>{eyebrow}</p>
            <h1 className={styles.title}>{title}</h1>
            <p className={styles.description}>{description}</p>
          </div>

          {children}

          {footer !== undefined && <div className={styles.footerSlot}>{footer}</div>}
        </div>
      </main>
      <footer className={styles.mainFooter}>
        <span>© {new Date().getFullYear()} RenderFlow</span>
        <nav aria-label="Legal">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/security">Security</Link>
        </nav>
      </footer>
    </div>
  );
}
