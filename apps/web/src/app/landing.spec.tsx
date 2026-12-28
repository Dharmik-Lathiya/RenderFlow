import { readFileSync } from 'node:fs';
import path from 'node:path';

import { fireEvent, render, screen } from '@testing-library/react';

import { Providers } from '../lib/providers';
import FAQPage from './faq/page';
import { Landing } from './landing';

/**
 * The landing page is mostly copy, which is exactly why it needs tests: copy is
 * where links rot, prices drift out of date, and an accessibility label quietly
 * disappears. No network, no router and no client state are involved.
 *
 * `Landing` mounts `BackendWarmup`, which reads the API client from
 * `<Providers>`. Wrapping each render mirrors the root layout and keeps the
 * warmup request off the network with a stub client.
 */
function renderLanding(): ReturnType<typeof render> {
  const client = {
    transport: { health: { live: jest.fn().mockResolvedValue({ status: 'ok' }) } },
  } as never;

  return render(
    <Providers client={client}>
      <Landing />
    </Providers>,
  );
}

describe('landing page', () => {
  it('states the offer and has exactly one h1', () => {
    renderLanding();

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /a month of marketing\. made in an afternoon\./i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('sends every primary and sign-in link to a real page', () => {
    renderLanding();

    const startLinks = screen.getAllByRole('link', { name: /start free/i });
    expect(startLinks.length).toBeGreaterThanOrEqual(3);
    for (const link of startLinks) {
      expect(link).toHaveAttribute('href', '/register');
    }

    const signInLinks = screen.getAllByRole('link', { name: /^sign in$/i });
    expect(signInLinks.length).toBeGreaterThan(0);
    for (const link of signInLinks) {
      expect(link).toHaveAttribute('href', '/login');
    }
  });

  it('links to standalone public pages', () => {
    const { container } = renderLanding();

    for (const path of ['/examples', '/faq', '/how-it-works'])
      expect(
        container.querySelector('nav[aria-label="Primary"] a[href="' + path + '"]'),
      ).toBeInTheDocument();
    const anchors = [...container.querySelectorAll<HTMLAnchorElement>('a[href]')];
    expect(anchors.length).toBeGreaterThan(0);

    for (const anchor of anchors) {
      const href = anchor.getAttribute('href');
      expect(href).toMatch(/^\/[^#]*$/);
    }
  });

  it('describes the product preview instead of exposing decorative layers', () => {
    const { container } = renderLanding();

    expect(
      screen.getByRole('img', { name: /preview of the renderflow studio/i }),
    ).toBeInTheDocument();

    const mock = container.querySelector('[role="img"]');
    expect(mock?.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelectorAll('img')).toHaveLength(0);
  });

  it('shows three sample posters and links to the workflow', () => {
    const { container } = renderLanding();
    expect(container.querySelectorAll('[role="img"] svg')).toHaveLength(3);
    expect(screen.getByRole('link', { name: /see how it works/i })).toHaveAttribute(
      'href',
      '/how-it-works',
    );
  });

  it('pairs each selectable day with a poster, caption and time', () => {
    renderLanding();
    const days = screen.getAllByRole('radio');
    expect(days).toHaveLength(3);
    expect(days[0]).toBeChecked();
    const schedule = [
      ['Monday', 'Amalfi', '09:00'],
      ['Wednesday', 'Fuji', '07:30'],
      ['Friday', 'Sahara', '18:15'],
    ] as const;
    for (const [name, destination, time] of schedule) {
      const day = screen.getByRole('radio', { name });
      fireEvent.click(day);
      expect(day).toBeChecked();
      const preview = document.getElementById(day.getAttribute('aria-controls') ?? '');
      expect(preview?.querySelector('svg')).toBeInTheDocument();
      expect(preview?.querySelector('p')).not.toBeEmptyDOMElement();
      expect(preview?.querySelector('h3')).toHaveTextContent(destination);
      expect(preview).toHaveTextContent(`Scheduled for ${name} at ${time}`);
      expect(preview?.querySelector('time')).toHaveTextContent(time);
    }
  });
  it('uses native details for the FAQ', () => {
    const { container } = render(<FAQPage />);

    const details = [...container.querySelectorAll('details')];
    expect(details.length).toBeGreaterThanOrEqual(4);

    for (const item of details) {
      const summary = item.querySelector('summary');
      expect(summary).not.toBeNull();
      expect(summary?.textContent?.trim().length).toBeGreaterThan(0);
      expect(item.open).toBe(false);
    }
  });

  it('does not print a hardcoded credit amount or price', () => {
    const { container } = renderLanding();
    const text = container.textContent ?? '';

    // The signup bonus and asset prices come from `SIGNUP_BONUS_CREDITS` and
    // `pricing_rules`. Marketing copy must not become a second source of truth.
    expect(text).not.toMatch(/\$\s?\d/);
    expect(text).not.toMatch(/\b\d+\s+credits?\b/i);
  });

  it('keeps the text token pairs at WCAG AA or better', () => {
    const css = readFileSync(path.join(__dirname, 'landing.module.css'), 'utf8');

    const token = (name: string): string => {
      const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
      if (match?.[1] === undefined) {
        throw new Error(`landing.module.css is missing ${name}`);
      }
      return match[1];
    };

    expect(contrast(token('--lp-ink'), token('--lp-bg'))).toBeGreaterThanOrEqual(7);
    expect(contrast(token('--lp-muted'), token('--lp-bg'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('--lp-accent-ink'), token('--lp-accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('--lp-secondary'), token('--lp-bg'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('--lp-warning'), token('--lp-surface'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('--lp-teal'), token('--lp-surface'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('--lp-success'), token('--lp-surface'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('--lp-bright-ink'), token('--lp-bright'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('--lp-on-ink'), token('--lp-ink-panel'))).toBeGreaterThanOrEqual(7);
  });
});

function contrast(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return ((lighter ?? 1) + 0.05) / ((darker ?? 0) + 0.05);
}

function relativeLuminance(hex: string): number {
  const channels = (hex.replace('#', '').match(/.{2}/g) ?? []).map((pair) => {
    const value = Number.parseInt(pair, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  const [red = 0, green = 0, blue = 0] = channels;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
