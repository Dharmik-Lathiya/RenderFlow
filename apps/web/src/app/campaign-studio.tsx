import Link from 'next/link';
import { destinations, Poster } from './campaign';
import styles from './campaign-studio.module.css';

export function CampaignStudio() {
  return (
    <section className={styles.studio} aria-labelledby="studio-heading">
      <header className={styles.heading}>
        <h2 id="studio-heading">
          One brief. <em>Three posts.</em>
        </h2>
        <Link href="/how-it-works">How it works →</Link>
      </header>
      <fieldset className={styles.schedule}>
        <legend>Preview the Slow travel campaign by day</legend>
        {destinations.map((post, index) => (
          <div key={post.name} className={styles.entry}>
            <input
              type="radio"
              name="sample-day"
              id={post.day}
              defaultChecked={index === 0}
              aria-controls={post.name}
            />
            <label htmlFor={post.day}>
              <span>{post.day}</span>
            </label>
            <article
              className={styles.preview}
              id={post.name}
              aria-label={post.name + ' sample post'}
            >
              <div className={styles.landscape} aria-hidden="true">
                <Poster {...post} landscape />
              </div>
              <div className={styles.copy}>
                <span className={styles.series}>Slow travel / 0{index + 1}</span>
                <h3>
                  {post.name}
                  <em>, {post.country}</em>
                </h3>
                <p>{post.caption}</p>
                <div className={styles.publish}>
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.65"
                    strokeLinecap="round"
                  >
                    <rect x="3" y="5" width="18" height="16" rx="3" />
                    <path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5" />
                  </svg>
                  <span>
                    Scheduled for {post.day} at <time>{post.time}</time>
                  </span>
                </div>
              </div>
            </article>
          </div>
        ))}
      </fieldset>
    </section>
  );
}
