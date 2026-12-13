import { html } from 'lit';
import { customElement } from 'lit/decorators.js';
import { t } from '../../lib/i18n';
import { WEST_AFRICA } from '../../lib/regions';
import { COUNTRIES } from '../../lib/site';
import { PageBase } from './page-base';
import { banner, codeGrid, countryGrid, sectionTitle } from '../ui';

@customElement('waio-members')
export class WaioMembers extends PageBase {
  protected pageTitle() {
    return t('org.members');
  }

  render() {
    const founding = COUNTRIES.filter((c) => c.status === 'member');
    const joining = COUNTRIES.filter((c) => c.status !== 'member');
    const listed = new Set(COUNTRIES.map((c) => c.code));
    const hoped = WEST_AFRICA.filter((c) => !listed.has(c));
    return html`
      ${banner(t('org.members'))}
      <div class="our-cases-area section-padding30"><div class="container">
        ${sectionTitle(t('members.eyebrow'), t('members.founding'), t('members.foundingLead'))}
        ${countryGrid(founding)}
      </div></div>
      <div class="our-cases-area section-padding30 gray-bg"><div class="container">
        ${joining.length
          ? html`${sectionTitle(t('members.hopeEyebrow'), t('members.joining'), t('members.guestNote'))}${countryGrid(joining)}`
          : sectionTitle(t('members.hopeEyebrow'), t('members.hope'), t('members.hopeLead'))}
        ${joining.length ? '' : codeGrid(hoped)}
        <div class="row justify-content-center mt-30"><div class="col-lg-8 text-center">
          <p>${t('members.cta')}</p>
          <a class="btn" href="/accreditation">${t('calls.membersCta')}</a>
        </div></div>
      </div></div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-members': WaioMembers;
  }
}
