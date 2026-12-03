# DG4 · Describe & generate: clothing per picture (2026-12-03)

**Asked (the owner):** "the option to add clothing to images we wanna describe … another box under the to describe box … a
clothing for specific slide … if its not inputted then its just normal", and "neon must see the clothing and the intention
to neon must also be clear". He approved the mock-up (`/mnt/project-files/describe-clothing/clothing-design.png`).

**Built**
- **The slot.** Under each picture in To describe there is a small "Clothing · optional" slot (PicsPanel `PicSlot.under`, `.cp-pair` / `.cp-under`).
  - A drag let go over the slot lands there. It is one aimed bar place, `describe-clothing`, with a spot per picture, `describe-clothing#<url>`. useBar now resolves "place#spot" and passes the spot to `put`.
  - A click arms the slot ("Pick on the right") and opens the Library. The next + on any picture on the right lands in it.
  - × removes the clothing; an empty slot means the picture runs exactly as before.
- **Neon** sees the original, then her references (when "Neon sees the references" is on), then the clothing, last.
  - The ask ends with `clothingLine(n)`: the last picture is the outfit she wears instead of the photo's; it is Seedream's Image n; describe it fully in the outfit paragraph; never describe the photo's clothes.
  - The line is in the ask, not the template, so A, C and his own templates work unchanged.
- **Seedream** gets her references, then the clothing as the last image, named "Outfit (she wears it)". The definition takes `DESCRIBE_MAX_REFS + 1` images; Seedream takes up to 10.
- **Cost:** still one Neon call and one generation per picture.
- **Settings:** the clothing is kept per picture url (`clothing` lines). Clothing for a picture that left the bar is dropped. A try's stamp keeps its picture's clothing. Generate again keeps the clothing once, last.
- **The try:** the Meta prompt step names each picture Neon saw by its Seedream number.

**Gates:**
- tsc 0, lint 0 errors, build clean.
- describe:golden 41/41.
- character-swap 292/292, character-swap-video 222/222, studio:keep 37/37, wan:golden 7/7.
- studio:source-golden: same failures as main.
- The bar was rendered with the real components (a temporary preview page, not committed), 0 console errors.
