import countriesJson from '../../content/countries.json';
import editionJson from '../../content/edition-2027.json';
import newsJson from '../../content/news.json';
import type { Localized, MessageKey } from './i18n';

export const DOMAIN = 'wafricanio.org';
/**
 * Cross-links between the public site and the Mages portal. Both default to paths on the
 * current domain, so a deployment works before DNS is ready. Once the domains point to
 * Vercel, set at build time:
 *   VITE_SITE_URL=https://wafricanio.org   VITE_MAGES_URL=https://mages.wafricanio.org
 */
export const SITE_URL: string = import.meta.env.VITE_SITE_URL || '/';
export const MAGES_URL: string = import.meta.env.VITE_MAGES_URL || '/mages/';
export const CONTACT_EMAIL = `contact@${DOMAIN}`;
/** Task authors: proposals for the Call for Tasks go to the Scientific Committee's mailbox. */
export const TASKS_EMAIL = `tasks@${DOMAIN}`;
/**
 * Contact and accreditation forms are sent to Formspree (no backend needed), exactly as on the
 * static WAIO site. Override per deployment with VITE_FORMSPREE_URL.
 */
export const FORMSPREE_URL: string = import.meta.env.VITE_FORMSPREE_URL || 'https://formspree.io/f/moedavna';

export interface TimelineItem {
  id: string;
  date: string | null;
  label: Localized;
}
export interface Edition {
  year: number;
  edition: number;
  host: { country: string | null; city: string | null; website: string | null };
  dates: { start: string | null; end: string | null };
  format: { contestDays: number; tasksPerDay: number; hoursPerDay: number; maxContestants: number; languages: string[] };
  timeline: TimelineItem[];
}
export const EDITION = editionJson as Edition;

export interface NewsItem {
  id: string;
  date: string;
  href: string;
  title: Localized;
  excerpt: Localized;
}
export const NEWS = newsJson as NewsItem[];

export type CountryStatus = 'member' | 'onboarding' | 'guest';
export interface Country {
  code: string; // ISO 3166-1 alpha-2
  status: CountryStatus;
  name: Localized;
}
export const COUNTRIES = countriesJson as Country[];

export interface NavLink {
  label: MessageKey;
  href: string;
}
export interface NavItem extends NavLink {
  children?: NavLink[];
}

export const NAV: NavItem[] = [
  { label: 'nav.home', href: '/' },
  { label: 'nav.edition', href: '/2027' },
  {
    label: 'nav.train',
    href: '/contestants',
    children: [
      { label: 'contestants.practice', href: '/contestants/practice' },
      { label: 'contestants.guide', href: '/contestants' },
      { label: 'contestants.syllabus', href: '/contestants/syllabus' },
      { label: 'contestants.resources', href: '/contestants/resources' },
    ],
  },
  {
    label: 'nav.countries',
    href: '/organization/members',
    children: [
      { label: 'org.members', href: '/organization/members' },
      { label: 'org.accreditation', href: '/accreditation' },
      { label: 'org.calls', href: '/calls' },
    ],
  },
  {
    label: 'nav.organization',
    href: '/organization',
    children: [
      { label: 'org.about', href: '/organization' },
      { label: 'org.regulations', href: '/regulations' },
      { label: 'org.assembly', href: '/organization/assembly' },
      { label: 'org.committees', href: '/organization/committees' },
      { label: 'org.conduct', href: '/code-of-conduct' },
    ],
  },
];

/** Community channels, shown in the footer (icon paths: Simple Icons, 24x24 viewBox). */
export const SOCIALS = [
  { id: 'whatsapp', label: 'WhatsApp', cta: 'social.join', href: 'https://chat.whatsapp.com/LK9TvDkNiP74SurwchlQtJ', icon: "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52s.198-.298.298-.497c.099-.198.05-.371-.025-.52s-.669-1.612-.916-2.207c-.242-.579-.487-.5-.669-.51a13 13 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074s2.096 3.2 5.077 4.487c.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413s.248-1.289.173-1.413c-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.82 9.82 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.82 11.82 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.9 11.9 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.82 11.82 0 0 0-3.48-8.413" },
  { id: 'discord', label: 'Discord', cta: 'social.join', href: 'https://discord.gg/78keSGCHS', icon: "M20.317 4.37a19.8 19.8 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.3 18.3 0 0 0-5.487 0 13 13 0 0 0-.617-1.25.08.08 0 0 0-.079-.037A19.7 19.7 0 0 0 3.677 4.37a.1.1 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.08.08 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.08.08 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13 13 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10 10 0 0 0 .372-.292.07.07 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.07.07 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.08.08 0 0 0 .084.028 19.8 19.8 0 0 0 6.002-3.03.08.08 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.03M8.02 15.33c-1.182 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418m7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418" },
  { id: 'github', label: 'GitHub', cta: 'social.follow', href: 'https://github.com/wafricanio', icon: "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" },
] as const;
