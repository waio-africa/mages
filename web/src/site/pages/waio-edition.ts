import { html } from 'lit';
import { customElement } from 'lit/decorators.js';
import { formatDate } from '../../lib/format';
import { pick, t } from '../../lib/i18n';
import { COUNTRIES, EDITION } from '../../lib/site';
import { PageBase } from './page-base';
import { banner, countryStrip, factCard, pathCard, sectionTitle } from '../ui';

/** The single edition page: WAIO 2027. All data comes from content/edition-2027.json. */
@customElement('waio-edition')
export class WaioEdition extends PageBase {
  protected pageTitle() {
    return 'WAIO 2027';
  }

  render() {
    const e = EDITION;
    const tba = t('common.tba');
    const host = [e.host.city, e.host.country].filter(Boolean).join(', ') || tba;
    const dates = e.dates.start && e.dates.end ? `${formatDate(e.dates.start)} – ${formatDate(e.dates.end)}` : tba;
    return html`
      ${banner('WAIO 2027')}

      <div class="about-area section-padding30"><div class="container"><div class="row justify-content-center">
        <div class="col-lg-8"><div class="about-caption text-center">
          <div class="section-tittle"><span>${t('edition.eyebrow')}</span><h2>${t('edition.about.title')}</h2></div>
          <p>${t('edition.about.p1')}</p><p>${t('edition.about.p2')}</p>
          <a class="btn mr-2 mb-2" href="/accreditation">${t('edition.accredit')}</a>
          <a class="btn mb-2" href="/regulations">${t('edition.rules')}</a>
        </div></div>
      </div></div></div>

      <div class="service-area section-padding30 gray-bg"><div class="container">
        ${sectionTitle(null, t('edition.glance'))}
        <div class="row justify-content-center">
          ${factCard('fa-map-marker-alt', t('edition.host'), host)}
          ${factCard('fa-calendar-alt', t('edition.dates'), dates)}
          ${factCard('fa-clock', t('edition.format'), t('edition.formatValue', { days: e.format.contestDays, tasks: e.format.tasksPerDay, hours: e.format.hoursPerDay }))}
          ${factCard('fa-users', t('edition.delegation'), t('edition.delegationValue', { max: e.format.maxContestants }))}
          ${factCard('fa-code', t('edition.languages'), e.format.languages.join(', '))}
        </div>
      </div></div>

      <div class="about-area section-padding30"><div class="container">
        ${sectionTitle(null, t('edition.timeline'))}
        <div class="row justify-content-center"><div class="col-lg-9">
          <ol class="waio-timeline">
            ${e.timeline.map((i) => html`<li><span class="tl-dot" aria-hidden="true"></span><span class="tl-label">${pick(i.label)}</span>
              <span class="tl-badge">${i.date ? formatDate(i.date) : tba}</span></li>`)}
          </ol>
        </div></div>
      </div></div>

      <div class="service-area section-padding30 gray-bg"><div class="container">
        ${sectionTitle(t('edition.goalsEyebrow'), t('edition.goalsTitle'))}
        <div class="row">
          ${pathCard('fa-handshake', t('edition.goal1'), t('edition.goal1Text'), '/organization', t('common.learnMore'), 'col-lg-4 col-md-6')}
          ${pathCard('fa-book', t('edition.goal2'), t('edition.goal2Text'), '/contestants/resources', t('contestants.resources'), 'col-lg-4 col-md-6')}
          ${pathCard('fa-graduation-cap', t('edition.goal3'), t('edition.goal3Text'), '/contestants/practice', t('contestants.practice'), 'col-lg-4 col-md-6')}
        </div>
      </div></div>

      <div class="our-cases-area section-padding30 gray-bg"><div class="container">
        ${sectionTitle(null, t('edition.participants'), undefined,
          html`<a class="btn" href="/organization/members">${t('edition.seeMembers')}</a>`)}
        ${countryStrip(COUNTRIES)}
      </div></div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-edition': WaioEdition;
  }
}
