import Link from 'next/link';
import { destinations, Poster } from './campaign';
import styles from './campaign-studio.module.css';

export function CampaignStudio() {
  return (
    <section className={styles.studio} aria-labelledby="studio-heading">
      <div className={styles.layout}>
        <header>
          <p className={styles.label}>Studio preview / Slow travel</p>
          <h2 id="studio-heading">
            One brief. <em>Three posts.</em>
          </h2>
          <p>Choose a day to preview its artwork, caption and publishing time.</p>
        </header>
        <fieldset className={styles.schedule}>
          <legend>Sample schedule</legend>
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
                <strong>{post.name}</strong>
                <time>{post.time}</time>
              </label>
              <article
                className={styles.preview}
                id={post.name}
                aria-label={post.name + ' sample post'}
              >
                <div className={styles.account}>
                  <span className={styles.avatar}>S</span>Slow travel{' '}
                  <span>
                    {post.day} · {post.time}
                  </span>
                </div>
                <Poster {...post} />
                <p>{post.caption}</p>
              </article>
            </div>
          ))}
        </fieldset>
        <Link href="/how-it-works">Explore the workflow →</Link>
      </div>
    </section>
  );
}
