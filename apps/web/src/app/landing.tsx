import Link from 'next/link';
import { Campaign } from './campaign';

import { ArrowRight, MarketingPage } from '../components/marketing';
import { BackendWarmup } from './backend-warmup';
import styles from './landing.module.css';

const FAQ = [
  {
    question: 'Do I need a credit card to start?',
    answer: 'No. Your account starts with free credits. Each format has its own credit cost.',
  },
  {
    question: 'What happens when a generation fails?',
    answer:
      'If the system can’t finish a generation after retrying, RenderFlow returns the reserved credits automatically.',
  },
  {
    question: 'Which channels can I schedule?',
    answer:
      'RenderFlow supports Instagram and LinkedIn workflows. Available channels depend on which connections are enabled in your workspace.',
  },
  {
    question: 'Can I keep my brand voice?',
    answer:
      'Yes. Save your tone, languages and visual style in your brand brief. You can edit the drafts before you approve them.',
  },
  {
    question: 'How does pricing work?',
    answer:
      'You spend credits when you generate a caption, poster, carousel or reel. Scheduling and publishing are free.',
  },
] as const;

export function Landing({ fontClassName }: { fontClassName?: string }) {
  return (
    <MarketingPage fontClassName={fontClassName}>
      <BackendWarmup />
      <section className={styles.hero} aria-labelledby="hero-title">
        <h1 id="hero-title">
          A month of marketing. <em>Made in an afternoon.</em>
        </h1>
        <p>
          Turn one brief into social posts with AI. Edit the captions and visuals, then schedule the
          ones you approve.
        </p>
        <div className={styles.actions}>
          <Link className={styles.primaryCta} href="/register">
            Start free <ArrowRight />
          </Link>
          <a href="#how-it-works">See how it works</a>
        </div>
      </section>
      <section id="features" className={styles.gallery} aria-label="Campaign example">
        <Campaign />
        <div className={styles.caption}>
          <span>Sample campaign / Slow travel</span>
          <span>Poster series</span>
        </div>
      </section>
      <section id="how-it-works" className={styles.split}>
        <h2>How it works</h2>
        <ol className={styles.steps}>
          <li>
            <h3>Write a brief</h3>
            <p>
              Save your brand’s voice, colours and audience. Tell RenderFlow what you’re promoting
              this month.
            </p>
          </li>
          <li>
            <h3>Make the posts</h3>
            <p>
              Generate captions, posters, carousels or reels. Adjust the wording and visuals
              together in the editor.
            </p>
          </li>
          <li>
            <h3>Plan your calendar</h3>
            <p>Approve each post, choose a connected account and pick a time to publish.</p>
          </li>
        </ol>
      </section>
      <section id="faq" className={styles.split}>
        <h2>Common questions</h2>
        <div>
          {FAQ.map(({ question, answer }) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
          <Link href="/pricing">View pricing</Link>
        </div>
      </section>
      <section className={styles.end}>
        <h2>Start your first campaign</h2>
        <Link className={styles.primaryCta} href="/register">
          Start free <ArrowRight />
        </Link>
      </section>
    </MarketingPage>
  );
}
