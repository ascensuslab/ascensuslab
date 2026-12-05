// Explications au survol des réglages de Retouch (Adam, 2026-10-27 : « entre
// Steady et Pro Reels, je ne comprends pas exactement ce que c'est… une petite
// explication lorsqu'on passe la souris »). Texte de base en anglais, traduit
// par t() via le dictionnaire FR. Seulement là où le nom ne suffit pas.

/** Cartes de l'onglet Presets (par id de RETOUCH_PRESETS). */
export const CARD_HINTS: Readonly<Record<string, string>> = {
  "natural-glow": "Light skin smoothing that keeps the skin texture, a soft glow, a little more color and sharpness. Natural, everyday look.",
  "soft-skin": "Stronger skin smoothing: evens the skin tone, hides small marks and reduces shine. Also removes a little video noise.",
  "fresh-face": "Whiter teeth, brighter eyes and lighter dark circles, with very light skin smoothing.",
  snatched: "Slimmer waist, slightly rounder hips, slimmer thighs and arms, longer legs. The body is analyzed first (a few seconds the first time).",
  curvy: "Hourglass shape: much slimmer waist, wider hips, fuller chest. The body is analyzed first.",
  slim: "Slimmer silhouette overall: waist, belly, thighs and arms, narrower hips, longer legs. The body is analyzed first.",
  "v-face": "Slimmer face and V-shaped jawline, slightly bigger eyes. The face is analyzed first.",
  "clean-crisp": "Removes video noise, then sharpens details and adds clarity. For grainy or soft footage.",
  "film-35": "Analog film look: fine animated grain, a soft glow around bright areas (halation), slightly faded blacks and a light vignette.",
  "film-16": "Stronger film look: medium grain, more faded blacks, warmer tones and a darker vignette.",
  "super-8": "Vintage home-movie look: coarse grain at 18 images per second, warm tones, color fringes on the edges, a strong vignette and light leaks.",
  dreamy: "Soft glow around the bright areas (bloom) and smoothed, glowing skin. Romantic, hazy look.",
  steady: "Stabilization only: smooths out the camera shake by following the face, with a slight zoom to hide the edges. Nothing else changes.",
  "pro-reel": "All-in-one for Reels: natural skin retouch, light body slimming, noise removal, sharpening, fine film grain and gentle stabilization.",
};

/** Puces des onglets (clé « partie:id »). */
export const CHIP_HINTS: Readonly<Record<string, string>> = {
  "body:natural": "Subtle slimming everywhere: waist, thighs and arms, slightly rounder hips, longer legs.",
  "body:curvy": "Hourglass shape: much slimmer waist, wider hips, fuller chest.",
  "body:slim": "Slimmer overall: waist, belly, thighs and arms, narrower hips, longer legs.",
  "face:natural": "Barely visible: slightly slimmer face and jaw, slightly bigger eyes, finer nose.",
  "face:v-line": "Slimmer face with a V-shaped jawline and a slightly longer chin.",
  "face:doll": "Bigger eyes, finer nose, fuller lips, slightly slimmer face.",
  "face:soft": "Very light: a bit slimmer face, slightly bigger eyes, slightly fuller lips.",
  "skin:natural": "Light smoothing that keeps the skin texture, with a little glow.",
  "skin:creamy": "Stronger smoothing and concealing, even and matte skin.",
  "skin:dewy": "Light smoothing with a fresh, glowing skin (light reflected on the cheeks).",
  "skin:velvet": "Smooth, matte skin: shine removed, small marks hidden.",
  "color:clean": "Clean, punchy colors: more contrast and vibrance, brighter whites, deeper blacks.",
  "color:warm-glow": "Warmer tones with softer highlights and lifted shadows.",
  "color:cool-crisp": "Cooler, crisp look with more contrast.",
  "color:moody": "Darker and contrasted, less saturated, blue shadows and warm highlights.",
  "color:pastel": "Soft pastel look: low contrast, softer colors, lifted blacks.",
  "color:golden-hour": "Warm sunset light with golden highlights.",
  "color:teal-orange": "Cinema look: teal shadows and orange highlights, more contrast.",
  "color:linear": "No tone curve.",
  "color:soft": "Gentle S curve: a little more contrast.",
  "color:strong": "Strong S curve: much more contrast.",
  "color:matte": "Lifted blacks and softened whites: a matte, faded look.",
  "color:faded": "Very lifted blacks: a washed-out vintage look.",
  "grain:35mm-fine": "Very fine, discreet film grain.",
  "grain:35mm": "Classic fine film grain.",
  "grain:16mm": "Medium, more visible film grain.",
  "grain:8mm": "Coarse vintage grain, stronger in the dark areas, at 18 images per second.",
  "grain:digital": "Fine, colored noise like a phone camera in low light.",
  "stabilize:gentle": "Removes small shakes and keeps the natural camera movement.",
  "stabilize:smooth": "Smooths out most of the camera shake.",
  "stabilize:locked": "The subject stays still in the frame, as if the camera were on a tripod.",
};

/** Curseurs (par chemin de FX_RANGES). */
export const PATH_HINTS: Readonly<Record<string, string>> = {
  "body.protect": "Keeps the background straight around the body (walls, door frames). Raise it if lines bend near the person.",
  "skin.smooth": "Smooths the skin while keeping its pores and details (texture slider).",
  "skin.texture": "How much of the natural skin texture is kept after smoothing. Lower = more airbrushed.",
  "skin.even": "Evens out redness and blotchy skin tone.",
  "skin.conceal": "Hides small marks and blemishes.",
  "skin.glow": "Positive: glowing, dewy skin. Negative: matte skin.",
  "skin.brighten": "Brightens the skin only.",
  "skin.shine": "Reduces shiny spots on the forehead, nose and cheeks.",
  "skin.teeth": "Whitens the teeth.",
  "skin.eyes": "Brightens the whites of the eyes and the iris.",
  "skin.circles": "Lightens dark circles under the eyes.",
  "color.whites": "Brightness of the very brightest parts of the image.",
  "color.blacks": "Depth of the very darkest parts of the image.",
  "color.vibrance": "Boosts dull colors without oversaturating skin tones.",
  "color.split.shadowSat": "How much of the shadow tint is added to the dark areas.",
  "color.split.highlightSat": "How much of the highlight tint is added to the bright areas.",
  "color.split.balance": "Moves the limit between the shadow tint and the highlight tint.",
  "detail.sharpen": "Sharpens the details, without touching the skin.",
  "detail.clarity": "Adds punch to textures and mid-tones (hair, clothes, background), without touching the skin.",
  "detail.denoise": "Removes video noise (grain from low light), mostly in the background.",
  "grain.amount": "How visible the film grain is. It moves on every image like real film.",
  "grain.size": "Size of the grain particles.",
  "grain.roughness": "How irregular and clumpy the grain looks.",
  "grain.color": "Adds colored speckles to the grain (0 = black and white grain).",
  "film.fade": "Lifts the blacks for a faded film look.",
  "film.bloom": "Soft glow that spreads around the bright areas.",
  "film.bloomRadius": "How far the glow spreads.",
  "film.bloomThreshold": "From which brightness the glow starts. Higher = only the brightest areas glow.",
  "film.halation": "Red-orange glow around bright edges, like on real film.",
  "film.aberration": "Red and blue color fringes on the edges of the image, like an old lens.",
  "film.vignetteFeather": "How soft the edge of the vignette is.",
  "film.vignetteRoundness": "Shape of the vignette, from rectangular to round.",
  "film.leak": "Colored light flares that drift over the image, like old film.",
  "film.leakSpeed": "How fast the light leaks move.",
  "stabilize.strength": "How much camera shake is removed.",
  "stabilize.maxZoom": "Maximum zoom used to hide the moving edges. More zoom = steadier, but the image is cropped more.",
};

/** Autres options (réponse du grain, vitesse, cible de la stabilisation…). */
export const OPTION_HINTS: Readonly<Record<string, string>> = {
  "response:film": "Grain like real film: strongest in the mid-tones.",
  "response:flat": "Same grain everywhere, like digital noise.",
  "response:shadows": "Grain mostly in the dark areas.",
  "cadence:30": "The grain changes on every image.",
  "cadence:24": "The grain changes 24 times per second, like cinema film.",
  "cadence:18": "The grain changes 18 times per second, like Super 8.",
  "cadence:12": "The grain changes 12 times per second: a slow, vintage flicker.",
  "target:face": "Stabilizes on the face: best for close-ups and selfies.",
  "target:body": "Stabilizes on the whole body: best for full-body shots.",
  rotation: "Also corrects the camera tilt (up to 4°).",
};

export const chipHint = (c: { readonly id: string; readonly part?: string }): string | undefined =>
  c.part ? CHIP_HINTS[`${c.part}:${c.id}`] : undefined;
