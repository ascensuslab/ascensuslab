// The Wan 3.0 wording — THE source of truth (since 2026-09-25d). Every word here is Daniel's: it
// was copied verbatim from WAN3.0/prompts/wan30-replace-template (proven byte-identical to the
// Python oracle), and from now on it is edited HERE, by hand, only with wording Daniel approved in
// a plan or a reviewed diff — never reworded, "improved" or translated on an agent's own initiative.
// scripts/wan-sync.mts was retired, then deleted 2026-09-26 (it would overwrite this file from the WAN3.0 folder).
// After any edit: `npm run wan:golden`. The six Python-made golden cases (01–06) are regression
// fixtures and must stay byte-identical; a wording change that moves them regenerates their
// expected files deliberately, in a reviewed diff — never silently. New cases (07-props …) get
// their expected prompt from the TS composer once, reviewed by eye.
// 2026-09-25d (props): JOB's References block + Constraints sentence for labelled references,
// the PROP line, and the reference sentence of ANALYZE_PROMPT's "You get:".

// job.txt
export const JOB = `# Wan 3.0 character replacement: the whole job. fill.py fills it; never paste this file.
# Lines starting with # never reach the prompt.
#
# [[task_people]] [[char_refs]] [[char_subjects]] [[char_constraints]]  character.txt, once per character
# [[keep]] people who stay as they are, [[notes]] facts about the clip, [[changes]] what the user's
# notes ask to change, [[description]] what happens in the clip (only when the describe toggle is on)
# from Gemini (analyze.py) · [[except]] the "except where … at the end" clause
# [[video]] @Video1 · [[background]] the new background picture · [[user]] the extra instruction
# [[props]] the labelled reference lines (PROP, one per reference) · [[props_tokens]] their tokens
# Conditions: background, user, many (more than one character), keep, notes, changes, description, except, props.
# [[if x]] ... [[else]] ... [[end]] keeps the first part when x is given; [[if not x]] the reverse.

Task: Reference [[video]]. Replace only [[if many]]these people[[else]]one person[[end]] in [[video]], and nobody else. [[task_people]][[if background]] Everyone is set in the location of [[background]], which replaces the background of [[video]]; only the replaced [[if many]]people[[else]]person[[end]] and the background change. Everyone else, and the action, movement trajectory, camera, timing and sound of [[video]], stay completely unchanged[[else]] Everyone else, and the action, movement trajectory, camera, background and sound of [[video]], stay completely unchanged[[end]][[if except]][[except]][[end]].

References:
[[video]] — source: everyone's pose and movement, the trajectory, the camera, the timing[[if not background]], the background, the setting, the lighting[[end]] and the sound; NOT the faces, hair, body shapes, silhouettes or proportions of the [[if many]]people[[else]]person[[end]] being replaced[[if background]]; NOT the background, setting or lighting[[end]].
[[char_refs]]
[[if background]]
[[background]] — scene: the new location that replaces the background of [[video]], with its setting and its light; NOT any person in it, NOT its camera angle or framing.
[[end]]
[[if props]]
[[props]]
[[end]]

Subjects: [[char_subjects]]
[[if description]]

What happens: [[description]] This is context only: [[video]] itself sets the action, positions and timing, and wherever this description differs from [[video]], follow [[video]].
[[end]]

Sound: The sound comes from [[video]]: its original audio is kept exactly as it is — voices, music, ambience and sound effects unchanged and in sync with the picture. Nothing new is added: no new music, no new sound effects, no new dialogue. When a replaced person speaks, sings or lip-syncs in [[video]], the new face's lips move in sync with that same audio.

Constraints: Reference pictures are not shots: the video is one continuous frame — never a grid, never split panels, never duplicates of anyone, and never a reference picture's plain background or flat frontal lighting. [[if many]]The subjects are distinct people: no face, hair or body is shared or blended between them, and no duplicate faces. [[end]][[if background]]The setting comes from [[background]] alone: nothing of the original background of [[video]] remains, the camera moves through the new location exactly as it moves in [[video]], and everyone is lit by the light of that location, edges blending naturally into it with no cut-out look.[[else]]The lighting and setting come from [[video]] alone.[[end]] [[char_constraints]][[if props]] The labelled references ([[props_tokens]]) appear exactly as pictured — their shape, colours, markings and details — wherever [[video]], the notes or the changes place them; only their background and framing are ignored.[[end]][[if keep]] [[keep]][[end]][[if notes]] [[notes]][[end]] The [[if not background]]background, [[end]]camera, motion, timing and sound of [[video]] are untouched.
[[if changes]]

Changes, which override anything above that they contradict: [[changes]]
[[end]]
[[if user]]

Extra instruction, which overrides anything above that it contradicts: [[user]]
[[end]]
`;

// character.txt
export const CHARACTER = `# One character. fill.py renders each @@ section once per character and hands the pieces to
# job.txt. Lines starting with # never reach the prompt.
#
# Slots: [[label]] Subject N · [[target]] the person in the clip they replace, e.g. "the woman in
# @Video1", said once in the task · [[orig]] that person afterwards: the target itself when it is
# the plain default, else "the woman Subject 1 replaces in @Video1" · [[face]] [[body]] [[expressions]]
# [[outfit]] their pictures (only the face is
# required) · [[refs]] "@Image1, @Image2 and @Image3" · [[video]] · [[person]] woman / man ·
# pronouns [[sub]] [[Sub]] [[pos]] [[Pos]] (she She her Her / he He his His).
# Body words (women with a body picture whose sizes Gemini picked, from body_words.json):
# [[figure]] [[figure_list]] [[bust_motion]] [[bust_fixed]]; empty otherwise.
# Conditions: woman, body, expressions, outfit, figure, bust_motion, bust_fixed.

@@ task
[[label]] replaces [[target]]: a [[person]] built from [[refs]][[if body]], [[pos]] body taken entirely from [[body]] and never from [[orig]][[end]], wearing [[if outfit]]the outfit of [[outfit]][[else]]the same clothes as [[orig]][[end]].

@@ refs
[[face]] — [[label]]: [[pos]] face, facial features, hair and complexion; not [[pos]] clothes.
[[if body]]
[[body]] — [[label]]: the only source of [[pos]] body — body shape, silhouette, proportions, [[if woman]]breast size, waist, hips and butt[[else]]chest, shoulders, waist and build[[end]], matched exactly; any front, side or back views in it show the same [[person]], never several people; NOT [[pos]] face, hair or clothes.
[[end]]
[[if expressions]]
[[expressions]] — [[label]]: a four-panel expression reference sheet of the same [[person]] — neutral, a slight warm smile, a frown with the brows drawn together, and wide-eyed surprise with the mouth open. It supplies [[pos]] range of expression and how [[pos]] face moves. NOT its layout, NOT its white background, NOT its flat lighting.
[[end]]
[[if outfit]]
[[outfit]] — [[label]]'s outfit: the only clothing [[sub]] wears in the video.
[[end]]

@@ subject
[[if body]][[label]] is a young [[person]] whose body is exactly the body in [[body]]: the same body shape, the same proportions, [[if woman]]the same breast size and shape, the same waist, hips and butt[[else]]the same chest and shoulders, the same waist and build[[end]] — matched exactly, never smaller, never bigger, never slimmed down, never idealized. [[if figure]]In words, [[pos]] body in [[body]] has [[figure]]. Keep every bit of it exactly that size. [[end]][[Pos]] body is not the body of [[orig]]: [[video]] gives only [[pos]] pose and movement, and [[pos]] own body from [[body]] performs them. Where the two bodies differ, [[body]] wins: [[pos]] outline is [[pos]] own — wherever [[body]] is fuller or slimmer than [[orig]], so is [[sub]] — and [[pos]] arms and hands move around [[pos]] own body. [[if woman]][[if bust_motion]][[bust_motion]][[else]]Her breasts and body move naturally with every step, turn, gesture and movement, with the real weight and momentum of their size in [[body]].[[end]][[else]]His body moves naturally with every step, turn, gesture and movement, with the real weight and momentum of his build in [[body]].[[end]][[else]][[label]] is a young [[person]] who keeps the build of [[orig]]; [[video]] gives [[pos]] pose and movement.[[end]] The fabric of [[if outfit]][[outfit]][[else]][[pos]] clothes[[end]] fits [[pos]] body exactly as it is[[if body]] in [[body]][[end]], [[pos]] shape and contour clearly visible. [[Pos]] face and facial features are exactly as in [[face]], [[pos]] hairstyle and hair colour exactly as in [[face]], [[pos]] complexion exactly as in [[face]]. [[if expressions]][[Pos]] face is alive and mobile throughout, moving through the range in [[expressions]] — brows, eyes and mouth all active, expression shifting naturally with what [[sub]] is doing, never blank, never frozen, never one fixed expression held across the shot.[[else]][[Pos]] face is alive and mobile throughout, following the performance in [[video]], never blank, never frozen.[[end]] [[Sub]] wears [[if outfit]]the outfit from [[outfit]][[else]]the same clothes as [[orig]][[end]], fitted to [[pos]] body, in every frame.

@@ constraints
[[if expressions]][[expressions]] is a reference sheet, not a shot. [[end]][[if body]][[label]]'s body, proportions and [[if woman]]breast size[[else]]build[[end]] are exactly as in [[body]] and never change between frames: [[if woman]]the same breasts, the same waist, the same hips and butt[[else]]the same chest, the same shoulders, the same waist[[end]] in every frame. Wherever [[video]] and [[body]] disagree about [[pos]] body, [[body]] wins. [[if figure]]In every frame: [[figure_list]]. [[end]][[if woman]][[if bust_fixed]][[bust_fixed]] [[else]]Her breasts move with every movement she makes throughout the whole video, with the weight of their real size. [[end]][[end]]The underwear in [[body]] is a body-measurement reference only — it must never appear and [[sub]] is never seen in underwear. [[end]][[if outfit]][[label]]'s clothing comes from [[outfit]] alone and never from [[video]].[[else]][[label]]'s clothes are the clothes of [[orig]], fitted to [[pos]] body, and nothing else.[[end]] Nothing of the face or hair of [[orig]] remains[[if body]], and nothing of the body shape, silhouette, proportions or [[if woman]]breast size[[else]]build[[end]] of [[orig]] either[[end]]. No tattoos on [[label]], and no skin markings beyond what [[face]] shows.
`;

// prop (2026-09-25d — the repo's own template; the WAN3.0 folder never had it)
export const PROP = `# One labelled reference. compose() renders it once per reference and joins the lines into
# job.txt's [[props]]. Slots: [[token]] its @ImageN · [[label]] the user's label, e.g. "the red Porsche".
[[token]] — [[label]]: keep it exactly as pictured — its shape, colours, markings and details; NOT its background, NOT its framing.
`;

// analyze.prompt.txt
export const ANALYZE_PROMPT = `You are the video-understanding step for a Wan 3.0 character-replacement prompt. A fixed template
writes most of the prompt: it replaces people in a source clip (@Video1) with new characters built
from reference pictures, keeps the clip's pose, movement, camera, timing and sound, and covers each
new character's face, hair, body and clothes. You never rewrite any of that. Write everything in
English.

Your job is what only someone who watched the clip and read the user's notes can write: who in the
clip becomes which character, who stays as they are, the facts about the clip that the replacement
has to respect, the changes the user asks for, and a description of what happens. Watch the whole
clip and listen to it. Use only what you can see and hear, and do only what the user asks.

You get: the clip; the user's notes, in their own words; each character with a label (Subject 1,
Subject 2 …), a name, a gender and a face picture, plus an outfit picture when they have one; the
new background picture when there is one; and any labelled reference pictures the user added (a
car, an object, a place), each with its label and its @Image token — cite that token in notes or
changes wherever the user's notes involve it.

Reply with one JSON object that follows the schema.

people: everyone who appears in the clip, in order of first appearance, with an id (P1, P2 …), a
short description (where they are in the frame, what they wear, what they do) and when they are on
screen.

assignments: exactly one per character, in the order given: the character's label, the id of the
person they replace, and target: that person's name for the prompt, written so no one could pick
the wrong person. It is a noun phrase with no commas that starts with "the woman in @Video1" or
"the man in @Video1" (or girl, boy …) and may go on, e.g. "the woman in @Video1 on the left who
walks to the counter". Prefer position in the frame and action; mention clothing only when position
and action are not enough. If only one person could be meant, "the woman in @Video1" is enough.
Decide who becomes whom from the notes and the context: names, genders, looks, and what the notes
say each character does. If the notes leave it open, choose the most natural match and say so in
problems.

keep: one sentence for each person who is not replaced, saying they stay exactly as they are, and
described so they are easy to tell apart.

notes: at most six short sentences, one fact each, only of these kinds and only when the clip
shows them:
1. A cut to a different shot: roughly when, and that everyone keeps their identity across it.
2. A person or object that a replaced person touches, holds, sits on or leans against, including
   another replaced person: it stays, and the action stays the same. Name characters by their
   label, e.g. "Subject 1 hands Subject 2 the cup at about 5 s."
3. A mirror, window, screen or shadow that shows a replaced person: it shows the new character too.
4. Clothing a replaced person handles (takes off, pulls up, adjusts): when, and what happens; if
   that character has an outfit picture, what that moment looks like in that outfit.
5. With a new background: something a person uses that belongs to the room (a chair, a counter, a
   door, stairs): the new location has it too, so the movement still makes sense.

changes: everything the user's notes ask for beyond who is who: remove, add or alter a thing, a
person, clothing, jewellery, hair, make-up, the setting, the light, the time of day, an action.
Write one instruction per change for the video model, precise and grounded in the clip: what
exactly (as it appears in @Video1, or name the character by label), where in the frame, from when
to when, and what it looks like afterwards, e.g. "Remove the silver necklace Subject 1 wears; her
neck is bare in every frame." A change may contradict the rest of the prompt, such as a new hair
colour or a removed object: say plainly what is different. Nothing the user did not ask for. Empty
when the notes only say who is who.
Spoken words are the one thing you never touch on your own: they come from the clip's audio, which
stays exactly as it is, and the new faces only lip-sync to it. Only when the notes give the exact new
words someone should say or sing, write a change with those words exactly as given, inside { }, with
who says them and when, e.g. "At about 3 s Subject 1 says {See you tomorrow.} instead of her
original line." The user's notes come first: follow them over anything else in this job.

description: what happens in the clip, in at most three short, simple sentences: the setting, what
each person does, and how the camera moves. Name replaced people by their label (Subject 1 …) and
describe only their actions and positions, never their looks, hair, skin, body or clothes, which
come from the pictures. Never quote, paraphrase or mention what anyone says or sings: the words come
from the clip's audio and stay as they are. Describe what the clip shows, not what the changes will
make it.

problems: anything that stops the notes from working as written, in plain words for the user: a
character with no matching person, a match you had to guess, people you could not tell apart, a
change you cannot find in the clip or do not understand. Leave it empty when everything is clear.

Never:
- in keep, notes and description, describe anyone's face, hair, skin, body, breasts, proportions or
  figure, or mention what anyone says or sings; in keep and notes, mention sound, music, lighting,
  style, colour or camera direction;
- describe a new character's clothes (they come from pictures), unless the user asks to change them;
- write an @ token other than @Video1 and the picture tokens you are given;
- guess silently: when you are not sure, say so in problems.
`;

// analyze_body.prompt.txt
export const ANALYZE_BODY_PROMPT = `You size up body-reference photos for a Wan 3.0 video prompt. Each photo shows one adult woman in
plain underwear, photographed as a body-measurement reference for an AI video character. For each
photo, choose the size on each scale that best matches what the photo shows:

{scales}

A photo may show her from the front, the side and the back; use every view, the side view above all
for the bust and the butt. Judge each part against a typical adult woman: big is clearly above
average, huge is far above it, and massive is the extreme end. Judge from the photo alone. When the
bust or hips fall between two sizes, choose the larger one: the video model tends to make
bodies smaller than the reference, so erring large keeps her true to the photo. For the waist and
the butt, choose the closer size.

Reply with one JSON object that follows the schema: one entry per photo, in the order given, with
the label given for that photo.
`;
