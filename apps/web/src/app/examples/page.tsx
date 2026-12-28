import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingPage } from '../../components/marketing';
import styles from '../landing.module.css';
import { Campaign } from '../campaign';

export const metadata: Metadata = {
  title: 'Slow travel — RenderFlow',
  description:
    'A sample travel campaign for three destinations, with posters and captions for a week of posts.',
  alternates: { canonical: '/examples' },
  openGraph: { url: '/examples' },
};

export default function Page() {
  return (
    <MarketingPage>
      <div className={styles.gallery}>
        <header className={styles.intro}>
          <p>Sample campaign</p>
          <h1>Slow travel</h1>
          <p>
            A sample travel campaign for three destinations, with posters and captions for a week of
            posts.
          </p>
        </header>
        <Campaign />
        <section className={styles.split}>
          <h2>The brief</h2>
          <p>
            Invite readers to spend a week in one place. Pair a vintage travel poster with a short
            caption about a quiet moment. Use warm colours and leave the itinerary open.
          </p>
        </section>
        <section className={styles.split}>
          <h2>Posting plan</h2>
          <div className={styles.plan}>
            <h3>Monday · Amalfi</h3>
            <p>
              Take the long way down to the harbour. There’s a lemon stand halfway down the steps.
            </p>
            <h3>Wednesday · Fuji</h3>
            <p>
              Get to the lake before the first boat leaves. On a still morning you’ll see the
              mountain twice.
            </p>
            <h3>Friday · Sahara</h3>
            <p>
              Stay after the sun slips behind the dunes. Give your eyes a few minutes to find the
              first stars.
            </p>
          </div>
        </section>
      </div>
      <div className={styles.end}>
        <h2>Make your own campaign</h2>
        <Link className={styles.primaryCta} href="/register">
          Start free →
        </Link>
      </div>
    </MarketingPage>
  );
}
