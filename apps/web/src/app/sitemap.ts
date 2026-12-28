import type { MetadataRoute } from 'next';

import { siteUrl } from '../lib/seo';

/**
 * The public site map.
 *
 * Signed-in routes are absent on purpose: they are `Disallow`ed in `robots.ts`,
 * and a sitemap that advertises URLs a crawler may not fetch is a contradiction a
 * search console will report as an error.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const lastModified = new Date();

  return [
    { url: `${base}/`, lastModified, changeFrequency: 'weekly', priority: 1 },
    { url: `${base}/examples`, lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/how-it-works`, lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/faq`, lastModified, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/pricing`, lastModified, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${base}/about`, lastModified, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/security`, lastModified, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/contact`, lastModified, changeFrequency: 'yearly', priority: 0.4 },
    { url: `${base}/terms`, lastModified, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${base}/privacy`, lastModified, changeFrequency: 'yearly', priority: 0.2 },
  ];
}
