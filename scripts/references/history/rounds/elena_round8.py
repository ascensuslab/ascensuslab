"""Elena, round 8 (2026-11-10): no accessories, white underwear. Daniel: "expressions look fine but we need her to have
no accessories and white underwear not black shirt". Every face picture (front, both profiles, the five expressions, the
two tilted views) is made again with ONE change, what she wears: no necklace, and a plain white bra (thin white straps)
in place of the black top. The bust-up and the half body lose the necklace. Image 1 = the picture itself, so the face
and the expression stay. Seedream 5.5. The cap is $25.00."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas

TAG, CAP = "elena", 25.00
BUDGET = round(CAP - atlas.spent() + atlas.spent(TAG), 3)
O = HERE + "/out/"
FACE = """Image 1 is an approved portrait of this woman. Make the same portrait again and KEEP EVERYTHING: her face,
her expression, where her eyes look, the angle of her head, her copper-brown hair, her real skin with its freckles, the
close-up framing, the light and the plain light background. Change ONE thing, what she wears: she wears no necklace and no
jewellery at all, her neck and collarbones are bare; and instead of the black top she wears a plain white bra, so her
shoulders are bare with thin white straps, and at most the top edge of the plain white cups shows at the bottom of the
picture. Nothing black remains. She is an adult woman in her early twenties. An unretouched photograph of a real person. No
tattoos. No text, no watermark, one single picture."""
BODY = """Image 1 is an approved photograph of this woman. Make the same photograph again and KEEP EVERYTHING: her face,
her hair, her body with every proportion (her very large breasts with exactly that size and shape), her plain white bra
and thong, her pose, the framing, the light and the background. Change ONE thing: she wears no necklace and no jewellery
at all; her neck and collarbones are bare skin. She is an adult woman in her early twenties. A real photograph with natural
skin texture. No tattoos. No text, no watermark, one single picture."""
items = [("face-front", "elena-r1/r1-face-neutral-real-1.png", FACE, "1776*2368"),
         ("profile-left", "elena-r4/r4-profile-left-3.png", FACE, "1776*2368"),
         ("profile-right", "elena-r5/r5-profile-right-retake.png", FACE, "1776*2368"),
         ("expr-soft-smile", "elena-r7/r7-expr-soft-smile.png", FACE, "1776*2368"),
         ("expr-eyes-left", "elena-r7/r7-expr-eyes-left.png", FACE, "1776*2368"),
         ("expr-eyes-right", "elena-r7/r7-expr-eyes-right.png", FACE, "1776*2368"),
         ("expr-eyes-down", "elena-r7/r7-expr-eyes-down.png", FACE, "1776*2368"),
         ("expr-look-away", "elena-r7/r7-expr-look-up-away.png", FACE, "1776*2368"),
         ("face-tilted-1", "elena-r7/r7-face-from-above.png", FACE, "1776*2368"),
         ("face-tilted-2", "elena-r7/r7-face-from-below.png", FACE, "1776*2368"),
         ("bust-up", "elena-r7/r7-bust-up.png", BODY, "2048*2048"),
         ("half-body", "elena-r7/r7-half-body.png", BODY, "1776*2368")]
names = [(n, {"model": "bytedance/seedream-v5.5/edit", "size": size, "output_format": "png", "background": "opaque",
              "reference_images": [atlas.upload(O + f)], "prompt": " ".join(p.split())}) for n, f, p, size in items]
only = [s for s in os.environ.get("ONLY", "").split(",") if s]
if only:
    names = [(n, b) for n, b in names if n in only]
total = sum(atlas.quote(b) for n, b in names)
print(f"Elena round 8: {len(names)} pictures, ${total:.3f}; ledger ${atlas.spent():.3f} of ${CAP:.2f}")
if os.environ.get("DRY_RUN"):
    sys.exit(0)
ids = [pid for n, b in names for pid in [atlas.submit(TAG, "r8-" + n, b, BUDGET)] if pid]
atlas.wait(ids, O + "elena-r8", limit=1500)
print(f"all the reference work has now spent ${atlas.spent():.3f} of ${CAP:.2f} (ledger)")
