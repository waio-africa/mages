"""Branded HTML + plain-text email delivery for WAIO Mages.

Transport auto-selection (from environment variables):
  1. Resend HTTP API: set `RESEND_API_KEY` (recommended for Vercel serverless).
  2. SMTP (Namecheap Private Email / Gmail / cPanel): set `SMTP_HOST`, `SMTP_PORT`
     (default 587 STARTTLS, or 465 SSL), `SMTP_USER`, `SMTP_PASS`.
  3. Unconfigured: gracefully no-ops and returns `{"sent": False, "reason": "not_configured"}`.

Sender defaults to `MAIL_FROM` = `WAIO Mages <root@wafricanio.org>`.
"""
import asyncio
import html
import os
import smtplib
from email.message import EmailMessage

import httpx


def mail_from() -> str:
    return os.getenv("MAIL_FROM", "WAIO Mages <root@wafricanio.org>").strip()


def mages_url() -> str:
    return (os.getenv("VITE_MAGES_URL") or os.getenv("MAGES_URL") or "https://mages.wafricanio.org").rstrip("/")


def _render_layout(title: str, eyebrow: str, body_html: str, cta_label: str, cta_url: str) -> str:
    t_esc = html.escape(title)
    e_esc = html.escape(eyebrow)
    btn_esc = html.escape(cta_label)
    url_esc = html.escape(cta_url, quote=True)
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>{t_esc}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1a1a1f;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e4e4e7;">
          <tr>
            <td style="background:#121212;padding:24px 32px;border-bottom:4px solid #d4a017;">
              <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#d4a017;font-weight:700;">{e_esc}</div>
              <div style="font-size:22px;font-weight:700;color:#ffffff;margin-top:6px;">WAIO · Mages</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;font-size:15px;line-height:1.6;color:#27272a;">
              <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#121212;">{t_esc}</h1>
              {body_html}
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;">
                <tr>
                  <td style="background:#d4a017;border-radius:8px;">
                    <a href="{url_esc}" style="display:inline-block;padding:12px 24px;color:#121212;font-weight:700;font-size:14px;text-decoration:none;">{btn_esc} &rarr;</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#fafafa;padding:18px 32px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a;">
              West African Informatics Olympiad &middot; <a href="https://wafricanio.org" style="color:#52525b;">wafricanio.org</a> &middot; <a href="mailto:root@wafricanio.org" style="color:#52525b;">root@wafricanio.org</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def _code_box(label: str, value: str) -> str:
    return (
        f'<div style="margin:18px 0;padding:16px 20px;background:#f8fafc;border:1px dashed #a1a1aa;border-radius:8px;text-align:center;">'
        f'<div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:#71717a;margin-bottom:6px;">{html.escape(label)}</div>'
        f'<div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:0.08em;color:#121212;">{html.escape(value)}</div>'
        f"</div>"
    )


def _send_smtp_sync(to: str, subject: str, html_body: str, text_body: str) -> None:
    host = os.getenv("SMTP_HOST", "").strip()
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASS", "")
    use_ssl = port == 465 or os.getenv("SMTP_SSL", "").lower() in ("1", "true", "yes")

    msg = EmailMessage()
    msg["From"] = mail_from()
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    local_host = os.getenv("SMTP_HELO_HOST", "mages.wafricanio.org").strip() or "mages.wafricanio.org"

    if use_ssl:
        with smtplib.SMTP_SSL(host, port, local_hostname=local_host, timeout=15) as server:
            if user:
                server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, local_hostname=local_host, timeout=15) as server:
            server.ehlo(local_host)
            server.starttls()
            server.ehlo(local_host)
            if user:
                server.login(user, password)
            server.send_message(msg)


async def send_email(
    to: str,
    subject: str,
    html_body: str,
    text_body: str,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict:
    """Sends an email via Resend API or SMTP. Never raises; returns {sent, provider, error?}."""
    to_clean = (to or "").strip()
    if not to_clean or "@" not in to_clean:
        return {"sent": False, "reason": "invalid_recipient"}

    resend_key = os.getenv("RESEND_API_KEY", "").strip()
    if resend_key:
        try:
            async with httpx.AsyncClient(timeout=15, transport=transport) as client:
                res = await client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json"},
                    json={"from": mail_from(), "to": [to_clean], "subject": subject, "html": html_body, "text": text_body},
                )
                if res.status_code in (200, 201):
                    return {"sent": True, "provider": "resend", "id": res.json().get("id")}
                return {"sent": False, "provider": "resend", "error": f"HTTP {res.status_code}: {res.text[:200]}"}
        except Exception as e:
            return {"sent": False, "provider": "resend", "error": str(e)}

    if os.getenv("SMTP_HOST", "").strip():
        try:
            await asyncio.to_thread(_send_smtp_sync, to_clean, subject, html_body, text_body)
            return {"sent": True, "provider": "smtp"}
        except Exception as e:
            return {"sent": False, "provider": "smtp", "error": str(e)}

    return {"sent": False, "reason": "not_configured"}


async def send_student_code_email(
    to: str,
    *,
    full_name: str | None,
    code: str,
    track: str,
    is_reset: bool = False,
) -> dict:
    greeting = f"Hello {html.escape(full_name)}," if full_name else "Hello future Mage,"
    track_label = "AI & Machine Learning (Python)" if track == "ai" else "Informatics (C++ / Python)"
    url = mages_url()
    if is_reset:
        subject = "Your new WAIO Mages access code"
        title = "Your access code has been reset"
        intro = f"<p>{greeting}</p><p>Your coach has issued a new access code for your <strong>{html.escape(track_label)}</strong> account. Your previous code is no longer active.</p>"
        hint = "<p>Open Mages, choose <strong>Sign in</strong>, and enter the code above.</p>"
    else:
        subject = "Welcome to WAIO Mages — Your access code"
        title = "Welcome to WAIO Mages!"
        intro = f"<p>{greeting}</p><p>You have been invited to train on <strong>WAIO Mages</strong> in the <strong>{html.escape(track_label)}</strong> track.</p>"
        hint = "<p>To get started, open Mages, select the <strong>First time</strong> tab, enter your access code and full name, and begin your first lesson.</p>"

    body_html = intro + _code_box("Your Mages Access Code", code) + hint
    html_body = _render_layout(title, "Student Access", body_html, "Open Mages", url)
    text_body = f"{title}\n\nTrack: {track_label}\nAccess code: {code}\nPortal: {url}\n"
    return await send_email(to, subject, html_body, text_body)


async def send_staff_welcome_email(
    to: str,
    *,
    full_name: str,
    role: str,
    country_code: str,
    temporary_password: str,
) -> dict:
    url = mages_url()
    role_label = "WAIO Administrator" if role == "admin" else f"National Coach ({country_code.upper()})"
    subject = f"Welcome to WAIO Mages — {role_label} account"
    title = f"Welcome, {full_name}"
    body_html = (
        f"<p>Your <strong>{html.escape(role_label)}</strong> account on WAIO Mages is ready.</p>"
        f"<p><strong>Sign-in email:</strong> {html.escape(to)}</p>"
        + _code_box("Temporary Password", temporary_password)
        + "<p>Sign in under the <strong>Coaches</strong> tab. You will be prompted to choose a new password on your first sign-in.</p>"
    )
    html_body = _render_layout(title, "Staff Onboarding", body_html, "Sign in to Mages", url)
    text_body = (
        f"Welcome, {full_name}\n\nRole: {role_label}\nEmail: {to}\n"
        f"Temporary password: {temporary_password}\nPortal: {url}\n"
    )
    return await send_email(to, subject, html_body, text_body)


async def send_password_reset_link_email(to: str, *, full_name: str, reset_url: str) -> dict:
    subject = "Reset your WAIO Mages password"
    title = "Password Reset Request"
    body_html = (
        f"<p>Hello {html.escape(full_name)},</p>"
        "<p>A password reset was requested for your WAIO Mages staff account. "
        "Click the button below to choose a new password. This link expires in <strong>30 minutes</strong> and can only be used once.</p>"
        "<p style=\"font-size:13px;color:#71717a;\">If you did not request this reset, you can safely ignore this email.</p>"
    )
    html_body = _render_layout(title, "Account Security", body_html, "Reset Password", reset_url)
    text_body = (
        f"Hello {full_name},\n\n"
        f"Use the link below to reset your WAIO Mages password (valid for 30 minutes, single-use):\n{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email.\n"
    )
    return await send_email(to, subject, html_body, text_body)


async def send_password_changed_by_admin_email(to: str, *, full_name: str, temporary_password: str) -> dict:
    url = mages_url()
    subject = "Your WAIO Mages password was reset"
    title = "Password Reset by Administrator"
    body_html = (
        f"<p>Hello {html.escape(full_name)},</p>"
        "<p>A WAIO Administrator has reset the password for your Mages account.</p>"
        + _code_box("New Temporary Password", temporary_password)
        + "<p>Sign in under the <strong>Coaches</strong> tab. You will be prompted to choose a new personal password on your next sign-in.</p>"
    )
    html_body = _render_layout(title, "Account Security", body_html, "Sign in to Mages", url)
    text_body = (
        f"Hello {full_name},\n\n"
        f"A WAIO Administrator has reset your Mages password.\n"
        f"Temporary password: {temporary_password}\nPortal: {url}\n"
    )
    return await send_email(to, subject, html_body, text_body)


async def send_accreditation_receipt_email(
    to: str,
    *,
    contact_name: str,
    organisation: str,
    country_code: str,
    app_type: str,
) -> dict:
    subject = f"WAIO Accreditation Received — {organisation} ({country_code.upper()})"
    title = "Accreditation application received"
    kind = "Member Country" if app_type == "member" else "Guest Country"
    body_html = (
        f"<p>Dear {html.escape(contact_name)},</p>"
        f"<p>We have received the <strong>{html.escape(kind)}</strong> accreditation application for "
        f"<strong>{html.escape(organisation)}</strong> ({html.escape(country_code.upper())}).</p>"
        "<p>The WAIO International Committee will review your submission and follow up via email.</p>"
    )
    html_body = _render_layout(title, "WAIO Accreditation", body_html, "Visit wafricanio.org", "https://wafricanio.org")
    text_body = (
        f"Dear {contact_name},\n\nWe have received the {kind} accreditation application for "
        f"{organisation} ({country_code.upper()}). The WAIO International Committee will follow up by email.\n"
    )
    return await send_email(to, subject, html_body, text_body)
