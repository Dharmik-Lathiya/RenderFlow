import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingPage } from '../../components/marketing';
import styles from '../landing.module.css';

export const metadata: Metadata = {
  title: 'How it works — RenderFlow',
  description: 'Plan a campaign from your first brief to your last scheduled post.',
  alternates: { canonical: '/how-it-works' },
  openGraph: { url: '/how-it-works' },
};

export default function Page() {
  return (
    <MarketingPage>
      <div className={styles.split}>
        <header>
          <h1>How it works</h1>
          <p>Plan a campaign from your first brief to your last scheduled post.</p>
        </header>
        <ol className={styles.steps}>
          <li>
            <h2>Write a brief</h2>
            <p>
              Save your brand’s voice, colours and audience. Tell RenderFlow what you’re promoting
              this month.
            </p>
          </li>
          <li>
            <h2>Make the posts</h2>
            <p>
              Generate captions, posters, carousels or reels. Adjust the wording and visuals
              together in the editor.
            </p>
          </li>
          <li>
            <h2>Plan your calendar</h2>
            <p>Approve each post, choose a connected account and pick a time to publish.</p>
          </li>
        </ol>
      </div>
      <div className={styles.end}>
        <h2>Want to see a campaign?</h2>
        <Link className={styles.primaryCta} href="/examples">
          View examples →
        </Link>
      </div>
    </MarketingPage>
  );
}
