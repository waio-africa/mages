import { html } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { API_ORIGIN, postJson, type AccreditationRequest, type ApplicationType } from '../../lib/api';
import { countryName } from '../../lib/format';
import { getLocale, t } from '../../lib/i18n';
import { ALL_COUNTRIES, WEST_AFRICA } from '../../lib/regions';
import { CONTACT_EMAIL, COUNTRIES, FORMSPREE_URL } from '../../lib/site';
import { PageBase } from './page-base';
import { banner } from '../ui';

/**
 * Accreditation form for incoming member countries (West Africa) and guest countries (elsewhere,
 * subject to the Board's approval). Posts to the platform (/api/accreditation); requests then
 * show up in Mages → Administration, instead of being emailed to the contact address.
 */
@customElement('waio-accreditation')
export class WaioAccreditation extends PageBase {
  @state() private type: ApplicationType = 'member';
  @query('form') private form!: HTMLFormElement;
  @query('.form-status') private statusEl!: HTMLElement;
  @query('button[type="submit"]') private button!: HTMLButtonElement;

  protected pageTitle() {
    return t('acc.title');
  }

  private countryOptions(): { code: string; name: string }[] {
    const members = new Set(COUNTRIES.filter((c) => c.status === 'member').map((c) => c.code));
    const codes = this.type === 'member' ? WEST_AFRICA.filter((c) => !members.has(c)) : ALL_COUNTRIES.filter((c) => !WEST_AFRICA.includes(c));
    const collator = new Intl.Collator(getLocale());
    return codes.map((code) => ({ code, name: countryName(code) })).sort((a, b) => collator.compare(a.name, b.name));
  }

  private showStatus(text: string, kind: '' | 'is-error' | 'is-ok' = '') {
    this.statusEl.textContent = text;
    this.statusEl.className = `form-status ${kind}`.trim();
  }

  private async onSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (!this.form.checkValidity()) {
      this.form.reportValidity();
      this.showStatus(t('form.invalid'), 'is-error');
      return;
    }
    const fd = new FormData(this.form);
    const s = (k: string) => String(fd.get(k) ?? '').trim();
    const body: AccreditationRequest = {
      type: this.type,
      country_code: s('country_code'),
      organisation: s('organisation'),
      organisation_type: s('organisation_type') as AccreditationRequest['organisation_type'],
      website: s('website'),
      contact_name: s('contact_name'),
      contact_role: s('contact_role'),
      email: s('email'),
      phone: s('phone'),
      national_selection: s('national_selection') as AccreditationRequest['national_selection'],
      expected_contestants: Number(s('expected_contestants') || 0),
      message: s('message'),
      locale: getLocale(),
      company: s('company'),
    };
    this.showStatus(t('acc.sending'));
    this.button.disabled = true;
    try {
      const isLocal = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname);
      if (API_ORIGIN || isLocal) {
        await postJson('/accreditation', body);
      } else {
        const res = await fetch(FORMSPREE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ _subject: `WAIO Accreditation (${body.country_code})`, ...body }),
        });
        if (!res.ok) throw new Error('Formspree failed');
      }
      this.form.reset();
      this.type = 'member';
      this.showStatus(t('acc.success'), 'is-ok');
    } catch {
      this.showStatus(t('acc.error', { email: CONTACT_EMAIL }), 'is-error');
    }
    this.button.disabled = false;
  }

  private req() {
    return html`<span class="req" aria-hidden="true">*</span>`;
  }

  private choose() {
    return html`<option value="">${t('acc.choose')}</option>`;
  }

  render() {
    return html`
      ${banner(t('acc.title'))}
      <section class="contact-section"><div class="container">
        <div class="row"><div class="col-12">
          <h2 class="contact-title">${t('acc.title')}</h2>
          <p class="contact-lead">${t('acc.lead')}</p>
          <p class="form-note">${t('contact.required')}</p>
        </div></div>
        <div class="row">
          <div class="col-lg-8">
            <form class="form-contact contact_form waio-form" novalidate @submit=${this.onSubmit}>
              <fieldset class="waio-choices">
                <legend>${t('acc.type')} ${this.req()}</legend>
                ${(['member', 'guest'] as const).map((ty) => html`<label class="waio-choice">
                  <input type="radio" name="type" value=${ty} required
                    .checked=${this.type === ty} @change=${() => (this.type = ty)} />
                  <span><strong>${t(ty === 'member' ? 'acc.typeMember' : 'acc.typeGuest')}</strong>
                    <small>${t(ty === 'member' ? 'acc.typeMemberHint' : 'acc.typeGuestHint')}</small></span>
                </label>`)}
              </fieldset>

              <div class="form-group"><label for="country">${t('acc.country')} ${this.req()}</label>
                <select id="country" name="country_code" class="form-control" required>${this.choose()}
                  ${this.countryOptions().map((c) => html`<option value=${c.code}>${c.name}</option>`)}</select></div>

              <div class="form-group"><label for="organisation_type">${t('acc.orgType')} ${this.req()}</label>
                <select id="organisation_type" name="organisation_type" class="form-control" required>${this.choose()}
                  ${(['ioi', 'ministry', 'university', 'ngo', 'other'] as const).map((o) => html`<option value=${o}>${t(`acc.orgType.${o}`)}</option>`)}</select></div>

              <div class="form-group"><label for="organisation">${t('acc.organisation')} ${this.req()}</label>
                <input id="organisation" name="organisation" class="form-control" type="text" required maxlength="200" autocomplete="organization" />
                <small class="form-text">${t('acc.organisationHint')}</small></div>

              <div class="form-group"><label for="website">${t('acc.website')}</label>
                <input id="website" name="website" class="form-control" type="url" maxlength="300" placeholder="https://" /></div>

              <div class="form-group"><label for="contact_name">${t('acc.contactName')} ${this.req()}</label>
                <input id="contact_name" name="contact_name" class="form-control" type="text" required maxlength="120" autocomplete="name" /></div>

              <div class="form-group"><label for="contact_role">${t('acc.contactRole')} ${this.req()}</label>
                <input id="contact_role" name="contact_role" class="form-control" type="text" required maxlength="120" autocomplete="organization-title" /></div>

              <div class="form-group"><label for="email">${t('acc.email')} ${this.req()}</label>
                <input id="email" name="email" class="form-control" type="email" required maxlength="200" autocomplete="email" /></div>

              <div class="form-group"><label for="phone">${t('acc.phone')}</label>
                <input id="phone" name="phone" class="form-control" type="tel" maxlength="40" autocomplete="tel" placeholder="+223 …" /></div>

              <div class="form-group"><label for="national_selection">${t('acc.selection')} ${this.req()}</label>
                <select id="national_selection" name="national_selection" class="form-control" required>${this.choose()}
                  ${(['existing', 'planned', 'none'] as const).map((o) => html`<option value=${o}>${t(`acc.selection.${o}`)}</option>`)}</select></div>

              <div class="form-group"><label for="expected_contestants">${t('acc.contestants')} ${this.req()}</label>
                <input id="expected_contestants" name="expected_contestants" class="form-control" type="number" required min="1" max="6" value="4" /></div>

              <div class="form-group"><label for="message">${t('acc.message')}</label>
                <textarea id="message" name="message" class="form-control w-100" rows="4" maxlength="3000"></textarea></div>

              <input type="text" name="company" class="form-trap" tabindex="-1" autocomplete="off" aria-hidden="true" />

              <div class="form-group"><label class="waio-check"><input type="checkbox" name="consent" required /><span>${t('acc.consent')}</span></label></div>

              <button class="button button-contactForm boxed-btn" type="submit">${t('acc.submit')}</button>
              <p class="form-status" role="status" aria-live="polite"></p>
            </form>
          </div>
          <div class="col-lg-3 offset-lg-1">
            <div class="media contact-info"><span class="contact-info__icon"><i class="ti-home"></i></span>
              <div class="media-body"><h3>${t('acc.title')}</h3><p>${t('acc.intro')}</p>
                <p><a href="/regulations">${t('org.regulations')}</a><br /><a href="/organization/members">${t('org.members')}</a><br />
                <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p></div></div>
          </div>
        </div>
      </div></section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-accreditation': WaioAccreditation;
  }
}