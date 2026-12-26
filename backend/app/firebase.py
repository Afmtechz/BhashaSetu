"""Checks Firebase ID tokens. Needs only the project ID, no secret key file."""
from fastapi import HTTPException
from google.auth import exceptions as google_errors
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

from .config import FIREBASE_PROJECT_ID

_request = google_requests.Request()


def verify_firebase_token(token: str) -> dict:
    try:
        claims = id_token.verify_firebase_token(
            token, _request, audience=FIREBASE_PROJECT_ID, clock_skew_in_seconds=10
        )
    except google_errors.TransportError:
        raise HTTPException(status_code=503, detail="Could not reach Google to check your sign-in. Try again.")
    except (ValueError, google_errors.GoogleAuthError):
        claims = None
    issuer = f"https://securetoken.google.com/{FIREBASE_PROJECT_ID}"
    if not claims or claims.get("iss") != issuer or not claims.get("sub"):
        raise HTTPException(status_code=401, detail="Sign-in could not be verified. Please sign in again.")
    return claims
