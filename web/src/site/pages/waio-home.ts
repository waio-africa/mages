import { html } from 'lit';
import { customElement } from 'lit/decorators.js';
import { formatDate } from '../../lib/format';
import { pick, t } from '../../lib/i18n';
import { COUNTRIES, EDITION, MAGES_URL, NEWS } from '../../lib/site';
import { PageBase } from './page-base';
import { arrow, countryStrip, sectionTitle } from '../ui';
import '../../components/waio-code-bg';
import '../../components/waio-terminal';

/**
 * Home = one story in five blocks:
 *   1. hero (tagline + two entry doors)   2. key facts strip + our goal   3. the pathway (learn → IOI)
 *   4. what's next (timeline + news)      5. founding countries + FAQ.
 * Details live on /2027, /organization, /contestants: nothing here is repeated there.
 */
@customElement('waio-home')
export class WaioHome extends PageBase {
  protected pageTitle() {
    return null;
  }

  render() {
    const f = EDITION.format;
    const members = COUNTRIES.filter((c) => c.status === 'member').length;
    const tba = t('common.tba');
    const stats: [string | number, string][] = [
      [members, t('home.stat.countries')],
      [f.contestDays, t('home.stat.days')],
      [f.tasksPerDay, t('home.stat.tasks')],
      [f.languages.join(' · '), t('home.stat.languages')],
      [EDITION.host.country ?? tba, t('home.stat.hostDates')],
    ];
    // Sample judge result for the sample task (subtask 1 solved, subtask 2 too slow).
    const verdict = [
      { n: 1, limits: t('oly.task.sub1'), ok: true, pts: '30 / 30' },
      { n: 2, limits: t('oly.task.sub2'), ok: false, pts: '0 / 70' },
    ];
    return html`
      <div class="slider-area position-relative"><div class="slider-active dot-style">
        <div class="single-slider hero-overly slider-height slider-bg1 d-flex align-items-center"><waio-code-bg density="hero"></waio-code-bg><div class="container"><div class="row align-items-center">
          <div class="col-xl-6 col-lg-6 col-md-9 col-sm-10"><div class="hero__caption">
            <p class="waio-hero-eyebrow">${t('home.eyebrow')}</p>
            <h1>WAIO 2027</h1>
            <p>${t('home.slogan')}</p>
            <div class="hero__btn">
              <a href=${MAGES_URL} class="hero-btn mb-10">${t('home.hero.student')}</a>
              <a href="/accreditation" class="hero-btn mb-10">${t('home.hero.countries')}</a>
            </div>
          </div></div>
          <div class="col-xl-6 col-lg-6 waio-hero-term"><waio-terminal></waio-terminal></div>
        </div></div></div>
      </div></div>

      <section class="waio-stats"><div class="container"><ul class="waio-stats-list">
        ${stats.map(([value, label]) => html`<li><strong>${value}</strong><span>${label}</span></li>`)}
      </ul></div></section>

      <div class="section-padding30 waio-oly"><div class="container">
        ${sectionTitle(t('oly.eyebrow'), t('oly.title'), t('oly.lead'))}
        <div class="row">
          <div class="col-lg-6 mb-4"><article class="oly-win">
            <div class="oly-bar"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span><b>${t('oly.task.title')}</b></div>
            <div class="oly-body">
              <h3>${t('oly.task.name')}</h3>
              <p class="oly-meta">${t('oly.task.limits')}</p>
              <p>${t('oly.task.statement')}</p>
              <p><span class="oly-k">${t('oly.task.input')}</span> ${t('oly.task.inputText')}</p>
              <p><span class="oly-k">${t('oly.task.output')}</span> ${t('oly.task.outputText')}</p>
            </div>
          </article></div>
          <div class="col-lg-6 mb-4"><article class="oly-win">
            <div class="oly-bar"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span><b>${t('oly.judge.title')}</b></div>
            <div class="oly-body">
              <p class="oly-meta">${t('oly.judge.run')}</p>
              <ul class="oly-verdict">
                ${verdict.map((v) => html`<li class=${v.ok ? 'ok' : 'ko'}>
                  <span class="v-mark" aria-hidden="true">${v.ok ? '✓' : '✗'}</span>
                  <span class="v-name">${t('oly.judge.sub', { n: v.n })}<small>${v.limits} · ${v.ok ? t('oly.judge.ok') : t('oly.judge.tle')}</small></span>
                  <span class="v-pts">${v.pts}</span></li>`)}
                <li class="total"><span class="v-mark"></span><span class="v-name">${t('oly.judge.score')}</span><span class="v-pts">30 / 100</span></li>
              </ul>
              <p class="oly-k">${t('oly.judge.how')}</p>
              <ul class="oly-rules">
                <li>${t('oly.judge.rule1')}</li>
                <li>${t('oly.judge.rule2', { tasks: f.tasksPerDay, hours: f.hoursPerDay })}</li>
                <li>${t('oly.judge.rule3')}</li>
              </ul>
            </div>
          </article></div>
        </div>
      </div></div>

      <div class="section-padding30 pb-0"><div class="container">
        ${sectionTitle(t('home.goal.eyebrow'), t('home.goal.title'), t('home.goal.text', { n: members }))}
      </div></div>

      <div class="section-padding30"><div class="container">
        ${sectionTitle(t('home.steps.eyebrow'), t('home.steps.title'), t('home.steps.lead'))}
        <ol class="waio-steps">
          <li class="waio-step"><span class="waio-step-n">1</span>
            <h3>${t('home.step1Title')}</h3><p>${t('home.step1Text')}</p>
            <a class="waio-path-link" href=${MAGES_URL}>${t('home.join.studentLink')} ${arrow}</a></li>
          <li class="waio-step"><span class="waio-step-n">2</span>
            <h3>${t('home.step2Title')}</h3><p>${t('home.step2Text', { max: f.maxContestants })}</p>
            <a class="waio-path-link" href="/contestants">${t('contestants.guide')} ${arrow}</a></li>
          <li class="waio-step is-current" aria-current="step"><span class="waio-step-n">3</span>
            <h3>WAIO 2027</h3>
            <p>${t('edition.formatValue', { days: f.contestDays, tasks: f.tasksPerDay, hours: f.hoursPerDay })}</p>
            <a class="waio-path-link" href="/2027">${t('home.step3Link')} ${arrow}</a></li>
          <li class="waio-step"><span class="waio-step-n">4</span>
            <h3>PAIO</h3><p>${t('home.step4Text')}</p>
            <a class="waio-path-link" href="https://www.panafricanio.com/" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a></li>
          <li class="waio-step"><span class="waio-step-n">5</span>
            <h3>IOI</h3><p>${t('home.step5Text')}</p>
            <a class="waio-path-link" href="https://ioinformatics.org/" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a></li>
        </ol>
      </div></div>

      <div class="section-padding30 gray-bg"><div class="container">
        ${sectionTitle(t('home.next.eyebrow'), t('home.next.title'), t('home.next.lead'))}
        <div class="row">
          <div class="col-lg-7 mb-5">
            <ol class="waio-timeline">
              ${EDITION.timeline.map((i) => html`<li><span class="tl-dot" aria-hidden="true"></span><span class="tl-label">${pick(i.label)}</span>
                <span class="tl-badge">${i.date ? formatDate(i.date) : tba}</span></li>`)}
            </ol>
          </div>
          <div class="col-lg-5 mb-5">
            <h3 class="waio-subhead">${t('home.news')}</h3>
            <ul class="waio-news-list">
              ${NEWS.map((n) => html`<li><time datetime=${n.date}>${formatDate(n.date)}</time><a href=${n.href}>${pick(n.title)}</a></li>`)}
            </ul>
          </div>
        </div>
      </div></div>

      <div class="about-area section-padding30"><div class="container">
        <div class="row align-items-center">
          <div class="col-lg-5 col-md-6 waio-map-column waio-map-left"><div class="about-img"><img src="/images/west-africa.svg" alt="" /></div></div>
          <div class="col-lg-7 col-md-6"><div class="about-caption waio-goal">
            <span class="waio-goal-eyebrow">${t('home.founders.eyebrow')}</span>
            <h2>${t('home.founders.title', { n: members })}</h2>
            <p>${t('home.founders.text')}</p>
            ${countryStrip(COUNTRIES)}
            <div class="waio-founders-links">
              <a class="btn" href="/accreditation">${t('countries.join')}</a>
              <a class="waio-path-link" href="/organization/members">${t('edition.seeMembers')} ${arrow}</a>
              <a class="waio-path-link" href="/contact">${t('home.partners.joinLink')} ${arrow}</a>
              <a class="waio-path-link" href="https://www.panafricanio.com/" target="_blank" rel="noopener">${t('home.partners.paioName')} ${arrow}</a>
            </div>
          </div></div>
        </div>
      </div></div>

      <div class="about-area section-padding30"><div class="container">
        ${sectionTitle(t('home.partners.eyebrow'), t('home.partners.title'), t('home.partners.lead'))}
        <div class="row justify-content-center">
          <div class="col-lg-4 col-md-6 mb-4"><article class="waio-partner">
            <span class="waio-partner-badge waio-partner-logo"><img class="paio-logo" src="/images/paio-logo.png" alt="PAIO" width="423" height="153" /></span>
            <h3>${t('home.partners.paioName')}</h3>
            <p>${t('home.partners.paioText')}</p>
            <a class="waio-path-link" href="https://www.panafricanio.com/" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a>
          </article></div>

          <div class="col-lg-4 col-md-6 mb-4"><article class="waio-partner">
            <span class="waio-partner-badge waio-partner-logo logo-native"><img src="/images/logo-RM.png" alt="RobotsMali" width="106" height="68" /></span>
            <h3>${t('home.partners.rmName')}</h3>
            <p>${t('home.partners.rmText')}</p>
            <a class="waio-path-link" href="https://robotsmali.org/" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a>
          </article></div>

            <div class="col-lg-4 col-md-6 mb-4"><article class="waio-partner">
            <span class="waio-partner-badge waio-partner-logo logo-native"><img src="/images/gs-dark.png" alt="Galsen AI" width="185" height="90" /></span>
            <h3>${t('home.partners.gsName')}</h3>
            <p>${t('home.partners.gsText')}</p>
            <a class="waio-path-link" href="https://galsen.ai/" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a>
          </article></div>

          <div class="col-lg-4 col-md-6 mb-4"><article class="waio-partner">
            <span class="waio-partner-badge waio-partner-logo logo-native"><img src="/images/kit.jpg" alt="Kids In Technology" width="423" height="153" /></span>
            <h3>${t('home.partners.kitName')}</h3>
            <p>${t('home.partners.kitText')}</p>
            <a class="waio-path-link" href="http://kidsintechnology.org" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a>
          </article></div>

            <div class="col-lg-4 col-md-6 mb-4"><article class="waio-partner">
            <span class="waio-partner-badge waio-partner-logo logo-native"><img src="/images/gl.png" alt="Gambia Emerging Technologies Lab" width="423" height="153" /></span>
            <h3>${t('home.partners.glName')}</h3>
            <p>${t('home.partners.glText')}</p>
            <a class="waio-path-link" href="https://getlab.gm/" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a>
          </article></div>

            <div class="col-lg-4 col-md-6 mb-4"><article class="waio-partner">
            <span class="waio-partner-badge waio-partner-logo logo-native"><img src="/images/aic-dark.png" alt="African Intelligence Club" width="423" height="153" /></span>
            <h3>${t('home.partners.aicName')}</h3>
            <p>${t('home.partners.aicText')}</p>
            <a class="waio-path-link" href="https://africanintelclub.org/" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a>
          </article></div>

            <div class="col-lg-4 col-md-6 mb-4"><article class="waio-partner">
            <span class="waio-partner-badge waio-partner-logo logo-native"><img src="/images/ixn-dark.png" alt="Indaba x Niger" width="423" height="153" /></span>
            <h3>${t('home.partners.ixnName')}</h3>
            <p>${t('home.partners.ixnText')}</p>
            <a class="waio-path-link" href="http://indabaxniger.com" target="_blank" rel="noopener">${t('home.partners.visit')} ${arrow}</a>
          </article></div>


          <div class="col-lg-4 col-md-6 mb-4"><article class="waio-partner waio-partner-join">
            <span class="waio-partner-badge">+</span>
            <h3>${t('home.partners.joinTitle')}</h3>
            <p>${t('home.partners.joinText')}</p>
            <a class="btn" href="/contact">${t('home.partners.joinLink')}</a>
          </article></div>
        </div>
      </div>
    </div>

      <div class="about-area section-padding30 gray-bg"><div class="container">
        ${sectionTitle('FAQ', t('edition.faq'))}
        <div class="row justify-content-center"><div class="col-lg-9"><div class="waio-faq-list">
          ${([1, 2, 3, 4] as const).map((n) => html`<details class="waio-faq"><summary>${t(`edition.q${n}`)}</summary><div class="waio-faq-a"><p>${t(`edition.a${n}`)}</p></div></details>`)}
        </div></div></div>
      </div></div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-home': WaioHome;
  }
}
