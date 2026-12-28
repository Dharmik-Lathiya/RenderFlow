import Link from 'next/link';
import { PosterGallery } from './poster-gallery';
import { CampaignStudio } from './campaign-studio';
import { Campaign } from './campaign';

import { ArrowRight, MarketingPage } from '../components/marketing';
import { BackendWarmup } from './backend-warmup';
import styles from './landing.module.css';

export function Landing({ fontClassName }: { fontClassName?: string }) {
  return (
    <MarketingPage fontClassName={fontClassName}>
      <BackendWarmup />
      <section className={styles.hero} aria-labelledby="hero-title">
        <h1 id="hero-title">
          A month of marketing. <em>Made in an afternoon.</em>
        </h1>
        <p>
          Turn one brief into social posts with AI. Edit captions and visuals, then add approved
          posts to your calendar.
        </p>
        <div className={styles.actions}>
          <Link className={styles.primaryCta} href="/register">
            Start free <ArrowRight />
          </Link>
          <Link href="/how-it-works">See how it works</Link>
        </div>
      </section>
      <section className={styles.gallery} aria-label="Campaign example">
        <PosterGallery>
          <Campaign />
        </PosterGallery>
        <div className={styles.caption}>
          <span>Sample campaign / Slow travel</span>
          <Link href="/examples">View campaign →</Link>
        </div>
      </section>
      <CampaignStudio />
      <section className={styles.end}>
        <h2>Start your first campaign</h2>
        <Link className={styles.primaryCta} href="/register">
          Start free <ArrowRight />
        </Link>
      </section>
    </MarketingPage>
  );
}
