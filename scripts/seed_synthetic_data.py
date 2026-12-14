#!/usr/bin/env python3
"""Synthetic Data Seeder & DSAR Erasure Verifier.

Seeds strictly synthetic @example.com personas into PostgreSQL, Mautic, and
Chatwoot for local privacy engineering and DSAR verification workflows.

Usage:
  python3 scripts/seed_synthetic_data.py --target postgres
  python3 scripts/seed_synthetic_data.py --target all
  python3 scripts/seed_synthetic_data.py --target all --verify-erasure jane@example.com
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Dict, List

SYNTHETIC_PERSONAS: List[Dict[str, str]] = [
    {
        "external_id": "syn-001",
        "email": "jane@example.com",
        "first_name": "Jane",
        "last_name": "Mercer",
        "province": "ON",
        "consent_status": "opted_in",
    },
    {
        "external_id": "syn-002",
        "email": "test.client@example.com",
        "first_name": "Alex",
        "last_name": "Tremblay",
        "province": "QC",
        "consent_status": "denied",
    },
    {
        "external_id": "syn-003",
        "email": "priya.patel@example.com",
        "first_name": "Priya",
        "last_name": "Patel",
        "province": "BC",
        "consent_status": "opted_in",
    },
    {
        "external_id": "syn-004",
        "email": "marc.gagnon@example.com",
        "first_name": "Marc",
        "last_name": "Gagnon",
        "province": "QC",
        "consent_status": "gpc_blocked",
    },
    {
        "external_id": "syn-005",
        "email": "elena.rossi@example.com",
        "first_name": "Elena",
        "last_name": "Rossi",
        "province": "AB",
        "consent_status": "denied",
    },
]


def load_dotenv(env_path: Path) -> None:
    """Populate os.environ from a local .env file without overriding existing vars."""
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


def _pg_connect():
    try:
        import psycopg2  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "psycopg2 is required for PostgreSQL operations. "
            "Install with: pip install psycopg2-binary"
        ) from exc

    return psycopg2.connect(
        host=os.environ.get("POSTGRES_HOST", "localhost"),
        port=int(os.environ.get("POSTGRES_PORT", "5432")),
        dbname=os.environ.get("POSTGRES_DB", "privacy_lab"),
        user=os.environ.get("POSTGRES_USER", "fides_admin"),
        password=os.environ.get("POSTGRES_PASSWORD", "changeme_local_only_pg"),
    )


def seed_postgres() -> None:
    conn = _pg_connect()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS synthetic_customers (
                        id SERIAL PRIMARY KEY,
                        external_id TEXT UNIQUE NOT NULL,
                        email TEXT UNIQUE NOT NULL,
                        first_name TEXT NOT NULL,
                        last_name TEXT NOT NULL,
                        province TEXT NOT NULL,
                        consent_status TEXT NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                    """
                )
                for persona in SYNTHETIC_PERSONAS:
                    cur.execute(
                        """
                        INSERT INTO synthetic_customers
                            (external_id, email, first_name, last_name, province, consent_status)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        ON CONFLICT (email) DO UPDATE SET
                            first_name = EXCLUDED.first_name,
                            last_name = EXCLUDED.last_name,
                            province = EXCLUDED.province,
                            consent_status = EXCLUDED.consent_status;
                        """,
                        (
                            persona["external_id"],
                            persona["email"],
                            persona["first_name"],
                            persona["last_name"],
                            persona["province"],
                            persona["consent_status"],
                        ),
                    )
        print(f"[postgres] Seeded {len(SYNTHETIC_PERSONAS)} synthetic @example.com records.")
    finally:
        conn.close()


def verify_erasure_postgres(email: str) -> bool:
    """Return True if erased (0 matching rows), False if record still exists."""
    conn = _pg_connect()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) FROM synthetic_customers WHERE email = %s;", (email,))
            count = cur.fetchone()[0]
            if count > 0:
                print(f"[postgres] FAIL: {email} still present ({count} row(s)).")
                return False
            print(f"[postgres] PASS: {email} confirmed absent.")
            return True
    finally:
        conn.close()


def _mautic_headers() -> Dict[str, str]:
    user = os.environ.get("MAUTIC_API_USERNAME", "admin")
    password = os.environ.get("MAUTIC_API_PASSWORD", "changeme_local_only_mautic_api")
    token = base64.b64encode(f"{user}:{password}".encode("utf-8")).decode("ascii")
    return {
        "Authorization": f"Basic {token}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


def seed_mautic() -> None:
    base_url = os.environ.get("MAUTIC_API_URL", "http://localhost:8081").rstrip("/")
    headers = _mautic_headers()
    seeded = 0
    for persona in SYNTHETIC_PERSONAS:
        payload = json.dumps(
            {
                "firstname": persona["first_name"],
                "lastname": persona["last_name"],
                "email": persona["email"],
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            f"{base_url}/api/contacts/new",
            data=payload,
            headers=headers,
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            if resp.status in (200, 201):
                seeded += 1
    print(f"[mautic] Seeded {seeded} synthetic @example.com contacts via /api/contacts/new.")


def verify_erasure_mautic(email: str) -> bool:
    base_url = os.environ.get("MAUTIC_API_URL", "http://localhost:8081").rstrip("/")
    query = urllib.parse.urlencode({"search": f"email:{email}"})
    req = urllib.request.Request(
        f"{base_url}/api/contacts?{query}",
        headers=_mautic_headers(),
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    total = int(data.get("total", 0))
    if total > 0:
        print(f"[mautic] FAIL: {email} still present ({total} contact(s)).")
        return False
    print(f"[mautic] PASS: {email} confirmed absent.")
    return True


def _chatwoot_headers() -> Dict[str, str]:
    token = os.environ.get("CHATWOOT_API_ACCESS_TOKEN", "changeme_local_only_chatwoot_token")
    return {
        "api_access_token": token,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


def seed_chatwoot() -> None:
    base_url = os.environ.get("CHATWOOT_API_URL", "http://localhost:8082").rstrip("/")
    account_id = os.environ.get("CHATWOOT_ACCOUNT_ID", "1")
    headers = _chatwoot_headers()
    seeded = 0
    for persona in SYNTHETIC_PERSONAS:
        payload = json.dumps(
            {
                "name": f"{persona['first_name']} {persona['last_name']}",
                "email": persona["email"],
                "identifier": persona["external_id"],
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            f"{base_url}/api/v1/accounts/{account_id}/contacts",
            data=payload,
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                if resp.status in (200, 201):
                    seeded += 1
        except urllib.error.HTTPError as err:
            # 422 indicates the synthetic contact already exists in Chatwoot.
            if err.code == 422:
                seeded += 1
            else:
                raise
    print(f"[chatwoot] Seeded/verified {seeded} synthetic @example.com contacts.")


def verify_erasure_chatwoot(email: str) -> bool:
    base_url = os.environ.get("CHATWOOT_API_URL", "http://localhost:8082").rstrip("/")
    account_id = os.environ.get("CHATWOOT_ACCOUNT_ID", "1")
    query = urllib.parse.urlencode({"q": email})
    req = urllib.request.Request(
        f"{base_url}/api/v1/accounts/{account_id}/contacts/search?{query}",
        headers=_chatwoot_headers(),
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    matches = [
        item for item in data.get("payload", []) if (item.get("email") or "").lower() == email.lower()
    ]
    if matches:
        print(f"[chatwoot] FAIL: {email} still present ({len(matches)} contact(s)).")
        return False
    print(f"[chatwoot] PASS: {email} confirmed absent.")
    return True


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Seed synthetic @example.com test records or verify DSAR erasure across lab targets."
    )
    parser.add_argument(
        "--target",
        choices=["postgres", "mautic", "chatwoot", "all"],
        default=None,
        help="Target system(s) to seed or verify (default: postgres for seeding, all for --verify-erasure).",
    )
    parser.add_argument(
        "--verify-erasure",
        metavar="EMAIL",
        help="Verify that the specified email address has been erased from the selected target(s). Exits non-zero if found.",
    )
    return parser.parse_args()


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    load_dotenv(repo_root / ".env")

    args = parse_args()
    selected_target = args.target or ("all" if args.verify_erasure else "postgres")
    targets = ["postgres", "mautic", "chatwoot"] if selected_target == "all" else [selected_target]

    if args.verify_erasure:
        email = args.verify_erasure.strip()
        if not email.endswith("@example.com"):
            print("ERROR: --verify-erasure only accepts synthetic @example.com identities.", file=sys.stderr)
            return 2

        verifiers = {
            "postgres": verify_erasure_postgres,
            "mautic": verify_erasure_mautic,
            "chatwoot": verify_erasure_chatwoot,
        }
        all_erased = True
        for target in targets:
            try:
                erased = verifiers[target](email)
                if not erased:
                    all_erased = False
            except Exception as exc:  # noqa: BLE001
                print(f"[{target}] ERROR during erasure check: {exc}", file=sys.stderr)
                all_erased = False

        return 0 if all_erased else 1

    seeders = {
        "postgres": seed_postgres,
        "mautic": seed_mautic,
        "chatwoot": seed_chatwoot,
    }
    for target in targets:
        try:
            seeders[target]()
        except Exception as exc:  # noqa: BLE001
            print(f"[{target}] ERROR during seeding: {exc}", file=sys.stderr)
            return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
