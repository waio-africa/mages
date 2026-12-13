import { html } from 'lit';
import { customElement } from 'lit/decorators.js';
import { t, type MessageKey } from '../../lib/i18n';
import { CONTACT_EMAIL, TASKS_EMAIL } from '../../lib/site';
import { PageBase } from './page-base';
import { banner, sectionTitle } from '../ui';

interface Call {
  id: string;
  title: MessageKey;
  text: MessageKey;
  cta: MessageKey;
  href: string;
  /** Shown as a visible address under the text (in addition to the button). */
  email?: string;
}

const CALLS: Call[] = [
  { id: 'new-members', title: 'calls.members', text: 'calls.membersText', cta: 'calls.membersCta', href: '/accreditation' },
  { id: 'tasks', title: 'calls.tasks', text: 'calls.tasksText', cta: 'calls.emailCta', href: `mailto:${TASKS_EMAIL}?subject=WAIO%202027%20Call%20for%20Tasks`, email: TASKS_EMAIL },
  { id: 'hosts', title: 'calls.hosts', text: 'calls.hostsText', cta: 'calls.emailCta', href: `mailto:${CONTACT_EMAIL}?subject=WAIO%20Call%20for%20Hosts` },
  { id: 'committees', title: 'calls.committees', text: 'calls.committeesText', cta: 'calls.emailCta', href: `mailto:${CONTACT_EMAIL}?subject=WAIO%20Committees` },
];

@customElement('waio-calls')
export class WaioCalls extends PageBase {
  protected pageTitle() {
    return t('org.calls');
  }

  render() {
    return html`
      ${banner(t('org.calls'))}
      <div class="our-cases-area section-padding30"><div class="container">
        ${sectionTitle(null, t('org.calls'), t('calls.lead'))}
        <div class="row">
          ${CALLS.map((c) => html`<div class="col-lg-6 col-md-6"><article id=${c.id} class="single-cases mb-40 waio-anchor"><div class="cases-caption">
            <h3>${t(c.title)}</h3><p>${t(c.text)}</p>
            ${c.email ? html`<p class="waio-call-email"><a class="waio-path-link" href="mailto:${c.email}">${c.email}</a></p>` : null}
            <a class="btn mt-20" href=${c.href}>${t(c.cta)}</a>
          </div></article></div>`)}
        </div>
      </div></div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-calls': WaioCalls;
  }
}
