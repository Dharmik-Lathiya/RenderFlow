import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingPage } from '../../components/marketing';
import styles from '../landing.module.css';

export const metadata: Metadata = {
  title: 'Common questions — RenderFlow',
  description: 'Find answers about free credits, refunds, publishing and your brand settings.',
  alternates: { canonical: '/faq' },
  openGraph: { url: '/faq' },
};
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

export default function Page() {
  return (
    <MarketingPage>
      <div className={styles.split}>
        <header>
          <h1>Common questions</h1>
          <p>Find answers about free credits, refunds, publishing and your brand settings.</p>
        </header>
        <div>
          {FAQ.map(({ question, answer }) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
          <Link href="/pricing">View pricing</Link>
        </div>
      </div>
      <div className={styles.end}>
        <h2>Still have a question?</h2>
        <Link className={styles.primaryCta} href="/contact">
          Contact us →
        </Link>
      </div>
    </MarketingPage>
  );
}
