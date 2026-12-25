import logging
import smtplib
from email.message import EmailMessage

from ..config import PASSWORD_RESET_URL, SMTP_FROM, SMTP_HOST, SMTP_PASSWORD, SMTP_PORT, SMTP_USERNAME

log = logging.getLogger("bhashasetu.mail")


def send_password_reset_email(recipient: str, token: str) -> bool:
    if not all((SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD, SMTP_FROM, PASSWORD_RESET_URL)):
        log.warning("Password reset email is not configured; no reset link was sent.")
        return False
    message = EmailMessage()
    message["Subject"] = "Reset your BhashaSetu password"
    message["From"] = SMTP_FROM
    message["To"] = recipient
    message.set_content(
        "Use this link to reset your BhashaSetu password. It expires in one hour.\n\n"
        f"{PASSWORD_RESET_URL}?token={token}\n\n"
        "If you did not request this, you can ignore this email."
    )
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as smtp:
        smtp.starttls()
        smtp.login(SMTP_USERNAME, SMTP_PASSWORD)
        smtp.send_message(message)
    return True
