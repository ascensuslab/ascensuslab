"""Atlas Cloud from the shell, on the key named by ATLAS_KEY_ENV (default ATLAS_API_KEY_DANIEL, Daniel's private key;
the value comes from the environment and is never printed). ledger.json and uploads.json live in REF_WORKDIR
(default: this folder; both are git-ignored here).
upload → a URL Atlas can read (cached by content hash) · quote → the price, free · submit → a PAID prediction ·
wait → its output URLs. Every submit is written to ledger.json BEFORE it is sent and the budget is checked first.
A submit is never retried on a 5xx or a timeout (it may already be running and billed); only a 429 is."""
import hashlib, json, mimetypes, os, sys, time, urllib.request, urllib.error, uuid

BASE = "https://api.atlascloud.ai/api/v1"
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get("REF_WORKDIR") or HERE
LEDGER = os.path.join(WORK, "ledger.json")
UPLOADS = os.path.join(WORK, "uploads.json")
UA = "ascensus-fable-shell/1"


def _key():
    name = os.environ.get("ATLAS_KEY_ENV") or "ATLAS_API_KEY_DANIEL"
    k = os.environ.get(name, "").strip()
    if not k:
        sys.exit(name + " is not in the environment")
    return k


def _load(p, empty):
    return json.load(open(p)) if os.path.exists(p) else empty


def _save(p, v):
    tmp = p + ".tmp"
    json.dump(v, open(tmp, "w"), ensure_ascii=False, indent=1)
    os.replace(tmp, p)


def _call(method, path, body=None, headers=None, timeout=120):
    req = urllib.request.Request(BASE + path, data=body, method=method, headers={
        "Authorization": "Bearer " + _key(), "User-Agent": UA, "Accept": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def upload(path):
    """A local file → a URL Atlas can read. The same bytes are uploaded once."""
    data = open(path, "rb").read()
    h = hashlib.sha256(data).hexdigest()
    cache = _load(UPLOADS, {})
    if h in cache:
        return cache[h]["url"]
    boundary = uuid.uuid4().hex
    name = os.path.basename(path).encode("ascii", "replace").decode()
    ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\n"
            f"Content-Type: {ctype}\r\n\r\n").encode() + data + f"\r\n--{boundary}--\r\n".encode()
    for attempt in range(3):
        status, text = _call("POST", "/model/uploadMedia", body,
                             {"Content-Type": f"multipart/form-data; boundary={boundary}"}, timeout=180)
        if status == 200:
            j = json.loads(text)
            inner = j.get("data") if isinstance(j.get("data"), dict) else {}
            url = j.get("url") or inner.get("url") or inner.get("download_url")
            if url:
                cache[h] = {"url": url, "file": path, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
                _save(UPLOADS, cache)
                return url
            sys.exit(f"upload of {name}: no URL in the answer: {text[:200]}")
        if status in (429, 500, 502, 503, 504):
            time.sleep(3 * (attempt + 1))
            continue
        sys.exit(f"upload of {name}: HTTP {status}: {text[:200]}")
    sys.exit(f"upload of {name}: gave up after 3 tries")


def quote(body):
    """What this body would cost on the key, USD. Free; creates nothing."""
    status, text = _call("POST", "/model/calculate", json.dumps(body).encode(), {"Content-Type": "application/json"}, 20)
    try:
        return float(json.loads(text)["data"]["price"])
    except Exception:
        sys.exit(f"quote: HTTP {status}: {text[:200]}")


def spent(tag=None):
    return round(sum(e["usd"] for e in _load(LEDGER, []) if e.get("sent") and (tag is None or e["tag"] == tag)), 4)


def submit(tag, slot, body, budget):
    """One PAID image job. Refuses when the tag's spend + this job's price would pass the budget."""
    usd = quote(body)
    ledger = _load(LEDGER, [])
    already = round(sum(e["usd"] for e in ledger if e.get("sent") and e["tag"] == tag), 4)
    if already + usd > budget + 1e-9:
        sys.exit(f"budget: {tag} has spent ${already:.3f}; this job is ${usd:.3f}; the budget is ${budget:.2f}. Not sent.")
    entry = {"tag": tag, "slot": slot, "model": body["model"], "usd": usd, "sent": True, "id": None, "status": "sending",
             "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "prompt": body.get("prompt"),
             "size": body.get("size") or body.get("resolution"),
             "refs": body.get("reference_images") or body.get("images"),
             "settings": {k: v for k, v in body.items() if k not in ("model", "prompt", "reference_images", "images")}}
    ledger.append(entry)
    _save(LEDGER, ledger)  # recorded as sent before it goes: a timeout must still count against the budget
    for attempt in range(3):
        status, text = _call("POST", "/model/generateImage", json.dumps(body).encode(),
                             {"Content-Type": "application/json"}, 90)
        if status == 429:
            time.sleep(3 * (attempt + 1))
            continue
        break
    try:
        j = json.loads(text)
        pid = (j.get("data") or {}).get("id") or j.get("id")
    except Exception:
        pid = None
    if status != 200 or not pid:
        # a 4xx is a refusal (nothing ran); anything else may have run, so it stays counted
        entry["status"] = f"refused HTTP {status}: {text[:300]}" if 400 <= status < 500 else f"unknown HTTP {status}: {text[:300]}"
        if 400 <= status < 500:
            entry["sent"] = False
        _save(LEDGER, ledger)
        print(f"  {slot}: NOT started — {entry['status'][:200]}")
        return None
    entry["id"], entry["status"] = str(pid), "processing"
    _save(LEDGER, ledger)
    return str(pid)


def wait(ids, out_dir, every=5, limit=600):
    """Poll the predictions until each ends; download every output. Returns {id: [files]}."""
    os.makedirs(out_dir, exist_ok=True)
    ledger = _load(LEDGER, [])
    by_id = {e["id"]: e for e in ledger if e.get("id")}
    left, got, t0 = set(ids), {}, time.time()
    while left and time.time() - t0 < limit:
        for pid in sorted(left):
            status, text = _call("GET", f"/model/prediction/{pid}", timeout=30)
            try:
                j = json.loads(text)
                d = j.get("data") if isinstance(j.get("data"), dict) else j
            except Exception:
                continue
            st = d.get("status")
            if st in ("completed", "succeeded"):
                files = []
                for i, o in enumerate(d.get("outputs") or []):
                    url = o if isinstance(o, str) else (o or {}).get("url")
                    if not url:
                        continue
                    ext = ".jpg" if ".jp" in url.lower().split("?")[0][-6:] else ".png"
                    f = os.path.join(out_dir, f"{by_id[pid]['slot']}{'' if i == 0 else '-' + str(i)}{ext}")
                    urllib.request.urlretrieve(url, f)
                    files.append(f)
                by_id[pid].update(status="done", outputs=d.get("outputs"), files=files,
                                  nsfw=d.get("has_nsfw_contents"))
                got[pid] = files
                left.discard(pid)
            elif st in ("failed", "canceled", "cancelled", "expired", "timeout"):
                by_id[pid]["status"] = f"{st}: {str(d.get('error_message') or d.get('error'))[:300]}"
                got[pid] = []
                left.discard(pid)
        _save(LEDGER, ledger)
        if left:
            time.sleep(every)
    for pid in left:
        by_id[pid]["status"] = "still processing when the wait ended"
    _save(LEDGER, ledger)
    return got
