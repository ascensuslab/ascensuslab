import json, time, random, urllib.request, re

env = open("/Users/danielbartolic/Projects/comfyui-test-bench/.env.test.bench").read()
API = re.search(r'RUNPOD_API_KEY\s*=\s*"([^"]+)"', env).group(1)
RAW = re.search(r'krea_raw_endpoint_ID\s*=\s*"([^"]+)"', env).group(1)
BASE = f"https://api.runpod.ai/v2/{RAW}"
H = {"Authorization": f"Bearer {API}", "Content-Type": "application/json"}

seed = random.randint(0, 2**32 - 1)
wf = {
 "1": {"inputs": {"conditioning": ["5", 0]}, "class_type": "ConditioningZeroOut"},
 "2": {"inputs": {"vae_name": "qwen_image_vae.safetensors"}, "class_type": "VAELoader"},
 "3": {"inputs": {"unet_name": "krea2_raw_bf16.safetensors", "weight_dtype": "default"}, "class_type": "UNETLoader"},
 "4": {"inputs": {"clip_name": "qwen3vl_4b_bf16.safetensors", "type": "krea2", "device": "default"}, "class_type": "CLIPLoader"},
 "5": {"inputs": {"text": "a photorealistic portrait of a woman, natural light, detailed skin", "clip": ["4", 0]}, "class_type": "CLIPTextEncode"},
 "6": {"inputs": {"seed": ["16", 0], "steps": 12, "cfg": 1, "sampler_name": "er_sde", "scheduler": "linear_quadratic", "denoise": 1, "model": ["80", 0], "positive": ["5", 0], "negative": ["1", 0], "latent_image": ["13", 0]}, "class_type": "KSampler"},
 "11": {"inputs": {"samples": ["6", 0], "vae": ["2", 0]}, "class_type": "VAEDecode"},
 "12": {"inputs": {"filename_prefix": "krea2/test_raw", "images": ["11", 0]}, "class_type": "SaveImage"},
 "13": {"inputs": {"width": 1024, "height": 1024, "batch_size": 1}, "class_type": "EmptyLatentImage"},
 "16": {"inputs": {"seed": seed}, "class_type": "Seed (rgthree)"},
 "80": {"inputs": {"lora_name": "krea2_turbo_lora_rank_64_bf16.safetensors", "strength_model": 0.75, "model": ["3", 0]}, "class_type": "LoraLoaderModelOnly"},
}
body = {"input": {"workflow": wf}}

req = urllib.request.Request(f"{BASE}/run", data=json.dumps(body).encode(), headers=H)
r = json.load(urllib.request.urlopen(req))
jid = r["id"]
print(f"submitted RAW job {jid} (status {r.get('status')}) seed {seed}", flush=True)

t = time.time()
while time.time() - t < 360:
    s = json.load(urllib.request.urlopen(urllib.request.Request(f"{BASE}/status/{jid}", headers=H)))
    st = s.get("status")
    print(f"  {int(time.time()-t):>3}s: {st}", flush=True)
    if st == "COMPLETED":
        out = s.get("output", {})
        imgs = out.get("images", []) if isinstance(out, dict) else []
        print("=== OUTPUT ===")
        print("  keys:", list(out.keys()) if isinstance(out, dict) else type(out))
        print("  seconds:", out.get("seconds") if isinstance(out, dict) else "?")
        print("  images:", len(imgs))
        if imgs:
            first = imgs[0]
            print("  first:", first[:120])
            print("  R2 url:", first.startswith("http"), "| base64:", first.startswith("data:"))
            if first.startswith("http"):
                try:
                    resp = urllib.request.urlopen(first, timeout=15)
                    print("  public fetch:", resp.status, "| bytes:", len(resp.read()))
                except Exception as e:
                    print("  public fetch FAILED:", e)
        break
    if st in ("FAILED", "CANCELLED"):
        print("=== FAILED ===")
        print(json.dumps(s)[:1500])
        break
    time.sleep(3)
else:
    print("=== TIMEOUT (>360s) ===")
