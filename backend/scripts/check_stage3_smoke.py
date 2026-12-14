"""Verify local or staging API health, OpenAPI, and optional authenticated reporting.

Never invokes paid AI providers and never accepts credentials on the command line.
Set BUYORA_SMOKE_API_URL (default http://127.0.0.1:8000) and optionally
BUYORA_SMOKE_EMAIL / BUYORA_SMOKE_PASSWORD / BUYORA_SMOKE_ORIGIN in the environment.
"""

import json
import os
import sys
import urllib.error
import urllib.request
from http.cookiejar import CookieJar


def _request(opener, url, *, method="GET", body=None, headers=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req_headers = {"Accept": "application/json"}
    if body is not None:
        req_headers["Content-Type"] = "application/json"
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    with opener.open(req, timeout=10) as resp:
        return resp.status, resp.headers.get("Content-Type", ""), resp.read()


def main() -> int:
    base = os.environ.get("BUYORA_SMOKE_API_URL", "http://127.0.0.1:8000").rstrip("/")
    jar = CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    for path in (
        "/api/v1/health/live",
        "/api/v1/health/ready",
        "/api/v1/health/status",
        "/openapi.json",
    ):
        status, _, raw = _request(opener, f"{base}{path}")
        if status != 200:
            print(f"FAIL {path}: HTTP {status}", file=sys.stderr)
            return 1
        payload = json.loads(raw.decode("utf-8"))
        if path == "/openapi.json":
            required = {
                "/reports/{report_id}/analytics",
                "/reports/{report_id}/pdf",
                "/reports/compare",
                "/api/v1/health/status",
            }
            missing = required - set(payload.get("paths", {}))
            if missing:
                print(f"FAIL openapi missing paths: {sorted(missing)}", file=sys.stderr)
                return 1
        print(f"OK   {path}")

    email = os.environ.get("BUYORA_SMOKE_EMAIL")
    password = os.environ.get("BUYORA_SMOKE_PASSWORD")
    if email and password:
        origin = os.environ.get("BUYORA_SMOKE_ORIGIN", "http://localhost:3000")
        status, _, _ = _request(
            opener,
            f"{base}/auth/login",
            method="POST",
            body={"email": email, "password": password},
            headers={"Origin": origin},
        )
        if status != 200:
            print(f"FAIL /auth/login: HTTP {status}", file=sys.stderr)
            return 1
        print("OK   /auth/login")
        _, _, raw = _request(opener, f"{base}/reports?limit=5")
        reports = json.loads(raw.decode("utf-8"))
        print(f"OK   /reports (total={reports.get('total', 0)})")
        items = reports.get("items") or []
        if items:
            rid = items[0]["id"]
            _, _, analytics_raw = _request(opener, f"{base}/reports/{rid}/analytics")
            analytics = json.loads(analytics_raw.decode("utf-8"))
            assert analytics.get("simulation_label", "").startswith("AI-simulated")
            print(f"OK   /reports/{rid}/analytics")
            _, content_type, pdf_bytes = _request(
                opener,
                f"{base}/reports/{rid}/pdf",
                headers={"Accept": "application/pdf"},
            )
            if "application/pdf" not in content_type or not pdf_bytes.startswith(
                b"%PDF-"
            ):
                print("FAIL /reports/{id}/pdf invalid PDF payload", file=sys.stderr)
                return 1
            print(f"OK   /reports/{rid}/pdf ({len(pdf_bytes)} bytes)")
    else:
        print(
            "SKIP authenticated report/PDF check "
            "(set BUYORA_SMOKE_EMAIL and BUYORA_SMOKE_PASSWORD)"
        )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except urllib.error.HTTPError as exc:
        print(f"FAIL HTTP {exc.code} on {exc.url}", file=sys.stderr)
        raise SystemExit(1) from None
    except Exception as exc:
        print(f"FAIL smoke check ({type(exc).__name__})", file=sys.stderr)
        raise SystemExit(1) from None
