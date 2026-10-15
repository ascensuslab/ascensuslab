This topic introduces prompting techniques and tips for Dreamina Seedance 2.5 (hereafter referred to as Seedance 2.5), helping you generate high-quality videos that match your requirements more efficiently.

# Get the skill

We strongly recommend using the Seedance 2.5 Skill to optimize your prompts.

1. Install it in your local project with NPX:

   ```Bash
   npx --yes skills@latest add \
     " \
     --skill sd25-pe \
     --yes
   ```

2. In an AI chat box, enter `/sd25-pe + your prompt` to start optimizing the prompt.

# Overall introduction

Seedance 2.5 can generate a single video up to **30 seconds** long and accept up to **50 image, audio, and video reference assets** in one request. It provides stronger instruction following, professional video editing and extension controls, and native generation in **more than 10 languages** . These upgrades advance video generation toward production-ready workflows built around **long-form storytelling, rich references, precise editing, and multilingual creation** .

Creative quality also improves significantly. More realistic visuals, lighting, performance, and camera movement make results feel closer to live-action footage. Seedance 2.5 gives professional creators and enterprise teams a faster, more controllable, and more scalable video production workflow.

## Typical multimodal video generation capabilities

> Seedance 2.5 supports flexible combinations of multimodal inputs such as text, images, video and audio. The following table only lists some typical capabilities. You can combine these capabilities in other ways based on your actual scenarios.

|**Task type** |**R2V tasks supported by Seedance 2.5** |**Detailed description of capabilities** |
|---|---|---|
|**Reference** |**Subject reference** - References the subject's appearance identity and/or voice, such as a person, object, scene, or virtual character. |* Subject image reference<br><br>* Subject audio and video reference<br><br>* Subject image + audio reference |
||**Motion reference** - References motion and dynamic information from videos. |* Action/expression/camera movement/creativity/effects, and more<br><br>* Motion + subject reference |
||**3D clay-model reference/rendering** - Uses coarse-grained or fine-grained 3D clay-model videos as motion references and renders them into the target visual style. |* 3D clay-model reference<br><br>* 3D clay-model reference + subject reference<br><br>* 3D clay-model reference + subject reference + scene reference |
||**Style reference** - References the visual style of images or videos. |* Style image/video reference<br><br>* Style image/video reference + subject reference |
||**Audio reference** - References audio information such as music, dialogue, voice, tone, or timbre. |* Audio (music/melody/dialogue/voice) reference<br><br>* Audio + subject reference |
||**Storyboard reference** - References storyboard information such as subjects, composition, actions, plot, and scene progression. |* Storyboard reference<br><br>* Storyboard + subject reference |
||**Keyframe reference** - Uses one or more images as keyframes to generate a video. |* Multiple keyframes reference<br><br>* First/last keyframes reference |
|**First and last frames** |**First-frame/first-and-last-frame video generation** - Generates a video from a single first-frame image or from two images used as the first and last frames. |Strictly control this through `content.role = first_frame/last_frame`. |
|**Editing** |**Video instruction editing** - Uses text instructions to add, remove, or modify visual elements in a video, with support for timestamps to specify when edits should take effect. |* Add: Add subjects, costumes, camera movements, special effects, and more.<br><br>* Modify: Modify the subject, parts of the subject, style, background, color, lighting, material, motion, camera position, and more.<br><br>* Remove: Remove subjects, subtitles, watermarks, and more. |
||**Video editing with reference images** - Uses text instructions plus reference images to add, remove, or modify visual elements in a video, with support for timestamps to specify when edits should take effect. ||
||**Audio editing** - Adds, removes, or modifies audio in video. |* Add: Add vocals, music, sound effects, and more.<br><br>* Modify: Modify vocals, music, sound effects, and more.<br><br>* Remove: Remove vocals, music, sound effects, and more. |
|**Extension** |**Video extension** - Continues the input video forward or backward and can require seamless visual and audio continuity. |* Extend forward/extend backward<br><br>* Extend forward/backward + subject reference |
|**Others** |**One-click video creation** - Generates a short video from multiple images and/or videos, with optional text, stickers, transitions, and other elements. |* One-click video creation from source assets<br><br>* One-click video creation from source assets + reference video |
||**Seamless video transition** - Takes two input videos and generates the missing in-between segment to create a seamless transition. |- |
||**Combined capabilities** - Freely combines the capabilities listed above. |- |

## Task instructions

Seedance 2.5 divides tasks into two categories based on whether the input reference assets lock the properties of the output video. Seedance 2.0 does not make this distinction.

* **Locked:**  The input asset is strictly placed as a segment on the output video timeline. The model output adapts to the input asset, so the output video's aspect ratio, and in some cases its duration, are locked.

* **Unlocked:**  The input asset is used only as a semantic reference, so users can specify the output video's aspect ratio and duration.

### Locked: Editing, first and last frames, and extension

Editing, first-frame or first-and-last-frame generation, and extension automatically lock certain generation parameters based on the input assets and do not support user customization for those parameters. The specific rules are as follows:

|**Task** |**Definition** |**Instructions for output video locking** |**Trigger keywords in prompt** |
|---|---|---|---|
|**Editing** |Edits the visuals or audio of the original video, such as replacing the main subject, adding, removing, or modifying objects, or redrawing and restoring part of the frame. |* **Locks the output video's aspect ratio** , strictly matching the aspect ratio of the video to be edited. The `ratio` parameter must be set to `adaptive`.<br><br>* **Locks the output video's duration** , keeping it *approximately aligned* with the duration of the video to be edited. The `duration` parameter must be set to  **-1** .<br><br>> If multiple input videos are provided, the model determines which video to edit based on the prompt.<br><br>> Due to the model's frame processing mechanism, the output duration may differ slightly from the input, by up to about 0.3 seconds. This only compresses some transition frames; the output content remains *approximately aligned* with the input and stays complete and unchanged.<br><br>> If a video generated by Seedance 2.5 is used as the editing input, the output duration will not differ from the input duration.<br><br><br>* It is recommended to set `output_format` to `mov`. |1. Set `content.role` to `reference_image`, `reference_video`, or `reference_audio`.<br><br>2. **Include at least one editing trigger in the prompt:**  **edit video** , **add** , **insert** , **remove** , **delete** , **modify** , **replace** , **change to** , or similar wording.<br><br>> Add small animals to `@video1`; replace the character in `@video1` with `@image1`; remove the background music from `@video1`. |
|**First frame/first and last frame** |Uses one image as the first frame to generate a video, or two images as the first and last frames. |* **Locks the output video's aspect ratio** , strictly matching the aspect ratio of the first-frame image. The `ratio` parameter must be set to `adaptive`.<br><br>> If the last frame has a different aspect ratio from the first frame, it will be stretched. Use first and last frames with the same aspect ratio.<br><br><br>* **Duration:**  user-defined. |Set `content.role` to `first_frame` or `last_frame`. |
|**Extension** |Extends the original video forward or backward. |* **Locks the output video's aspect ratio** , strictly matching the aspect ratio of the video to be extended. The `ratio` parameter must be set to `adaptive`.<br><br>> If multiple input videos are provided, the model determines which video to extend based on the prompt.<br><br><br>* **Duration:**  user-defined.<br><br>* It is recommended to set `output_format` to `mov`. |1. Set `content.role` to `reference_image`, `reference_video`, or `reference_audio`.<br><br>2. **Include at least one extension trigger in the prompt:**  **extend forward** , **extend backward** , **continue** , **continue from** , **extend the story** , or similar wording.<br><br>> Extend `@video1` backward: the character from `@image1` falls from the sky...; Continue the first 5 seconds of `@video1`: the woman from `@video2` enters the frame and says... |

### Unlocked: Reference tasks, storyboards, and keyframes

In general, reference-based tasks do not lock the output video’s aspect ratio or duration based on the input assets. The following two task types are especially worth noting, as they are also unlocked:

|**R2V capability** |Inference strategy |Illustration | | |
|---|---|---|---|---|
|**Multi-panel storyboard** |* **Generated visuals do not strictly align with the storyboard:**  When you input a multi-panel storyboard, meaning multiple storyboard frames combined into one image, the generated video does not strictly align with the storyboard, such as with specific visual details. The storyboard mainly provides a high-level plot reference.<br><br>* **We recommend using relatively simple line-art storyboards** and using the prompt to fill in information not shown in the storyboard, such as actions, camera movement, style, and other basic information. | | | |
|**Keyframes** |* **Generated visuals align with keyframes:**  Input multiple independent storyboard images, which may include first-frame or last-frame storyboard images, as keyframes. The generated video visuals will align relatively strictly with the input images.<br><br>* **Duration:**  user-defined. |<br><br><br><br> |<br><br> |<br><br> |

# Reference asset input recommendations

Seedance 2.5 supports up to **50 reference assets** per request, including images, audio, and videos. These assets may refer to the same subject or to different subjects, such as characters, animals, props, locations, and more. To make full use of the model's capabilities, we recommend the following when preparing reference assets:

|**Use case** |**Input recommendations** |
|---|---|
|Total reference asset input limits |* **Images:**  Up to 30 images, with resolution up to 4K.<br><br>* **Videos:**  Up to 10 videos, with a combined total duration of no more than 30 seconds.<br><br>* **Audio:**  Up to 10 audio clips, with a combined total duration of no more than 30 seconds. |
|For subject audio/video references, how many subjects are recommended? |**1-5 subjects** generally produce better results. You may try **6-10 subjects** , but stability may decrease and multiple attempts may be needed. |
|For subject audio/video references, what input duration is recommended? |**5-10 seconds** generally works better. Longer inputs may reduce stability, and multiple attempts may be needed. |
|For subject image references, how many subjects are recommended? |**1-8 subjects** generally produce better results. You may try **9-12 subjects** , but stability may decrease and multiple attempts may be needed. |
|What is the difference between subject image inputs from different viewpoints? |* For **1-5 subjects** , both **single-view** and **multi-view** inputs are supported.<br><br>* For **more than 5 subjects** , **single-view** inputs are generally more stable. If multiple viewpoints are needed, it is recommended to split them into separate images from different views, rather than using one image that contains multiple viewpoints. |
|For storyboard references, how many panels are recommended? |* Multi-panel storyboards are currently better suited for **15 panels or fewer** .<br><br>* Stick-figure or line-art storyboards are recommended. Avoid adding text directly on the storyboard. |
|For 3D clay-model references, is coarse-grained or fine-grained modeling recommended? |Simple, coarse-grained 3D clay-model video generally works better as a reference. Use only simple geometric primitives to represent people, objects, animals, and similar subjects. |
|For video editing, what video length is recommended? |Videos within **20 seconds** generally produce better results. Longer videos may reduce stability, and multiple attempts may be needed. |
|For video editing with reference images, how many images are recommended? |**1-5 reference images** generally produce better results. You may try **6-8 reference images** , but stability may decrease and multiple attempts may be needed. |
|For video extension, what format is recommended? |To achieve the best audio-visual continuity, use the `mov` format for both the input and output videos. |

# Prompt writing recommendations

> Treat Seedance 2.5 as a visual content producer, and write structured prompts with a visual storytelling mindset.

## Basic prompting techniques

**`Asset Referencing for R2V`**

Clearly identify each image, video, or audio asset by its upload order and intended purpose, such as which asset represents the subject, voice, action, scene, and so on.

**`One-Sentence Summary`**

Subject + Location + Event + Genre/Style + Camera movement...

**`Detailed Plot Description`**

Shot sequence or timeline: Either format is acceptable. Use timestamps or “Shot N” to divide the video into segments, and describe each segment’s specific visuals, camera movement, actions, dialogue, sound effects, and other details.

Use positive descriptions whenever possible. Negative constraints are supported for subtitles and audio control, such as  **“no subtitles”**  and  **“no BGM.”**

**`Additional Notes`**

Add any visual details that should remain consistent throughout, such as camera angle, camera movement, environment, scene setting, sound, atmosphere, and other recurring elements.

```Plain
Realistic nature documentary style, natural lighting and shadows. On a warm afternoon, on a grassy slope in the forest, a chubby panda cub rolls down the hill.

The panda has fluffy, realistic black-and-white fur, a small round body, and clumsy, adorable movements. The scene is a green forest slope. The ground is covered with grass, moss, clover, soil, small stones, dry branches, and a few small yellow flowers. Tall tree trunks and dense woods are softly blurred in the background. The camera is a low-angle medium-wide shot with a slight handheld feel. The framing remains mostly stable, keeping the panda in frame at all times.

0s-3s: A panda cub lies on a green grassy slope, its body round and chubby. It begins to slowly roll sideways down the slope with clumsy movements, gently bending the grass beneath its body. A light breeze passes through, and sunlight filters through the trees from the upper left, creating dappled light and shadow.

3s-8s: The panda rolls toward the lower right of the frame and gradually comes to a stop, shifting from lying on its side to lying on its belly. Its round face turns toward the camera, and its front paws press into the grass. The panda lies in the foreground grass, adjusts into a comfortable position, slightly raises and lowers its head, and makes a soft little humming sound.

Low camera position, slight handheld feel, subtly following the panda as it moves toward the lower right. Natural depth of field: the foreground grass is slightly blurred, the panda remains clear, and the background forest is softly out of focus. Natural environmental audio only, including wind, rustling grass, and the soft plop of the panda rolling. The overall mood is warm, realistic, and natural.
```

### Reference tasks (multi-asset mapping)

As the number of reference assets increases, **the mapping and reference relationships between assets become especially important** . The numbering should correspond to the upload order of the assets, such as **Image 1 / Video 1 / Audio 1** , and each asset should be explicitly bound in the text prompt. **It is not recommended to provide mapping information only inside the image itself.**  For example, avoid writing "John" on the protagonist's image and then simply saying "John is at school..." in the prompt, as this can easily cause character confusion or duplication.

* For multiple subjects, list the mapping relationships one by one. When there are many characters, use a list to avoid confusion.

   * Example 1:  *"The knight in Image 1"*

   * Example 2:  *"Images 1-2 are Character 1 and correspond to Audio 1; Images 3-4 are Character 2 and correspond to Audio 2."*

   * Example 3:  *"Image 1 depicts the protagonist John and uses the voice timbre from Audio 1."*

* Specify the role of each reference asset clearly, including **what it should be used as a reference for** . If only part of an asset should be referenced, clearly state **which part** should be used.

   * Example 1:  *"Refer to the action of casting the spell in Video 1 and the wrap-around camera movement in Video 2."*

   * Example 2:  *"Refer to Image 1 for lighting and filters."*

* When the reference asset itself is sufficiently accurate, simply state that it should be referenced and avoid repeatedly describing the scene in detail.

   * Example:  *"Strictly refer to the actions and camera movements in Video 1, and keep the sequence consistent with the video."*  There is no need to describe details such as raising a hand, turning around, or having the camera slowly orbit.

### Editing tasks

Clarify the scope and content to be modified. Timestamps can be used for partial edits. Whenever possible, describe how the content should change from **A to B** .

* Example 1:  *"Only edit the man's dialogue in Video 1: change it to 'Don't come over here,' and adjust the accent to an American English accent..."*

* Example 2:  *"Change the man's action from drinking coffee to mopping the floor from 4-6 seconds in Video 1, and leave the rest of the content unchanged."*

* Example 3:  *"Editing task: Replace the Asian woman on the right in Video 1 with the Latina woman from Image 1."*

### First and last frames

* Prioritize setting the image role through parameters as `first_frame` or `last_frame`. Note that this method locks the output video's aspect ratio, strictly aligning it with the user-provided first-frame image.

* The role can also be set as `reference_image`, with the specific images designated in the prompt as the first and last frames. Note that this method does not lock the output video's aspect ratio. The generated video will be similar to the first-frame and last-frame reference images, but may not match them exactly.

   * Example 1:  *"Image 1 is the first frame."*

   * Example 2:  *"Image 3 is the first frame, and Image 5 is the last frame."*

### Timestamps

Timestamps can help clarify the progression of the story. Use **1-second intervals** as the basic unit:

* If too little plot is specified within a given time range, the model may improvise more freely.

* If too much content is packed into a given time range, the result may contain excessive cuts or omit parts of the plot. Make sure the duration allocation is reasonable.

* It is not recommended to use timestamps to control high-frequency actions, such as "shake your head three times per second."

Supported time-control methods:

* Clear time intervals. Pay attention to timeline continuity and avoid gaps such as "0-3s... 5-6s...".

   * Example 1:  *"0-3 seconds...3-7 seconds...7-15 seconds"*

   * Example 2:  *"[1s-4s]....[4s-8s]....[8s-12s]"*

* Time-point control.

   * Example 1:  *"Quick left sideways transition at the 5-second mark."*

   * Example 2:  *"At the 2-second mark, a burst of golden lightning descends from the top of the frame..."*

* Relative time control.

   * Example 1:  *"John stands there blankly. After 3 seconds, everyone around him shakes their head."*

   * Example 2:  *"The frame freezes for 1 second after the main character presses the shutter."*

### Negative control

* Supports negative control for subtitles.

   * Example 1:  *"Do not add subtitles."*

   * Example 2:  *"No subtitles."*

* Supports negative audio control for finer dimensions, including sound effects, background music (BGM), and dialogue.

   * Example 1:  *"No BGM; generate only environmental sounds and action sounds."*

   * Example 2:  *"No audio."*

## Advanced prompting techniques

### Camera language

* Basic camera and shot terms can be written directly, such as shot size (extreme wide shot/wide shot/medium shot/medium close-up/close-up), camera movement (push in/pull out/pan/track/follow/orbit/dive/pull back/tilt up/handheld shake), and camera angle (low angle/overhead shot/first-person perspective).

* Common camera techniques can also be written directly, such as one-shot/long take, Hitchcock zoom/dolly zoom, aerial perspective, FPV, bullet time, handheld shot, and speed ramp.

* For overly niche or technical terms, convert them into [term + descriptive explanation].

   * Example:  *"Rack focus: the focus shifts smoothly; the trees that were originally clear in the foreground become blurred, while the character in the background gradually becomes clear."*

* For transition shots, clearly specify both the trigger point and the transition method. Whenever possible, include both the transition timing and method.

   * Example:  *"At the 5-second mark, the camera quickly transitions leftward using a left wipe combined with a natural dissolve."*

### Action and expression descriptions

* **Actions:**  Give priority to general descriptions, such as "doing several sets of high-knee raises and somersaults" or "both sides engaging in close combat." Only write specific details for a few memorable actions, and avoid repeating the same actions.

* **Expressions:**  Use descriptive sentences and reduce the use of idioms.

### 3D clay-model reference/rendering

* In the prompt, clearly state which elements of the 3D clay-model video should be referenced.

   * Example 1: If the video does not contain lighting changes and you only want to reference camera movement and motion, write:  *"Refer to the camera movement and motion in [Video 1]..."*

   * Example 2: If the video includes lighting changes that should also be referenced, write:  *"Refer to the lighting changes, camera movement, and motion in [Video 1]..."*

* If reference images are also provided, clearly specify the mapping between the reference images and the 3D clay-model video.

   * Example:  *"Map the man in gray clothing from [Image 1] to the red model in [Video 1], and replace the green model 2 in [Video 1] with the red-haired girl from [Video 2]."*

* Even when a 3D clay-model video is provided, describe the desired generated video content in detail for better results. Make sure the text description is consistent with the 3D clay-model video. For subjects without additional image or video references, describe the subject's appearance and key features in detail.

Example prompt:

*Refer to [Video 1] for the lighting direction and lighting changes, camera movement, character positions, music, sound effects, and visual rhythm to generate an animated scene.*

*Replace the pink model in [Video 1] with Hina Amano from [Image 3], and replace the gray model in [Video 1] with Hodaka Morishima from [Image 2]. Use the rooftop and sky from [Image 1] as the full background scene.*

*First, Hina Amano clasps her hands together and closes her eyes in prayer. Sunlight gradually illuminates her face and the distant buildings from the upper left of the frame. As the shot changes, Hodaka Morishima says "あっ?" with slight surprise. He turns toward the right side of the frame, leans back in surprise, and looks at the sunlight shining from the upper right. The light spreads from the lower left of the ground toward the upper right, illuminating the boy's clothing. Then the shot switches to a wide view referencing [Image 1]. The two protagonists stand with their backs to the camera. The boy spreads his arms and says "Ah~" in surprise, while the girl maintains her praying pose.*

*Japanese animation style inspired by Makoto Shinkai. The lighting should evoke sunlight breaking through clouds, and the overall atmosphere should feel hopeful and emotional. The character appearances must strictly reference [Image 2] and [Image 3], remain consistent throughout the video, and avoid face changes. Keep the original audio unchanged. High image quality, rich details, stable motion, and smooth visuals.*

### Multi-panel storyboards

* **Avoid using too many panels:**  Multi-panel storyboards are currently better suited for **15 panels or fewer** . Too many panels in a single input, such as an 18-panel storyboard, can lead to still frames or incorrect sequence order. Storyboards also constrain the model's creative output, so make sure the storyboard is accurate and logically structured.

* **Avoid noisy or over-sharpened storyboards:**  Do not use cluttered, over-sharpened AI-generated storyboards directly, and avoid adding too much text to the storyboard image.

   Examples of unsuitable multi-panel storyboards:

   Not recommended

   Not recommended

* **Avoid inconsistencies in the prompt:**  Make sure the prompt does not contain contradictions or unreasonable camera movement and motion design.

* **Storyboard panels are not strictly aligned with the final video:**  A multi-panel storyboard will not be followed exactly frame by frame, and the generated video retains a degree of autonomy. If strict alignment is required, use the multi-keyframe reference method.

* **Use stick-figure or line-art storyboards [recommended]:**  Use relatively simple line-art storyboards and control generation through the prompt:

   * Step 1: Clearly state the mapping relationships of the reference assets.

   * Step 2: Write an overall story summary.

   * Step 3: Fully describe the plot according to the storyboard, and at minimum fill in information not shown in the storyboard. You may use timestamps to clarify the story logic.

   Line-art storyboard example:

   ```Plain
   Visual Style: Domestic realistic short drama, shot on Arri Alexa Mini LF, 35 mm cinema lens, cinematic realistic lighting, indoor night scene with snow-falling night view outside the window, film grain, authentic skin texture, natural lifelike performance, subtle micro-expressions, real adult facial bone structure and facial features, no excessive beautification or skin smoothing.
   Asset Bindings: Storyboard @Image1, bedroom @Image2, Li Tian @Image3, Li Qian @Image4, book *Happy Times* @Image5.
   Shot 1: [Wide shot, locked-off camera, eye-level, rule-of-thirds composition] Room on a snowy winter night. In front of floor-to-ceiling windows, a man stands sideways with both hands in his pockets, gazing out at falling snow. A young girl stands beside him, watching the man quietly. Calm and restrained atmosphere. Snowflakes keep drifting against the glass window.
   Shot 2: [Medium shot, over-the-shoulder shot] The girl's back serves as foreground. The man turns his head and looks gently toward the girl. The girl bows her head slightly in silence. Snow keeps falling outside the window.
   Shot 3: [Medium close-up, diagonal composition] The man holds the book *Happy Times* and extends it slowly. The young girl raises her hands to receive the book.
   Shot 4: [Close-up on the girl's face, central composition] The girl clutches the book tight against her chest. Her eyes turn red, teardrops roll slowly down her cheeks with a sorrowful look.
   Shot 5: [Close-up on the man's face, oblique composition] The man wears a soft faint smile, gazing quietly at the tearful girl with melancholy in his eyes.
   Shot 6: [Wide shot, locked-off camera] The girl turns and walks slowly out of frame. Only the man remains standing alone by the window, hands in pockets, staring out into the blowing snow. The room feels empty and still.
   ```

* **Concept storyboard usage:**  If the storyboard is a concept storyboard or keyframe design, the prompt can be simplified.

   * Example:  *"Construct a complete story plot according to the storyboard sequence, and use the shots in a reasonable and coherent way."*

### Keyframe reference

When the video must strictly follow the storyboard, use **keyframe references** . Input each storyboard as an independent reference image in order, and state in the first sentence of the prompt:  **"Use Images X to X in order as keyframes."**

* Example:  **"Use Images 1 to 7 in order as keyframes.**  In a sea of clouds and mountains, blue-and-pink long-tailed spirit fish soar through the air. The camera slowly moves toward an ancient town built into the mountainside, focusing on the ancient pagoda at the top of the mountain. The scene then enters an elegant Chinese-style hall, where the spirit fish flies in through the window, lands in the round pool at the center of the hall, and swims leisurely. Finally, the perspective cuts to a dark ancient temple, where an old monk with a white beard stands with his back to the camera, quietly gazing at a huge framed painting. Inside the painting are the hall and the spirit fish swimming in the pond. The overall style is a new Chinese Ukiyo-e illustration."

## Differences from Seedance 2.0

1. **Timestamp support:**  Seedance 2.0 does not respond to timestamps and only responds to shot numbers, while Seedance 2.5 supports integer-second timestamps.

2. **Multi-view image support:**  Seedance 2.0 does not recommend using multi-view images as subject references, while Seedance 2.5 supports them.

3. **Flexible aspect ratios:**  Seedance 2.0 only supports six fixed output aspect ratios, while Seedance 2.5 can support any output aspect ratio between  **[0.4, 2.5]**  by controlling the input assets.

4. **Improved V2V quality:**  Seedance 2.5 supports `MOV` output, which better preserves color consistency, brightness consistency, and audio-visual consistency in extension and editing tasks.

## Official multi-asset examples (curated)

Three official prompts, verbatim, kept for their SHAPE — how many assets one job binds, how each is cited by upload order, and how a video is scoped to what it supplies. Match the structure, not the content.

### 1 image + 6 videos — seedance-2.5.md, "Key capabilities > Up to 50 omni reference assets" (the API sample's prompt)

A bright, colorful advertising-film style with fruit-flavored cookies as the main subject, including four flavors: strawberry, apple, grape, and orange. The strawberry flavor refers to @Image1. The cookies and corresponding fruits are arranged in strongly ordered geometric arrays. The overall image is clean, premium, and strongly rhythmic. The opening quickly builds visual focus on the fruit, referring to the composition of @Video1, with the music downbeat cutting in. Then cookies of different flavors are arranged neatly, cutting to close-ups, referring to the motion and camera movement of @Video2. In the climax, one cookie is snapped in half and instantly enters slow motion. The fruit-flavored filling bursts open, crumbs fly, and the juicy texture and granular impact are amplified, referring to the impact of @Video3. A horizontal array creates a rhythmic parabolic motion, referring to the movement in @Video4, highlighting ordered beauty and product variety. It then quickly returns to fast-paced editing. At the end, the English text "One bite of crispness, a heart full of delight" appears through rapid word-by-word cuts, paired with strong rhythmic text motion and product freeze frames, referring to @Video5. The final brand moment resolves as the cookies and fruits scatter outward, referring to @Video6. The image is filled with a young, energetic, delicious, and shareable advertising atmosphere.

### 1 clay-model video + 10 keyframe images, 30 s — seedance-2.5-prompt-guide.md, "Prompt examples > Reference-to-video > Coarse-grained 3D clay-model video" (`<video1>` / `<Npic>` are the guide's placeholders; a real prompt writes @Video 1 / @Image N)

Use the 3D clay-model reference video `<video1>` as the only reference for the entire video's camera movement, shot rhythm, shot-size changes, subject motion trajectory, and camera blocking. Strictly preserve the shot order, camera position changes, movement patterns, and pacing of the 3D clay-model video. Do not change the shot structure, add new shots, or alter the subject's motion logic.

Using the keyframe reference images for each stage, generate a 30-second high-quality 3D animated short film. The overall style should be dreamy, fairytale-like, warm, and full of childlike fantasy. The character's appearance should remain consistent with the keyframes for each stage. Do not change the character design. The character's facial expressions and emotions should change naturally with the scene.

* 0-3s (first-frame reference: `<2pic>`): The shot starts from an overhead wide view and slowly pushes in toward a little girl on the floor. The girl sits on the carpet in her room, playing with a toy airplane. She stands up, turns left, and forcefully swings her right hand to launch the airplane. The toy airplane flies in an arc from left to right into the foreground. The sound gradually transitions from the sound of throwing a paper airplane into the engine sound of a real animated airplane, accompanied by gentle, soothing, cheerful background music.

* 3-5s (reference: `<3pic>`): The airplane flies from left to right through hanging star decorations in the room. The girl rides the airplane into a fantasy sky. A flock of birds flies across the foreground, creating a natural transition. The camera continues side-following and rotating.

* 5-8s (reference: `<4pic>`): The camera continues side-following and orbiting around the little girl. Throughout this segment, the girl keeps piloting the small airplane through a sea of sunset clouds. Around her, a flock of strange birds and giant mythic birds fly alongside her. The white dragon from the reference image swims forward through the air, a winged horse spreads its wings and flies, and a flying whale calls out. Floating islands appear in the background.

* 8-10s (reference: `<5pic>`): The camera orbits to the back of the airplane. The airplane slowly dives toward the sea surface. The girl falls into the water, creating many bubbles in the frame. She swims toward the deep sea, now wearing a bubble-shaped oxygen helmet.

* 10-19s (references: `<6pic>`, `<7pic>`): The girl continues swimming deeper into the ocean. Suddenly, a manta ray swims into frame and carries the girl forward. The camera continues following the manta ray and the girl as they travel through a dazzling underwater world. The girl looks amazed by the beautiful underwater scenery. The camera keeps pushing forward, revealing a huge space-time rift ahead. The area around the rift looks like broken mirrors, while inside the rift is a brilliant cosmic galaxy. The girl feels a little frightened, but is eventually pulled into the space-time rift and arrives in a fantasy universe.

* 19-23s (reference: `<8pic>`): The girl bursts out of the space-time rift into the fantasy universe, and her outfit changes into the spacesuit shown in the keyframe. Wearing the spacesuit, she jumps from one planet to another. She reaches out, leaps forward, and catches a glowing star. The frame freezes.

* 23-24s (reference: `<9pic>`): In the foreground, the girl and the planets begin to flip forward, gradually transforming and disappearing. In the background, the overhead view of the bedroom from the opening scene (reference: `<1pic>`) slowly fades in.

* 24-28s (reference: `<9pic>`): The overhead camera continues pushing in. The girl lies asleep on the carpet, still holding the star-catching pose with her hand. A toy airplane and a space-themed picture book lie beside her. Her Asian father enters the frame from the lower left and gently covers her with a blanket. The lighting slowly shifts from warm dusk light to cool moonlight at night.

* 28-30s (reference: `<10pic>`): The camera continues pushing in toward the picture book. The father enters the frame and gently closes the picture book on the floor with his right hand. The final frame freezes on the picture book.

Overall requirements: All visuals should reference the corresponding keyframes. The 3D clay-model video should only be used as a reference for camera movement, camera motion, shot rhythm, camera blocking, and character animation. Do not reference its visual content. The long-take transitions should feel natural and smooth. Actions should remain continuous, and character proportions and movement should remain consistent. Generate a 30-second video in a 16:9 widescreen format.

### 3 images + 1 video + 1 audio, Seedance 2.0 — seedance-2.0-prompt-guide.md, "6. Cases > Example 2: Ancient-style cliff confrontation"

Use the woman in red from @Image 1 as the female lead, use the woman in black from @Image 2 as the opponent, use the cliff and bamboo forest environment in @Image 3 as the scene reference, refer to the overall camera movement and action rhythm in @Video 1, and synchronize the background sound effects with @Audio 1.

**Shot 1**: At dusk, the camera slowly pushes in from a side medium shot of **woman in red @Image 1**. She stands at the edge of the cliff and lifts a wine flask to drink. Her sleeves and robe hem sway gently in the mountain wind. The camera circles halfway around her, moving from the front to her back. In the distance, a figure in black is faintly visible in the bamboo forest.

**Shot 2**: The camera zooms and fades into a long shot. From a drone perspective, it overlooks the entire cliff and bamboo forest. The two characters stand at opposite ends of the cliff. The mountain wind lifts their robe hems and dust, and the rhythm slightly accelerates with the drum beats.

**Shot 3**: The camera cuts back to a ground-level close shot. The two slowly draw their swords and face off. **Woman in red @Image 1** shifts from a careless expression to a cold gaze. **Woman in black @Image 2** looks determined, and the sword tip trembles slightly. The camera steadily follows the two as they circle each other, finally freezing on a close-up of the instant before the two swords meet.

The overall visual style should feel like a cinematic wuxia world in misty rain, with cool tones, low saturation, a film-grain texture, and rich light-and-shadow layers. The characters’ faces and body proportions remain stable without deformation. Movements are continuous and natural, not stiff, with no clipping or stutter.
