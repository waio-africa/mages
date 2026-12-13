import { html } from 'lit';
import { customElement, query } from 'lit/decorators.js';
import { submitToFormspree } from '../../lib/formspree';
import { getLocale, t } from '../../lib/i18n';
import { CONTACT_EMAIL, MAGES_URL } from '../../lib/site';
import { PageBase } from './page-base';
import { arrow, banner, pathCard, sectionTitle } from '../ui';

/** Contact form, sent through Formspree like the static WAIO site. */
@customElement('waio-contact')
export class WaioContact extends PageBase {
  @query('form') private form!: HTMLFormElement;
  @query('.form-status') private statusEl!: HTMLElement;
  @query('button[type="submit"]') private button!: HTMLButtonElement;

  protected pageTitle() {
    return t('contestants.contact');
  }

  private onSubmit(e: SubmitEvent) {
    e.preventDefault();
    void submitToFormspree(this.form, this.statusEl, this.button);
  }

  private req() {
    return html`<span class="req" aria-hidden="true">*</span>`;
  }

  render() {
    const lang = getLocale();
    return html`
      ${banner(t('contestants.contact'))}
      <section class="contact-section"><div class="container">
        <div class="row"><div class="col-12">
          <h2 class="contact-title">${t('contact.title')}</h2>
          <p class="contact-lead">${t('contact.intro')}</p>
          <p class="form-note">${t('contact.required')}</p>
        </div></div>
        <div class="row">
          <div class="col-lg-8">
            <h3>${t('contact.formTitle')}</h3>
            <form class="form-contact contact_form waio-form" novalidate @submit=${this.onSubmit}>
              <input type="hidden" name="_subject" value="WAIO website: contact (${lang.toUpperCase()})" />
              <input type="hidden" name="language" value=${lang} />
              <div class="form-group"><label for="name">${t('contact.name')} ${this.req()}</label>
                <input id="name" name="name" class="form-control" type="text" required autocomplete="name" /></div>
              <div class="form-group"><label for="email">${t('contact.email')} ${this.req()}</label>
                <input id="email" name="email" class="form-control" type="email" required autocomplete="email" /></div>
              <div class="form-group"><label for="country">${t('contact.country')} ${this.req()}</label>
                <input id="country" name="country" class="form-control" type="text" required autocomplete="country-name" /></div>
              <div class="form-group"><label for="role">${t('contact.role')}</label>
                <input id="role" name="role" class="form-control" type="text" placeholder=${t('contact.rolePlaceholder')} /></div>
              <div class="form-group"><label for="institution">${t('contact.institution')}</label>
                <input id="institution" name="institution" class="form-control" type="text" autocomplete="organization" /></div>
              <div class="form-group"><label for="experience">${t('contact.experience')}</label>
                <textarea id="experience" name="experience" class="form-control w-100" rows="3" placeholder=${t('contact.experiencePlaceholder')}></textarea></div>
              <div class="form-group"><label for="message">${t('contact.message')} ${this.req()}</label>
                <textarea id="message" name="message" class="form-control w-100" rows="5" required></textarea></div>
              <input type="text" name="_gotcha" class="form-trap" tabindex="-1" autocomplete="off" aria-hidden="true" />
              <button class="button button-contactForm boxed-btn" type="submit">${t('contact.send')}</button>
              <p class="form-status" role="status" aria-live="polite"></p>
            </form>
          </div>
          <div class="col-lg-3 offset-lg-1">
            <div class="media contact-info"><span class="contact-info__icon"><i class="ti-email"></i></span>
              <div class="media-body"><h3>${t('contact.general')}</h3><p><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p></div></div>
            <div class="media contact-info"><span class="contact-info__icon"><i class="ti-home"></i></span>
              <div class="media-body"><h3>${t('contact.accreditation')}</h3><p>${t('contact.accreditationText')}</p>
                <p><a href="/accreditation">${t('calls.membersCta')}</a></p></div></div>
            <div class="media contact-info"><span class="contact-info__icon"><i class="ti-user"></i></span>
              <div class="media-body"><h3>${t('contact.mages')}</h3><p>${t('contact.magesText')}</p>
                <p><a href="mailto:${CONTACT_EMAIL}?subject=Mages%20coach%20access">${t('calls.emailCta')}</a></p></div></div>
          </div>
        </div>
      </div></section>
    `;
  }
}

@customElement('waio-thanks')
export class WaioThanks extends PageBase {
  protected pageTitle() {
    return t('thanks.title');
  }

  render() {
    return html`
      ${banner(t('thanks.title'), [{ label: t('nav.home'), href: '/' }, { label: t('thanks.title') }])}
      <div class="about-area section-padding30"><div class="container"><div class="row justify-content-center text-center"><div class="col-lg-8">
        <div class="section-tittle"><span>${t('thanks.eyebrow')}</span><h2>${t('thanks.heading')}</h2></div>
        <p class="lead">${t('thanks.text')}</p>
        <a class="btn" href="/">${t('page.backHome')}</a>
      </div></div></div></div>
    `;
  }
}

@customElement('waio-practice')
export class WaioPractice extends PageBase {
  protected pageTitle() {
    return t('contestants.practice');
  }

  render() {
    return html`
      ${banner(t('contestants.practice'))}
      <div class="our-cases-area section-padding30"><div class="container">
        ${sectionTitle(t('mages.name'), t('contestants.practice'), t('practice.lead'),
          html`<a class="btn waio-practice-open" href=${MAGES_URL}>${t('practice.open')} ${arrow}</a>`)}
        <div class="row">
          <div class="col-lg-4 col-md-6"><article class="single-cases mb-40"><div class="cases-caption">
            <h3>${t('practice.informatics')}</h3><p>${t('practice.informaticsText')}</p><span class="news-date">C++ · Python</span></div></article></div>
          <div class="col-lg-4 col-md-6"><article class="single-cases mb-40"><div class="cases-caption">
            <h3>${t('practice.ai')}</h3><p>${t('practice.aiText')}</p><span class="news-date">Python · PyTorch</span></div></article></div>
          <div class="col-lg-4 col-md-6"><article class="single-cases mb-40"><div class="cases-caption">
            <h3>${t('practice.contests')}</h3><p>${t('practice.contestsText')}</p><span class="news-date">${t('common.tba')}</span></div></article></div>
        </div>
        <div class="row justify-content-center"><div class="col-lg-8 text-center">
          <p class="form-note">${t('practice.access')}</p>
          <p class="form-note"><em>${t('mages.credit')}</em></p>
        </div></div>
      </div></div>
      <div class="service-area section-padding30 gray-bg"><div class="container">
        ${sectionTitle(null, t('practice.how'))}
        <div class="row">
          ${pathCard('fa-key', t('practice.step1'), t('practice.step1Text'), '/2027', t('edition.q2'), 'col-lg-4 col-md-6')}
          ${pathCard('fa-book', t('practice.step2'), t('practice.step2Text'), '/contestants/syllabus', t('contestants.syllabus'), 'col-lg-4 col-md-6')}
          ${pathCard('fa-trophy', t('practice.step3'), t('practice.step3Text'), '/regulations', t('org.regulations'), 'col-lg-4 col-md-6')}
        </div>
      </div></div>
    `;
  }
}

@customElement('waio-not-found')
export class WaioNotFound extends PageBase {
  protected pageTitle() {
    return t('page.404title');
  }

  render() {
    return html`
      ${banner(t('page.404title'), [{ label: t('nav.home'), href: '/' }, { label: '404' }])}
      <div class="about-area section-padding30"><div class="container"><div class="row justify-content-center text-center"><div class="col-lg-8">
        <div class="section-tittle"><span>404</span><h2>${t('page.404title')}</h2></div>
        <p class="lead">${t('page.404text')}</p>
        <a class="btn" href="/">${t('page.backHome')}</a>
      </div></div></div></div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-contact': WaioContact;
    'waio-thanks': WaioThanks;
    'waio-practice': WaioPractice;
    'waio-not-found': WaioNotFound;
  }
}
