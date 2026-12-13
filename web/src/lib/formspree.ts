import { t } from './i18n';
import { goto } from './router';
import { FORMSPREE_URL } from './site';

/**
 * Sends a form to Formspree the same way the static WAIO site does: native validation first,
 * POST the FormData with `Accept: application/json`, show progress/errors in the status line
 * and move to the thank-you page on success.
 * Honeypot: the hidden `_gotcha` field is part of the form and is read by Formspree.
 */
export async function submitToFormspree(form: HTMLFormElement, status: HTMLElement, button: HTMLButtonElement): Promise<void> {
  const show = (text: string, error = false) => {
    status.textContent = text;
    status.className = error ? 'form-status is-error' : 'form-status';
  };
  if (!form.checkValidity()) {
    form.reportValidity();
    show(t('form.invalid'), true);
    return;
  }
  show(t('form.sending'));
  button.disabled = true;
  try {
    const res = await fetch(FORMSPREE_URL, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
    if (res.ok) {
      goto('/thanks');
      return;
    }
    let message = t('form.error');
    try {
      const body = (await res.json()) as { errors?: { message: string }[] };
      if (body.errors?.length) message = body.errors.map((e) => e.message).join(' ');
    } catch {
      /* not JSON: keep the generic message */
    }
    show(message, true);
  } catch {
    show(t('form.network'), true);
  }
  button.disabled = false;
}
