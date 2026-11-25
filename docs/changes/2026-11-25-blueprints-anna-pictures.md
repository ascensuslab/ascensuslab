# 2026-11-25 · Blueprints: Anna's exact reference pictures (BP3)

Bartolic (decision card, 07:58Z): add the approved videos' exact face and body pictures to Anna. Done from the Mac
through the app's connector (sha256-verified, extras, no slot, nothing else changed): "Face shot" (the jobs' FACE,
Atlas 4b88ced3), "Body, face blanked" (SSD 2026-11-20-swap/r9/full-anna.png) and "Faces, no tattoos"
(anna-faces-notat.png, for long-sleeve reels, added by hand). Their FACES = her Faces template already.

Code: a picture reference `label:<name>` (her extra with that label) and `a|b` (the first she has). The Anna preset now
sends `label:Face shot|slot:1` and `label:Body, face blanked|slot:12`, so it sends the same files the approved jobs
sent, and a character without them still gets her face front / relaxed pose.

Gates: tsc 0 · lint 0 errors · blueprints:golden 23/23 · build clean.
