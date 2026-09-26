"""RunPod serverless handler for the Krea2 endpoints — a dumb executor.

Receives a complete ComfyUI workflow JSON from the caller (the bench / Next.js),
runs it on the local ComfyUI, uploads outputs to R2 (if configured), returns URLs.
ALL workflow-building logic lives in the caller; this just runs the JSON.

Input (job["input"]):
  workflow    (required)  ComfyUI API-format graph, already patched by the caller
  r2_prefix   (optional)  R2 key prefix; default "test-bench/<epoch>"
Output:
  { "status": "success", "images": [url|dataURL, ...], "count": N, "seconds": S }
  or { "error": "..." }

R2 is optional: if R2_ACCESS_KEY_ID/SECRET/ENDPOINT are unset, images come back as
base64 data URLs (handy for smoke-testing an endpoint before wiring R2).
"""
import os, re, json, time, base64, uuid, logging, subprocess, traceback, urllib.parse
import requests, runpod

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("krea")

COMFY = "127.0.0.1:8188"
MAX_WAIT = int(os.environ.get("MAX_EXECUTION_TIMEOUT", "300"))

R2_ENDPOINT   = os.environ.get("R2_ENDPOINT", "")
R2_BUCKET     = os.environ.get("R2_BUCKET", "realstagram")
R2_PUBLIC_URL = os.environ.get("R2_PUBLIC_URL", "")
R2_KEY        = os.environ.get("R2_ACCESS_KEY_ID", "")
R2_SECRET     = os.environ.get("R2_SECRET_ACCESS_KEY", "")

_s3 = None
def s3():
    global _s3
    if _s3 is None:
        import boto3
        from botocore.config import Config
        _s3 = boto3.client("s3", endpoint_url=R2_ENDPOINT, aws_access_key_id=R2_KEY,
                           aws_secret_access_key=R2_SECRET, region_name="auto",
                           config=Config(signature_version="s3v4"))
    return _s3


# --- custom LoRA from a public HF URL (mirrors the bench's src/lib/customLora.ts) ---
CUSTOM_LORA_DIR = "/workspace/ComfyUI/models/loras/_custom"
MAX_LORA_BYTES = int(os.environ.get("CUSTOM_LORA_MAX_BYTES", str(2 * 1024 ** 3)))
_HF_LORA_RE = re.compile(
    r"^https://huggingface\.co/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/resolve/[A-Za-z0-9._-]+/[A-Za-z0-9._/-]+\.safetensors$"
)


def fetch_custom_lora(url: str) -> str:
    """Download a public HF LoRA into models/loras/_custom (cached, HF-only, size-capped)."""
    url = url.strip()
    if not _HF_LORA_RE.match(url):
        raise ValueError("must be a public huggingface.co /resolve/ .safetensors URL")
    os.makedirs(CUSTOM_LORA_DIR, exist_ok=True)
    fname = url.rsplit("/", 1)[-1]
    dest = os.path.join(CUSTOM_LORA_DIR, fname)
    if not os.path.exists(dest):
        # HF's CDN intermittently resets long HTTP/2 streams (curl exit 92) —
        # force h1.1, retry transient failures, and resume any partial .part.
        subprocess.run(
            ["curl", "-fsSL", "--http1.1", "--retry", "5", "--retry-all-errors",
             "--retry-delay", "2", "-C", "-",
             "--max-filesize", str(MAX_LORA_BYTES), "-o", dest + ".part", url],
            check=True,
        )
        os.rename(dest + ".part", dest)
    return f"_custom/{fname}"


def wait_comfy(timeout=120):
    t = time.time()
    while time.time() - t < timeout:
        try:
            if requests.get(f"http://{COMFY}/system_stats", timeout=5).status_code == 200:
                return True
        except requests.RequestException:
            pass
        time.sleep(1)
    return False


def queue(workflow, cid):
    r = requests.post(f"http://{COMFY}/prompt", json={"prompt": workflow, "client_id": cid}, timeout=30)
    if r.status_code == 400:
        raise ValueError(f"workflow rejected: {r.text}")
    r.raise_for_status()
    return r.json()


def wait_done(pid, timeout):
    t = time.time()
    while time.time() - t < timeout:
        h = requests.get(f"http://{COMFY}/history/{pid}", timeout=15).json().get(pid)
        if h:
            st = h.get("status", {})
            if st.get("status_str") == "error":
                raise RuntimeError(f"execution error: {json.dumps(st.get('messages', []))[:500]}")
            if st.get("completed"):
                return h
        time.sleep(1)
    raise TimeoutError(f"generation exceeded {timeout}s")


def collect_images(h):
    out = []
    for _, node in h.get("outputs", {}).items():
        for im in node.get("images", []):
            if im.get("type") != "output":
                continue
            q = urllib.parse.urlencode({"filename": im["filename"], "subfolder": im.get("subfolder", ""), "type": im["type"]})
            out.append(requests.get(f"http://{COMFY}/view?{q}", timeout=60).content)
    return out


def deliver(images, prefix):
    use_r2 = bool(R2_KEY and R2_SECRET and R2_ENDPOINT)
    urls = []
    for i, data in enumerate(images):
        if use_r2:
            key = f"{prefix}/output_{i}.png"
            s3().put_object(Bucket=R2_BUCKET, Key=key, Body=data, ContentType="image/png")
            urls.append(f"{R2_PUBLIC_URL}/{key}")
        else:
            urls.append("data:image/png;base64," + base64.b64encode(data).decode())
    return urls


def handler(job):
    inp = job.get("input") or {}
    wf = inp.get("workflow")
    if not isinstance(wf, dict):
        return {"error": "missing 'workflow' (a ComfyUI API-format JSON object)"}
    # Optional custom LoRA: download it before running (the workflow already refers to _custom/<file>).
    if inp.get("custom_lora_url"):
        try:
            fetch_custom_lora(inp["custom_lora_url"])
        except Exception as e:
            return {"error": f"custom LoRA failed: {e}"}
    prefix = inp.get("r2_prefix") or f"test-bench/{int(time.time())}"
    if not wait_comfy():
        return {"error": "ComfyUI not reachable"}
    try:
        q = queue(wf, str(uuid.uuid4()))
        if q.get("node_errors"):
            return {"error": "node_errors", "node_errors": q["node_errors"]}
        t = time.time()
        h = wait_done(q["prompt_id"], MAX_WAIT)
        imgs = collect_images(h)
        if not imgs:
            return {"error": "no output images produced"}
        return {"status": "success", "images": deliver(imgs, prefix),
                "count": len(imgs), "seconds": round(time.time() - t, 1)}
    except Exception as e:
        log.error(traceback.format_exc())
        return {"error": str(e)}


if __name__ == "__main__":
    log.info("krea handler starting; waiting for ComfyUI to come up...")
    wait_comfy(180)
    runpod.serverless.start({"handler": handler})
