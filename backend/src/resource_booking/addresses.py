"""Canonical account addresses and equivalent provider search spellings."""

from email_validator import EmailNotValidError, validate_email


def address(value: str) -> str | None:
    try:
        return validate_email(value.strip().lower(), check_deliverability=False).normalized
    except EmailNotValidError:
        return None


def search_addresses(email: str) -> tuple[str, ...]:
    parsed = validate_email(email, check_deliverability=False)
    if parsed.domain == parsed.ascii_domain:
        return (email,)
    return email, f'{parsed.local_part}@{parsed.ascii_domain}'
