
import logging
import smtplib
from email.message import EmailMessage
from email.utils import formataddr, parseaddr

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def send_contact_email(
    name: str,
    email: str,
    subject: str,
    message: str,
):
    settings = get_settings()

    recipient = settings.contact_mail_id.strip()
    sender = (
        settings.smtp_from_email.strip()
        or settings.smtp_user.strip()
    )

    # Validate configuration
    if not recipient:
        logger.error("CONTACT_MAIL_ID is not configured.")
        raise ValueError("Contact recipient email is not configured.")

    if not sender:
        logger.error("SMTP_FROM_EMAIL is not configured.")
        raise ValueError("SMTP sender email is not configured.")

    if not all([
        settings.smtp_host,
        settings.smtp_user,
        settings.smtp_password,
    ]):
        logger.error("SMTP configuration is incomplete.")
        raise ValueError("SMTP configuration is incomplete.")

    # Validate visitor email
    _, parsed_email = parseaddr(email)

    if not parsed_email or parsed_email != email.strip():
        raise ValueError("Invalid visitor email address.")

    try:
        mail = EmailMessage()

        mail["Subject"] = f"New Contact Form Message: {subject}"
        mail["From"] = sender
        mail["To"] = recipient

        # Clicking Reply in Gmail will address the visitor.
        mail["Reply-To"] = formataddr((name, email))

        mail.set_content(
            f"""
New message received from the Varenya Creators website.

Name: {name}
Email: {email}
Subject: {subject}

Message:
{message}
"""
        )

        with smtplib.SMTP(
            settings.smtp_host,
            settings.smtp_port,
            timeout=20,
        ) as server:

            server.starttls()

            server.login(
                settings.smtp_user,
                settings.smtp_password,
            )

            server.send_message(
                mail,
                from_addr=sender,
                to_addrs=[recipient],
            )

        logger.info(
            "Contact form email successfully sent to %s",
            recipient,
        )

        return True

    except Exception:
        logger.exception("Failed to send contact form email.")
        raise
