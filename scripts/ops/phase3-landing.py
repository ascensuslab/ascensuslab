#!/usr/bin/env python3
"""Phase 3 of the switch — the steps that wait for the realstagram.ai zone to become ACTIVE in the Ascensus Lab account
(docs/changes/2026-10-31-phase3.md; the plan: /Users/daniel/.claude/plans/swirling-stargazing-dusk.md Part A, Phase 3).

The zone was pre-created PENDING on 2026-10-31 (DNS imported, settings + the storage cache/nosniff rules mirrored). It turns
active when Cloudflare Registrar moves the registration (Daniel's two clicks: Start in the old account, approve in the new)
and the nameservers become the new account's pair. Then this script, from the shell `set -a; source .env.fable; set +a`:

  python3 scripts/ops/phase3-landing.py status   # zone status, nameservers seen by DNS, Vercel's view of the two old domains
  python3 scripts/ops/phase3-landing.py bind     # storage.realstagram.ai → the `ascensuslab` bucket (second custom domain), then HEAD checks
  python3 scripts/ops/phase3-landing.py check    # a ranged GET of an old key through BOTH storage hosts + its thumb; the cache + nosniff headers

Reads only `.env.fable` names (never prints a value). Idempotent: `bind` skips when the domain is already on the bucket.
The old buckets are NOT touched here — their deletion is a separate dry-run listing by key + Daniel's word (originals are sacred).
"""
import json, os, subprocess, sys, time, urllib.error, urllib.request

B = "https://api.cloudflare.com/client/v4"
NEW_ZONE = "773593d684099703770d6ea4333e23bd"   # realstagram.ai in the Ascensus Lab account (pending 2026-10-31 06:54Z)
ACCT = os.environ["CLOUDFLARE_ACCOUNT_ID"]
GLOBAL = {"X-Auth-Email": os.environ["CLOUDFLARE_EMAIL"], "X-Auth-Key": os.environ["CLOUDFLARE_GLOBAL_API_KEY"]}
BEARER = {"Authorization": "Bearer " + os.environ["CLOUDFLARE_API_TOKEN"]}
OLD_KEY = os.environ.get("CHECK_KEY")  # a key present in both buckets; default: the first `characters/` object (never printed)


def first_key(prefix="characters/"):
    d = cf("GET", f"/accounts/{ACCT}/r2/buckets/ascensuslab/objects?prefix={prefix}&per_page=1", auth=BEARER)
    objs = d.get("result") or []
    return objs[0]["key"] if objs else None


def cf(method, path, body=None, auth=None):
    h = dict(auth or GLOBAL)
    data = json.dumps(body).encode() if body is not None else None
    if data: h["Content-Type"] = "application/json"
    req = urllib.request.Request(B + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            return json.loads(e.read())
        except Exception:
            return {"success": False, "errors": [{"message": str(e)}]}


def head(url):
    # a ranged GET, not a HEAD: Cloudflare never caches a HEAD (cf-cache-status DYNAMIC, no Cache-Control from the rule); a 1 KB range
    # miss makes the edge fetch and cache the whole object, exactly as the app's first viewer would
    req = urllib.request.Request(url, method="GET", headers={"User-Agent": "Mozilla/5.0 ascensuslab-ops/1.0", "Range": "bytes=0-1023"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            r.read()
            return r.status, {k.lower(): v for k, v in r.headers.items()}
    except urllib.error.HTTPError as e:
        return e.code, {k.lower(): v for k, v in e.headers.items()}
    except Exception as e:
        return 0, {"error": str(e)}


def status():
    z = cf("GET", f"/zones/{NEW_ZONE}")["result"]
    print("zone:", z["name"], z["status"], "ns", z["name_servers"], "plan", z["plan"]["name"])
    try:
        ns = subprocess.run(["dig", "+short", "NS", "realstagram.ai", "@1.1.1.1"], capture_output=True, text=True, timeout=20).stdout.split()
        print("NS seen by 1.1.1.1:", sorted(ns))
    except Exception as e:
        print("dig:", e)
    d = cf("GET", f"/accounts/{ACCT}/r2/buckets/ascensuslab/domains/custom", auth=BEARER)
    print("bucket custom domains:", [(x["domain"], x["status"]) for x in (d.get("result") or {}).get("domains", [])])
    vt, vp, vteam = os.environ.get("VERCEL_TOKEN"), os.environ.get("VERCEL_PROJECT_ID"), os.environ.get("VERCEL_TEAM_ID")
    if vt and vp:
        req = urllib.request.Request(f"https://api.vercel.com/v9/projects/{vp}/domains?teamId={vteam}", headers={"Authorization": "Bearer " + vt})
        with urllib.request.urlopen(req, timeout=30) as r:
            doms = json.loads(r.read()).get("domains", [])
        for x in doms:
            if "realstagram" in x["name"]:
                print("vercel:", x["name"], "verified" if x.get("verified") else "NOT verified", "redirect→" + str(x.get("redirect")) if x.get("redirect") else "")


def bind():
    z = cf("GET", f"/zones/{NEW_ZONE}")["result"]
    if z["status"] != "active":
        print("zone still", z["status"], "— the custom domain needs an active zone (API error 10051 otherwise). Nothing done.")
        return 1
    cur = cf("GET", f"/accounts/{ACCT}/r2/buckets/ascensuslab/domains/custom", auth=BEARER)
    if any(x["domain"] == "storage.realstagram.ai" for x in (cur.get("result") or {}).get("domains", [])):
        print("storage.realstagram.ai already bound to ascensuslab")
    else:
        d = cf("POST", f"/accounts/{ACCT}/r2/buckets/ascensuslab/domains/custom",
               {"domain": "storage.realstagram.ai", "zoneId": NEW_ZONE, "enabled": True, "minTLS": "1.0"}, auth=BEARER)
        print("bind:", "ok" if d.get("success") else "FAILED", d.get("result") or d.get("errors"))
        if not d.get("success"):
            return 1
    for _ in range(30):  # the certificate: usually a minute or two
        d = cf("GET", f"/accounts/{ACCT}/r2/buckets/ascensuslab/domains/custom", auth=BEARER)
        st = next((x["status"] for x in (d.get("result") or {}).get("domains", []) if x["domain"] == "storage.realstagram.ai"), None)
        print("status:", st)
        if st and st.get("ssl") == "active" and st.get("ownership") == "active":
            break
        time.sleep(10)
    return check()


def check():
    rc = 0
    key = OLD_KEY or first_key()
    if not key:
        print("no key to check"); return 1
    for host in ("storage.realstagram.ai", "storage.ascensuslab.com"):
        code, h = head(f"https://{host}/{key}")
        ok = code in (200, 206) and h.get("x-content-type-options") == "nosniff" and "max-age=31536000" in h.get("cache-control", "")
        print(host, code, h.get("content-type"), h.get("cache-control"), h.get("x-content-type-options"), h.get("cf-cache-status"), "OK" if ok else "CHECK")
        rc |= 0 if ok else 1
        code, h = head(f"https://{host}/cdn-cgi/image/width=64,format=auto/{key}")
        print("  thumb", code, h.get("content-type"), h.get("cf-resized"))
        rc |= 0 if code in (200, 206) else 1
    return rc


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    sys.exit({"status": status, "bind": bind, "check": check}[cmd]() or 0)
