"""MongoDB connection string handling shared by the API and the admin scripts."""
import os
import urllib.parse


def mongo_uri(raw: str | None = None) -> str:
    """MONGODB_URI with the username/password percent-encoded (special characters in
    Atlas passwords otherwise make the driver reject the URI). Same behaviour the
    original API used."""
    raw = os.getenv("MONGODB_URI", "") if raw is None else raw
    if "mongodb+srv://" in raw and ":" in raw:
        try:
            prefix, rest = raw.split("://", 1)
            auth_and_host = rest.split("@", 1)
            if len(auth_and_host) == 2:
                auth, host = auth_and_host
                username, password = auth.split(":", 1)
                return f"{prefix}://{urllib.parse.quote_plus(username)}:{urllib.parse.quote_plus(password)}@{host}"
        except ValueError:
            pass
        return raw
    return raw or "mongodb://localhost:27017"


DB_NAME = "mage_academy_db"
DEMO_DB_NAME = os.getenv("DEMO_DB_NAME", "mage_academy_demo")
