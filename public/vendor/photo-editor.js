/* Ascensus — Photo editor (shared module).
 *
 * ONE editor for the Content Tracker AND the CRM (Adam, 2026-10-20 : « un image
 * editor inclus directement sur le CRM… qui permet de modifier les photos du
 * Content Tracker… la photo modifiée remplacera la photo originale si on le
 * souhaite… accessible depuis le CRM, pas seulement depuis le Content Tracker »).
 * Canonical copy lives here (Content Tracker hosting); the CRM loads it from
 * https://app.ascensusagency.com/photo-editor.js — same pattern as script-editor.js.
 *
 * Non-destructive: the editor works on a RECIPE (crop, rotation, straighten,
 * adjustments, filter, texts) rendered by WebGL2 on the full-resolution photo.
 * The recipe is saved with the edited photo so a later edit starts again from
 * the original with every setting still adjustable.
 *
 *   AscPhotoEditor.open({
 *     source: Blob | { url } | Promise, // the photo to edit (the ORIGINAL when re-editing)
 *     preview: url,                    // optional: image shown AT ONCE while the photo loads
 *     prepare: Promise<{ source, name, mime, recipe, note, targets }>,
 *                                      // optional: what the host still fetches (server
 *                                      // call) — the editor opens without waiting for it
 *     name: 'IMG_1234.jpg', mime,      // used for the export format and the file name
 *     recipe,                          // optional: settings of a previous edit
 *     note,                            // optional: line shown under the title
 *     lang: 'en' | 'fr',
 *     targets: [{ id, label, hint }],  // the Save menu ('download' is handled here)
 *     onSave: async (targetId, out, ui) => ({ message })
 *     onSaveStart: (targetId) => void      // optional: called when a save starts, before the render
 *        out = { blob, mime, ext, name, width, height, recipe, thumb }   thumb = JPEG data URL, 360 px wide
 *        ui.progress(text) updates the busy label; throw to show an error and stay open.
 *   }) -> Promise<{ target, result } | null>
 *
 *   AscPhotoEditor.mount({            // ASCENSUS LAB PATCH (LE2, 2026-12-05) — the editor EMBEDDED in a host's frame:
 *     stage: HTMLElement,              // the photo + its gestures go here (sized by the host)
 *     panel: HTMLElement,              // the tool tabs + panels go here (no title bar, no Save menu, no own dialogs)
 *     tools: ['retouch', 'body', 'reshape'],  // the tabs offered (any of crop, adjust, filters, text, retouch, body, reshape)
 *     pad: 0,                          // the photo's margin in the stage (default: open()'s 28 / 14)
 *     source / preview / prepare / name / mime / recipe / lang,   // as open()
 *     onChange: (state) => void,       // { ready, dirty, canUndo, canRedo, comparing, error }
 *   }) -> { undo, redo, reset, compare(on), export(): Promise<out>, saved(), destroy() }
 *   The host owns the keys (Esc, ⌘Z) and the frame; the module keeps \\ (hold = before) and Space + drag (pan).
 *
 * Text styles are the Content Tracker's « Text on the video » ones (zedDrawLayer /
 * zedDrawSnap, public/index.html): Classic / Box / Soft in Roboto Condensed 600,
 * Snap = translucent full-width band measured on a 9:16 screen.
 */
(function () {
  'use strict';
  if (window.AscPhotoEditor) return;

  var VERSION = 1;

  // ---------------------------------------------------------------------------
  // Texts
  // ---------------------------------------------------------------------------
  var STR = {
    en: {
      title: 'Photo editor', close: 'Close', undo: 'Undo', redo: 'Redo', compare: 'Hold to compare', save: 'Save', saving: 'Saving…',
      // Infobulles (Adam, 2026-10-21 : « plus rapides et en mieux » que celles du navigateur).
      tip_compare2: 'Shows the original while held', tip_clip2: 'Apply these settings to other photos', tip_save2: 'Choose how to save the edited photo',
      tt_crop: 'Crop, rotate and straighten', tt_adjust: 'Light, colour and detail', tt_filters: 'Ready-made looks, with their strength',
      tt_text: 'Text on the photo, in the Content Tracker styles', tt_retouch: 'Skin: smoothing, spots, teeth, dark circles, eyes',
      tt_body: 'Reshape the body with sliders: waist, hips, legs…', tt_reshape: 'Push, enlarge or shrink by hand — and protect the background',
      txd_none: 'No skin effect', txd_natural: 'Light smoothing, the skin texture stays', txd_creamy: 'Soft, even skin', txd_dewy: 'Fresh glow on the high points', txd_velvet: 'Matte, smooth finish',
      rendering: 'Preparing the photo…', loading: 'Loading the photo…', loadingFull: 'Loading full quality…', loadFail: 'This photo can\'t be opened in this browser.', heic: 'HEIC photo: open it in Safari, or convert it to JPEG first.',
      noGl: 'This browser can\'t run the photo editor (WebGL 2 needed).',
      tCrop: 'Crop', tAdjust: 'Adjust', tFilters: 'Filters', tText: 'Text',
      aOriginal: 'Original', aFree: 'Free', aOfBanner: 'OF banner', aOfBannerTip: 'OnlyFans banner. Inside the dashed lines = what phones show.', rotate: 'Rotate', flipH: 'Flip ↔', flipV: 'Flip ↕', straighten: 'Straighten', resetCrop: 'Reset crop',
      brightness: 'Brightness', contrast: 'Contrast', highlights: 'Highlights', shadows: 'Shadows', saturation: 'Saturation', vibrance: 'Vibrance',
      warmth: 'Warmth', tint: 'Tint', sharpen: 'Sharpen', vignette: 'Vignette', grain: 'Grain', fade: 'Fade', resetAll: 'Reset all', resetHint: 'Double-click a name to reset it', resetHintTouch: 'Double-tap a name to reset it',
      amount: 'Amount', addText: '+ Add text', emojiFail: "The Apple emojis couldn't load (network) — try again in a moment.", textPh: 'Type your text', textHint: 'Drag the text on the photo to move it.', noText: 'Add a text, then drag it where you want it.',
      sClassic: 'Classic', sBox: 'Box', sSoft: 'Soft', sSnap: 'Snap', size: 'Size', del: 'Delete text', alignL: 'Left', alignC: 'Center', alignR: 'Right',
      unsavedTitle: 'Leave without saving?', unsavedMsg: 'Your changes to this photo will be lost.', leave: 'Leave', stay: 'Keep editing',
      download: 'Download', saved: 'Saved', saveFail: 'Save failed: {e}', tooBig: 'Very large photo: exported at {w}×{h}.',
      f_none: 'Original', f_vivid: 'Vivid', f_warm: 'Warm', f_cool: 'Cool', f_golden: 'Golden', f_film: 'Film', f_soft: 'Soft', f_rose: 'Rosé',
      f_moody: 'Moody', f_summer: 'Summer', f_fade: 'Faded', f_mono: 'Mono', f_noir: 'Noir',
      edits: 'Copy or paste edits', copyEdits: 'Copy edits', pasteEdits: 'Paste edits', pAdjust: 'Adjustments', pFilter: 'Filter', pCrop: 'Crop & rotation', pText: 'Texts',
      copyBtn: 'Copy', copied: 'Edits copied', pasted: 'Edits pasted', nothingToCopy: 'No edits on this photo yet.', clipEmpty: 'Nothing copied yet: copy the edits of a photo first.', clipFrom: 'Copied from {name}',
      cFilter: '{f} filter', cAdj1: '1 adjustment', cAdjN: '{n} adjustments', cCrop: 'Crop {a}', cText1: '1 text', cTextN: '{n} texts',
      tRetouch: 'Retouch', tBody: 'Body', tReshape: 'Reshape', pRetouch: 'Skin retouch', pBody: 'Body', cRetouch: 'Skin {t}', cBody1: '1 body edit', cBodyN: '{n} body edits',
      presets: 'Presets', presetOff: 'Off', zones: 'Zones', fineTune: 'Fine-tune',
      bps_natural: 'Subtle, flattering', bps_curvy: 'Hourglass', bps_slim: 'Slimmer all over',
      txs_natural: 'Light smoothing', txs_creamy: 'Soft, even', txs_dewy: 'Fresh glow', txs_velvet: 'Matte finish',
      skinAuto: 'Skin', tx_none: 'Off', tx_natural: 'Natural', tx_creamy: 'Creamy', tx_dewy: 'Dewy', tx_velvet: 'Velvet',
      smooth: 'Smooth', conceal: 'Conceal', glow: 'Glow', skinBright: 'Brighten', brushes: 'Brushes',
      b_heal: 'Heal', b_smooth: 'Smooth', b_teeth: 'Teeth', b_circles: 'Dark circles', b_eyes: 'Eyes', b_erase: 'Eraser',
      h_heal: 'Tap each spot or pimple to remove it.', h_smooth: 'Paint where the skin should be smoother.', h_teeth: 'Paint over the teeth to whiten them.',
      h_circles: 'Paint under the eyes to lift dark circles.', h_eyes: 'Paint over the eyes to brighten them.', h_erase: 'Paint to remove the brush effects.',
      brush: 'Brush size', strength: 'Strength', skinDetecting: 'Detecting the skin…', skinOk: 'Skin detected — the effects stay on the skin.', skinColor: 'Skin found by colour (the model could not load).',
      bodyDetecting: 'Detecting the body…', bodyOk: 'Body detected — move a slider.', bodyNone: 'No body found on this photo. Use Reshape to edit by hand.', bodyFail: 'Body detection could not load. Check the connection and reopen the tab.',
      bd_waist: 'Waist', bd_hips: 'Hips', bd_breasts: 'Breasts', bd_belly: 'Belly', bd_shoulders: 'Shoulders', bd_arms: 'Arms', bd_head: 'Head', bd_legs: 'Legs',
      lo_waist: 'wider', hi_waist: 'slimmer', lo_hips: 'narrower', hi_hips: 'wider', lo_breasts: 'smaller', hi_breasts: 'bigger', lo_belly: 'rounder', hi_belly: 'flatter',
      lo_shoulders: 'wider', hi_shoulders: 'narrower', lo_arms: 'thicker', hi_arms: 'slimmer', lo_head: 'bigger', hi_head: 'smaller', lo_legs: 'shorter', hi_legs: 'longer',
      bd_thighs: 'Thighs', lo_thighs: 'fuller', hi_thighs: 'slimmer', bd_neck: 'Neck', lo_neck: 'shorter', hi_neck: 'longer', bdt_neck: 'A longer, slender neck — the photo keeps its exact size', bp_natural: '✨ Natural', bp_curvy: 'Curvy', bp_slim: 'Slim',
      bpt_natural: 'A natural, flattering mix in one tap — tap again to undo', bpt_curvy: 'Hourglass: a slimmer waist, rounder hips and bust', bpt_slim: 'Slimmer all over: waist, belly, thighs, arms — longer legs',
      bodyOkView: 'Body detected ({v}) — move a slider.', bodyView_front: 'front view', bodyView_side: 'side view', bodyView_back: 'back view',
      legsNeedFeet: 'Longer legs needs standing legs, knees in the photo (not kneeling or sitting).',
      backNoFront: 'Seen from behind: the bust and the belly are not in the photo.',
      bdt_waist: 'An hourglass waist — arms resting on it follow', bdt_hips: 'Rounder hips — in a side view, the curve', bdt_breasts: 'Bust size', bdt_belly: 'A flatter stomach',
      bdt_thighs: 'Slimmer thighs, from the outside', bdt_arms: 'Slimmer arms — elbows keep their shape', bdt_shoulders: 'Narrower or broader shoulders', bdt_legs: 'Longer legs — the photo keeps its exact size', bdt_head: 'A smaller or bigger head, the neck stays attached',
      resetBody: 'Reset body', resetReshape: 'Reset reshape', resetRetouch: 'Reset retouch',
      w_push: 'Reshape', w_detail: 'Detail', w_bloat: 'Bloat', w_shrink: 'Shrink', w_restore: 'Restore', w_protect: 'Protect', w_unprotect: 'Unprotect',
      hw_push: 'Drag to push the shape (a waist, a curve).', hw_detail: 'Small precise pushes for details.', hw_bloat: 'Press and hold to enlarge.', hw_shrink: 'Press and hold to shrink.',
      hw_restore: 'Paint to bring the original shape back.', hw_protect: 'Paint the areas that must never move (walls, door frames, the background).', hw_unprotect: 'Paint to release protected areas.',
      showProtect: 'Show protected areas', zoomHint: 'Zoom: pinch, or scroll with Ctrl / ⌘. Move around: two fingers, or Space + drag.', fit: 'Fit',
    },
    fr: {
      title: 'Éditeur photo', close: 'Fermer', undo: 'Annuler', redo: 'Rétablir', compare: 'Maintenir pour comparer', save: 'Enregistrer', saving: 'Enregistrement…',
      tip_compare2: 'Montre l\'original tant que tu maintiens', tip_clip2: 'Appliquer ces réglages à d\'autres photos', tip_save2: 'Choisir comment enregistrer la photo retouchée',
      tt_crop: 'Recadrer, pivoter et redresser', tt_adjust: 'Lumière, couleurs et détails', tt_filters: 'Looks prêts à l\'emploi, avec leur intensité',
      tt_text: 'Texte sur la photo, aux styles du Content Tracker', tt_retouch: 'Peau : lissage, boutons, dents, cernes, yeux',
      tt_body: 'Affiner la silhouette avec des curseurs : taille, hanches, jambes…', tt_reshape: 'Pousser, gonfler ou rétrécir à la main — et protéger le décor',
      txd_none: 'Aucun effet sur la peau', txd_natural: 'Lissage léger, le grain de peau reste', txd_creamy: 'Peau douce et unifiée', txd_dewy: 'Éclat frais sur les reliefs', txd_velvet: 'Fini mat et velouté',
      rendering: 'Préparation de la photo…', loading: 'Chargement de la photo…', loadingFull: 'Chargement en pleine qualité…', loadFail: 'Cette photo ne s\'ouvre pas dans ce navigateur.', heic: 'Photo HEIC : ouvre-la dans Safari, ou convertis-la d\'abord en JPEG.',
      noGl: 'Ce navigateur ne peut pas faire tourner l\'éditeur photo (WebGL 2 nécessaire).',
      tCrop: 'Recadrer', tAdjust: 'Réglages', tFilters: 'Filtres', tText: 'Texte',
      aOriginal: 'Original', aFree: 'Libre', aOfBanner: 'Bannière OF', aOfBannerTip: 'Bannière OnlyFans. Entre les pointillés = ce que voient les téléphones.', rotate: 'Pivoter', flipH: 'Miroir ↔', flipV: 'Miroir ↕', straighten: 'Redresser', resetCrop: 'Réinitialiser le cadrage',
      brightness: 'Luminosité', contrast: 'Contraste', highlights: 'Hautes lumières', shadows: 'Ombres', saturation: 'Saturation', vibrance: 'Vibrance',
      warmth: 'Chaleur', tint: 'Teinte', sharpen: 'Netteté', vignette: 'Vignette', grain: 'Grain', fade: 'Délavé', resetAll: 'Tout réinitialiser', resetHint: 'Double-clic sur un nom pour le remettre à zéro', resetHintTouch: 'Touche deux fois un nom pour le remettre à zéro',
      amount: 'Intensité', addText: '+ Ajouter un texte', emojiFail: 'Les émojis Apple ne se sont pas chargés (réseau) — réessaie dans un instant.', textPh: 'Écris ton texte', textHint: 'Fais glisser le texte sur la photo pour le déplacer.', noText: 'Ajoute un texte, puis fais-le glisser où tu veux.',
      sClassic: 'Classique', sBox: 'Fond', sSoft: 'Doux', sSnap: 'Snap', size: 'Taille', del: 'Supprimer le texte', alignL: 'Gauche', alignC: 'Centre', alignR: 'Droite',
      unsavedTitle: 'Quitter sans enregistrer ?', unsavedMsg: 'Tes modifications sur cette photo seront perdues.', leave: 'Quitter', stay: 'Continuer',
      download: 'Télécharger', saved: 'Enregistré', saveFail: 'Échec de l\'enregistrement : {e}', tooBig: 'Photo très grande : exportée en {w}×{h}.',
      f_none: 'Original', f_vivid: 'Éclatant', f_warm: 'Chaud', f_cool: 'Froid', f_golden: 'Doré', f_film: 'Film', f_soft: 'Doux', f_rose: 'Rosé',
      f_moody: 'Sombre', f_summer: 'Été', f_fade: 'Délavé', f_mono: 'Mono', f_noir: 'Noir',
      edits: 'Copier ou coller des retouches', copyEdits: 'Copier les retouches', pasteEdits: 'Coller les retouches', pAdjust: 'Réglages', pFilter: 'Filtre', pCrop: 'Recadrage et rotation', pText: 'Textes',
      copyBtn: 'Copier', copied: 'Retouches copiées', pasted: 'Retouches collées', nothingToCopy: 'Aucune retouche sur cette photo pour l\'instant.', clipEmpty: 'Rien de copié pour l\'instant : copie d\'abord les retouches d\'une photo.', clipFrom: 'Copiées depuis {name}',
      cFilter: 'Filtre {f}', cAdj1: '1 réglage', cAdjN: '{n} réglages', cCrop: 'Recadrage {a}', cText1: '1 texte', cTextN: '{n} textes',
      tRetouch: 'Retouche', tBody: 'Corps', tReshape: 'Remodeler', pRetouch: 'Retouche de la peau', pBody: 'Corps', cRetouch: 'Peau {t}', cBody1: '1 retouche du corps', cBodyN: '{n} retouches du corps',
      presets: 'Préréglages', presetOff: 'Aucun', zones: 'Zones', fineTune: 'Réglages fins',
      bps_natural: 'Subtil, flatteur', bps_curvy: 'Sablier', bps_slim: 'Plus fine partout',
      txs_natural: 'Lissage léger', txs_creamy: 'Douce, unifiée', txs_dewy: 'Éclat frais', txs_velvet: 'Fini mat',
      skinAuto: 'Peau', tx_none: 'Aucune', tx_natural: 'Naturel', tx_creamy: 'Crémeux', tx_dewy: 'Rosée', tx_velvet: 'Velours',
      smooth: 'Lisser', conceal: 'Dissimuler', glow: 'Reflets', skinBright: 'Éclaircir', brushes: 'Pinceaux',
      b_heal: 'Imperfections', b_smooth: 'Lisser', b_teeth: 'Dents', b_circles: 'Cernes', b_eyes: 'Yeux', b_erase: 'Gomme',
      h_heal: 'Touche chaque bouton ou imperfection pour l\'enlever.', h_smooth: 'Peins là où la peau doit être plus lisse.', h_teeth: 'Peins sur les dents pour les blanchir.',
      h_circles: 'Peins sous les yeux pour atténuer les cernes.', h_eyes: 'Peins sur les yeux pour les éclaircir.', h_erase: 'Peins pour retirer les effets des pinceaux.',
      brush: 'Taille du pinceau', strength: 'Intensité', skinDetecting: 'Détection de la peau…', skinOk: 'Peau détectée — les effets restent sur la peau.', skinColor: 'Peau trouvée par la couleur (le modèle n\'a pas pu se charger).',
      bodyDetecting: 'Détection du corps…', bodyOk: 'Corps détecté — bouge un curseur.', bodyNone: 'Aucun corps trouvé sur cette photo. Utilise Remodeler pour retoucher à la main.', bodyFail: 'La détection du corps n\'a pas pu se charger. Vérifie la connexion et rouvre l\'onglet.',
      bd_waist: 'Taille', bd_hips: 'Hanches', bd_breasts: 'Poitrine', bd_belly: 'Ventre', bd_shoulders: 'Épaules', bd_arms: 'Bras', bd_head: 'Tête', bd_legs: 'Jambes',
      lo_waist: 'plus large', hi_waist: 'plus fine', lo_hips: 'plus étroites', hi_hips: 'plus larges', lo_breasts: 'plus petite', hi_breasts: 'plus grosse', lo_belly: 'plus rond', hi_belly: 'plus plat',
      lo_shoulders: 'plus larges', hi_shoulders: 'plus étroites', lo_arms: 'plus épais', hi_arms: 'plus fins', lo_head: 'plus grosse', hi_head: 'plus petite', lo_legs: 'plus courtes', hi_legs: 'plus longues',
      bd_thighs: 'Cuisses', lo_thighs: 'plus pleines', hi_thighs: 'plus fines', bd_neck: 'Cou', lo_neck: 'plus court', hi_neck: 'plus long', bdt_neck: 'Un cou plus long et fin — la photo garde exactement sa taille', bp_natural: '✨ Naturel', bp_curvy: 'Galbée', bp_slim: 'Affinée',
      bpt_natural: 'Un mélange naturel et flatteur en un geste — retouche pour annuler', bpt_curvy: 'Sablier : taille plus fine, hanches et poitrine plus rondes', bpt_slim: 'Plus fine partout : taille, ventre, cuisses, bras — jambes plus longues',
      bodyOkView: 'Corps détecté ({v}) — bouge un curseur.', bodyView_front: 'de face', bodyView_side: 'de profil', bodyView_back: 'de dos',
      legsNeedFeet: 'Jambes plus longues : il faut des jambes tendues, genoux sur la photo (ni à genoux ni assise).',
      backNoFront: 'Vue de dos : la poitrine et le ventre ne sont pas sur la photo.',
      bdt_waist: 'Une taille marquée — les bras posés dessus suivent', bdt_hips: 'Des hanches plus rondes — de profil, la cambrure', bdt_breasts: 'Le volume de la poitrine', bdt_belly: 'Un ventre plus plat',
      bdt_thighs: 'Des cuisses plus fines, par l\'extérieur', bdt_arms: 'Des bras plus fins — les coudes gardent leur forme', bdt_shoulders: 'Des épaules plus étroites ou plus larges', bdt_legs: 'Des jambes plus longues — la photo garde exactement sa taille', bdt_head: 'Une tête plus petite ou plus grosse, le cou reste attaché',
      resetBody: 'Réinitialiser le corps', resetReshape: 'Réinitialiser le remodelage', resetRetouch: 'Réinitialiser la retouche',
      w_push: 'Remodeler', w_detail: 'Détail', w_bloat: 'Gonfler', w_shrink: 'Réduire', w_restore: 'Récupérer', w_protect: 'Protéger', w_unprotect: 'Libérer',
      hw_push: 'Fais glisser pour pousser la forme (une taille, une courbe).', hw_detail: 'Petites poussées précises pour les détails.', hw_bloat: 'Maintiens appuyé pour agrandir.', hw_shrink: 'Maintiens appuyé pour réduire.',
      hw_restore: 'Peins pour retrouver la forme d\'origine.', hw_protect: 'Peins les zones qui ne doivent jamais bouger (murs, encadrements, décor).', hw_unprotect: 'Peins pour libérer des zones protégées.',
      showProtect: 'Montrer les zones protégées', zoomHint: 'Zoom : pince, ou molette avec Ctrl / ⌘. Se déplacer : deux doigts, ou Espace + glisser.', fit: 'Ajuster',
    },
  };

  // ---------------------------------------------------------------------------
  // Recipe
  // ---------------------------------------------------------------------------
  var ADJ = [
    { k: 'brightness', min: -100 }, { k: 'contrast', min: -100 }, { k: 'highlights', min: -100 }, { k: 'shadows', min: -100 },
    { k: 'saturation', min: -100 }, { k: 'vibrance', min: -100 }, { k: 'warmth', min: -100 }, { k: 'tint', min: -100 },
    { k: 'sharpen', min: 0 }, { k: 'vignette', min: -100 }, { k: 'grain', min: 0 }, { k: 'fade', min: 0 },
  ];
  var ASPECTS = [
    { id: 'original' }, { id: 'free' }, { id: '9:16', r: 9 / 16 }, { id: '4:5', r: 4 / 5 }, { id: '1:1', r: 1 }, { id: '3:4', r: 3 / 4 }, { id: '16:9', r: 16 / 9 },
    // OnlyFans profile banner (Adam, 22/11/2026): 3:1 — 731×204 (desktop display) felt too thin top to bottom,
    // Adam asked for a bit more height. Phones show only the centre (≈390×180), drawn as a dashed guide in the
    // crop box. No official OnlyFans spec found.
    { id: 'ofBanner', r: 3, phone: (390 / 180) / 3 },
  ];
  // Filters = a colour transform (matrix, lift/gain/gamma per channel) plus
  // adjustment offsets, all scaled by the amount. Own names (not Instagram's).
  var I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  var FILTERS = [
    { id: 'none' },
    { id: 'vivid', adj: { contrast: 14, saturation: 22, vibrance: 14, sharpen: 8 } },
    { id: 'warm', adj: { warmth: 30, saturation: 6, fade: 6 }, gain: [1.03, 1.0, 0.95] },
    { id: 'cool', adj: { warmth: -26, tint: -4, contrast: 6 }, gain: [0.96, 1.0, 1.04] },
    { id: 'golden', adj: { warmth: 32, highlights: 10, saturation: 10 }, gain: [1.05, 1.0, 0.87], lift: [0.02, 0.01, 0] },
    { id: 'film', adj: { fade: 26, contrast: -8, saturation: -14, grain: 18 }, lift: [0.035, 0.03, 0.05] },
    { id: 'soft', adj: { contrast: -16, highlights: -16, shadows: 16, fade: 10 } },
    { id: 'rose', adj: { tint: 18, warmth: 8, saturation: -4 }, gain: [1.04, 0.98, 1.0] },
    { id: 'moody', adj: { contrast: 18, shadows: -14, saturation: -24, warmth: -8, vignette: 26 } },
    { id: 'summer', adj: { brightness: 10, warmth: 18, saturation: 16, highlights: -10 } },
    { id: 'fade', adj: { fade: 36, saturation: -10, contrast: -10 }, lift: [0.03, 0.03, 0.04] },
    { id: 'mono', adj: { saturation: -100, contrast: 10 } },
    { id: 'noir', adj: { saturation: -100, contrast: 34, shadows: -18, vignette: 30, grain: 14 } },
  ];
  function defaultRecipe() {
    var adj = {};
    ADJ.forEach(function (a) { adj[a.k] = 0; });
    var body = {};
    ['waist', 'hips', 'breasts', 'belly', 'thighs', 'arms', 'shoulders', 'legs', 'neck', 'head'].forEach(function (k) { body[k] = 0; });
    return {
      v: VERSION, rot: 0, flipH: false, flipV: false, straighten: 0, aspect: 'original', crop: { x: 0, y: 0, w: 1, h: 1 }, adj: adj, filter: { id: 'none', amount: 100 }, texts: [],
      // Retouch / Body / Reshape (2026-10-21).
      retouch: { texture: 'none', smooth: 0, conceal: 0, glow: 0, brighten: 0 }, body: body, pose: null, warp: [], heal: [], paint: [],
    };
  }
  // Skin « textures », Peachy-like: presets of the four skin sliders.
  var TEXTURES = {
    none: { smooth: 0, conceal: 0, glow: 0, brighten: 0 },
    natural: { smooth: 35, conceal: 15, glow: 10, brighten: 6 },
    creamy: { smooth: 58, conceal: 35, glow: 0, brighten: 12 },
    dewy: { smooth: 38, conceal: 18, glow: 45, brighten: 8 },
    velvet: { smooth: 52, conceal: 40, glow: -35, brighten: 10 },
  };
  var nn = function (x, lo, hi) { x = Number(x); return isFinite(x) ? Math.max(lo, Math.min(hi, x)) : null; };
  function normStrokes(list, kinds, key, max) {
    return (Array.isArray(list) ? list : []).slice(0, max || 3000).map(function (st) {
      if (!st || kinds.indexOf(st[key]) === -1) return null;
      var r = nn(st.r, 0.001, 0.5), sv = nn(st.s == null ? 1 : st.s, 0, 2);
      var pts = (Array.isArray(st.pts) ? st.pts : []).slice(0, 4000).map(function (p) { var x = nn(p && p[0], -0.5, 1.5), y = nn(p && p[1], -0.5, 1.5); return x == null || y == null ? null : [x, y]; }).filter(Boolean);
      if (r == null || !pts.length) return null;
      var o = { r: r, s: sv == null ? 1 : sv, pts: pts }; o[key] = st[key];
      return o;
    }).filter(Boolean);
  }
  /** Body snapshot v2 (see detectBody). Older (v1) snapshots return null: the body is detected again. */
  function normPose(p) {
    if (!p || typeof p !== 'object' || p.v !== 2) return null;
    var pt = function (q) { return Array.isArray(q) && nn(q[0], -1, 2) != null && nn(q[1], -1, 2) != null ? [Number(q[0]), Number(q[1])] : null; };
    var arr = function (a, n, lo, hi) {
      if (!Array.isArray(a) || a.length !== n) return null;
      var o = [];
      for (var i = 0; i < n; i++) { var v = nn(a[i], lo, hi); if (v == null) return null; o.push(v); }
      return o;
    };
    var sm = pt(p.sm), hm = pt(p.hm), T = nn(p.T, 0.001, 2), sw = nn(p.sw, 0.001, 2);
    if (!sm || !hm || T == null || sw == null || !p.tor) return null;
    var tor = {};
    var okT = ['el', 'er', 'gl', 'gr', 'ol', 'or', 'ml', 'mr'].every(function (k) { return (tor[k] = arr(p.tor[k], TOR_N, 0, 3)); }) &&
      ['al', 'ar'].every(function (k) { return (tor[k] = arr(p.tor[k], TOR_N, 0, 1)); });
    if (!okT) return null;
    var limb = {};
    Object.keys(LIMB_SEG).forEach(function (k) {
      var l = p.limb && p.limb[k]; if (!l) return;
      var o = { a: arr(l.a, 2 * LIMB_N, 0, 3), b: arr(l.b, 2 * LIMB_N, 0, 3), ma: arr(l.ma, 2 * LIMB_N, 0, 3), mb: arr(l.mb, 2 * LIMB_N, 0, 3) };
      if (o.a && o.b && o.ma && o.mb) limb[k] = o;
    });
    var head = p.head && pt(p.head.c) && pt(p.head.p) && nn(p.head.r, 0.001, 2) != null ? { c: pt(p.head.c), r: Number(p.head.r), p: pt(p.head.p) } : null;
    var lines = (Array.isArray(p.lines) ? p.lines : []).slice(0, 80).map(function (l) {
      return Array.isArray(l) && l.length === 4 && l.every(function (x) { return nn(x, -1, 2) != null; }) ? l.map(Number) : null;
    }).filter(Boolean);
    var lm = {};
    ['nose', 'earL', 'earR', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'hpL', 'hpR', 'knL', 'knR', 'anL', 'anR'].forEach(function (k) { var v = pt(p.lm && p.lm[k]); if (v) lm[k] = v; });
    var lx = {};
    ['knL', 'knR'].forEach(function (k) { var v = pt(p.lx && p.lx[k]); if (v) lx[k] = v; });
    var or = function (v, d) { return v == null ? d : v; };
    return {
      v: 2, view: ['front', 'side', 'back'].indexOf(p.view) >= 0 ? p.view : 'front', face: p.face === 1 || p.face === -1 ? p.face : 0, back: p.back === true,
      sm: sm, hm: hm, T: T, sw: sw, tw: or(nn(p.tw, 0.3, 1.1), 0.66), th: or(nn(p.th, 0.8, 1.6), 1.12), lm: lm, tor: tor, limb: limb, head: head,
      top: or(nn(p.top, -1, 2), 0), bot: or(nn(p.bot, -1, 2), 1), lines: lines, lx: lx,
    };
  }
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var num = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };
  /** Any stored recipe → a valid one (unknown fields dropped, values bounded). */
  function normRecipe(r) {
    var d = defaultRecipe();
    if (!r || typeof r !== 'object') return d;
    d.rot = [0, 90, 180, 270].indexOf(r.rot) !== -1 ? r.rot : 0;
    d.flipH = r.flipH === true; d.flipV = r.flipV === true;
    d.straighten = clamp(num(r.straighten, 0), -45, 45);
    d.aspect = ASPECTS.some(function (a) { return a.id === r.aspect; }) ? r.aspect : 'original';
    var c = r.crop || {};
    var w = clamp(num(c.w, 1), 0.02, 1), h = clamp(num(c.h, 1), 0.02, 1);
    d.crop = { x: clamp(num(c.x, 0), 0, 1 - w), y: clamp(num(c.y, 0), 0, 1 - h), w: w, h: h };
    ADJ.forEach(function (a) { d.adj[a.k] = clamp(Math.round(num(r.adj && r.adj[a.k], 0)), a.min, 100); });
    var f = r.filter || {};
    d.filter = { id: FILTERS.some(function (x) { return x.id === f.id; }) ? f.id : 'none', amount: clamp(Math.round(num(f.amount, 100)), 0, 100) };
    d.texts = (Array.isArray(r.texts) ? r.texts : []).slice(0, 20).map(function (t, i) {
      return {
        id: String(t.id || ('t' + i)).slice(0, 20), text: String(t.text || '').slice(0, 500),
        x: clamp(num(t.x, 0.5), 0, 1), y: clamp(num(t.y, 0.5), 0, 1), size: clamp(num(t.size, 0.07), 0.02, 0.25),
        color: /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#FFFFFF', bg: [0, 1, 2].indexOf(t.bg) !== -1 ? t.bg : 0,
        align: ['left', 'center', 'right'].indexOf(t.align) !== -1 ? t.align : 'center', style: t.style === 'snap' ? 'snap' : 'classic',
      };
    }).filter(function (t) { return t.text.trim(); });
    var rt = r.retouch || {};
    d.retouch = {
      texture: TEXTURES[rt.texture] ? rt.texture : 'none',
      smooth: clamp(Math.round(num(rt.smooth, 0)), 0, 100), conceal: clamp(Math.round(num(rt.conceal, 0)), 0, 100),
      glow: clamp(Math.round(num(rt.glow, 0)), -100, 100), brighten: clamp(Math.round(num(rt.brighten, 0)), 0, 100),
    };
    Object.keys(d.body).forEach(function (k) { d.body[k] = clamp(Math.round(num(r.body && r.body[k], 0)), -100, 100); });
    d.pose = normPose(r.pose);
    d.warp = normStrokes(r.warp, ['push', 'bloat', 'shrink', 'restore', 'protect', 'unprotect'], 't');
    d.paint = normStrokes(r.paint, ['smooth', 'teeth', 'circles', 'eyes', 'erase'], 'c');
    d.heal = (Array.isArray(r.heal) ? r.heal : []).slice(0, 600).map(function (h) {
      var x = nn(h && h[0], 0, 1), y = nn(h && h[1], 0, 1), rr = nn(h && h[2], 0.001, 0.2);
      return x == null || y == null || rr == null ? null : [x, y, rr];
    }).filter(Boolean);
    return d;
  }
  function isIdentity(r) { return JSON.stringify(normRecipe(r)) === JSON.stringify(defaultRecipe()); }

  // ---------------------------------------------------------------------------
  // Geometry. Spaces:
  //   source   = pixels of the decoded photo (EXIF orientation already applied)
  //   oriented = after the quarter turns and flips (size Wo × Ho)
  //   frame    = oriented image rotated by `straighten` around its centre and
  //              zoomed just enough to cover the whole Wo × Ho frame (never an
  //              empty corner) — the crop rectangle lives here, normalised.
  //   output   = the crop, normalised 0..1, y down.
  // ---------------------------------------------------------------------------
  function orientedSize(W, H, rot) { return rot % 180 ? { w: H, h: W } : { w: W, h: H }; }
  function coverScale(w, h, deg) {
    var t = Math.abs(deg) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return Math.max(c + (h / w) * s, (w / h) * s + c);
  }
  /** 3×3 affine matrix (column-major for WebGL) mapping a point of the given
   *  region of the frame (u,v ∈ 0..1, y down) to source UV. */
  function sourceMatrix(W, H, r, region) {
    var o = orientedSize(W, H, r.rot), Wo = o.w, Ho = o.h;
    var th = r.straighten * Math.PI / 180, s = coverScale(Wo, Ho, r.straighten);
    var cos = Math.cos(-th) / s, sin = Math.sin(-th) / s;
    // output (u,v) → frame px
    var a = [region.w * Wo, 0, 0, region.h * Ho], tx = region.x * Wo, ty = region.y * Ho;
    // frame px → oriented px: P' = C + R(-θ)/s · (P − C)
    var cx = Wo / 2, cy = Ho / 2;
    function apply(u, v) {
      var X = tx + a[0] * u, Y = ty + a[3] * v;
      var dx = X - cx, dy = Y - cy;
      var ox = cx + cos * dx - sin * dy, oy = cy + sin * dx + cos * dy;
      // oriented px → source px (undo flips, then the quarter turns)
      if (r.flipH) ox = Wo - ox;
      if (r.flipV) oy = Ho - oy;
      var sx, sy;
      if (r.rot === 0) { sx = ox; sy = oy; }
      else if (r.rot === 90) { sx = oy; sy = Wo - ox; }      // clockwise turn: oriented(x,y) = (H − sy, sx)
      else if (r.rot === 180) { sx = Wo - ox; sy = Ho - oy; }
      else { sx = Ho - oy; sy = ox; }
      return [sx / W, sy / H];
    }
    var p0 = apply(0, 0), pu = apply(1, 0), pv = apply(0, 1);
    return [pu[0] - p0[0], pu[1] - p0[1], 0, pv[0] - p0[0], pv[1] - p0[1], 0, p0[0], p0[1], 1];
  }

  // ---------------------------------------------------------------------------
  // WebGL2 renderer
  // ---------------------------------------------------------------------------
  var VS = '#version 300 es\nin vec2 aPos; out vec2 vP;\nvoid main(){ vP = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5); gl_Position = vec4(aPos, 0.0, 1.0); }';
  // Texture units: 0 photo, 1 blurred photo (retouch), 2 displacement field
  // (reshape + body), 3 skin/person mask, 4 brush masks (R smooth, G teeth,
  // B dark circles, A eyes), 5 protected areas.
  var FS = [
    '#version 300 es', 'precision highp float;', 'in vec2 vP; out vec4 o;',
    'uniform sampler2D uImg, uBlur, uField, uSeg, uPaint, uFreeze;',
    'uniform mat3 uMap; uniform vec2 uDx, uDy, uOut; uniform float uCell, uCompare;',
    'uniform vec3 uLift, uGain;',
    'uniform float uBright, uContrast, uHigh, uShadow, uSat, uVib, uWarm, uTint, uSharp, uVig, uGrain, uFade;',
    'uniform vec4 uFieldT, uSkin; uniform sampler2D uRow;',
    'uniform float uFieldOn, uSegOn, uPaintOn, uShowFreeze, uBlurOn, uRowOn;',
    'float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }',
    'float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    // Sharp resampling where the photo is reshaped (Catmull-Rom, 9 bilinear taps): a
    // stretched hip or leg stays as crisp as the rest at full resolution.
    'vec3 sampleCR(vec2 uv, vec2 ts){ vec2 sp = uv * ts; vec2 t1 = floor(sp - 0.5) + 0.5; vec2 f = sp - t1;',
    '  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);',
    '  vec2 w12 = w1 + w2, t0 = (t1 - 1.0) / ts, t3 = (t1 + 2.0) / ts, t12 = (t1 + w2 / w12) / ts; vec3 r = vec3(0.0);',
    '  r += textureLod(uImg, vec2(t0.x, t0.y), 0.0).rgb * w0.x * w0.y + textureLod(uImg, vec2(t12.x, t0.y), 0.0).rgb * w12.x * w0.y + textureLod(uImg, vec2(t3.x, t0.y), 0.0).rgb * w3.x * w0.y;',
    '  r += textureLod(uImg, vec2(t0.x, t12.y), 0.0).rgb * w0.x * w12.y + textureLod(uImg, vec2(t12.x, t12.y), 0.0).rgb * w12.x * w12.y + textureLod(uImg, vec2(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;',
    '  r += textureLod(uImg, vec2(t0.x, t3.y), 0.0).rgb * w0.x * w3.y + textureLod(uImg, vec2(t12.x, t3.y), 0.0).rgb * w12.x * w3.y + textureLod(uImg, vec2(t3.x, t3.y), 0.0).rgb * w3.x * w3.y;',
    '  return clamp(r, 0.0, 1.0); }',
    // Skin by colour (YCbCr) when the segmentation model is not there.
    'float skinColor(vec3 c){ float y = dot(c, vec3(0.299, 0.587, 0.114)); float cb = (c.b - y) * 0.564 + 0.5; float cr = (c.r - y) * 0.713 + 0.5;',
    '  return smoothstep(0.29, 0.33, cb) * (1.0 - smoothstep(0.49, 0.53, cb)) * smoothstep(0.51, 0.55, cr) * (1.0 - smoothstep(0.68, 0.72, cr)) * smoothstep(0.12, 0.22, y); }',
    'void main(){',
    '  vec2 su = (uMap * vec3(vP, 1.0)).xy;',
    // Longer legs: output row → photo row (same canvas, the room comes from the background).
    '  if (uRowOn > 0.5) su.y += texture(uRow, vec2(su.y, 0.5)).r;',
    '  vec2 uv = su;',
    '  if (uFieldOn > 0.5 && uCompare < 0.5) uv += texture(uField, su * uFieldT.xy + uFieldT.zw).rg;',
    '  vec2 ts = vec2(textureSize(uImg, 0)); float foot = max(length(uDx * ts), length(uDy * ts));',
    '  vec3 c = (uFieldOn + uRowOn > 0.5 && uCompare < 0.5 && foot < 1.35) ? sampleCR(uv, ts) : texture(uImg, uv).rgb;',
    '  if (uCompare > 0.5) { o = vec4(c, 1.0); return; }',
    '  if (uSharp > 0.0) {',
    '    vec3 b = (texture(uImg, uv + uDx).rgb + texture(uImg, uv - uDx).rgb + texture(uImg, uv + uDy).rgb + texture(uImg, uv - uDy).rgb) * 0.25;',
    '    c = clamp(c + (c - b) * uSharp * 1.6, 0.0, 1.0);',
    '  }',
    // Retouch: smoothing keeps the large shapes (blurred copy) and removes only
    // the small details (pores, spots) on skin; edges (eyes, lips) are kept.
    '  float skin = 0.0;',
    '  bool useSkin = uSkin.x + uSkin.y + abs(uSkin.z) + uSkin.w > 0.0;',
    '  if (useSkin) skin = uSegOn > 0.5 ? texture(uSeg, uv).r : skinColor(c);',
    '  vec4 pm = uPaintOn > 0.5 ? texture(uPaint, uv) : vec4(0.0);',
    '  float sm = clamp((uSkin.x + uSkin.y * 0.5) * skin + pm.r, 0.0, 1.0);',
    '  if (sm > 0.002 && uBlurOn > 0.5) {',
    '    vec3 b = texture(uBlur, uv).rgb; vec3 hi = c - b;',
    '    float detail = 1.0 - smoothstep(0.035, 0.15, length(hi));',
    '    c = b + hi * (1.0 - sm * 0.92 * detail);',
    '    c = mix(c, b, clamp(uSkin.y * skin + pm.r * 0.3, 0.0, 1.0) * 0.45 * detail);',
    '  }',
    '  if (uSkin.z != 0.0 && skin > 0.0) { float l = luma(c); c += uSkin.z > 0.0 ? uSkin.z * skin * smoothstep(0.42, 0.95, l) * 0.24 * (1.0 - c) : uSkin.z * skin * smoothstep(0.55, 0.95, l) * 0.2 * c; }',
    '  if (uSkin.w > 0.0) c += uSkin.w * skin * 0.16 * (1.0 - c);',
    '  if (pm.g > 0.0) { float l = luma(c); vec3 w = mix(vec3(l), c, 0.35) * 1.1 + 0.04; w.b += 0.015; c = mix(c, clamp(w, 0.0, 1.0), pm.g); }',
    '  if (pm.b > 0.0) { vec3 lf = 1.0 - (1.0 - c) * 0.78; lf = mix(vec3(luma(lf)), lf, 0.85) * vec3(1.02, 1.0, 0.97); c = mix(c, clamp(lf, 0.0, 1.0), pm.b); }',
    '  if (pm.a > 0.0) { vec3 e = clamp((c - 0.5) * 1.12 + 0.55, 0.0, 1.0); c = mix(c, e, pm.a); }',
    '  c = clamp(uLift + c * (uGain - uLift), 0.0, 1.0);',
    '  if (uBright != 0.0) c = pow(c, vec3(exp(-uBright * 0.7)));',
    '  float L = luma(c);',
    '  if (uHigh != 0.0) c += uHigh * 0.32 * smoothstep(0.35, 1.0, L) * (uHigh > 0.0 ? (1.0 - c) : c);',
    '  if (uShadow != 0.0) c += uShadow * 0.38 * (1.0 - smoothstep(0.0, 0.55, L)) * (uShadow > 0.0 ? (1.0 - c) : c);',
    '  c = (c - 0.5) * (1.0 + uContrast * 0.6) + 0.5;',
    '  c *= vec3(1.0 + uWarm * 0.13 + uTint * 0.04, 1.0 - uTint * 0.09, 1.0 - uWarm * 0.15 + uTint * 0.04);',
    '  c = clamp(c, 0.0, 1.0);',
    '  L = luma(c);',
    '  float sat = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);',
    '  c = mix(vec3(L), c, max(0.0, 1.0 + uSat + uVib * (1.0 - sat) * 1.1));',
    '  c = c * (1.0 - uFade * 0.28) + uFade * 0.11;',
    '  vec2 q = vP - 0.5; float ar = uOut.x / max(uOut.y, 1.0); q.x *= ar;',
    '  float d = length(q) / (0.5 * length(vec2(ar, 1.0)));',
    '  if (uVig != 0.0) c *= 1.0 - uVig * 0.7 * smoothstep(0.35, 1.05, d);',
    '  if (uGrain > 0.0) c += (hash(floor(gl_FragCoord.xy / uCell)) - 0.5) * uGrain * 0.16;',
    '  if (uShowFreeze > 0.5) c = mix(c, vec3(1.0, 0.27, 0.4), clamp(texture(uFreeze, su * uFieldT.xy + uFieldT.zw).r, 0.0, 1.0) * 0.45);',
    '  o = vec4(clamp(c, 0.0, 1.0), 1.0);',
    '}',
  ].join('\n');
  // Separable gaussian (13 taps) for the blurred copy used by skin smoothing.
  // Writes rows top-down, like the photo texture.
  var FS_BLUR = [
    '#version 300 es', 'precision highp float;', 'in vec2 vP; out vec4 o;',
    'uniform sampler2D uSrc; uniform vec2 uStep; uniform float uW[7];',
    'void main(){ vec2 uv = vec2(vP.x, 1.0 - vP.y); vec3 c = texture(uSrc, uv).rgb * uW[0];',
    '  for (int i = 1; i < 7; i++) { c += (texture(uSrc, uv + uStep * float(i)).rgb + texture(uSrc, uv - uStep * float(i)).rgb) * uW[i]; }',
    '  o = vec4(c, 1.0); }',
  ].join('\n');
  var BLUR_RES = 768;
  var BLUR_W = (function () { var s = 2.6, w = [], t = 0; for (var i = 0; i < 7; i++) { w[i] = Math.exp(-(i * i) / (2 * s * s)); t += i ? 2 * w[i] : w[i]; } return w.map(function (x) { return x / t; }); })();

  function Renderer(canvas) {
    var gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('nogl');
    this.gl = gl; this.canvas = canvas;
    var sh = function (type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
      return s;
    };
    var prog = function (fs) {
      var p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
      return p;
    };
    var p = prog(FS);
    this.p = p;
    this.pb = prog(FS_BLUR);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(p);
    this.u = {};
    var self = this;
    ['uImg', 'uBlur', 'uField', 'uSeg', 'uPaint', 'uFreeze', 'uMap', 'uDx', 'uDy', 'uOut', 'uCell', 'uCompare', 'uLift', 'uGain', 'uBright', 'uContrast', 'uHigh', 'uShadow', 'uSat', 'uVib', 'uWarm', 'uTint', 'uSharp', 'uVig', 'uGrain', 'uFade',
      'uRow', 'uRowOn', 'uFieldT', 'uSkin', 'uFieldOn', 'uSegOn', 'uPaintOn', 'uShowFreeze', 'uBlurOn']
      .forEach(function (n) { self.u[n] = gl.getUniformLocation(p, n); });
    ['uImg', 'uBlur', 'uField', 'uSeg', 'uPaint', 'uFreeze', 'uRow'].forEach(function (n, i) { gl.uniform1i(self.u[n], i); });
    this.ub = { uSrc: gl.getUniformLocation(this.pb, 'uSrc'), uStep: gl.getUniformLocation(this.pb, 'uStep'), uW: gl.getUniformLocation(this.pb, 'uW') };
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    var vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    this.maxOut = Math.min(this.maxTex, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), vp[0], vp[1]);
    // 1×1 stand-ins so every sampler always has a texture.
    this.t = {};
    var one = function (fmt, type, data) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt === 'rg16' ? gl.RG16F : fmt === 'r16' ? gl.R16F : gl.RGBA, 1, 1, 0, fmt === 'rg16' ? gl.RG : fmt === 'r16' ? gl.RED : gl.RGBA, type, data);
      return t;
    };
    this.t.blur = one('rgba', gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.t.field = one('rg16', gl.FLOAT, new Float32Array(2));
    this.t.seg = one('rgba', gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.t.paint = one('rgba', gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.t.freeze = one('r16', gl.FLOAT, new Float32Array(1));
    this.t.row = one('r16', gl.FLOAT, new Float32Array(1));
    this.doc = null;
  }
  function texParams(gl, mip) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  Renderer.prototype.setSource = function (img) {
    var gl = this.gl;
    if (this.tex) gl.deleteTexture(this.tex);
    this.tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    texParams(gl, true);
    this.W = img.width; this.H = img.height;
    this.blurReady = false;
  };
  /** Healed pixels written back into the photo texture. */
  Renderer.prototype.updateSource = function (imageData, x, y) {
    var gl = this.gl;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, imageData);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.blurReady = false;
  };
  /** Blurred copy of the photo (BLUR_RES on the long side), made on the GPU. */
  Renderer.prototype.ensureBlur = function () {
    if (this.blurReady || !this.tex) return;
    var gl = this.gl, k = BLUR_RES / Math.max(this.W, this.H);
    var bw = Math.max(1, Math.round(this.W * Math.min(1, k))), bh = Math.max(1, Math.round(this.H * Math.min(1, k)));
    var mk = function () { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, bw, bh); texParams(gl, false); return t; };
    if (!this.blurTex || this.blurW !== bw || this.blurH !== bh) {
      if (this.blurTex) { gl.deleteTexture(this.blurTex); gl.deleteTexture(this.blurTmp); }
      this.blurTex = mk(); this.blurTmp = mk(); this.blurW = bw; this.blurH = bh;
    }
    var fb = gl.createFramebuffer();
    gl.useProgram(this.pb);
    gl.uniform1fv(this.ub.uW, BLUR_W);
    gl.uniform1i(this.ub.uSrc, 0);
    gl.viewport(0, 0, bw, bh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.blurTmp, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform2f(this.ub.uStep, 1 / bw, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.blurTex, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.blurTmp);
    gl.uniform2f(this.ub.uStep, 0, 1 / bh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.useProgram(this.p);
    this.blurReady = true;
  };
  /** Data textures: 'field' (RG half float), 'freeze' (R half float), 'seg' / 'paint' (RGBA bytes). */
  Renderer.prototype.setData = function (name, data, w, h) {
    var gl = this.gl;
    var own = this['own_' + name];
    if (!own || own.w !== w || own.h !== h) {
      if (own) gl.deleteTexture(own.t);
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      if (name === 'field') gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, w, h);
      else if (name === 'freeze' || name === 'row') gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, w, h);
      else gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      texParams(gl, false);
      own = this['own_' + name] = { t: t, w: w, h: h };
    }
    gl.bindTexture(gl.TEXTURE_2D, own.t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (name === 'field') gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RG, gl.FLOAT, data);
    else if (name === 'freeze' || name === 'row') gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RED, gl.FLOAT, data);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  };
  Renderer.prototype.dropData = function (name) {
    var own = this['own_' + name];
    if (own) { this.gl.deleteTexture(own.t); this['own_' + name] = null; }
  };
  /** Effective shader values: user adjustments + the filter scaled by its amount. */
  function shaderValues(r) {
    var f = FILTERS.find(function (x) { return x.id === r.filter.id; }) || FILTERS[0];
    var k = r.filter.amount / 100;
    var a = {};
    ADJ.forEach(function (x) { a[x.k] = (r.adj[x.k] || 0) + ((f.adj && f.adj[x.k]) || 0) * k; });
    var lift = [0, 0, 0], gain = [1, 1, 1];
    for (var i = 0; i < 3; i++) {
      lift[i] = (f.lift ? f.lift[i] : 0) * k;
      gain[i] = 1 + ((f.gain ? f.gain[i] : 1) - 1) * k;
    }
    var n = function (v, lo) { return clamp(v, lo, 100) / 100; };
    return {
      lift: lift, gain: gain, bright: n(a.brightness, -100), contrast: n(a.contrast, -100), high: n(a.highlights, -100), shadow: n(a.shadows, -100),
      sat: n(a.saturation, -100), vib: n(a.vibrance, -100), warm: n(a.warmth, -100), tint: n(a.tint, -100), sharp: n(a.sharpen, 0),
      vig: n(a.vignette, -100), grain: n(a.grain, 0), fade: n(a.fade, 0),
    };
  }
  /** Draws `region` of the frame (normalised) into a w×h viewport of the bound framebuffer. */
  Renderer.prototype.draw = function (r, region, w, h, opts) {
    var gl = this.gl, u = this.u, doc = this.doc;
    // The canvas never changes size (longer legs remaps rows inside it).
    var W = this.W, H = this.H;
    var rt = r.retouch || {};
    var skinOn = (rt.smooth || 0) + (rt.conceal || 0) + Math.abs(rt.glow || 0) + (rt.brighten || 0) > 0;
    var paintOn = Boolean(doc && doc.paintUsed);
    if ((skinOn || paintOn) && !(opts && opts.compare)) this.ensureBlur();
    gl.useProgram(this.p);
    gl.viewport(0, 0, w, h);
    var bind = function (unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
    bind(0, this.tex);
    bind(1, this.blurReady ? this.blurTex : this.t.blur);
    bind(2, this.own_field ? this.own_field.t : this.t.field);
    bind(3, this.own_seg ? this.own_seg.t : this.t.seg);
    bind(4, this.own_paint ? this.own_paint.t : this.t.paint);
    bind(5, this.own_freeze ? this.own_freeze.t : this.t.freeze);
    bind(6, this.own_row ? this.own_row.t : this.t.row);
    var m = sourceMatrix(W, H, r, region);
    gl.uniformMatrix3fv(u.uMap, false, m);
    gl.uniform2f(u.uDx, m[0] / w, m[1] / w);
    gl.uniform2f(u.uDy, m[3] / h, m[4] / h);
    gl.uniform2f(u.uOut, w, h);
    gl.uniform1f(u.uCell, Math.max(1, Math.max(w, h) / 1350));
    gl.uniform1f(u.uCompare, opts && opts.compare ? 1 : 0);
    gl.uniform1f(u.uRowOn, this.own_row && doc && doc.rowUsed && !(opts && opts.compare) ? 1 : 0);
    var f = doc && doc.field;
    gl.uniform1f(u.uFieldOn, f && this.own_field && doc.fieldUsed ? 1 : 0);
    if (f) gl.uniform4f(u.uFieldT, this.W / f.cell / f.gw, this.H / f.cell / f.gh, 0.5 / f.gw, 0.5 / f.gh);
    gl.uniform1f(u.uSegOn, this.own_seg ? 1 : 0);
    gl.uniform1f(u.uPaintOn, paintOn && this.own_paint ? 1 : 0);
    gl.uniform1f(u.uBlurOn, this.blurReady ? 1 : 0);
    gl.uniform1f(u.uShowFreeze, opts && opts.showFreeze && this.own_freeze ? 1 : 0);
    gl.uniform4f(u.uSkin, (rt.smooth || 0) / 100, (rt.conceal || 0) / 100, (rt.glow || 0) / 100, (rt.brighten || 0) / 100);
    var v = shaderValues(r);
    gl.uniform3fv(u.uLift, v.lift); gl.uniform3fv(u.uGain, v.gain);
    gl.uniform1f(u.uBright, v.bright); gl.uniform1f(u.uContrast, v.contrast); gl.uniform1f(u.uHigh, v.high); gl.uniform1f(u.uShadow, v.shadow);
    gl.uniform1f(u.uSat, v.sat); gl.uniform1f(u.uVib, v.vib); gl.uniform1f(u.uWarm, v.warm); gl.uniform1f(u.uTint, v.tint);
    gl.uniform1f(u.uSharp, v.sharp); gl.uniform1f(u.uVig, v.vig); gl.uniform1f(u.uGrain, v.grain); gl.uniform1f(u.uFade, v.fade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  /** Off-screen render → ImageData (rows top-down). */
  Renderer.prototype.readRegion = function (r, region, w, h, opts) {
    var gl = this.gl;
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    var fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    this.draw(r, region, w, h, opts);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    var px = new Uint8ClampedArray(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
    // readPixels gives the bottom row first.
    var row = w * 4, flipped = new Uint8ClampedArray(px.length);
    for (var y = 0; y < h; y++) flipped.set(px.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    return new ImageData(flipped, w, h);
  };

  // ---------------------------------------------------------------------------
  // Texts — same drawing as the Content Tracker's « Text on the video »
  // ---------------------------------------------------------------------------
  var FONT = '"Roboto Condensed", "Arial Narrow", sans-serif';
  var SNAP = { font: '"Helvetica Neue", Helvetica, Arial, sans-serif', size: 0.041, band: 'rgba(0,0,0,0.55)', lineH: 1.28, padY: 0.52, maxW: 0.9 };
  var COLORS = ['#FFFFFF', '#000000', '#F7D0D1', '#FBD9B4', '#FF3B5C', '#FFD60A', '#34C759', '#0A84FF'];
  function lum(hex) { var n = parseInt(hex.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }
  function wrap(ctx, text, maxW) {
    var out = [];
    String(text || '').split('\n').forEach(function (para) {
      var line = '';
      para.split(' ').forEach(function (w) {
        var next = line ? line + ' ' + w : w;
        if (line && ctx.measureText(next).width > maxW) { out.push(line); line = w; } else line = next;
      });
      out.push(line);
    });
    return out;
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawSnap(ctx, W, H, L) {
    if (!String(L.text || '').trim()) return null;
    var refW = Math.min(W, H * 9 / 16), px = Math.max(8, SNAP.size * refW);
    ctx.save();
    ctx.font = '400 ' + px + 'px ' + SNAP.font; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    var lines = wrap(ctx, L.text, refW * SNAP.maxW);
    var lineH = px * SNAP.lineH, padY = px * SNAP.padY, bandH = lines.length * lineH + padY * 2, top = L.y * H - bandH / 2;
    ctx.fillStyle = SNAP.band; ctx.fillRect(0, top, W, bandH);
    ctx.fillStyle = '#FFFFFF';
    lines.forEach(function (line, i) { ctx.fillText(line, W / 2, top + padY + i * lineH + lineH / 2); });
    ctx.restore();
    return { x0: 0, x1: 1, y0: top / H, y1: (top + bandH) / H };
  }
  function drawText(ctx, W, H, L) {
    if (L.style === 'snap') return drawSnap(ctx, W, H, L);
    if (!String(L.text || '').trim()) return null;
    // Size relative to a 9:16 screen width, like Snap: a 4:5 photo and a Reels
    // get the same text proportions.
    var refW = Math.min(W, H * 9 / 16), px = Math.max(8, L.size * refW);
    ctx.save();
    ctx.font = '600 ' + px + 'px ' + FONT;
    var lines = wrap(ctx, L.text, W * 0.86);
    ctx.textBaseline = 'middle';
    var lineH = px * 1.22, padX = px * 0.34, padY = px * 0.1;
    var widths = lines.map(function (l) { return ctx.measureText(l).width; });
    var maxW = Math.max.apply(null, widths);
    var cx = L.x * W, cy = L.y * H, top = cy - (lines.length * lineH) / 2;
    var light = lum(L.color) > 0.6, fg = L.color, bg = null;
    if (L.bg === 1) { bg = L.color; fg = light ? '#000000' : '#FFFFFF'; }
    if (L.bg === 2) { bg = light ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.6)'; }
    var x0 = Infinity, x1 = -Infinity;
    var lx = function (i) { var w = widths[i]; return L.align === 'left' ? cx - maxW / 2 : L.align === 'right' ? cx + maxW / 2 - w : cx - w / 2; };
    lines.forEach(function (line, i) {
      var x = lx(i), y = top + i * lineH;
      x0 = Math.min(x0, x - padX); x1 = Math.max(x1, x + widths[i] + padX);
      if (bg && line.trim()) { ctx.fillStyle = bg; roundRect(ctx, x - padX, y - padY, widths[i] + padX * 2, lineH + padY * 2, px * 0.3); ctx.fill(); }
    });
    // Classic white/coloured text without a box gets the soft shadow Instagram uses.
    if (!bg) { ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = px * 0.12; ctx.shadowOffsetY = px * 0.03; }
    ctx.fillStyle = fg;
    lines.forEach(function (line, i) { ctx.fillText(line, lx(i), top + i * lineH + lineH / 2); });
    ctx.restore();
    return { x0: x0 / W, x1: x1 / W, y0: (top - padY) / H, y1: (top + lines.length * lineH + padY) / H };
  }
  var fontReady = null;
  function loadFont() {
    if (fontReady) return fontReady;
    if (!document.getElementById('apeFontCss')) {
      var l = document.createElement('link');
      l.id = 'apeFontCss'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Roboto+Condensed:wght@600&display=swap';
      document.head.appendChild(l);
    }
    fontReady = Promise.race([
      document.fonts.load('600 40px "Roboto Condensed"').catch(function () {}),
      new Promise(function (r) { setTimeout(r, 6000); }),
    ]);
    return fontReady;
  }

  // ---------------------------------------------------------------------------
  // JPEG metadata: the edited photo keeps the source's EXIF (camera, date…),
  // like the video variants keep theirs — orientation set to 1 (already applied),
  // pixel size updated, embedded thumbnail dropped (it would show the old image).
  // ---------------------------------------------------------------------------
  function exifSegment(bytes) {
    if (bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
    var i = 2;
    while (i + 4 < bytes.length && bytes[i] === 0xFF) {
      var m = bytes[i + 1], len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (m === 0xDA || m === 0xD9) break;
      if (m === 0xE1 && bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78 && bytes[i + 6] === 0x69 && bytes[i + 7] === 0x66) return bytes.slice(i, i + 2 + len);
      i += 2 + len;
    }
    return null;
  }
  function patchExif(seg, w, h) {
    try {
      var dv = new DataView(seg.buffer, seg.byteOffset, seg.byteLength), T = 10;
      var le = dv.getUint16(T) === 0x4949;
      var g16 = function (o) { return dv.getUint16(T + o, le); }, g32 = function (o) { return dv.getUint32(T + o, le); };
      var s16 = function (o, v) { dv.setUint16(T + o, v, le); }, s32 = function (o, v) { dv.setUint32(T + o, v, le); };
      var walk = function (ifd, fn) {
        if (!ifd || T + ifd + 2 > seg.length) return null;
        var n = g16(ifd);
        for (var k = 0; k < n; k++) { var e = ifd + 2 + k * 12; if (T + e + 12 > seg.length) return null; fn(g16(e), g16(e + 2), e); }
        return ifd + 2 + n * 12;
      };
      var ifd0 = g32(4), exifIfd = 0;
      var next = walk(ifd0, function (tag, type, e) {
        if (tag === 0x0112 && type === 3) s16(e + 8, 1);
        if (tag === 0x8769) exifIfd = g32(e + 8);
      });
      if (next) s32(next, 0); // no IFD1 → no embedded thumbnail
      walk(exifIfd, function (tag, type, e) {
        var v = tag === 0xA002 ? w : tag === 0xA003 ? h : null;
        if (v == null) return;
        if (type === 3) s16(e + 8, Math.min(v, 65535)); else if (type === 4) s32(e + 8, v);
      });
      return seg;
    } catch (e) { return null; }
  }
  function withExif(outBytes, seg) {
    // After SOI and the JFIF APP0 the canvas wrote.
    var at = 2;
    if (outBytes[2] === 0xFF && outBytes[3] === 0xE0) at = 4 + ((outBytes[4] << 8) | outBytes[5]);
    var res = new Uint8Array(outBytes.length + seg.length);
    res.set(outBytes.subarray(0, at), 0); res.set(seg, at); res.set(outBytes.subarray(at), at + seg.length);
    return res;
  }

  // ---------------------------------------------------------------------------
  // Retouch, Body, Reshape (Adam, 2026-10-21 : « copier les fonctionnalités
  // Reshape, Body et Retouche de Peachy »). Everything runs on the device, no
  // paid AI:
  //  - Reshape: a displacement FIELD over the photo (FIELD_RES cells on the
  //    long side): output point q shows the photo at q + D(q). Brush strokes
  //    (push, detail, bloat, shrink, restore) are kept in the recipe and
  //    replayed; « Protect » paints areas that never move (the background).
  //  - Body: MediaPipe pose + person segmentation ONCE → a body snapshot kept
  //    in the recipe (R.pose); the sliders turn it into the same field
  //    (squeeze toward an axis, radial scale) + a vertical stretch (legs).
  //  - Retouch: skin mask (MediaPipe multiclass; colour fallback) + a blurred
  //    copy → smoothing / conceal / glow / brighten in the shader; brush masks
  //    (smooth, teeth, dark circles, eyes); heal = a patch copied from the
  //    best nearby spot, written into the photo pixels.
  // All positions in the recipe are normalised by the photo's LONG side.
  // ---------------------------------------------------------------------------
  var FIELD_RES = 400, PAINT_RES = 1024;
  var falloff = function (t) { if (t >= 1) return 0; var u = 1 - t * t; return u * u; };
  var r4 = function (x) { return Math.round(x * 1e4) / 1e4; };
  /** Écran tactile (doigt) : libellés et cibles adaptés. */
  var COARSE = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  function Field(W, H) {
    this.W = W; this.H = H; this.L = Math.max(W, H);
    this.cell = this.L / FIELD_RES;
    this.gw = Math.ceil(W / this.cell) + 1; this.gh = Math.ceil(H / this.cell) + 1;
    var n = this.gw * this.gh;
    this.dx = new Float32Array(n); this.dy = new Float32Array(n); this.fr = new Float32Array(n);
    this.tx = new Float32Array(n); this.ty = new Float32Array(n);
    this.up = new Float32Array(n * 2);
    this.dirty = true; this.frDirty = true;
  }
  Field.prototype.reset = function () { this.dx.fill(0); this.dy.fill(0); this.fr.fill(0); this.dirty = this.frDirty = true; };
  Field.prototype.sampleFrom = function (ax, ay, x, y, out) {
    var gx = clamp(x / this.cell, 0, this.gw - 1.0001), gy = clamp(y / this.cell, 0, this.gh - 1.0001);
    var i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, gw = this.gw, k = j * gw + i;
    out[0] = (ax[k] * (1 - fx) + ax[k + 1] * fx) * (1 - fy) + (ax[k + gw] * (1 - fx) + ax[k + gw + 1] * fx) * fy;
    out[1] = (ay[k] * (1 - fx) + ay[k + 1] * fx) * (1 - fy) + (ay[k + gw] * (1 - fx) + ay[k + gw + 1] * fx) * fy;
    return out;
  };
  Field.prototype.sample = function (x, y, out) { return this.sampleFrom(this.dx, this.dy, x, y, out || [0, 0]); };
  /** One operation over the px box [x0,x1]×[y0,y1]: fn(qx, qy, o) sets the offset o where q now looks
   *  (relative to its old view); new D(q) = D(q + o) + o. `margin` px = the largest |o|. Protected cells don't move. */
  Field.prototype.apply = function (x0, y0, x1, y1, margin, fn) {
    var c = this.cell, gw = this.gw, gh = this.gh;
    var i0 = Math.max(0, Math.floor(x0 / c)), i1 = Math.min(gw - 1, Math.ceil(x1 / c));
    var j0 = Math.max(0, Math.floor(y0 / c)), j1 = Math.min(gh - 1, Math.ceil(y1 / c));
    if (i1 < i0 || j1 < j0) return;
    var m = Math.ceil(margin / c) + 2;
    var ci0 = Math.max(0, i0 - m), ci1 = Math.min(gw - 1, i1 + m), cj0 = Math.max(0, j0 - m), cj1 = Math.min(gh - 1, j1 + m);
    for (var cj = cj0; cj <= cj1; cj++) {
      var a = cj * gw + ci0, b = cj * gw + ci1 + 1;
      this.tx.set(this.dx.subarray(a, b), a); this.ty.set(this.dy.subarray(a, b), a);
    }
    var o = [0, 0], s = [0, 0];
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var k = j * gw + i, qx = i * c, qy = j * c;
      var f = 1 - this.fr[k];
      if (f <= 0.001) continue;
      if (!fn(qx, qy, o)) continue;
      var ox = o[0] * f, oy = o[1] * f;
      this.sampleFrom(this.tx, this.ty, qx + ox, qy + oy, s);
      this.dx[k] = s[0] + ox; this.dy[k] = s[1] + oy;
    }
    this.dirty = true;
  };
  /** Push: what was under the brush follows the move (vx, vy). */
  Field.prototype.push = function (cx, cy, vx, vy, r, s) {
    this.apply(cx - r, cy - r, cx + r, cy + r, Math.hypot(vx, vy) * s, function (qx, qy, o) {
      var w = falloff(Math.hypot(qx - cx, qy - cy) / r);
      if (!w) return false;
      o[0] = -vx * s * w; o[1] = -vy * s * w; return true;
    });
  };
  /** Radial scale: a > 0 enlarges (bloat), a < 0 shrinks. */
  Field.prototype.scale = function (c, r, a) {
    var cx = c[0], cy = c[1];
    this.apply(cx - r, cy - r, cx + r, cy + r, Math.abs(a) * r, function (qx, qy, o) {
      var w = falloff(Math.hypot(qx - cx, qy - cy) / r);
      if (!w) return false;
      o[0] = -(qx - cx) * a * w; o[1] = -(qy - cy) * a * w; return true;
    });
  };
  /** Squeeze toward a segment (center ± axis·half): s > 0 slims what is within e of the axis, s < 0 widens. */
  Field.prototype.squeeze = function (c, ax, half, e, along, s) {
    var A0 = c[0] - ax[0] * half, A1 = c[1] - ax[1] * half, len = 2 * half, reach = 1.9 * e + along + half;
    this.apply(c[0] - reach, c[1] - reach, c[0] + reach, c[1] + reach, Math.abs(s) * e * 1.2, function (qx, qy, o) {
      var dx = qx - A0, dy = qy - A1, t = dx * ax[0] + dy * ax[1], tc = clamp(t, 0, len);
      var wa = falloff(Math.abs(t - tc) / along);
      if (!wa) return false;
      var px = dx - ax[0] * tc, py = dy - ax[1] * tc, d = Math.hypot(px, py);
      var g = d <= e ? 1 : falloff((d - e) / (0.9 * e));
      if (!g) return false;
      o[0] = px * s * g * wa; o[1] = py * s * g * wa; return true;
    });
  };
  /** Restore: brings the field back toward zero (protection ignored). */
  Field.prototype.restore = function (cx, cy, r, s) {
    var c = this.cell, gw = this.gw;
    var i0 = Math.max(0, Math.floor((cx - r) / c)), i1 = Math.min(gw - 1, Math.ceil((cx + r) / c));
    var j0 = Math.max(0, Math.floor((cy - r) / c)), j1 = Math.min(this.gh - 1, Math.ceil((cy + r) / c));
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var w = falloff(Math.hypot(i * c - cx, j * c - cy) / r) * s;
      if (!w) continue;
      var k = j * gw + i; this.dx[k] *= 1 - w; this.dy[k] *= 1 - w;
    }
    this.dirty = true;
  };
  /** Protected areas: s > 0 protects, s < 0 releases. */
  Field.prototype.protect = function (cx, cy, r, s) {
    var c = this.cell, gw = this.gw;
    var i0 = Math.max(0, Math.floor((cx - r) / c)), i1 = Math.min(gw - 1, Math.ceil((cx + r) / c));
    var j0 = Math.max(0, Math.floor((cy - r) / c)), j1 = Math.min(this.gh - 1, Math.ceil((cy + r) / c));
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var w = Math.min(1, falloff(Math.hypot(i * c - cx, j * c - cy) / r) * 1.6);
      if (!w) continue;
      var k = j * gw + i; this.fr[k] = clamp(this.fr[k] + w * s, 0, 1);
    }
    this.frDirty = true;
  };
  /** Guard for the combined body sliders (presets mix opposite pushes, e.g. waist in + hips out):
   *  wherever the map q → q + D(q) folds, crushes (det J < 0.55) or shears (a neighbour's offset
   *  differs by more than 0.4 cell per cell across the push), the offsets around are relaxed toward
   *  their neighbours' until none is left. Forward differences catch a cell-scale zig-zag too. */
  Field.prototype.untangle = function (pin) {
    var c = this.cell, gw = this.gw, gh = this.gh, dx = this.dx, dy = this.dy, fr = this.fr;
    // Only where something moves.
    var i0 = gw, i1 = -1, j0 = gh, j1 = -1;
    for (var j = 0; j < gh; j++) for (var i = 0; i < gw; i++) {
      var k = j * gw + i;
      if (Math.abs(dx[k]) > 0.01 || Math.abs(dy[k]) > 0.01) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
    }
    if (i1 < 0) return 0;
    i0 = Math.max(0, i0 - 3); i1 = Math.min(gw - 1, i1 + 3); j0 = Math.max(0, j0 - 3); j1 = Math.min(gh - 1, j1 + 3);
    var bw = i1 - i0 + 1, bh = j1 - j0 + 1, bad = new Uint8Array(bw * bh), grow = new Uint8Array(bw * bh);
    var it = 0;
    for (; it < 40; it++) {
      bad.fill(0);
      var nb = 0;
      for (var j2 = j0; j2 <= Math.min(j1, gh - 2); j2++) for (var i2 = i0; i2 <= Math.min(i1, gw - 2); i2++) {
        var k2 = j2 * gw + i2;
        var ax = (dx[k2 + 1] - dx[k2]) / c, by = (dx[k2 + gw] - dx[k2]) / c, cx = (dy[k2 + 1] - dy[k2]) / c, dd = (dy[k2 + gw] - dy[k2]) / c;
        if ((1 + ax) * (1 + dd) - by * cx < 0.55 || Math.abs(by) > 0.4 || Math.abs(cx) > 0.4) { bad[(j2 - j0) * bw + (i2 - i0)] = 1; nb++; }
      }
      if (!nb) break;
      // The flagged cells and 2 around them, relaxed (Gauss-Seidel, 4 sweeps; protected cells hold).
      grow.fill(0);
      for (var b = 0; b < bw * bh; b++) if (bad[b]) {
        var bi = b % bw, bj = (b - bi) / bw;
        for (var v = -2; v <= 3; v++) for (var u = -2; u <= 3; u++) { var gi = bi + u, gj = bj + v; if (gi >= 0 && gj >= 0 && gi < bw && gj < bh) grow[gj * bw + gi] = 1; }
      }
      for (var sw = 0; sw < 4; sw++) for (var b2 = 0; b2 < bw * bh; b2++) {
        if (!grow[b2]) continue;
        var i3 = i0 + b2 % bw, j3 = j0 + ((b2 - (b2 % bw)) / bw), k3 = j3 * gw + i3, w = (1 - fr[k3]) * (pin ? 1 - pin[k3] : 1);
        if (w <= 0) continue;
        // Neighbours (the frame's edge cells use themselves: zero slope across the edge).
        var kl = i3 > 0 ? k3 - 1 : k3, kr = i3 < gw - 1 ? k3 + 1 : k3, ku = j3 > 0 ? k3 - gw : k3, kd = j3 < gh - 1 ? k3 + gw : k3;
        dx[k3] += w * ((dx[kl] + dx[kr] + dx[ku] + dx[kd]) / 4 - dx[k3]);
        dy[k3] += w * ((dy[kl] + dy[kr] + dy[ku] + dy[kd]) / 4 - dy[k3]);
      }
    }
    this.dirty = true;
    return it;
  };
  Field.prototype.used = function () { for (var k = 0; k < this.dx.length; k++) if (this.dx[k] !== 0 || this.dy[k] !== 0) return true; return false; };
  Field.prototype.anyProtect = function () { for (var k = 0; k < this.fr.length; k++) if (this.fr[k] > 0) return true; return false; };
  /** Upload format: displacement in photo-normalised units (dx / W, dy / H). */
  Field.prototype.packed = function () {
    for (var k = 0; k < this.dx.length; k++) { this.up[2 * k] = this.dx[k] / this.W; this.up[2 * k + 1] = this.dy[k] / this.H; }
    return this.up;
  };

  /** Applies points [from..] of a recorded stroke {t, r, s, pts} (normalised) to the field. */
  var WARP_TOOLS = ['push', 'bloat', 'shrink', 'restore', 'protect', 'unprotect'];
  function applyWarpStroke(field, st, from) {
    var L = field.L, r = st.r * L, s = st.s, P = st.pts;
    for (var i = Math.max(from || 0, st.t === 'push' ? 1 : 0); i < P.length; i++) {
      var x = P[i][0] * L, y = P[i][1] * L;
      if (st.t === 'push') {
        var px = P[i - 1][0] * L, py = P[i - 1][1] * L, dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
        var n = Math.max(1, Math.ceil(d / (r * 0.12)));
        for (var k = 1; k <= n; k++) field.push(px + dx * k / n, py + dy * k / n, dx / n, dy / n, r, s);
      } else if (st.t === 'bloat') field.scale([x, y], r, 0.05 * s);
      else if (st.t === 'shrink') field.scale([x, y], r, -0.05 * s);
      else if (st.t === 'restore') field.restore(x, y, r, 0.25 * s);
      else if (st.t === 'protect') field.protect(x, y, r, 1);
      else if (st.t === 'unprotect') field.protect(x, y, r, -1);
    }
  }

  // ---- Body (v2, 2026-10-21) ----------------------------------------------------
  // Adam : « certaines features… dans la partie body sont un peu buggées… fais
  // quelque chose d'extrêmement sophistiqué… un niveau supérieur à Peachy » —
  // et « en changeant certains paramètres du body, ça modifiait le format de
  // l'image ». Principles:
  //  - The SILHOUETTE drives everything. A person mask (MediaPipe pose
  //    segmentation, snapped to the photo's edges by a guided filter) is
  //    measured ONCE into a body snapshot kept in the recipe (R.pose, v: 2):
  //    torso edges every 2.5 % of the torso length with the arms told apart,
  //    limb widths, the head, the person's vertical extent, the straight
  //    background lines next to the body.
  //  - A slider moves silhouette EDGES, not blobs: on every torso slice, a
  //    monotone 1-D remap across the body (centre fixed, edge moved, back to
  //    identity a margin away in the background). Monotone = never a fold or
  //    a tear; an arm touching the waist moves WITH it instead of being
  //    squeezed; an arm with a gap stays put; straight background lines (door
  //    frames, mirrors, walls) are anchors the remap never crosses.
  //  - Longer legs: a row remap that KEEPS THE CANVAS SIZE — the background
  //    above the head and below the feet gives the room, never the face.
  var BODY = ['waist', 'hips', 'breasts', 'belly', 'thighs', 'arms', 'shoulders', 'legs', 'neck', 'head'];
  /** One-tap looks (Natural = « Auto »), better than one fixed auto: tap again to undo. */
  var BODY_PRESETS = {
    natural: { waist: 32, hips: 16, thighs: 14, arms: 14, legs: 22 },
    curvy: { waist: 45, hips: 45, breasts: 30, legs: 15 },
    slim: { waist: 35, hips: -15, belly: 30, thighs: 30, arms: 30, shoulders: 10, legs: 25 },
  };
  var BODY_AUTO = BODY_PRESETS.natural;
  var TOR_T0 = -0.25, TOR_DT = 0.025, TOR_N = 73;   // torso slices: t = TOR_T0 + i·TOR_DT (shoulders 0, hips 1)
  var LIMB_N = 13;                                   // samples along each limb segment
  var LIMB_SEG = { armL: ['shL', 'elL', 'wrL'], armR: ['shR', 'elR', 'wrR'], legL: ['hpL', 'knL', 'anL'], legR: ['hpR', 'knR', 'anR'] };
  var ROW_N = 2048;                                  // longer legs: row remap samples

  /** Raised-cosine window: 1 at c, 0 beyond c ± h. */
  var win = function (t, c, h) { var x = Math.abs(t - c) / h; return x >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * x); };
  /** Smooth 0→1 ramp between a and b. */
  var ramp = function (x, a, b) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /** Monotone cubic (PCHIP) through n points with X and Y strictly increasing.
   *  Slope at X[0] = first secant (uniform scaling near the axis), slope ≤ 1 at
   *  X[n-1] so it joins the identity beyond. Monotone ⇒ no fold, ever. */
  var MT = new Float64Array(8);
  function monoEval(X, Y, n, x) {
    if (x >= X[n - 1]) return Y[n - 1] + (x - X[n - 1]);
    if (x <= X[0]) return Y[0] + (x - X[0]) * (Y[1] - Y[0]) / (X[1] - X[0]);
    MT[0] = (Y[1] - Y[0]) / (X[1] - X[0]);
    for (var k = 1; k < n; k++) {
      var d0 = (Y[k] - Y[k - 1]) / (X[k] - X[k - 1]);
      if (k === n - 1) { MT[k] = Math.min(1, 3 * d0); break; }
      var d1 = (Y[k + 1] - Y[k]) / (X[k + 1] - X[k]);
      if (d0 <= 0 || d1 <= 0) { MT[k] = 0; continue; }
      var h0 = X[k] - X[k - 1], h1 = X[k + 1] - X[k], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      MT[k] = (w1 + w2) / (w1 / d0 + w2 / d1);
    }
    MT[0] = Math.min(MT[0], 3 * (Y[1] - Y[0]) / (X[1] - X[0]));
    var i = 0; while (i < n - 2 && x > X[i + 1]) i++;
    var h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * MT[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * MT[i + 1];
  }
  /** Control points of one side of a slice: centre fixed, edge e moved by d (px, + outward),
   *  what is attached beyond (arm g..o, weight a) moved by a·d, identity again at m.
   *  Fills CX (out) / CY (source) and returns the count (0 = nothing moves). */
  var CX = new Float64Array(6), CY = new Float64Array(6);
  function sliceCtl(e, g, o, a, m, d) {
    if (!(e > 1) || !(m > e + 1) || Math.abs(d) < 0.05) return 0;
    // Never more than the room there is: the edge can't cross the centre or the margin.
    var top = (a > 0.02 && o > e ? o : e);
    d = clamp(d, -0.45 * e, 0.45 * (m - top));
    var n = 0;
    CX[n] = 0; CY[n] = 0; n++;
    CX[n] = e + d; CY[n] = e; n++;
    if (a > 0.02 && o > e) {
      var dd = a * d;
      if (g > e + 1 && g + dd > CX[n - 1] + 0.5) { CX[n] = g + dd; CY[n] = g; n++; }
      if (o + dd > CX[n - 1] + 0.5 && o > CY[n - 1] + 0.5) { CX[n] = o + dd; CY[n] = o; n++; }
    }
    if (m <= CX[n - 1] + 0.5 || m <= CY[n - 1] + 0.5) return 0;
    CX[n] = m; CY[n] = m; n++;
    return n;
  }

  /** Uniform cubic B-spline weights for the 4 samples around a fraction w. */
  var BW = new Float64Array(4);
  function bsplineW(w) {
    var w2 = w * w, w3 = w2 * w;
    BW[0] = (1 - 3 * w + 3 * w2 - w3) / 6; BW[1] = (4 - 6 * w2 + 3 * w3) / 6; BW[2] = (1 + 3 * w + 3 * w2 - 3 * w3) / 6; BW[3] = w3 / 6;
  }
  /** Where the point at distance av from the axis looks in the photo, for one slice [e, g, o, a, m, d]. */
  function sliceSrc(Q, av) {
    if (!(Q[0] > 0) || av >= Q[4]) return av;
    var n = sliceCtl(Q[0], Q[1], Q[2], Q[3], Q[4], Q[5]);
    return n ? monoEval(CX, CY, n, av) : av;
  }
  /** Torso: per-side edge displacement (px) of slice i for the body sliders. */
  function torsoDeltas(body, pose, L, side, i, e, cx) {
    cx = cx || {};
    var t = TOR_T0 + i * TOR_DT, v = function (k) { return clamp(body[k] || 0, -100, 100) / 100; }, bo = cx.boost || 1;
    // Strength at ±100: slimming a little stronger than widening (natural ranges, see research).
    var sv = function (k, pos, neg) { var x = v(k); return x * (x > 0 ? pos : neg) * bo; };
    var view = pose.view || 'front', front = pose.face ? pose.face === side : false, backish = pose.back === true;
    var d = 0;
    // Waist: an hourglass pinch centred on the narrowest slice, both sides.
    var tw = cx.tw || pose.tw || 0.68;
    if (body.waist) d -= sv('waist', 0.14, 0.1) * (cx.wK || 1) * win(t, tw, t < tw ? (cx.wUp || 0.22) : 0.3) * e;
    // Hips: widest slice below the hip line; in a side view mostly the back (the curve).
    if (body.hips) {
      var hk = view === 'side' && pose.face ? (front ? 0.3 : 1.3) : 1;
      d += sv('hips', 0.11, 0.09) * win(t, pose.th || 1.12, 0.32) * e * hk;
    }
    // Belly: in a side view the front edge comes in; from the front a light flattening.
    if (body.belly) {
      if (view === 'side') { if (front && !backish) d -= sv('belly', 0.15, 0.1) * win(t, 0.84, 0.3) * e; }
      else if (view === 'front') d -= sv('belly', 0.045, 0.035) * win(t, 0.86, 0.28) * e;
    }
    // Breasts in a side view: the front edge of the chest.
    if (body.breasts && view === 'side' && front && !backish) d += sv('breasts', 0.15, 0.1) * win(t, 0.3, 0.25) * e;
    // Shoulders: the outer line at the shoulders (the arms follow).
    if (body.shoulders && e < 0.8 * pose.sw * L) d -= sv('shoulders', 0.09, 0.08) * win(t, -0.02, 0.2) * e;
    return d;
  }

  /** Body sliders → field operations, from the body snapshot (v2). */
  function applyBody(field, body, pose) {
    if (!pose || pose.v !== 2 || !body || !BODY.some(function (k) { return k !== 'legs' && k !== 'neck' && body[k]; })) return;
    var L = field.L, tor = pose.tor;
    var Sm = [pose.sm[0] * L, pose.sm[1] * L], Hm = [pose.hm[0] * L, pose.hm[1] * L];
    var T = Math.max(1, Math.hypot(Hm[0] - Sm[0], Hm[1] - Sm[1]));
    var a = [(Hm[0] - Sm[0]) / T, (Hm[1] - Sm[1]) / T], p = [a[1], -a[0]];
    // A small figure (full body far away): the same proportions would move a few pixels only —
    // up to 1.4× stronger (the guard below keeps it clean).
    var cx = { boost: clamp(0.28 / Math.max(0.05, pose.T || 0.3), 1, 1.4) };
    var v = function (k) { return clamp(body[k] || 0, -100, 100) / 100; };
    var sv = function (k, pos, neg) { var x = v(k); return x * (x > 0 ? pos : neg) * cx.boost; };
    // Side view (a robe, a gown, crossed arms): no clear narrowest slice → the waist goes back to
    // its usual place, reaches less high and pulls a little less (never up into the bust).
    if (tor && pose.view === 'side') {
      var jt = function (t) { return clamp(Math.round((t - TOR_T0) / TOR_DT), 0, TOR_N - 1); };
      var wAt = function (t) { return tor.el[jt(t)] + tor.er[jt(t)]; };
      var tw0 = pose.tw || 0.68, wmin = wAt(tw0), up = 0;
      for (var tq = 0.3; tq <= tw0 - 0.1; tq += TOR_DT) up = Math.max(up, wAt(tq));
      var clar = wmin > 0 && up > 0 ? clamp((Math.min(up, wAt(pose.th || 1.12)) / wmin - 1) / 0.12, 0, 1) : 0;
      cx.tw = clar * tw0 + (1 - clar) * 0.68; cx.wUp = 0.12 + 0.1 * clar; cx.wK = 0.8 + 0.2 * clar;
    }

    // 1. Torso slices: one remap per side and slice, interpolated between slices.
    var torsoOn = ['waist', 'hips', 'belly', 'shoulders'].some(function (k) { return body[k]; }) || (body.breasts && pose.view === 'side');
    if (torsoOn && tor) {
      var S = { '-1': [], '1': [] }, raw = { '-1': [], '1': [] };
      var reach = 0, maxD = 0;
      [-1, 1].forEach(function (sd) {
        var k = sd < 0 ? 'l' : 'r';
        for (var i = 0; i < TOR_N; i++) {
          var e = tor['e' + k][i] * L, g = tor['g' + k][i] * L, o = tor['o' + k][i] * L, aa = tor['a' + k][i], m = tor['m' + k][i] * L;
          var d = e > 0 ? torsoDeltas(body, pose, L, sd, i, e, cx) : 0;
          raw[sd][i] = Math.abs(d);
          // Where nothing can move (frame, no room), the displacement is 0 BEFORE smoothing,
          // so it fades in over the neighbours instead of stopping on a seam.
          if (!(m > e + 1)) d = 0;
          else if (d > 0) d = Math.min(d, 0.45 * (m - (aa > 0.02 && o > e ? o : e)));
          d *= ramp(i, 0, 5) * (1 - ramp(i, TOR_N - 7, TOR_N - 1));
          S[sd].push([e, g, o, aa, m, d]);
          if (m > reach) reach = m;
          if (Math.abs(d) > maxD) maxD = Math.abs(d);
        }
      });
      // Both sides alike: where one side has less room (an arm, a bar, the frame), the other
      // doesn't go twice as far — a lopsided pair of hips looks wrong at once.
      var got = { '-1': 0, '1': 0 }, want = { '-1': 0, '1': 0 };
      for (var ib = 0; ib < TOR_N; ib++) {
        var Lq = S['-1'][ib], Rq = S['1'][ib];
        if (!(Lq[4] > Lq[0] + 1 && Rq[4] > Rq[0] + 1) || !raw['-1'][ib] || !raw['1'][ib]) continue;
        got['-1'] += Math.abs(Lq[5]); want['-1'] += raw['-1'][ib]; got['1'] += Math.abs(Rq[5]); want['1'] += raw['1'][ib];
      }
      if (want['-1'] > 0 && want['1'] > 0) {
        var aL = got['-1'] / want['-1'], aR = got['1'] / want['1'], hi = aL > aR ? '-1' : '1', lo2 = Math.min(aL, aR), hi2 = Math.max(aL, aR);
        if (hi2 > 0 && lo2 / hi2 < 0.7) { var kk2 = lo2 / 0.7 / hi2; S[hi].forEach(function (x) { x[5] *= kk2; }); }
      }
      // Displacements smoothed from slice to slice: no step between neighbours, ever.
      [-1, 1].forEach(function (sd) { var dd = S[sd].map(function (x) { return x[5]; }); smooth1(dd, 2.5); S[sd].forEach(function (x, j) { x[5] = dd[j]; }); });
      if (maxD > 0.05) {
        var t0 = TOR_T0 * T, t1 = (TOR_T0 + (TOR_N - 1) * TOR_DT) * T;
        var corners = [[t0, -reach], [t0, reach], [t1, -reach], [t1, reach]].map(function (c) { return [Sm[0] + a[0] * c[0] + p[0] * c[1], Sm[1] + a[1] * c[0] + p[1] * c[1]]; });
        var xs = corners.map(function (c) { return c[0]; }), ys = corners.map(function (c) { return c[1]; });
        field.apply(Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys), maxD * 1.2, function (qx, qy, out) {
          var rx = qx - Sm[0], ry = qy - Sm[1], tt = (rx * a[0] + ry * a[1]) / T, vv = rx * p[0] + ry * p[1];
          var fi = (tt - TOR_T0) / TOR_DT;
          if (fi < 0 || fi > TOR_N - 1) return false;
          var i = Math.min(TOR_N - 2, Math.floor(fi)), w = fi - i, sd = vv < 0 ? -1 : 1, av = Math.abs(vv);
          // Each slice's own remap, blended over 4 slices with cubic B-spline weights
          // (all ≥ 0, sum 1): monotone maps blend into a monotone, C2-smooth map —
          // no step and no angle between slices (thin lines stay smooth curves).
          var src = 0;
          bsplineW(w);
          for (var k3 = 0; k3 < 4; k3++) src += BW[k3] * sliceSrc(S[sd][clamp(i - 1 + k3, 0, TOR_N - 1)], av);
          var dv = (src - av) * sd;
          if (Math.abs(dv) < 1e-3) return false;
          out[0] = p[0] * dv; out[1] = p[1] * dv; return true;
        });
      }
    }

    // 2. Limbs (arms, thighs): the same remap across each segment, toward its axis.
    var limbOp = function (P, Q, ea, eb, ma, mb, amt, taper) {
      var len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len < 6 || !amt) return;
      var d = [(Q[0] - P[0]) / len, (Q[1] - P[1]) / len], nn = [d[1], -d[0]];
      var reach = 0, maxD = 0;
      for (var j = 0; j < LIMB_N; j++) { reach = Math.max(reach, ma[j] * L, mb[j] * L); maxD = Math.max(maxD, Math.abs(amt) * Math.max(ea[j], eb[j]) * L); }
      if (!reach || maxD < 0.05) return;
      var ext = 0.12 * len;
      var x0 = Math.min(P[0], Q[0]) - reach - ext, x1 = Math.max(P[0], Q[0]) + reach + ext, y0 = Math.min(P[1], Q[1]) - reach - ext, y1 = Math.max(P[1], Q[1]) + reach + ext;
      field.apply(x0, y0, x1, y1, maxD * 1.2, function (qx, qy, out) {
        var rx = qx - P[0], ry = qy - P[1], s = (rx * d[0] + ry * d[1]) / len, vv = rx * nn[0] + ry * nn[1];
        var w = taper(s);
        if (!w) return false;
        var fj = clamp(s, 0, 1) * (LIMB_N - 1), j = Math.min(LIMB_N - 2, Math.floor(fj)), f = fj - j;
        var pos = vv >= 0, E = pos ? ea : eb, M = pos ? ma : mb, av = Math.abs(vv);
        var one = function (k) { k = clamp(k, 0, LIMB_N - 1); var e = E[k] * L; return e > 0 ? sliceSrc([e, 0, 0, 0, M[k] * L, -amt * w * e], av) : av; };
        bsplineW(f);
        var src = BW[0] * one(j - 1) + BW[1] * one(j) + BW[2] * one(j + 1) + BW[3] * one(j + 2), dv = (src - av) * (pos ? 1 : -1);
        if (Math.abs(dv) < 1e-3) return false;
        out[0] = nn[0] * dv; out[1] = nn[1] * dv; return true;
      });
    };
    var lmPx = function (k) { var q = (pose.lm && pose.lm[k]) || (pose.lx && pose.lx[k]); return q ? [q[0] * L, q[1] * L] : null; };
    var limbs = pose.limb || {};
    var segOp = function (name, seg, amt, taper) {
      var ks = LIMB_SEG[name], P = lmPx(ks[seg]), Q = lmPx(ks[seg + 1]), lb = limbs[name];
      if (!P || !Q || !lb) return;
      var o = seg * LIMB_N, sl = function (arr) { return arr.slice(o, o + LIMB_N); };
      limbOp(P, Q, sl(lb.a), sl(lb.b), sl(lb.ma), sl(lb.mb), amt, taper);
    };
    // Joints taper off so the elbow, knee and shoulder keep their shape.
    var mid = function (s) { return ramp(s, -0.1, 0.22) * (1 - ramp(s, 0.8, 1.08)); };
    if (body.arms) ['armL', 'armR'].forEach(function (k) { segOp(k, 0, sv('arms', 0.15, 0.1), mid); segOp(k, 1, sv('arms', 0.11, 0.08), mid); });
    if (body.thighs) ['legL', 'legR'].forEach(function (k) {
      segOp(k, 0, sv('thighs', 0.11, 0.07), function (s) { return ramp(s, 0.05, 0.3) * (1 - ramp(s, 0.82, 1.08)); });
      segOp(k, 1, sv('thighs', 0.05, 0.04), mid);
    });

    // 3. Breasts from the front: a soft radial scale on each side of the chest.
    var at = function (t) { return [Sm[0] + a[0] * t * T, Sm[1] + a[1] * t * T]; };
    var torE = function (k, t) { var i = clamp(Math.round((t - TOR_T0) / TOR_DT), 0, TOR_N - 1); return tor && tor['e' + k][i] > 0 ? tor['e' + k][i] * L : 0.5 * pose.sw * L; };
    if (body.breasts && pose.view !== 'back' && !pose.back && (pose.view !== 'side' || pose.face)) {
      if (pose.view === 'side') {
        var ef = torE(pose.face < 0 ? 'l' : 'r', 0.3), cs = at(0.32);
        field.scale([cs[0] + p[0] * pose.face * 0.55 * ef, cs[1] + p[1] * pose.face * 0.55 * ef], 0.5 * ef, sv('breasts', 0.11, 0.08));
      } else [-1, 1].forEach(function (sd) {
        var e = torE(sd < 0 ? 'l' : 'r', 0.3), c = at(0.33);
        field.scale([c[0] + p[0] * sd * 0.5 * e, c[1] + p[1] * sd * 0.5 * e], 0.58 * e, sv('breasts', 0.32, 0.16));
      });
    }
    // 4. Belly from the front: the stomach flattens (radial, gentle).
    if (body.belly && pose.view === 'front') {
      var eb2 = Math.min(torE('l', 0.85), torE('r', 0.85));
      field.scale(at(0.84), 0.75 * eb2, -sv('belly', 0.11, 0.08));
    }
    // No fold, crush or shear anywhere, whatever the sliders add up to.
    field.untangle();
    // 5. Head: scaled toward the chin, so the neck stays attached (a pure scale: no fold possible).
    if (body.head && pose.head) {
      var hc = [pose.head.c[0] * L, pose.head.c[1] * L], hr = pose.head.r * L, pv = [pose.head.p[0] * L, pose.head.p[1] * L];
      var ha = sv('head', 0.09, 0.06), R = 1.55 * hr;
      field.apply(hc[0] - R, hc[1] - R, hc[0] + R, hc[1] + R, Math.abs(ha) * R * 1.2, function (qx, qy, out) {
        var w = falloff(Math.hypot(qx - hc[0], qy - hc[1]) / R);
        if (!w) return false;
        out[0] = (qx - pv[0]) * ha * w; out[1] = (qy - pv[1]) * ha * w; return true;
      });
    }
  }

  /** Longer legs: a row remap (output row → photo row, as an offset in height
   *  fractions, ROW_N samples) that stretches thighs-to-ankles and takes the
   *  room from the background above the head and below the feet — the canvas
   *  keeps its exact size. null = no change. */
  function legsBand(pose, W, H) {
    if (!pose || pose.v !== 2) return null;
    var L = Math.max(W, H), lm = pose.lm || {}, hip = pose.hm[1] * L, kn = [], an = [], open = false;
    // Standing legs only: per side, the thigh goes down and hip → ankle covers most of the
    // leg's length (kneeling and sitting legs are folded: stretching them stretches the hips).
    [['hpL', 'knL', 'anL'], ['hpR', 'knR', 'anR']].forEach(function (k) {
      var hp = lm[k[0]] || pose.hm, kq = lm[k[1]], aq = lm[k[2]];
      if (!hp || !kq) return;
      var th = Math.hypot(kq[0] - hp[0], kq[1] - hp[1]);
      if (!(th > 0) || kq[1] - hp[1] < 0.75 * th || kq[1] * L > H * 0.96) return;
      if (aq && aq[1] * L < H * 1.02) {
        var sh = Math.hypot(aq[0] - kq[0], aq[1] - kq[1]);
        if (aq[1] - hp[1] > 0.82 * (th + sh) && aq[1] - kq[1] > 0.7 * sh) { kn.push(kq[1] * L); an.push(aq[1] * L); }
      } else { kn.push(kq[1] * L); open = true; }
    });
    if (!kn.length) return null;
    var avg = function (q) { return q.reduce(function (s0, x) { return s0 + x; }, 0) / q.length; };
    var k0 = avg(kn), a0 = an.length ? avg(an) : null;
    if (k0 < hip + 0.03 * H) return null;
    // Feet out of the frame: the stretch runs to the bottom edge and what passes it leaves the frame.
    // From the side or behind, the buttocks hang lower: the stretch starts further down the thigh.
    var a1 = hip + (pose.view === 'side' || pose.back ? 0.45 : 0.35) * (k0 - hip);
    if (open || a0 == null) return { a: a1, b: H, open: true };
    if (a0 < k0 + 0.03 * H) return null;
    return { a: a1, b: Math.min(H, a0 + 0.015 * H), open: false };
  }
  function legsRowMap(body, pose, W, H) {
    var vL = body ? clamp(body.legs || 0, -100, 100) / 100 : 0, vN = body ? clamp(body.neck || 0, -100, 100) / 100 : 0;
    if ((!vL && !vN) || !pose || pose.v !== 2) return null;
    var L = Math.max(W, H), lm = pose.lm || {};
    var ysh = clamp(pose.sm[1] * L, 0, H), lb = vL ? legsBand(pose, W, H) : null;
    // Bands: legs (mid-thigh → ankles, up to +12 %) and neck (chin → shoulders, up to +25 %).
    var bands = [];
    // Feet out of the frame: longer only (shorter would have to invent legs or stretch the sky).
    if (lb && !(lb.open && vL < 0)) bands.push({ a: lb.a, b: lb.b, k: 1 + 0.12 * vL, open: lb.open });
    var chin = pose.head ? pose.head.p[1] * L : (lm.nose ? lm.nose[1] * L + 0.06 * H : null);
    if (vN && chin != null && ysh > chin + 0.015 * H) bands.push({ a: chin, b: ysh, k: 1 + 0.25 * vN, neck: true });
    if (!bands.length) return null;
    var lgB = bands.filter(function (bd) { return !bd.neck; })[0];
    var top = clamp((pose.top || 0) * L, 0, H), bot = clamp((pose.bot || 1) * L, 0, H);
    var N = 1024, dy = H / N, f = new Float64Array(N);
    var padT = Math.max(0, top - 0.025 * H), padB = Math.min(H, bot + 0.02 * H);
    var bw = bands.map(function () { return new Float64Array(N); }), wT = new Float64Array(N), wM = new Float64Array(N), wB = new Float64Array(N);
    var IT = 0, IM = 0, IB = 0, IBand = bands.map(function () { return 0; });
    for (var i = 0; i < N; i++) {
      var y = (i + 0.5) * dy;
      bands.forEach(function (bd, n) {
        var sft = bd.neck ? 0.008 * H : 0.02 * H;
        bw[n][i] = ramp(y, bd.a - sft, bd.a + sft) * (bd.open ? 1 : 1 - ramp(y, bd.b - sft, bd.b + sft));
        IBand[n] += bw[n][i] * dy;
      });
      // Room: the background above the head, below the feet; a little of the torso
      // (shoulders → thighs) only for the legs and only if needed — never the head.
      wT[i] = padT > 0 ? 1 - ramp(y, padT - 0.02 * H, padT) : 0;
      wB[i] = padB < H ? ramp(y, padB, padB + 0.02 * H) : 0;
      wM[i] = lgB ? ramp(y, ysh + 0.04 * H, ysh + 0.07 * H) * (1 - ramp(y, lgB.a - 0.04 * H, lgB.a)) : 0;
      IT += wT[i] * dy; IM += wM[i] * dy; IB += wB[i] * dy;
    }
    // An open legs band (feet out of the frame) longer: its extra leaves the frame at the bottom.
    var E = 0, over = 0;
    bands.forEach(function (bd, n) { var x = (bd.k - 1) * IBand[n]; if (bd.open && x > 0) over += x; else E += x; });
    var xT = 0, xB = 0, xM = 0;
    if (E >= 0) {
      // Feet stay put: the room above the head first, then below the feet, then 3 % of the torso; beyond, the effect is capped.
      xT = Math.min(E, 0.5 * IT); var rem = E - xT;
      xB = Math.min(rem, 0.5 * IB); rem -= xB;
      xM = Math.min(rem, 0.03 * IM); rem -= xM;
      if (rem > 1e-6) { var keep = (E - rem) / E; bands.forEach(function (bd) { if (!(bd.open && bd.k > 1)) bd.k = 1 + (bd.k - 1) * keep; }); }
    } else {
      // Shorter: the background around gives back the room (never the body).
      var IA = IT + IB;
      if (IA < 1e-6) return null;
      xT = E * IT / IA; xB = E * IB / IA;
    }
    for (var i2 = 0; i2 < N; i2++) {
      var sum = 1;
      bands.forEach(function (bd, n) { sum += (bd.k - 1) * bw[n][i2]; });
      f[i2] = sum - (IT ? xT / IT * wT[i2] : 0) - (IM ? xM / IM * wM[i2] : 0) - (IB ? xB / IB * wB[i2] : 0);
    }
    // Cumulative: photo row → output row; invert into the output → photo table.
    var cum = new Float64Array(N + 1);
    for (var i3 = 0; i3 < N; i3++) cum[i3 + 1] = cum[i3] + f[i3] * dy;
    var scale = H / (cum[N] - over);
    var lut = new Float32Array(ROW_N), j2 = 0;
    for (var o = 0; o < ROW_N; o++) {
      var yo = (o + 0.5) / ROW_N * H / scale;
      while (j2 < N - 1 && cum[j2 + 1] < yo) j2++;
      var seg = cum[j2 + 1] - cum[j2], ys2 = (j2 + (seg > 0 ? (yo - cum[j2]) / seg : 0)) * dy;
      lut[o] = ys2 / H - (o + 0.5) / ROW_N;
    }
    return lut;
  }

  // ---- MediaPipe (body + skin), loaded on demand from the public CDNs --------
  var MP_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.1.0';
  var POSE_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';
  var SEG_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
  var mp = {};
  function mpVision() {
    if (!mp.vision) mp.vision = (async function () {
      var mod;
      try { mod = await import(MP_CDN + '/vision_bundle.mjs'); } catch (e) { mod = await import(MP_CDN + '/+esm'); }
      return { mod: mod, fs: await mod.FilesetResolver.forVisionTasks(MP_CDN + '/wasm') };
    })().catch(function (e) { mp.vision = null; throw e; });
    return mp.vision;
  }
  function mpTask(key, make) {
    if (!mp[key]) mp[key] = mpVision().then(function (v) {
      return make(v, 'GPU').catch(function () { return make(v, 'CPU'); });
    }).catch(function (e) { mp[key] = null; throw e; });
    return mp[key];
  }
  // Pose + the person's segmentation mask (sharper on a full body than the selfie model).
  var mpPose = function () { return mpTask('pose', function (v, d) { return v.mod.PoseLandmarker.createFromOptions(v.fs, { baseOptions: { modelAssetPath: POSE_MODEL, delegate: d }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true }); }); };
  var mpSeg = function () { return mpTask('seg', function (v, d) { return v.mod.ImageSegmenter.createFromOptions(v.fs, { baseOptions: { modelAssetPath: SEG_MODEL, delegate: d }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false }); }); };
  /** The photo at most `max` px (1024 by default) on its long side, for the models. */
  function smallCopy(bmp, max) {
    var k = Math.min(1, (max || 1024) / Math.max(bmp.width, bmp.height));
    var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  }
  /** Skin (face + body) and person masks: { w, h, skin: Float32Array, person: Float32Array }. */
  async function segmentPhoto(bmp) {
    var seg = await mpSeg(), res = seg.segment(smallCopy(bmp));
    try {
      var m = res.confidenceMasks || [];
      if (m.length < 4) return null;
      var w = m[0].width, h = m[0].height, bg = m[0].getAsFloat32Array(), bs = m[2].getAsFloat32Array(), fs = m[3].getAsFloat32Array();
      var hr = m[1].getAsFloat32Array();
      var skin = new Float32Array(w * h), person = new Float32Array(w * h), hair = new Float32Array(w * h);
      for (var i = 0; i < w * h; i++) { skin[i] = Math.min(1, bs[i] + fs[i]); person[i] = 1 - bg[i]; hair[i] = hr[i]; }
      return { w: w, h: h, skin: skin, person: person, hair: hair };
    } finally { if (res.close) res.close(); else (res.confidenceMasks || []).forEach(function (x) { try { x.close(); } catch (e) {} }); }
  }
  // ---- Body snapshot (v2): pose + a sharp person mask, measured once -------------
  var DET_RES = 1280;
  /** Box mean (radius r, clamped at the borders) through an integral image. */
  function boxMean(src, w, h, r) {
    var W1 = w + 1, S = new Float64Array(W1 * (h + 1)), out = new Float32Array(w * h);
    for (var y = 0; y < h; y++) { var rs = 0, o = (y + 1) * W1, u = y * W1; for (var x = 0; x < w; x++) { rs += src[y * w + x]; S[o + x + 1] = S[u + x + 1] + rs; } }
    for (var y2 = 0; y2 < h; y2++) {
      var y0 = Math.max(0, y2 - r), y1 = Math.min(h, y2 + r + 1);
      for (var x2 = 0; x2 < w; x2++) {
        var x0 = Math.max(0, x2 - r), x1 = Math.min(w, x2 + r + 1);
        out[y2 * w + x2] = (S[y1 * W1 + x1] - S[y0 * W1 + x1] - S[y1 * W1 + x0] + S[y0 * W1 + x0]) / ((y1 - y0) * (x1 - x0));
      }
    }
    return out;
  }
  /** Guided filter (He et al.): the mask p snapped to the edges of the guide I. */
  function guidedFilter(I, p, w, h, r, eps) {
    var n = w * h, Ip = new Float32Array(n), II = new Float32Array(n);
    for (var i = 0; i < n; i++) { Ip[i] = I[i] * p[i]; II[i] = I[i] * I[i]; }
    var mI = boxMean(I, w, h, r), mp = boxMean(p, w, h, r), mIp = boxMean(Ip, w, h, r), mII = boxMean(II, w, h, r);
    var A = Ip, B = II;
    for (var j = 0; j < n; j++) { var va = mII[j] - mI[j] * mI[j], cv = mIp[j] - mI[j] * mp[j]; A[j] = cv / (va + eps); B[j] = mp[j] - A[j] * mI[j]; }
    var mA = boxMean(A, w, h, r), mB = boxMean(B, w, h, r), q = new Float32Array(n);
    for (var k = 0; k < n; k++) q[k] = clamp(mA[k] * I[k] + mB[k], 0, 1);
    return q;
  }
  /** Mean of s×s blocks (s ≥ 1): a w×h plane → ceil(w/s)×ceil(h/s). */
  function downBlocks(a, w, h, s) {
    var lw = Math.ceil(w / s), lh = Math.ceil(h / s), o = new Float32Array(lw * lh);
    for (var j = 0; j < lh; j++) for (var i = 0; i < lw; i++) {
      var sum = 0, c = 0;
      for (var y = j * s; y < Math.min(h, j * s + s); y++) for (var x = i * s; x < Math.min(w, i * s + s); x++) { sum += a[y * w + x]; c++; }
      o[j * lw + i] = sum / c;
    }
    return o;
  }
  /** Bilinear value of a lw×lh plane at full-resolution pixel (x, y) of a w×h grid (block-centre aligned). */
  function upAt(C, lw, lh, sx, sy, x, y) {
    var fx = clamp((x + 0.5) * sx - 0.5, 0, lw - 1), fy = clamp((y + 0.5) * sy - 0.5, 0, lh - 1);
    var x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(lw - 1, x0 + 1), y1 = Math.min(lh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    return (C[y0 * lw + x0] * (1 - tx) + C[y0 * lw + x1] * tx) * (1 - ty) + (C[y1 * lw + x0] * (1 - tx) + C[y1 * lw + x1] * tx) * ty;
  }
  /** Colour guided filter (He & Sun, fast form: coefficients at 1/s, applied at full size) of the
   *  person mask p against the photo's RGBA pixels, on the rectangle around the person only.
   *  A colour guide keeps the edges between colours of the same brightness (skin vs a grey sofa). */
  function refineMaskRGB(p, px, w, h, r, eps, s) {
    var x0 = w, y0 = h, x1 = -1, y1 = -1, i, j;
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) if (p[j * w + i] > 0.05) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    var q = new Float32Array(w * h);
    if (x1 < 0) return q;
    var pad = 2 * r + 2 * s;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    var cw = x1 - x0 + 1, ch = y1 - y0 + 1, n = cw * ch;
    var R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), P = new Float32Array(n);
    for (j = 0; j < ch; j++) for (i = 0; i < cw; i++) {
      var k = j * cw + i, o = ((y0 + j) * w + x0 + i);
      R[k] = px[o * 4] / 255; G[k] = px[o * 4 + 1] / 255; B[k] = px[o * 4 + 2] / 255; P[k] = p[o];
    }
    var lw = Math.ceil(cw / s), lh = Math.ceil(ch / s), ln = lw * lh, lr = Math.max(1, Math.round(r / s));
    var lR = downBlocks(R, cw, ch, s), lG = downBlocks(G, cw, ch, s), lB = downBlocks(B, cw, ch, s), lP = downBlocks(P, cw, ch, s);
    var bm = function (a) { return boxMean(a, lw, lh, lr); };
    var prod = function (a, b) { var o2 = new Float32Array(ln); for (var t = 0; t < ln; t++) o2[t] = a[t] * b[t]; return o2; };
    var mR = bm(lR), mG = bm(lG), mB = bm(lB), mP = bm(lP), mRp = bm(prod(lR, lP)), mGp = bm(prod(lG, lP)), mBp = bm(prod(lB, lP));
    var vRR = bm(prod(lR, lR)), vRG = bm(prod(lR, lG)), vRB = bm(prod(lR, lB)), vGG = bm(prod(lG, lG)), vGB = bm(prod(lG, lB)), vBB = bm(prod(lB, lB));
    for (var t = 0; t < ln; t++) {
      var cR = mRp[t] - mR[t] * mP[t], cG = mGp[t] - mG[t] * mP[t], cB = mBp[t] - mB[t] * mP[t];
      var rr = vRR[t] - mR[t] * mR[t] + eps, rg = vRG[t] - mR[t] * mG[t], rb = vRB[t] - mR[t] * mB[t];
      var gg = vGG[t] - mG[t] * mG[t] + eps, gb = vGB[t] - mG[t] * mB[t], b2 = vBB[t] - mB[t] * mB[t] + eps;
      // Inverse of the symmetric 3×3 covariance [rr rg rb; rg gg gb; rb gb b2].
      var i00 = gg * b2 - gb * gb, i01 = gb * rb - rg * b2, i02 = rg * gb - gg * rb, i11 = rr * b2 - rb * rb, i12 = rb * rg - rr * gb, i22 = rr * gg - rg * rg;
      var det = rr * i00 + rg * i01 + rb * i02;
      var ax = (i00 * cR + i01 * cG + i02 * cB) / det, ay = (i01 * cR + i11 * cG + i12 * cB) / det, az = (i02 * cR + i12 * cG + i22 * cB) / det;
      mRp[t] = ax; mGp[t] = ay; mBp[t] = az; mP[t] = mP[t] - ax * mR[t] - ay * mG[t] - az * mB[t];
    }
    var aR = bm(mRp), aG = bm(mGp), aB = bm(mBp), bb = bm(mP), sx = lw / cw, sy = lh / ch;
    for (j = 0; j < ch; j++) for (i = 0; i < cw; i++) {
      var k2 = j * cw + i;
      var v = upAt(aR, lw, lh, sx, sy, i, j) * R[k2] + upAt(aG, lw, lh, sx, sy, i, j) * G[k2] + upAt(aB, lw, lh, sx, sy, i, j) * B[k2] + upAt(bb, lw, lh, sx, sy, i, j);
      // Crisp 0.5 contour: smoothstep 0.25…0.75.
      var u = clamp((v - 0.25) / 0.5, 0, 1);
      q[(y0 + j) * w + x0 + i] = u * u * (3 - 2 * u);
    }
    return q;
  }
  /** The segmenter's "person" also takes sofas, blankets and other people; the pose model's own
   *  mask never does (it is computed in the person's box) but its edge is loose. Keep the first
   *  where the second (dilated by ~0.75·r) agrees. */
  function gatePerson(mask, gate, w, h, r) {
    var s = Math.max(1, Math.min(4, Math.floor(r / 3))), b = new Float32Array(w * h), i;
    for (i = 0; i < w * h; i++) b[i] = gate[i] > 0.1 ? 1 : 0;
    var lw = Math.ceil(w / s), lh = Math.ceil(h / s), d = boxMean(downBlocks(b, w, h, s), lw, lh, Math.max(1, Math.round(r / s)));
    for (i = 0; i < d.length; i++) d[i] = Math.min(1, d[i] * 4);
    var out = new Float32Array(w * h), sx = lw / w, sy = lh / h;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) out[y * w + x] = mask[y * w + x] * upAt(d, lw, lh, sx, sy, x, y);
    return out;
  }
  /** Only the blob touching the torso (landmarks 11/12/23/24, normalised): loose specks and objects go. */
  function keepTorsoBlob(M, w, h, lm) {
    var seen = new Uint8Array(w * h), st = [], ids = [11, 12, 23, 24];
    ids.forEach(function (a) { ids.forEach(function (b) {
      if (!lm[a] || !lm[b]) return;
      var x = Math.round((lm[a].x + lm[b].x) / 2 * w), y = Math.round((lm[a].y + lm[b].y) / 2 * h);
      if (x >= 0 && y >= 0 && x < w && y < h && M[y * w + x] > 0.5 && !seen[y * w + x]) { seen[y * w + x] = 1; st.push(y * w + x); }
    }); });
    if (!st.length) return M;
    while (st.length) {
      var k = st.pop(), i = k % w, j = (k - i) / w;
      if (i > 0 && !seen[k - 1] && M[k - 1] > 0.5) { seen[k - 1] = 1; st.push(k - 1); }
      if (i < w - 1 && !seen[k + 1] && M[k + 1] > 0.5) { seen[k + 1] = 1; st.push(k + 1); }
      if (j > 0 && !seen[k - w] && M[k - w] > 0.5) { seen[k - w] = 1; st.push(k - w); }
      if (j < h - 1 && !seen[k + w] && M[k + w] > 0.5) { seen[k + w] = 1; st.push(k + w); }
    }
    for (var q = 0; q < w * h; q++) if (!seen[q] && M[q] > 0.5) M[q] = 0.25;
    return M;
  }
  function resampleMask(src, sw, sh, w, h) {
    var out = new Float32Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var fx = clamp((x + 0.5) / w * sw - 0.5, 0, sw - 1), fy = clamp((y + 0.5) / h * sh - 0.5, 0, sh - 1);
      var i = Math.min(sw - 2, Math.floor(fx)), j = Math.min(sh - 2, Math.floor(fy)), ax = fx - i, ay = fy - j;
      if (sw < 2 || sh < 2) { out[y * w + x] = src[0]; continue; }
      out[y * w + x] = (src[j * sw + i] * (1 - ax) + src[j * sw + i + 1] * ax) * (1 - ay) + (src[(j + 1) * sw + i] * (1 - ax) + src[(j + 1) * sw + i + 1] * ax) * ay;
    }
    return out;
  }
  /** 1-D smoothing helpers for the measured profiles (0 = unknown, filled from neighbours). */
  function fillGaps(a) {
    var n = a.length, last = -1;
    for (var i = 0; i < n; i++) if (a[i] > 0) {
      if (last < 0) for (var k = 0; k < i; k++) a[k] = a[i];
      else for (var k2 = last + 1; k2 < i; k2++) a[k2] = a[last] + (a[i] - a[last]) * (k2 - last) / (i - last);
      last = i;
    }
    if (last >= 0) for (var k3 = last + 1; k3 < n; k3++) a[k3] = a[last];
    return last >= 0;
  }
  function smooth1(a, sigma) {
    var n = a.length, out = new Float64Array(n), R = Math.ceil(2.5 * sigma);
    for (var i = 0; i < n; i++) {
      var s = 0, ws = 0;
      for (var k = -R; k <= R; k++) { var j = clamp(i + k, 0, n - 1), w = Math.exp(-k * k / (2 * sigma * sigma)); s += a[j] * w; ws += w; }
      out[i] = s / ws;
    }
    for (var i2 = 0; i2 < n; i2++) a[i2] = out[i2];
  }
  function median5(a) {
    var n = a.length, out = a.slice(), b = [];
    for (var i = 0; i < n; i++) { b.length = 0; for (var k = -2; k <= 2; k++) b.push(a[clamp(i + k, 0, n - 1)]); b.sort(function (x, y) { return x - y; }); out[i] = b[2]; }
    for (var i2 = 0; i2 < n; i2++) a[i2] = out[i2];
  }
  function runMin(a, R) {
    var n = a.length, out = a.slice();
    for (var i = 0; i < n; i++) { var m = a[i]; for (var k = -R; k <= R; k++) { var j = clamp(i + k, 0, n - 1); if (a[j] < m) m = a[j]; } out[i] = m; }
    for (var i2 = 0; i2 < n; i2++) a[i2] = out[i2];
  }

  /** Body snapshot kept in the recipe (v2). All positions normalised by the photo's long side. */
  async function detectBody(bmp, seg) {
    var task = await mpPose(), cv = smallCopy(bmp, DET_RES), w = cv.width, h = cv.height, dL = Math.max(w, h);
    var wholeTry = function () {
      var res = task.detect(cv), raw0 = null;
      try {
        var mk = res && res.segmentationMasks && res.segmentationMasks[0];
        if (mk) { var arr = mk.getAsFloat32Array(); raw0 = mk.width === w && mk.height === h ? new Float32Array(arr) : resampleMask(arr, mk.width, mk.height, w, h); }
      } finally { ((res && res.segmentationMasks) || []).forEach(function (m) { try { m.close(); } catch (e) {} }); }
      var lm0 = res && res.landmarks && res.landmarks[0];
      return lm0 ? { lm: lm0, raw: raw0 } : null;
    };
    var first = wholeTry(), lm = first && first.lm, raw = first && first.raw;
    // Not found on the whole photo (small or backlit person): a second try on a
    // crop around the person the segmentation model sees, mapped back.
    var cropTry = function () {
      if (!seg) return null;
      var lmC = null, rawC = null;
      (function () {
      var bx0 = seg.w, by0 = seg.h, bx1 = -1, by1 = -1;
      for (var sy = 0; sy < seg.h; sy++) for (var sx = 0; sx < seg.w; sx++) if (seg.person[sy * seg.w + sx] > 0.5) { if (sx < bx0) bx0 = sx; if (sx > bx1) bx1 = sx; if (sy < by0) by0 = sy; if (sy > by1) by1 = sy; }
      if (bx1 > bx0 && by1 > by0) {
        var mxp = 0.15 * Math.max(bx1 - bx0, by1 - by0);
        var cx0 = clamp((bx0 - mxp) / seg.w, 0, 1) * bmp.width, cy0 = clamp((by0 - mxp) / seg.h, 0, 1) * bmp.height;
        var cx1 = clamp((bx1 + mxp) / seg.w, 0, 1) * bmp.width, cy1 = clamp((by1 + mxp) / seg.h, 0, 1) * bmp.height;
        var cw = cx1 - cx0, ch = cy1 - cy0, ck = Math.min(DET_RES / Math.max(cw, ch), 4);
        var cc = document.createElement('canvas'); cc.width = Math.max(1, Math.round(cw * ck)); cc.height = Math.max(1, Math.round(ch * ck));
        cc.getContext('2d').drawImage(bmp, cx0, cy0, cw, ch, 0, 0, cc.width, cc.height);
        var r2 = task.detect(cc);
        try {
          var lm2 = r2 && r2.landmarks && r2.landmarks[0];
          if (lm2) {
            var X0 = cx0 / bmp.width, Y0 = cy0 / bmp.height, SX = cw / bmp.width, SY = ch / bmp.height;
            lmC = lm2.map(function (q) { return { x: X0 + q.x * SX, y: Y0 + q.y * SY, z: q.z, visibility: q.visibility }; });
            var mk2 = r2.segmentationMasks && r2.segmentationMasks[0];
            if (mk2) {
              var cm = resampleMask(mk2.getAsFloat32Array(), mk2.width, mk2.height, Math.max(1, Math.round(SX * w)), Math.max(1, Math.round(SY * h)));
              var ox = Math.round(X0 * w), oy = Math.round(Y0 * h), cwp = Math.round(SX * w), chp = Math.round(SY * h);
              rawC = new Float32Array(w * h);
              for (var yy0 = 0; yy0 < chp; yy0++) for (var xx0 = 0; xx0 < cwp; xx0++) { var X = ox + xx0, Y = oy + yy0; if (X < w && Y < h) rawC[Y * w + X] = cm[yy0 * cwp + xx0]; }
            }
          }
        } finally { ((r2 && r2.segmentationMasks) || []).forEach(function (m) { try { m.close(); } catch (e) {} }); }
      }
    })();
      return lmC ? { lm: lmC, raw: rawC } : null;
    };
    var build = function (lm, raw) {
    if (!raw && !seg) return null;
    // Sharp silhouette (see the detection study): the segmenter's person (tight edges)
    // gated by the pose model's mask (no furniture, no other people), snapped to the
    // photo's colour edges, then only the blob attached to the torso.
    var px = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, M, gray = new Float32Array(w * h);
    for (var gi = 0; gi < w * h; gi++) gray[gi] = (0.299 * px[gi * 4] + 0.587 * px[gi * 4 + 1] + 0.114 * px[gi * 4 + 2]) / 255;
    if (seg) {
      var mc = resampleMask(seg.person, seg.w, seg.h, w, h);
      if (raw) mc = gatePerson(mc, raw, w, h, 0.025 * dL);
      M = keepTorsoBlob(refineMaskRGB(mc, px, w, h, Math.max(4, Math.round(12 * dL / 1536)), 1e-4, 2), w, h, lm);
    } else M = guidedFilter(gray, raw, w, h, Math.max(2, Math.round(dL / 230)), 6e-4);
    // Long hair hanging next to the body is not its outline.
    var hairM = null, M0 = M;
    if (seg && seg.hair) {
      hairM = resampleMask(seg.hair, seg.w, seg.h, w, h);
      M0 = M.slice();   // with the hair: the head is found in it
      for (var hi = 0; hi < w * h; hi++) M[hi] *= 1 - ramp(hairM[hi], 0.45, 0.75);
    }
    var mAt = function (x, y) {
      if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return -1;
      var i = Math.min(w - 2, Math.floor(x)), j = Math.min(h - 2, Math.floor(y)), fx = x - i, fy = y - j;
      return (M[j * w + i] * (1 - fx) + M[j * w + i + 1] * fx) * (1 - fy) + (M[(j + 1) * w + i] * (1 - fx) + M[(j + 1) * w + i + 1] * fx) * fy;
    };
    var pt = function (i, vis) { var q = lm[i]; return q && (q.visibility == null || q.visibility > (vis || 0.3)) && q.x > -0.05 && q.x < 1.05 && q.y > -0.05 && q.y < 1.05 ? [q.x * w, q.y * h] : null; };
    var shL = pt(11), shR = pt(12), hpL = pt(23), hpR = pt(24);
    // Chest-up photo: the hips are out of the frame — their predicted place still
    // gives the torso axis (bust, shoulders, arms, head work; slices off the frame don't move).
    var raw0 = function (i) { var q = lm[i]; return q && q.y < 2.5 && q.x > -0.5 && q.x < 1.5 ? [q.x * w, q.y * h] : null; };
    var partial = false;
    if (shL && shR && (!hpL || !hpR)) { hpL = hpL || raw0(23); hpR = hpR || raw0(24); partial = true; }
    if (!shL || !shR || !hpL || !hpR) return null;
    var S = [(shL[0] + shR[0]) / 2, (shL[1] + shR[1]) / 2], Hc = [(hpL[0] + hpR[0]) / 2, (hpL[1] + hpR[1]) / 2];
    var T = Math.hypot(Hc[0] - S[0], Hc[1] - S[1]);
    if (T < 0.04 * dL) return null;
    var a = [(Hc[0] - S[0]) / T, (Hc[1] - S[1]) / T], p = [a[1], -a[0]];
    var dot = function (u, v2) { return u[0] * v2[0] + u[1] * v2[1]; };
    var swRaw = Math.hypot(shL[0] - shR[0], shL[1] - shR[1]), sw = Math.max(swRaw, 0.45 * T);
    // View: shoulders seen edge-on = side; left shoulder on the image's left = back.
    var view = 'front', face = 0;
    if (swRaw < 0.5 * T) {
      view = 'side';
      var nose = pt(0, 0.4), earM = pt(7, 0.2) || pt(8, 0.2);
      if (nose) face = dot([nose[0] - (earM ? earM[0] : S[0]), nose[1] - (earM ? earM[1] : S[1])], p) >= 0 ? 1 : -1;
      else {
        var toe = pt(31, 0.2) || pt(32, 0.2), heel = pt(29, 0.2) || pt(30, 0.2);
        face = toe && heel ? (dot([toe[0] - heel[0], toe[1] - heel[1]], p) >= 0 ? 1 : -1) : 0;
      }
    } else if (dot([shL[0] - shR[0], shL[1] - shR[1]], p) < 0) view = 'back';
    // Seen from behind with the head turned over the shoulder (a very common pose): the face
    // says nothing, but the body's left/right do — its left shoulder and hip on the image's left.
    var back = view === 'back' || (view === 'side' && (dot([shL[0] - shR[0], shL[1] - shR[1]], p) + dot([hpL[0] - hpR[0], hpL[1] - hpR[1]], p)) < -0.08 * T);

    // Arms: capsules along shoulder → elbow → wrist, radius measured on the mask.
    var walkOut = function (P0, dir, maxD, step) {
      for (var d0 = 0; d0 <= maxD; d0 += step) { var v0 = mAt(P0[0] + dir[0] * d0, P0[1] + dir[1] * d0); if (v0 < 0.5) return d0; }
      return maxD;
    };
    var arms = [];
    [[11, 13, 15, 19], [12, 14, 16, 20]].forEach(function (k) {
      var s0 = pt(k[0]), e0 = pt(k[1]), w0 = pt(k[2]), hand = pt(k[3], 0.2);
      if (!s0 || !e0) return;
      var len = Math.hypot(e0[0] - s0[0], e0[1] - s0[1]); if (len < 4) return;
      var dd = [(e0[0] - s0[0]) / len, (e0[1] - s0[1]) / len], nn = [dd[1], -dd[0]], mid = [(s0[0] + e0[0]) / 2, (s0[1] + e0[1]) / 2];
      // Half-width = the shorter walk: on the torso side an arm resting against it never « exits ».
      var r = clamp(Math.min(walkOut(mid, nn, 0.4 * len, dL / 1500), walkOut(mid, [-nn[0], -nn[1]], 0.4 * len, dL / 1500)), 0.03 * T, 0.14 * T);
      var segs = [[s0, e0]];
      if (w0) { segs.push([e0, w0]); segs.push([w0, hand || [w0[0] + (w0[0] - e0[0]) * 0.35, w0[1] + (w0[1] - e0[1]) * 0.35]]); }
      arms.push({ segs: segs, r: r });
    });
    var segDist = function (q, A, B) {
      var vx = B[0] - A[0], vy = B[1] - A[1], l2 = vx * vx + vy * vy, t = l2 ? clamp(((q[0] - A[0]) * vx + (q[1] - A[1]) * vy) / l2, 0, 1) : 0;
      return Math.hypot(q[0] - A[0] - vx * t, q[1] - A[1] - vy * t);
    };
    var inArm = function (q) { for (var i = 0; i < arms.length; i++) for (var j = 0; j < arms[i].segs.length; j++) if (segDist(q, arms[i].segs[j][0], arms[i].segs[j][1]) < arms[i].r * 1.2) return true; return false; };

    // Straight lines of the background next to the body (door frames, mirror edges,
    // railing bars, chair slats; upright or slanted up to ±31°): anchors the remaps
    // never cross. Found in overlapping horizontal bands (a bar hidden in part by a
    // hand still counts) by a small Hough vote over slopes. Hair is not a line.
    // A line = [x at y0, y0, y1, slope dx/dy] (px, then normalised).
    var lines = [];
    (function () {
      var yA = Math.max(1, Math.floor(Math.min(S[1], Hc[1]) - 0.15 * T)), yB = Math.min(h - 2, Math.ceil(Math.max(S[1], Hc[1]) + 0.6 * T));
      var xA = Math.max(2, Math.floor(Math.min(S[0], Hc[0]) - 1.8 * sw)), xB = Math.min(w - 3, Math.ceil(Math.max(S[0], Hc[0]) + 1.8 * sw));
      if (yB - yA < 10 || xB - xA < 10) return;
      var NS = 31, S0 = -0.6, DS = 0.04, hb = Math.max(20, Math.round(0.3 * T)), xw = xB - xA + 1;
      // Hair (with a margin: loose strands) is never a line.
      var hairNear = hairM ? boxMean(hairM, w, h, Math.max(2, Math.round(0.008 * dL))) : null;
      // Edge pixels (horizontal-gradient maxima in the background), once, with their polarity:
      // one side of a real line is always the darker one; texture flips at random.
      var edge = [];
      for (var y = yA; y <= yB; y += 2) {
        for (var x = xA; x <= xB; x++) {
          var i0 = y * w + x;
          if (M[i0] > 0.12 || M[i0 - 2] > 0.12 || M[i0 + 2] > 0.12 || (hairNear && hairNear[i0] > 0.08)) continue;
          var gs = gray[i0 + 1] - gray[i0 - 1], gx = Math.abs(gs);
          if (gx > 0.04 && gx >= Math.abs(gray[i0] - gray[i0 - 2]) && gx >= Math.abs(gray[i0 + 2] - gray[i0])) edge.push(x, y, gs > 0 ? 0 : 1);
        }
      }
      var cnt = new Uint16Array(2 * NS * xw), bandLines = [];
      for (var y0 = yA; y0 + hb <= yB + hb / 2; y0 += Math.round(hb / 2)) {
        var y1 = Math.min(yB, y0 + hb), rows = Math.floor((y1 - y0) / 2) + 1;
        if (rows < 8) continue;
        cnt.fill(0);
        for (var e = 0; e < edge.length; e += 3) {
          var ex = edge[e], ey = edge[e + 1], off = edge[e + 2] * NS * xw;
          if (ey < y0 || ey > y1) continue;
          for (var si = 0; si < NS; si++) { var x0 = Math.round(ex - (S0 + si * DS) * (ey - y0)) - xA; if (x0 >= 0 && x0 < xw) cnt[off + si * xw + x0]++; }
        }
        // Peaks: ≥ 60 % of the band's rows on one straight line (3 px wide, one polarity), best slope per place.
        var found = [];
        for (var si2 = 0; si2 < 2 * NS; si2++) for (var xx = 1; xx < xw - 1; xx++) {
          var kq = si2 * xw + xx, c3 = cnt[kq - 1] + cnt[kq] + cnt[kq + 1];
          if (c3 >= 0.6 * rows && cnt[kq] >= cnt[kq - 1] && cnt[kq] >= cnt[kq + 1]) found.push([c3, xx + xA, si2 % NS]);
        }
        found.sort(function (u, v) { return v[0] - u[0]; });
        var kept = [];
        found.forEach(function (fd) {
          var sl = S0 + fd[2] * DS, xm = fd[1] + sl * (y1 - y0) / 2;
          if (kept.some(function (kp) { return Math.abs(kp[0] - xm) < 4; })) return;
          kept.push([xm, sl, fd[1], y0, y1]);
        });
        // Texture (wicker, foliage, hair) gives lines that cross their neighbours at other
        // slopes; real structures (bars, slats, frames) run side by side.
        kept.forEach(function (kp) {
          var cross = 0;
          kept.forEach(function (o2) { if (o2 !== kp && Math.abs(o2[0] - kp[0]) < 0.06 * T && Math.abs(o2[1] - kp[1]) > 0.1) cross++; });
          if (cross < 2) bandLines.push([kp[2], kp[3], kp[4], kp[1]]);
        });
      }
      // Each line followed up and down while the photo still shows it (a bar half hidden
      // by a hand, or running along a thigh, is the same bar): 35 % of rows per step.
      // Rows where the line passes behind the person (a hand over the bar) don't count.
      var support = function (ln, ya, yb) {
        var n = 0, tot = 0, occ = 0;
        for (var y2 = Math.max(1, Math.round(ya)); y2 <= Math.min(h - 2, Math.round(yb)); y2 += 2) {
          var xc = ln[0] + ln[3] * (y2 - ln[1]);
          if (xc >= 0 && xc < w && M[y2 * w + Math.round(xc)] > 0.5) { occ++; continue; }
          tot++;
          for (var dxp = -1; dxp <= 1; dxp++) {
            var x2 = Math.round(xc) + dxp;
            if (x2 < 2 || x2 > w - 3) continue;
            var i2 = y2 * w + x2;
            if (M[i2] > 0.3) continue;
            var gx2 = Math.abs(gray[i2 + 1] - gray[i2 - 1]);
            if (gx2 > 0.035 && gx2 >= Math.abs(gray[i2] - gray[i2 - 2]) && gx2 >= Math.abs(gray[i2 + 2] - gray[i2])) { n++; break; }
          }
        }
        return tot >= 3 ? n / tot : occ ? -1 : 0;
      };
      var stepY = Math.max(10, Math.round(0.1 * T));
      // Up to 2 steps hidden behind the body are bridged when the line shows again after them.
      var follow = function (ln, dir) {
        var lim = dir < 0 ? Math.max(1, yA - 0.3 * T) : Math.min(h - 2, yB + 0.3 * T), hid = 0;
        for (;;) {
          var y0e = dir < 0 ? ln[1] - (hid + 1) * stepY : ln[2] + hid * stepY, y1e = y0e + stepY;
          if (dir < 0 ? y0e < lim : y1e > lim) return;
          var sp = support(ln, y0e, y1e);
          if (sp === -1 && hid < 2) { hid++; continue; }
          if (sp < 0.35) return;
          if (dir < 0) { ln[0] -= ln[3] * (ln[1] - y0e); ln[1] = y0e; } else ln[2] = y1e;
          hid = 0;
        }
      };
      bandLines.forEach(function (ln) { follow(ln, -1); follow(ln, 1); });
      bandLines.slice(0, 80).forEach(function (ln) { lines.push(ln); });
    })();
    // Where a line crosses the ray C + dir·dv (dir unit), as dv; null if it doesn't.
    var lineHit = function (ln, C, dir) {
      var sl = ln[3] || 0, den = dir[0] - sl * dir[1];
      if (Math.abs(den) < 0.3) return null;
      var dv = (ln[0] + sl * (C[1] - ln[1]) - C[0]) / den, yy = C[1] + dir[1] * dv;
      return yy >= ln[1] && yy <= ln[2] ? dv : null;
    };

    // Torso slices.
    var step = dL / 1000;
    var tor = { el: [], er: [], gl: [], gr: [], ol: [], or: [], al: [], ar: [], ml: [], mr: [] };
    for (var i = 0; i < TOR_N; i++) {
      var t = TOR_T0 + i * TOR_DT, C = [S[0] + a[0] * t * T, S[1] + a[1] * t * T];
      var R = 2.6 * sw + 0.4 * T, K = Math.ceil(R / step), vals = new Float32Array(2 * K + 1);
      for (var k = -K; k <= K; k++) vals[k + K] = mAt(C[0] + p[0] * k * step, C[1] + p[1] * k * step);
      var k0 = null;
      for (var q = 0; q <= Math.ceil(0.35 * sw / step) && k0 == null; q++) { if (vals[K + q] >= 0.5) k0 = q; else if (vals[K - q] >= 0.5) k0 = -q; }
      [-1, 1].forEach(function (sd) {
        var key = sd < 0 ? 'l' : 'r';
        var put = function (e, g, o, aa, m) { tor['e' + key].push(e); tor['g' + key].push(g); tor['o' + key].push(o); tor['a' + key].push(aa); tor['m' + key].push(m); };
        if (k0 == null) { put(0, 0, 0, 0, 0); return; }
        var kk = k0, kA = null;
        while (Math.abs(kk + sd) <= K && vals[kk + sd + K] >= 0.5) {
          kk += sd;
          if (kA == null && t > 0.12 && inArm([C[0] + p[0] * kk * step, C[1] + p[1] * kk * step])) kA = kk;
        }
        var border = Math.abs(kk + sd) > K || vals[kk + sd + K] < 0;
        var vin = vals[kk + K], vout = Math.abs(kk + sd) <= K ? vals[kk + sd + K] : 0;
        var exitD = (Math.abs(kk) + (vin - 0.5) / Math.max(1e-3, vin - Math.max(0, vout))) * step;
        if (border) { put(exitD, 0, 0, 0, exitD); return; }   // cut by the frame: nothing moves on this side
        var e = exitD, g = 0, o = 0, aa = 0;
        // An arm against the torso (outer part only — arms crossed in front don't count).
        if (kA != null && Math.abs(kA) * step > 0.28 * sw && Math.abs(kA) > 0.5 * Math.abs(kk)) { e = Math.abs(kA) * step; g = e; o = exitD; aa = 1; }
        var maxM = Math.max(0.9 * e, 0.2 * T), minStrip = 0.08 * T;
        // Distance (along the ray) of the frame, and of the next person pixel after `from`.
        var kb = kk + sd; while (Math.abs(kb) <= K && vals[kb + K] >= 0) kb += sd;
        var borderD = Math.abs(kb) * step - 1;
        var nextPerson = function (kFrom) { var kq = kFrom; while (Math.abs(kq) <= K && vals[kq + K] >= 0 && vals[kq + K] < 0.5) kq += sd; return Math.abs(kq) <= K && vals[kq + K] >= 0.5 ? kq : null; };
        var endOf = function (kFrom) { var kq = kFrom; while (Math.abs(kq + sd) <= K && vals[kq + sd + K] >= 0.5) kq += sd; return kq; };
        var m;
        var kn = nextPerson(kk + sd);
        if (!aa && kn != null && Math.abs(kn) * step - exitD < minStrip) {
          // Something right next to the body (hand on the hip, arm, hair, a bag…): it
          // moves WITH the edge — a thin strip of background is never stretched.
          var ke = endOf(kn);
          g = Math.abs(kn) * step; o = Math.abs(ke) * step; aa = clamp(1.4 - (g - exitD) / minStrip, 0, 1);
          if (o - g > 0.6 * T) { o = g + 0.6 * T; }
        }
        if (aa) {
          var kn2 = nextPerson(Math.round(o / step) * sd + sd);
          var room = Math.max(0.12 * T, 0.5 * (o - e));
          m = o + (kn2 != null ? Math.min(0.8 * (Math.abs(kn2) * step - o), room) : room);
        } else m = kn != null ? exitD + Math.min(0.85 * (Math.abs(kn) * step - exitD), maxM) : exitD + maxM;
        m = Math.min(m, borderD);
        // Straight background lines are anchors: the background stretches up to them,
        // never past. A line against the body (a bar touching the hip) holds that edge
        // out where it is — better a lighter effect than a bent bar.
        lines.forEach(function (ln) {
          var dv = lineHit(ln, C, [p[0] * sd, p[1] * sd]), edgeOut = aa ? o : e;
          if (dv != null && dv > edgeOut - 1 && dv < m) m = Math.max(edgeOut + 1.5, dv - 2);
        });
        put(e, g, o, aa, m);
      });
    }
    // Smooth profiles; unknown slices filled from their neighbours.
    var okTorso = true;
    ['l', 'r'].forEach(function (k) {
      var e = tor['e' + k];
      for (var j0 = 0; j0 < TOR_N; j0++) if (e[j0] > 1.15 * sw) e[j0] = 0;
      if (!fillGaps(e)) { okTorso = false; return; }
      // Robust trend (wide median): slices far from it are refilled from their neighbours.
      var tr = e.slice(); for (var r0 = 0; r0 < 2; r0++) median5(tr);
      for (var j1 = 0; j1 < TOR_N; j1++) if (e[j1] > 1.3 * tr[j1] || e[j1] < 0.65 * tr[j1]) e[j1] = 0;
      if (!fillGaps(e)) { okTorso = false; return; }
      median5(e); smooth1(e, 1.5);
      var mm = tor['m' + k];
      for (var j = 0; j < TOR_N; j++) if (!(mm[j] > 0)) mm[j] = e[j];
      runMin(mm, 1); smooth1(mm, 2);
      smooth1(tor['a' + k], 2);
      for (var j2 = 0; j2 < TOR_N; j2++) { if (mm[j2] < e[j2]) mm[j2] = e[j2]; if (tor['o' + k][j2] < e[j2]) tor['a' + k][j2] = 0; }
    });
    if (!okTorso) return null;
    // Waist = narrowest slice between the ribs and the hips; hips = widest below.
    var widthAt = function (j) { return tor.el[j] + tor.er[j]; };
    var tw = 0.66, th = 1.12, best = Infinity, bestH = -1;
    for (var j3 = 0; j3 < TOR_N; j3++) {
      var tt = TOR_T0 + j3 * TOR_DT;
      if (tt >= 0.55 && tt <= 0.85 && widthAt(j3) < best) { best = widthAt(j3); tw = tt; }
      if (tt >= 0.95 && tt <= 1.35 && widthAt(j3) > bestH) { bestH = widthAt(j3); th = tt; }
    }

    // Limbs: widths on both sides of each segment, margins in the background.
    var limb = {}, lx = {};
    // A knee below the frame (mirror selfie cut at mid-thigh): its predicted place still gives
    // the thigh's direction, and the part of the thigh in the photo is measured.
    var kneeOut = function (i) {
      var q = lm[i], hq = lm[i - 2];
      return q && hq && hq.y < 1 && q.y >= 1 && q.y < 2 && q.x > -0.2 && q.x < 1.2 ? [q.x * w, q.y * h] : null;
    };
    Object.keys(LIMB_SEG).forEach(function (name) {
      var ks = LIMB_SEG[name], idx = { shL: 11, elL: 13, wrL: 15, shR: 12, elR: 14, wrR: 16, hpL: 23, knL: 25, anL: 27, hpR: 24, knR: 26, anR: 28 };
      var out = { a: [], b: [], ma: [], mb: [] }, any = false;
      for (var sgi = 0; sgi < 2; sgi++) {
        var P0 = pt(idx[ks[sgi]]), Q0 = pt(idx[ks[sgi + 1]]);
        if (!Q0 && sgi === 0 && name.indexOf('leg') === 0 && P0 && (Q0 = kneeOut(idx[ks[1]]))) lx[ks[1]] = Q0;
        var len = P0 && Q0 ? Math.hypot(Q0[0] - P0[0], Q0[1] - P0[1]) : 0;
        for (var j = 0; j < LIMB_N; j++) {
          if (len < 6) { out.a.push(0); out.b.push(0); out.ma.push(0); out.mb.push(0); continue; }
          var s = j / (LIMB_N - 1), d = [(Q0[0] - P0[0]) / len, (Q0[1] - P0[1]) / len], nn = [d[1], -d[0]];
          var A0 = [P0[0] + (Q0[0] - P0[0]) * s, P0[1] + (Q0[1] - P0[1]) * s], maxW = (name.indexOf('arm') === 0 ? 0.4 : 0.48) * len, st = dL / 1500;
          [1, -1].forEach(function (sd) {
            var dir = [nn[0] * sd, nn[1] * sd], e = 0, m = 0;
            if (mAt(A0[0], A0[1]) >= 0.5) {
              var d0 = 0; while (d0 <= maxW && mAt(A0[0] + dir[0] * d0, A0[1] + dir[1] * d0) >= 0.5) d0 += st;
              if (d0 <= maxW && mAt(A0[0] + dir[0] * d0, A0[1] + dir[1] * d0) >= 0) {
                e = d0;
                var mx = Math.max(0.8 * e, 0.1 * len), d1 = d0;
                while (d1 <= e + mx && mAt(A0[0] + dir[0] * d1, A0[1] + dir[1] * d1) >= 0 && mAt(A0[0] + dir[0] * d1, A0[1] + dir[1] * d1) < 0.5) d1 += st;
                var stop = mAt(A0[0] + dir[0] * d1, A0[1] + dir[1] * d1);
                m = stop >= 0.5 ? e + 0.8 * (d1 - e) : stop < 0 ? d1 - 1 : e + mx;
                lines.forEach(function (ln) {
                  var dv = lineHit(ln, A0, dir);
                  if (dv != null && dv > e + 1 && dv < m) m = Math.max(e + 2, dv - 2);
                });
                if (m <= e + 1) { e = 0; m = 0; }
              }
            }
            (sd > 0 ? out.a : out.b).push(e / dL); (sd > 0 ? out.ma : out.mb).push(m / dL);
            if (e > 0) any = true;
          });
        }
      }
      if (any) limb[name] = out;
    });

    // Head: centre, size measured on the mask, pivot near the chin.
    var head = null;
    (function () {
      var ears = [pt(7, 0.2), pt(8, 0.2)].filter(Boolean), eyes = [pt(2, 0.3), pt(5, 0.3)].filter(Boolean), nose = pt(0, 0.3);
      var pts2 = ears.length === 2 ? ears : eyes.concat(nose ? [nose] : []);
      if (!pts2.length) return;
      var c = [pts2.reduce(function (s2, q2) { return s2 + q2[0]; }, 0) / pts2.length, pts2.reduce(function (s2, q2) { return s2 + q2[1]; }, 0) / pts2.length];
      var cx0 = clamp(Math.round(c[0]), 0, w - 1), cy0 = clamp(Math.round(c[1]), 0, h - 1);
      if (M0[cy0 * w + cx0] < 0.5) return;
      var up = [-a[0], -a[1]];
      // Walked on the mask WITH the hair: from behind, the head is mostly hair.
      var walk0 = function (dir, maxD) {
        for (var d0 = 0, st0 = dL / 1500; d0 <= maxD; d0 += st0) {
          var X = Math.round(c[0] + dir[0] * d0), Y = Math.round(c[1] + dir[1] * d0);
          if (X < 0 || Y < 0 || X >= w || Y >= h || M0[Y * w + X] < 0.5) return d0;
        }
        return maxD;
      };
      var rTop = walk0(up, 0.9 * T), rL = Math.min(walk0([-p[0], -p[1]], 0.7 * T), 1.3 * rTop + 1), rR = Math.min(walk0(p, 0.7 * T), 1.3 * rTop + 1);
      var r = clamp(Math.max(rTop, (rL + rR) / 2) * 1.05, 0.06 * T, 0.7 * T);
      // Chin: below the mouth by 1.2 × the nose → mouth distance (face landmarks); else from the head size.
      var mL = pt(9, 0.3), mR = pt(10, 0.3), chin = [c[0] + a[0] * 0.85 * r, c[1] + a[1] * 0.85 * r];
      if (mL && mR && nose) {
        var mo = [(mL[0] + mR[0]) / 2, (mL[1] + mR[1]) / 2], dv = [mo[0] - nose[0], mo[1] - nose[1]];
        if (Math.hypot(dv[0], dv[1]) > 0.01 * r) chin = [mo[0] + 1.2 * dv[0], mo[1] + 1.2 * dv[1]];
      }
      head = { c: [r4(c[0] / dL), r4(c[1] / dL)], r: r4(r / dL), p: [r4(chin[0] / dL), r4(chin[1] / dL)] };
    })();

    // Vertical extent of the person (longer legs takes its room outside it).
    var top = h, bot = 0;
    for (var y3 = 0; y3 < h; y3++) { var rowHas = false; for (var x3 = 0; x3 < w; x3 += 2) if (M[y3 * w + x3] > 0.5) { rowHas = true; break; } if (rowHas) { if (y3 < top) top = y3; bot = y3; } }

    var n = function (q2) { return q2 ? [r4(q2[0] / dL), r4(q2[1] / dL)] : null; };
    var nrm = function (arr) { return Array.prototype.map.call(arr, function (x) { return r4(x / dL); }); };
    var out = {
      v: 2, view: view, face: face, back: back, partial: partial, sm: n(S), hm: n(Hc), T: r4(T / dL), sw: r4(sw / dL), tw: r4(tw), th: r4(th), lm: {},
      tor: { el: nrm(tor.el), er: nrm(tor.er), gl: nrm(tor.gl), gr: nrm(tor.gr), ol: nrm(tor.ol), or: nrm(tor.or), al: tor.al.map(r4), ar: tor.ar.map(r4), ml: nrm(tor.ml), mr: nrm(tor.mr) },
      limb: {}, head: head, top: r4(top / dL), bot: r4(bot / dL), lines: lines.map(function (l2) { return [r4(l2[0] / dL), r4(l2[1] / dL), r4(l2[2] / dL), r4(l2[3])]; }),
    };
    Object.keys(limb).forEach(function (k) { out.limb[k] = { a: limb[k].a.map(r4), b: limb[k].b.map(r4), ma: limb[k].ma.map(r4), mb: limb[k].mb.map(r4) }; });
    Object.keys(lx).forEach(function (k) { (out.lx = out.lx || {})[k] = n(lx[k]); });
    [['nose', 0], ['earL', 7], ['earR', 8], ['shL', 11], ['shR', 12], ['elL', 13], ['elR', 14], ['wrL', 15], ['wrR', 16], ['hpL', 23], ['hpR', 24], ['knL', 25], ['knR', 26], ['anL', 27], ['anR', 28]]
      .forEach(function (k) { var q2 = pt(k[1]); if (q2) out.lm[k[0]] = n(q2); });
    return out;
    };
    // The whole photo first; if the body can't be measured there, a crop around the person.
    var snap = lm ? build(lm, raw) : null;
    if (!snap) { var c2 = cropTry(); if (c2) snap = build(c2.lm, c2.raw); }
    // Still nobody (arms crossed under a long coat, backlight…): the same model, much less strict
    // (the detection study: finds the 1 in 18 it missed, with the right pose). Strict again after.
    if (!snap && task.setOptions) {
      try {
        await task.setOptions({ minPoseDetectionConfidence: 0.1, minPosePresenceConfidence: 0.1 });
        var c3 = cropTry() || wholeTry();
        if (c3) snap = build(c3.lm, c3.raw);
      } catch (e) { /* keep null */ } finally {
        try { await task.setOptions({ minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5 }); } catch (e) { mp.pose = null; }
      }
    }
    return snap;
  }

  // ---- Brush masks (retouch) ---------------------------------------------------
  var PAINT_CH = { smooth: 0, teeth: 1, circles: 2, eyes: 3 };
  function PaintGrid(W, H) {
    this.k = Math.min(1, PAINT_RES / Math.max(W, H)); this.L = Math.max(W, H);
    this.w = Math.max(1, Math.round(W * this.k)); this.h = Math.max(1, Math.round(H * this.k));
    this.d = new Uint8Array(this.w * this.h * 4); this.used = false;
  }
  PaintGrid.prototype.stamp = function (ch, x, y, r, s, erase) {
    var k = this.k, cx = x * k, cy = y * k, rr = Math.max(1, r * k), w = this.w, d = this.d;
    var i0 = Math.max(0, Math.floor(cx - rr)), i1 = Math.min(w - 1, Math.ceil(cx + rr)), j0 = Math.max(0, Math.floor(cy - rr)), j1 = Math.min(this.h - 1, Math.ceil(cy + rr));
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
      var f = falloff(Math.hypot(i - cx, j - cy) / rr) * s;
      if (!f) continue;
      var p = (j * w + i) * 4;
      if (erase) { for (var c = 0; c < 4; c++) d[p + c] = Math.round(d[p + c] * (1 - f)); }
      else d[p + ch] = Math.max(d[p + ch], Math.round(Math.min(1, f * 1.5) * 255));
    }
    this.used = true;
  };
  function applyPaintStroke(grid, st, from) {
    var L = grid.L, r = st.r * L, s = st.s == null ? 1 : st.s, P = st.pts, erase = st.c === 'erase', ch = PAINT_CH[st.c] || 0;
    for (var i = from || 0; i < P.length; i++) {
      var x = P[i][0] * L, y = P[i][1] * L;
      if (i > 0) {
        var px = P[i - 1][0] * L, py = P[i - 1][1] * L, dd = Math.hypot(x - px, y - py), n = Math.ceil(dd / Math.max(1, r * 0.3));
        for (var k = 1; k < n; k++) grid.stamp(ch, px + (x - px) * k / n, py + (y - py) * k / n, r, s, erase);
      }
      grid.stamp(ch, x, y, r, s, erase);
    }
  }

  // ---- Heal (blemishes) --------------------------------------------------------
  /** Replaces the disc (x, y, r) px of canvas `cv` with the best-matching nearby
   *  patch, colour-corrected and feathered. Returns the changed box. */
  function healSpot(cv, x, y, r) {
    var W = cv.width, H = cv.height, R = Math.max(2, r), D = 2.2 * R, ext = Math.ceil(D + 1.7 * R);
    var bx = Math.max(0, Math.floor(x - ext)), by = Math.max(0, Math.floor(y - ext));
    var bw = Math.min(W, Math.ceil(x + ext)) - bx, bh = Math.min(H, Math.ceil(y + ext)) - by;
    if (bw < 4 || bh < 4) return null;
    var ctx = cv.getContext('2d', { willReadFrequently: true });
    var img = ctx.getImageData(bx, by, bw, bh), d = img.data;
    var px = function (X, Y, c) { var i = clamp(Math.round(X) - bx, 0, bw - 1), j = clamp(Math.round(Y) - by, 0, bh - 1); return d[(j * bw + i) * 4 + c]; };
    var ring = function (cx, cy) {
      var m = [0, 0, 0], v = 0, n = 0;
      for (var a = 0; a < 24; a++) for (var q = 1.05; q <= 1.55; q += 0.25) {
        var X = cx + Math.cos(a / 24 * 6.283) * R * q, Y = cy + Math.sin(a / 24 * 6.283) * R * q;
        for (var c = 0; c < 3; c++) m[c] += px(X, Y, c); n++;
      }
      m = m.map(function (t) { return t / n; });
      for (var a2 = 0; a2 < 24; a2++) { var X2 = cx + Math.cos(a2 / 24 * 6.283) * R * 1.3, Y2 = cy + Math.sin(a2 / 24 * 6.283) * R * 1.3; for (var c2 = 0; c2 < 3; c2++) v += Math.pow(px(X2, Y2, c2) - m[c2], 2); }
      return { m: m, v: v / 72 };
    };
    var inner = function (cx, cy) {
      var v = 0, n = 0, m = [0, 0, 0];
      for (var a = 0; a < 16; a++) for (var q = 0.3; q <= 0.9; q += 0.3) { for (var c = 0; c < 3; c++) m[c] += px(cx + Math.cos(a / 16 * 6.283) * R * q, cy + Math.sin(a / 16 * 6.283) * R * q, c); n++; }
      m = m.map(function (t) { return t / n; });
      for (var a2 = 0; a2 < 16; a2++) for (var q2 = 0.3; q2 <= 0.9; q2 += 0.3) for (var c2 = 0; c2 < 3; c2++) v += Math.pow(px(cx + Math.cos(a2 / 16 * 6.283) * R * q2, cy + Math.sin(a2 / 16 * 6.283) * R * q2, c2) - m[c2], 2);
      return { m: m, v: v / (n * 3) };
    };
    var target = ring(x, y), best = null;
    for (var k = 0; k < 12; k++) {
      var cx = x + Math.cos(k / 12 * 6.283) * D, cy = y + Math.sin(k / 12 * 6.283) * D;
      if (cx - 1.6 * R < 0 || cy - 1.6 * R < 0 || cx + 1.6 * R > W || cy + 1.6 * R > H) continue;
      var rg = ring(cx, cy), inn = inner(cx, cy);
      var score = Math.hypot(rg.m[0] - target.m[0], rg.m[1] - target.m[1], rg.m[2] - target.m[2]) + Math.sqrt(inn.v) * 0.8 + Math.abs(Math.sqrt(rg.v) - Math.sqrt(target.v)) * 0.5;
      if (!best || score < best.s) best = { s: score, x: cx, y: cy, m: rg.m };
    }
    if (!best) return null;
    var off = [target.m[0] - best.m[0], target.m[1] - best.m[1], target.m[2] - best.m[2]];
    var src = new Uint8ClampedArray(d);
    var sx = best.x - x, sy = best.y - y, r2 = 1.35 * R;
    for (var j = Math.max(0, Math.floor(y - r2) - by); j <= Math.min(bh - 1, Math.ceil(y + r2) - by); j++) {
      for (var i = Math.max(0, Math.floor(x - r2) - bx); i <= Math.min(bw - 1, Math.ceil(x + r2) - bx); i++) {
        var dist = Math.hypot(i + bx - x, j + by - y);
        var a = 1 - clamp((dist - 0.65 * R) / (0.7 * R), 0, 1);
        if (a <= 0) continue;
        a = a * a * (3 - 2 * a);
        var si = clamp(Math.round(i + sx), 0, bw - 1), sj = clamp(Math.round(j + sy), 0, bh - 1), p = (j * bw + i) * 4, q = (sj * bw + si) * 4;
        for (var c = 0; c < 3; c++) d[p + c] = src[p + c] * (1 - a) + (src[q + c] + off[c]) * a;
      }
    }
    ctx.putImageData(img, bx, by);
    return { x: bx, y: by, w: bw, h: bh, img: img };
  }

  var retouchActive = function (R) { var t = R.retouch || {}; return Boolean(t.smooth || t.conceal || t.glow || t.brighten); };
  var withTimeout = function (p, ms) { return Promise.race([p, new Promise(function (r) { setTimeout(function () { r(null); }, ms); })]); };

  // ---- Doc: the photo being edited and everything derived from the recipe ----
  function Doc(renderer, bmp, bytes, mime) {
    this.r = renderer; this.bmp = bmp; this.W = bmp.width; this.H = bmp.height; this.L = Math.max(this.W, this.H);
    this.bytes = bytes; this.mime = mime;
    renderer.setSource(bmp); renderer.doc = this;
    renderer.dropData('field'); renderer.dropData('freeze'); renderer.dropData('paint'); renderer.dropData('seg'); renderer.dropData('row');
    this.field = new Field(this.W, this.H); this.paint = null; this.cv = null;
    this.fieldUsed = false; this.paintUsed = false; this.k = {}; this.seg = null; this.R = null;
    var self = this;
    this.dims = { width: this.W, height: this.H };
    this.row = null; this.rowUsed = false;
  }
  /** Longer legs: output row (0..1) → photo row, from the table built by legsRowMap. */
  Doc.prototype.rowAt = function (y) {
    if (!this.row) return y;
    var f = clamp(y * ROW_N - 0.5, 0, ROW_N - 1), i = Math.min(ROW_N - 2, Math.floor(f)), t = f - i;
    return y + this.row[i] + (this.row[i + 1] - this.row[i]) * t;
  };
  /** Brings field, brush masks and healed pixels in line with recipe R (incrementally when strokes were only added). */
  Doc.prototype.sync = function (R) {
    this.R = R;
    var k = this.k;
    // Heal: written into the photo pixels (only the new spots when spots were added).
    var hk = JSON.stringify(R.heal);
    if (hk !== k.heal) {
      var prev = k.healList || [], L = this.L;
      var append = R.heal.length >= prev.length && JSON.stringify(R.heal.slice(0, prev.length)) === JSON.stringify(prev);
      if (append) {
        for (var i = prev.length; i < R.heal.length; i++) {
          var h = R.heal[i], box = healSpot(this.healCanvas(), h[0] * L, h[1] * L, h[2] * L);
          if (box) this.r.updateSource(box.img, box.x, box.y);
        }
      } else if (!R.heal.length) { this.cv = null; this.r.setSource(this.bmp); }
      else {
        var cv = this.healCanvas(), cx = cv.getContext('2d');
        cx.clearRect(0, 0, cv.width, cv.height); cx.drawImage(this.bmp, 0, 0);
        R.heal.forEach(function (h) { healSpot(cv, h[0] * L, h[1] * L, h[2] * L); });
        this.r.setSource(cv);
      }
      k.heal = hk; k.healList = JSON.parse(hk);
    }
    // Longer legs: the row table (rebuilt when the legs slider or the body changes).
    var lk = JSON.stringify([R.body.legs, R.body.neck, R.pose && R.pose.hm, R.pose && R.pose.top, R.pose && R.pose.bot]);
    if (lk !== k.legs) {
      this.row = legsRowMap(R.body, R.pose, this.W, this.H);
      this.rowUsed = Boolean(this.row);
      if (this.row) this.r.setData('row', this.row, ROW_N, 1); else this.r.dropData('row');
      k.legs = lk;
    }
    // Field: body (from the snapshot) then the reshape strokes.
    var bk = JSON.stringify([R.body, R.pose]);
    var warp = R.warp, n = k.warpRef === warp ? k.warpN : -1;
    var added = n >= 0 ? warp.slice(n) : null;
    if (bk !== k.body || !added || added.some(function (st) { return st.t === 'protect' || st.t === 'unprotect'; })) {
      this.field.reset();
      // Protection first: protected areas never move, whatever the order of the strokes.
      warp.forEach(function (st) { if (st.t === 'protect' || st.t === 'unprotect') applyWarpStroke(this.field, st, 0); }, this);
      applyBody(this.field, R.body, R.pose);
      warp.forEach(function (st) { if (st.t !== 'protect' && st.t !== 'unprotect') applyWarpStroke(this.field, st, 0); }, this);
      k.body = bk;
    } else added.forEach(function (st) { applyWarpStroke(this.field, st, 0); }, this);
    k.warpRef = warp; k.warpN = warp.length;
    this.upload();
    // Brush masks.
    var pn = k.paintRef === R.paint ? k.paintN : -1;
    if (pn < 0 || R.paint.length < pn) {
      this.paint = R.paint.length ? new PaintGrid(this.W, this.H) : null;
      R.paint.forEach(function (st) { applyPaintStroke(this.paint, st, 0); }, this);
      this.uploadPaint();
    } else if (R.paint.length > pn) {
      if (!this.paint) this.paint = new PaintGrid(this.W, this.H);
      R.paint.slice(pn).forEach(function (st) { applyPaintStroke(this.paint, st, 0); }, this);
      this.uploadPaint();
    }
    k.paintRef = R.paint; k.paintN = R.paint.length;
  };
  Doc.prototype.healCanvas = function () {
    if (!this.cv) {
      this.cv = document.createElement('canvas'); this.cv.width = this.W; this.cv.height = this.H;
      this.cv.getContext('2d', { willReadFrequently: true }).drawImage(this.bmp, 0, 0);
    }
    return this.cv;
  };
  Doc.prototype.upload = function () {
    var f = this.field;
    if (f.dirty) { this.fieldUsed = f.used(); if (this.fieldUsed) this.r.setData('field', f.packed(), f.gw, f.gh); else this.r.dropData('field'); f.dirty = false; }
    if (f.frDirty) { if (f.anyProtect()) this.r.setData('freeze', f.fr, f.gw, f.gh); else this.r.dropData('freeze'); f.frDirty = false; }
  };
  Doc.prototype.uploadPaint = function () {
    this.paintUsed = Boolean(this.paint && this.paint.used);
    if (this.paintUsed) this.r.setData('paint', this.paint.d, this.paint.w, this.paint.h); else this.r.dropData('paint');
  };
  /** Skin mask from the segmentation model (once); colour detection meanwhile. */
  Doc.prototype.ensureSeg = function () {
    var self = this;
    if (!this.segP) this.segP = segmentPhoto(this.bmp).then(function (s) {
      self.seg = s;
      if (s && !self.disposed) {
        var d = new Uint8Array(s.w * s.h * 4);
        for (var i = 0; i < s.w * s.h; i++) { d[i * 4] = Math.round(s.skin[i] * 255); d[i * 4 + 1] = Math.round(s.person[i] * 255); }
        self.r.setData('seg', d, s.w, s.h);
      }
      return s;
    }).catch(function (e) { console.warn('[photo-editor] skin detection unavailable', e); self.segP = null; return null; });
    return this.segP;
  };
  Doc.prototype.detect = function () {
    var self = this;
    // Resolves null when no body is found; rejects when the model could not load (a new try stays possible).
    if (!this.poseP) this.poseP = this.ensureSeg().then(function (seg) { return detectBody(self.bmp, seg); })
      .catch(function (e) { console.warn('[photo-editor] body detection unavailable', e); self.poseP = null; throw e; });
    return this.poseP;
  };
  Doc.prototype.dispose = function () {
    this.disposed = true;
    ['field', 'freeze', 'paint', 'seg'].forEach(function (n) { this.r.dropData(n); }, this);
    if (this.r.doc === this) this.r.doc = null;
    this.cv = null;
    try { this.bmp.close(); } catch (e) {}
  };

  // ---------------------------------------------------------------------------
  // Decode + export, shared by the editor and the headless batch render
  // ---------------------------------------------------------------------------
  /** EXIF orientation applied by the browser; very large photos bounded by the
   *  GPU (and by memory on phones). */
  async function decodePhoto(blob, renderer) {
    var bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    var cap = Math.min(renderer.maxTex, (window.matchMedia && matchMedia('(pointer: coarse)').matches) ? 4096 : 8192);
    if (Math.max(bmp.width, bmp.height) > cap) {
      var k = cap / Math.max(bmp.width, bmp.height);
      var small = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: 'high' });
      bmp.close(); bmp = small;
    }
    return bmp;
  }
  /** Full-resolution render of recipe R → { blob, mime, ext, name, width, height, recipe, thumb, scaled }. */
  async function exportRecipe(renderer, src, srcBytes, srcMime, name, R) {
    var o = orientedSize(src.width, src.height, R.rot);
    var w = Math.max(1, Math.round(R.crop.w * o.w)), h = Math.max(1, Math.round(R.crop.h * o.h));
    // Limits: GPU framebuffer and the 16.7 Mpx canvas cap of iPhones.
    var k = Math.min(1, renderer.maxOut / Math.max(w, h), Math.sqrt(16777216 / (w * h)));
    if (k < 1) { w = Math.max(1, Math.floor(w * k)); h = Math.max(1, Math.floor(h * k)); }
    var img = renderer.readRegion(R, R.crop, w, h);
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    ctx.putImageData(img, 0, 0);
    if (R.texts.length) {
      // Émojis Apple (Adam, 26/10) : leurs images sont là avant le rendu final.
      await Promise.all([loadFont(), window.AppleEmoji ? window.AppleEmoji.prepare(R.texts.map(function (L) { return L.text; })) : null]);
      // Jamais l'émoji de l'appareil dans le fichier : sans les images Apple, pas d'export.
      var etx = R.texts.map(function (L) { return String(L.text || ''); });
      if (etx.some(function (x) { return /\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1FA70}-\u{1FAFF}]/u.test(x); })) {
        var ae = await appleEmojiModule();
        if (!ae || !(await ae.ensure(etx))) throw new Error((STR[UI_LANG] || STR.en).emojiFail);
      }
      R.texts.forEach(function (L) { drawText(ctx, w, h, L); });
    }
    var png = srcMime === 'image/png' || /\.png$/i.test(name || '');
    var mime = png ? 'image/png' : 'image/jpeg';
    var blob = await new Promise(function (res, rej) { cv.toBlob(function (b) { b ? res(b) : rej(new Error('encode')); }, mime, 0.92); });
    if (!png && srcBytes) {
      var seg = exifSegment(srcBytes);
      if (seg && (seg = patchExif(seg, w, h))) blob = new Blob([withExif(new Uint8Array(await blob.arrayBuffer()), seg)], { type: mime });
    }
    // Card thumbnail: 360 px wide JPEG.
    var tw = Math.min(360, w), th = Math.max(1, Math.round(h * tw / w));
    var tc = document.createElement('canvas'); tc.width = tw; tc.height = th;
    tc.getContext('2d').drawImage(cv, 0, 0, tw, th);
    var thumb = tc.toDataURL('image/jpeg', 0.8);
    var stem = String(name || 'photo').replace(/\.[^.]+$/, '');
    var ext = png ? 'png' : 'jpg';
    return { blob: blob, mime: mime, ext: ext, name: stem + '.' + ext, width: w, height: h, recipe: JSON.parse(JSON.stringify(R)), thumb: thumb, scaled: k < 1 };
  }
  var isJpeg = function (mime, name) { return /jpe?g/.test(mime || '') || /\.jpe?g$/i.test(name || ''); };

  // ---------------------------------------------------------------------------
  // Copy / paste edits (Adam, 2026-10-21 : « copier des edits et les coller
  // sur plein de photos en même temps, comme l'app Photos d'Apple »).
  // Parts: adjust (12 sliders), filter, crop (rotation, mirror, straighten,
  // crop), text. Like Apple Photos, the crop is NOT copied unless asked.
  // The clipboard lives in localStorage (per site: the CT and the CRM each
  // have theirs) so it survives a reload and serves the batch paste.
  // ---------------------------------------------------------------------------
  // Retouch (skin sliders) and Body (sliders, re-detected on each photo) are
  // pasteable; brush work (reshape strokes, heal spots, brush masks) belongs
  // to one photo and is never copied — like the retouch tool of Apple Photos.
  var PARTS = ['adjust', 'filter', 'crop', 'text', 'retouch', 'body'];
  var CLIP_KEY = 'ascPhotoEditClipboard';
  /** Parts of a recipe that differ from an untouched photo. */
  function recipeParts(r) {
    r = normRecipe(r);
    var d = defaultRecipe();
    return {
      adjust: ADJ.some(function (a) { return r.adj[a.k] !== 0; }),
      filter: r.filter.id !== 'none',
      crop: r.rot !== 0 || r.flipH || r.flipV || r.straighten !== 0 || r.aspect !== d.aspect || JSON.stringify(r.crop) !== JSON.stringify(d.crop),
      text: r.texts.length > 0,
      retouch: ['smooth', 'conceal', 'glow', 'brighten'].some(function (k) { return r.retouch[k] !== 0; }),
      body: Object.keys(r.body).some(function (k) { return r.body[k] !== 0; }),
    };
  }
  /** `clip.recipe`'s chosen parts laid over `base` (the target's own edits),
   *  for a W×H photo. A fixed crop ratio is re-centred on the target. */
  function pasteRecipe(base, clip, W, H) {
    var r = normRecipe(base), c = normRecipe(clip && clip.recipe), p = (clip && clip.parts) || {};
    if (p.adjust) r.adj = c.adj;
    if (p.filter) r.filter = c.filter;
    if (p.crop) {
      r.rot = c.rot; r.flipH = c.flipH; r.flipV = c.flipV; r.straighten = c.straighten; r.aspect = c.aspect;
      var a = ASPECTS.find(function (x) { return x.id === c.aspect; });
      if (a && a.r && W && H) {
        var o = orientedSize(W, H, r.rot), w = 1, h = (o.w / a.r) / o.h;
        if (h > 1) { h = 1; w = (o.h * a.r) / o.w; }
        r.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w: w, h: h };
      } else r.crop = c.crop;
    }
    if (p.text) r.texts = c.texts.map(function (t, i) { return Object.assign({}, t, { id: 'p' + Date.now().toString(36) + i }); });
    if (p.retouch) r.retouch = c.retouch;
    // Body: the sliders only; the body snapshot stays the target's own (detected for it).
    if (p.body) r.body = c.body;
    return normRecipe(r);
  }
  var clipboard = {
    get: function () {
      try {
        var c = JSON.parse(localStorage.getItem(CLIP_KEY) || 'null');
        if (!c || !c.recipe || !c.parts || !PARTS.some(function (k) { return c.parts[k]; })) return null;
        return { recipe: normRecipe(c.recipe), parts: c.parts, from: c.from || '', at: c.at || 0 };
      } catch (e) { return null; }
    },
    set: function (recipe, parts, from) {
      var p = {};
      PARTS.forEach(function (k) { p[k] = Boolean(parts && parts[k]); });
      var rc = normRecipe(recipe);
      rc.warp = []; rc.heal = []; rc.paint = []; rc.pose = null; // per-photo work never travels
      try { localStorage.setItem(CLIP_KEY, JSON.stringify({ v: 1, recipe: rc, parts: p, from: from || '', at: Date.now() })); } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('ascphotoeditclipboard')); } catch (e) {}
    },
    clear: function () { try { localStorage.removeItem(CLIP_KEY); } catch (e) {} },
    /** « Vivid filter · 3 adjustments · Crop 4:5 · 1 text » */
    describe: function (clip, lang) {
      if (!clip) return '';
      var T = function (k) { return (STR[lang] && STR[lang][k]) || STR.en[k]; };
      var r = clip.recipe, out = [];
      if (clip.parts.filter) out.push(T('cFilter').replace('{f}', T('f_' + r.filter.id)) + (r.filter.amount < 100 ? ' ' + r.filter.amount + '%' : ''));
      if (clip.parts.adjust) { var n = ADJ.filter(function (a) { return r.adj[a.k] !== 0; }).length; out.push(T(n === 1 ? 'cAdj1' : 'cAdjN').replace('{n}', n)); }
      if (clip.parts.crop) out.push(T('cCrop').replace('{a}', r.aspect === 'original' ? T('aOriginal') : r.aspect === 'free' ? T('aFree') : r.aspect === 'ofBanner' ? T('aOfBanner') : r.aspect));
      if (clip.parts.text) out.push(T(r.texts.length === 1 ? 'cText1' : 'cTextN').replace('{n}', r.texts.length));
      if (clip.parts.retouch) out.push(T('cRetouch').replace('{t}', T('tx_' + r.retouch.texture) === T('tx_none') ? '' : T('tx_' + r.retouch.texture)).trim());
      if (clip.parts.body) { var nb = Object.keys(r.body).filter(function (k) { return r.body[k]; }).length; out.push(T(nb === 1 ? 'cBody1' : 'cBodyN').replace('{n}', nb)); }
      return out.join(' · ');
    },
  };

  /** Headless render for the batch paste: one hidden WebGL context, reused. */
  var headless = null;
  async function renderPhoto(o) {
    if (!headless) { var c = document.createElement('canvas'); c.width = c.height = 1; headless = new Renderer(c); }
    var blob = o.source instanceof Blob ? o.source : await (await fetch(o.source.url)).blob();
    var mime = String(o.mime || blob.type || '').toLowerCase();
    var bytes = isJpeg(mime, o.name) ? new Uint8Array(await blob.arrayBuffer()) : null;
    var bmp = await decodePhoto(blob, headless);
    var doc = new Doc(headless, bmp, bytes, mime);
    try {
      var R = normRecipe(o.recipe);
      if (o.paste) R = pasteRecipe(R, o.paste, bmp.width, bmp.height);
      // Body sliders on a photo without ITS body snapshot: detected now (a failure leaves the body as is).
      if (BODY.some(function (k) { return R.body[k]; }) && !R.pose) R.pose = await doc.detect().catch(function () { return null; });
      // Skin effects: the skin model, or the colour detection if it does not come.
      if (retouchActive(R)) await withTimeout(doc.ensureSeg(), 25000);
      doc.sync(R);
      return await exportRecipe(headless, doc.dims, bytes, mime, o.name, R);
    } finally { doc.dispose(); }
  }

  // ---------------------------------------------------------------------------
  // CSS (own palette, identical in the CT and the CRM — like script-editor.js)
  // ---------------------------------------------------------------------------
  var CSS = [
    '.ape{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:var(--ape-bg);color:var(--ape-ink);font:14px/1.4 Inter,-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",system-ui,sans-serif;letter-spacing:0;text-align:left;--ape-bg:#0b0c0e;--ape-bg2:#1b1d21;--ape-bg3:#25282d;--ape-line:#2c3036;--ape-ink:#fff;--ape-ink2:#a8adb7;--ape-acc:#4c9cff;--ape-ok:#46d47a;--ape-danger:#ff7070;-webkit-tap-highlight-color:transparent;overscroll-behavior:contain}',
    'html[data-theme="light"] .ape{--ape-bg:#eef1f5;--ape-bg2:#ffffff;--ape-bg3:#f3f5f8;--ape-line:rgba(15,23,42,.12);--ape-ink:#0f172a;--ape-ink2:#5c6573;--ape-acc:#2a6bbd;--ape-ok:#15803d;--ape-danger:#c8344a}',
    '.ape *{box-sizing:border-box}',
    '.ape button,.ape input,.ape textarea{font:inherit;color:inherit;margin:0;letter-spacing:inherit;text-transform:none}',
    '.ape button{background:#30343b;border:1px solid transparent;border-radius:10px;padding:7px 12px;cursor:pointer;transition:border-color .15s,background .15s,color .15s;white-space:nowrap;min-height:0;line-height:1.3}',
    '.ape button:hover{background:#3a3f47}.ape button:disabled{opacity:.4;cursor:default;border-color:transparent}',
    '.ape button.on{border-color:transparent;background:rgba(76,156,255,.16);color:#fff;box-shadow:inset 0 0 0 1px rgba(76,156,255,.6)}html[data-theme="light"] .ape button.on{color:var(--ape-acc)}',
    '.ape .ape-cta{background:#4c9cff;color:#06101f;border:2px solid #4c9cff;font-weight:600;box-shadow:none}.ape .ape-cta:hover{background:#6aaeff;border-color:#6aaeff}',
    'html[data-theme="light"] .ape .ape-cta{background:#2f74d4;color:#fff;border-color:#2f74d4;box-shadow:0 6px 18px -6px rgba(47,116,212,.7)}',
    '.ape-ic{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0 !important}',
    '.ape-top{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--ape-line);background:var(--ape-bg2);padding-top:max(10px,env(safe-area-inset-top))}',
    '.ape-ttl{min-width:0;display:flex;flex-direction:column;margin-left:4px}.ape-ttl b{font-size:14px;font-weight:600}.ape-ttl span{font-size:12px;color:var(--ape-ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:46vw}',
    '.ape-sp{flex:1}',
    '.ape-main{flex:1;display:flex;min-height:0;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)}',
    '.ape-top{padding-left:max(14px,env(safe-area-inset-left));padding-right:max(14px,env(safe-area-inset-right))}',
    '.ape-stage{position:relative;flex:1;min-width:0;overflow:hidden;touch-action:none;background:repeating-conic-gradient(rgba(127,127,127,.08) 0 25%,transparent 0 50%) 0 0/22px 22px}',
    '.ape-stage canvas{position:absolute;display:block}',
    '.ape-gl{box-shadow:0 10px 40px rgba(0,0,0,.45)}',
    '.ape-txt{pointer-events:none}',
    '.ape-crop{position:absolute;display:none;box-shadow:0 0 0 100vmax rgba(0,0,0,.55);outline:1px solid rgba(255,255,255,.9);cursor:move;touch-action:none}',
    '.ape-crop i{position:absolute;width:22px;height:22px;border:3px solid #fff;touch-action:none}',
    '.ape-crop i[data-h="nw"]{left:-3px;top:-3px;border-right:0;border-bottom:0;cursor:nwse-resize}.ape-crop i[data-h="ne"]{right:-3px;top:-3px;border-left:0;border-bottom:0;cursor:nesw-resize}',
    '.ape-crop i[data-h="sw"]{left:-3px;bottom:-3px;border-right:0;border-top:0;cursor:nesw-resize}.ape-crop i[data-h="se"]{right:-3px;bottom:-3px;border-left:0;border-top:0;cursor:nwse-resize}',
    '.ape-crop i[data-h="n"],.ape-crop i[data-h="s"]{left:50%;margin-left:-14px;width:28px;height:6px;border:0;background:#fff;border-radius:3px}.ape-crop i[data-h="n"]{top:-3px;cursor:ns-resize}.ape-crop i[data-h="s"]{bottom:-3px;cursor:ns-resize}',
    '.ape-crop i[data-h="w"],.ape-crop i[data-h="e"]{top:50%;margin-top:-14px;height:28px;width:6px;border:0;background:#fff;border-radius:3px}.ape-crop i[data-h="w"]{left:-3px;cursor:ew-resize}.ape-crop i[data-h="e"]{right:-3px;cursor:ew-resize}',
    '.ape-crop .ph{position:absolute;top:0;bottom:0;display:none;pointer-events:none;border-left:1.5px dashed rgba(255,255,255,.9);border-right:1.5px dashed rgba(255,255,255,.9)}',
    '.ape-crop .g{position:absolute;inset:0;pointer-events:none;background:linear-gradient(rgba(255,255,255,.35),rgba(255,255,255,.35)) 33.33% 0/1px 100% no-repeat,linear-gradient(rgba(255,255,255,.35),rgba(255,255,255,.35)) 66.66% 0/1px 100% no-repeat,linear-gradient(rgba(255,255,255,.35),rgba(255,255,255,.35)) 0 33.33%/100% 1px no-repeat,linear-gradient(rgba(255,255,255,.35),rgba(255,255,255,.35)) 0 66.66%/100% 1px no-repeat}',
    '.ape-sel{position:absolute;border:1.5px dashed rgba(255,255,255,.95);border-radius:6px;pointer-events:none;box-shadow:0 0 0 1px rgba(0,0,0,.35);display:none}',
    '.ape-side{width:340px;flex:none;display:flex;flex-direction:column;border-left:1px solid var(--ape-line);background:var(--ape-bg2);min-height:0}',
    '.ape-tabs{display:flex;flex-wrap:wrap;gap:4px;padding:10px;border-bottom:1px solid var(--ape-line)}.ape-tabs button{flex:1 1 22%;padding:8px 6px;font-weight:600;font-size:13px}',
    '.ape-h{margin:4px 0 8px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--ape-ink2)}.ape-panel .ape-h:not(:first-child){margin-top:16px}',
    '.ape-ends{display:flex;justify-content:space-between;font-size:11.5px;color:var(--ape-ink2);margin:-4px 0 10px}',
    '.ape-chk{display:flex;align-items:center;gap:8px;font-size:13px;margin:4px 0 8px;cursor:pointer}.ape-chk input{width:16px;height:16px;accent-color:#4c9cff;margin:0}',
    '.ape-st{display:flex;align-items:center;gap:8px}.ape-spin.sm{width:14px;height:14px;border-width:2px;border-color:rgba(127,127,127,.3);border-top-color:var(--ape-acc)}',
    '.ape-brush{position:absolute;display:none;border-radius:50%;border:1.5px solid rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(0,0,0,.45),inset 0 0 0 1px rgba(0,0,0,.25);pointer-events:none;z-index:3}',
    '.ape-fit{position:absolute;right:12px;bottom:12px;z-index:4;font-size:12px;padding:6px 12px;border-radius:999px;background:rgba(10,10,14,.75)!important;color:#fff;border-color:rgba(255,255,255,.25)!important}',
    '.ape-stage.brushing{cursor:none}.ape-stage.panning,.ape-stage.panning *{cursor:grab!important}',
    '.ape-panel{flex:1;overflow-y:auto;padding:14px;display:none}.ape-panel.on{display:block}',
    '.ape-row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.ape-row button{padding:6px 11px;font-size:13px;border-radius:10px}',
    // Options (zones, pinceaux, outils) : petites puces, la choisie pleine. Préréglages : cartes à part
    // dans un cadre en dégradé (Adam, 2026-10-21 : « les presets se confondent avec les options »).
    '.ape .ape-row button.on{border-color:transparent;background:rgba(76,156,255,.16);color:#fff;box-shadow:inset 0 0 0 1px rgba(76,156,255,.6)}html[data-theme] .ape .ape-row button.on{color:#fff}',
    '.ape-pre{margin:0 0 16px;padding:10px;border-radius:14px;background:var(--ape-bg3);border:1px solid var(--ape-line)}',
    '.ape-pre-h{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ape-ink2);margin:0 2px 8px}',
    '.ape .ape-pre-h button{font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:999px;background:transparent;letter-spacing:0}.ape .ape-pre-h button:hover{background:var(--ape-bg2)}.ape .ape-pre-h button.on{border-color:transparent;background:rgba(76,156,255,.16);color:#fff;box-shadow:inset 0 0 0 1px rgba(76,156,255,.6)}',
    '.ape-pre-g{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:6px}',
    '.ape .ape-pz{display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:9px 10px;border-radius:11px;background:#30343b;text-align:left;white-space:normal;min-height:60px;min-width:0}',
    '.ape-pz i{font-style:normal;font-size:16px;line-height:1;height:18px;display:flex;align-items:center}.ape-pz b{font-size:13px;font-weight:650}.ape-pz small{font-size:11px;color:var(--ape-ink2);line-height:1.25}',
    '.ape .ape-pz.on{border-color:transparent;background:rgba(76,156,255,.16);color:#fff;box-shadow:inset 0 0 0 1px rgba(76,156,255,.6)}.ape .ape-pz.on small{color:inherit;opacity:.85}',
    '.ape-pdot{width:18px;height:18px;border-radius:50%;display:block;box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)}',
    '.ape-lbl{display:flex;justify-content:space-between;align-items:baseline;font-size:12.5px;color:var(--ape-ink2);margin:2px 0 4px;user-select:none}.ape-lbl b{font-weight:500;color:var(--ape-ink);cursor:default}.ape-lbl span{font-variant-numeric:tabular-nums}.ape-lbl.nz span{color:var(--ape-acc);font-weight:600}',
    '.ape input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:28px;background:transparent;margin:0 0 6px;padding:0;border:0;cursor:pointer;touch-action:pan-y}',
    '.ape input[type=range]::-webkit-slider-runnable-track{height:3px;border-radius:2px;background:var(--ape-line)}.ape input[type=range]::-moz-range-track{height:3px;border-radius:2px;background:var(--ape-line)}',
    '.ape input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:50%;background:#fff;margin-top:-7.5px;box-shadow:0 0 0 1px rgba(0,0,0,.25),0 1px 4px rgba(0,0,0,.35)}.ape input[type=range]::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:#fff;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.25),0 1px 4px rgba(0,0,0,.35)}',
    '.ape-hint{font-size:12px;color:var(--ape-ink2);margin:4px 0 12px}',
    '.ape-flt{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}',
    '.ape-flt button{padding:4px;border-radius:10px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px}.ape-flt img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:7px;display:block;background:var(--ape-bg3)}',
    '.ape textarea{width:100%;min-height:70px;resize:vertical;background:var(--ape-bg3);border:1px solid var(--ape-line);border-radius:10px;padding:8px 10px;margin-bottom:10px}.ape textarea:focus{outline:none;border-color:var(--ape-acc)}',
    '.ape-sw{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}.ape-sw button{width:28px;height:28px;border-radius:50%;padding:0;border:2px solid var(--ape-line)}.ape-sw button.on{border-color:var(--ape-acc);box-shadow:0 0 0 2px var(--ape-bg2),0 0 0 4px var(--ape-acc)}',
    '.ape-busy{position:absolute;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;gap:12px;background:rgba(0,0,0,.45);color:#fff;font-weight:600;z-index:5;text-align:center;padding:20px}.ape-busy.on{display:flex}',
    // Instant open (2026-10-21): the image already on screen in the host, then the full photo.
    '.ape-pv{position:absolute;left:28px;top:28px;width:calc(100% - 56px);height:calc(100% - 56px);object-fit:contain;pointer-events:none;z-index:1}@media (max-width:600px){.ape-pv{left:14px;top:14px;width:calc(100% - 28px);height:calc(100% - 28px)}}',
    // Infobulles maison : rapides, au style de l'éditeur (jamais celles du navigateur).
    '.ape-tip{position:fixed;left:0;top:0;z-index:30;pointer-events:none;max-width:280px;padding:6px 9px;border-radius:8px;background:#30343b;border:1px solid #3a3f47;color:#fff;font-size:12.5px;line-height:1.35;font-weight:500;box-shadow:0 10px 28px rgba(0,0,0,.4);opacity:0;transform:translateY(-3px);transition:opacity .09s ease,transform .09s ease}',
    '.ape-tip.up{transform:translateY(3px)}.ape-tip.on{opacity:1;transform:none}html[data-theme="light"] .ape-tip{background:#111827;border-color:#111827}',
    '.ape-tip span{display:flex;align-items:center;gap:8px;white-space:nowrap}.ape-tip kbd{font:600 11px/1 Inter,system-ui,sans-serif;padding:3px 5px;border-radius:5px;background:rgba(255,255,255,.15);color:#fff}.ape-tip small{display:block;margin-top:3px;font-size:11.5px;font-weight:400;color:rgba(255,255,255,.72);white-space:normal}',
    '.ape-busy.soft{background:transparent;flex-direction:row;align-items:flex-end;gap:0;padding-bottom:22px}.ape-busy.soft .ape-spin{width:14px;height:14px;border-width:2px;position:relative;z-index:1;margin:0 -26px 7px 0}.ape-busy.soft .ape-busy-t{background:rgba(0,0,0,.62);border-radius:999px;padding:6px 12px 6px 34px;font-size:12.5px}',
    '.ape-spin{width:26px;height:26px;border-radius:50%;border:3px solid rgba(255,255,255,.25);border-top-color:#fff;animation:apespin .8s linear infinite}@keyframes apespin{to{transform:rotate(360deg)}}',
    '.ape-menu{position:absolute;right:14px;top:56px;z-index:8;min-width:280px;max-width:calc(100vw - 28px);background:var(--ape-bg2);border:1px solid var(--ape-line);border-radius:14px;padding:6px;box-shadow:0 20px 50px -12px rgba(0,0,0,.7);display:none}.ape-menu.on{display:block}',
    '.ape-menu button{display:block;width:100%;text-align:left;border:0;background:transparent;padding:10px 12px;border-radius:10px;white-space:normal}.ape-menu button:hover{background:var(--ape-bg3)}.ape-menu b{display:block;font-weight:600}.ape-menu small{display:block;color:var(--ape-ink2);font-size:12px;margin-top:2px}',
    '.ape-toast{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);z-index:9;background:var(--ape-bg2);border:1px solid var(--ape-line);border-radius:12px;padding:10px 16px;box-shadow:0 12px 30px rgba(0,0,0,.5);display:none;max-width:calc(100vw - 32px)}.ape-toast.on{display:block}.ape-toast.err{border-color:var(--ape-danger)}',
    '.ape-dlg{position:absolute;inset:0;z-index:10;background:rgba(0,0,0,.55);display:none;align-items:center;justify-content:center;padding:16px}.ape-dlg.on{display:flex}',
    '.ape-dlg>div{background:var(--ape-bg2);border:1px solid var(--ape-line);border-radius:16px;padding:18px;max-width:380px;width:100%}.ape-dlg h4{margin:0 0 6px;font-size:15px}.ape-dlg p{margin:0 0 16px;color:var(--ape-ink2)}.ape-dlg .r{display:flex;justify-content:flex-end;gap:8px}',
    '.ape-err{padding:40px 20px;text-align:center;color:var(--ape-ink2)}',
    '.ape-clipm{padding:12px;min-width:300px}.ape-clipm h5{margin:0 0 8px;font-size:13px;font-weight:600}.ape-clipm label{display:flex;align-items:center;gap:8px;padding:5px 2px;font-size:13px;cursor:pointer}.ape-clipm label.off{opacity:.4;cursor:default}',
    '.ape-clipm input[type=checkbox]{width:16px;height:16px;accent-color:#4c9cff;margin:0}.ape-clipm .r{display:flex;justify-content:flex-end;margin-top:8px}.ape-clipm hr{border:0;border-top:1px solid var(--ape-line);margin:12px 0}.ape-clipm p{margin:0 0 8px;font-size:12px;color:var(--ape-ink2)}',
    '.ape-clipm button{display:inline-block;width:auto;text-align:center;border:1px solid transparent;background:#30343b;padding:7px 14px}.ape-clipm button:hover{background:#3a3f47;border-color:transparent}',
    '.ape-ftoast{pointer-events:none;position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483000;background:#1b1d21;color:#fff;border:1px solid rgba(70,212,122,.5);border-radius:12px;padding:10px 16px;font:600 13px/1.4 Inter,-apple-system,system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.5);transition:opacity .4s;max-width:calc(100vw - 32px)}',
    '@media (max-width:820px){.ape-main{flex-direction:column}.ape-side{width:auto;height:43vh;height:43dvh;border-left:0;border-top:1px solid var(--ape-line);padding-bottom:env(safe-area-inset-bottom)}',
    '  .ape-tabs.more{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent)}',
    '  .ape-ttl b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ape-ttl{flex:1 1 auto}',
    // Clavier ouvert (texte) : l'éditeur suit la partie visible de l'écran, le panneau prend la moitié.
    '  .ape.kb .ape-side{height:56%}',
    // Petit téléphone : le titre laisse la place aux boutons (on sait qu'on est dans l'éditeur).
    '  @media (max-width:480px){.ape-ttl{display:none}}',
    '  .ape-tabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.ape-tabs::-webkit-scrollbar{display:none}.ape-tabs button{flex:0 0 auto;padding:8px 12px}',
    // Doigt : boutons du haut d'au moins 40 px (Annuler, Rétablir, Copier, Comparer, Fermer).
    '  .ape-top .ape-ic{min-width:40px;min-height:40px;padding:6px 8px;display:inline-flex;align-items:center;justify-content:center}.ape-top [data-a="save"]{flex:none;min-height:40px;padding:8px 14px}',
    '  .ape-top{gap:4px}',
    '  .ape-flt{display:flex;overflow-x:auto;gap:8px}.ape-flt button{flex:0 0 76px}.ape-ttl span{max-width:34vw}.ape-top .ape-hide-m{display:none}.ape-menu{top:auto;bottom:calc(43vh + 8px);bottom:calc(43dvh + 8px);right:8px;left:8px;min-width:0}}',
    // Doigt : cibles d'au moins 40 px, poignées du recadrage avec une zone de prise élargie (invisible).
    // Ascensus Lab patch (LE2): mount() — the editor in a host's frame (the stage and the panel are the host's boxes).
    '.ape.ape-embed{position:absolute;inset:0;z-index:auto;background:transparent;overscroll-behavior:auto}.ape-embed .ape-top{display:none}.ape-embed .ape-main{height:100%;padding:0}',
    '.ape.ape-embed-side{position:relative;inset:auto;height:100%;min-height:0;display:flex;flex-direction:column}.ape-embed-side .ape-side{flex:1;width:auto;height:auto;min-height:0;border:0;padding:0;background:transparent}',
    '@media (pointer:coarse){.ape-row button,.ape-tabs button{min-height:40px}.ape .ape-pre-h button{min-height:32px;min-width:44px}.ape .ape-pz{min-height:64px}',
    '  .ape-crop i::before{content:"";position:absolute;inset:-14px}.ape-crop i[data-h="n"]::before,.ape-crop i[data-h="s"]::before,.ape-crop i[data-h="w"]::before,.ape-crop i[data-h="e"]::before{inset:-18px}}',
  ].join('\n');

  /** Message shown over the host page once the editor has closed. */
  function floatToast(text) {
    var el = document.createElement('div');
    el.className = 'ape-ftoast';
    el.textContent = '✓ ' + text;
    document.body.appendChild(el);
    setTimeout(function () { el.style.opacity = '0'; }, 3200);
    setTimeout(function () { el.remove(); }, 3700);
  }

  // ---------------------------------------------------------------------------
  // Editor
  // ---------------------------------------------------------------------------
  // Raccourcis montrés dans les infobulles (Mac : ⌘ ⇧ ; ailleurs : Ctrl Shift).
  var MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  var KEYS = MAC ? { undo: '⌘Z', redo: '⇧⌘Z', clip: '⇧⌘C · ⇧⌘V' } : { undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z', clip: 'Ctrl+Shift+C · V' };
  var UI_LANG = 'en'; // langue de la dernière fenêtre ouverte (messages des exports)
  // Émojis Apple : le module partagé apple-emoji.js (même dossier que ce fichier) est chargé s'il
  // n'est pas déjà dans la page — le CRM et le CT le chargent eux-mêmes, ceci est le filet.
  var AE_SRC = (function () { var cs = document.currentScript; return (cs && cs.src ? cs.src.replace(/[^/?#]*([?#].*)?$/, '') : '/') + 'apple-emoji.js?v=20261029a'; })();
  var aeLoading = null;
  function appleEmojiModule() {
    if (window.AppleEmoji) return Promise.resolve(window.AppleEmoji);
    if (!aeLoading) aeLoading = new Promise(function (resolve) {
      var sc = document.createElement('script'); sc.src = AE_SRC; sc.async = true;
      sc.onload = function () { resolve(window.AppleEmoji || null); };
      sc.onerror = function () { aeLoading = null; resolve(null); };
      document.head.appendChild(sc);
    });
    return aeLoading;
  }
  function open(opts, EMB) {
    opts = opts || {};
    EMB = EMB || null;
    if (!EMB) appleEmojiModule();
    var TOOLS = ['crop', 'adjust', 'filters', 'text', 'retouch', 'body', 'reshape'];
    var TABS = EMB && EMB.tools ? TOOLS.filter(function (t) { return EMB.tools.indexOf(t) !== -1; }) : TOOLS;
    if (!TABS.length) TABS = TOOLS;
    var tab0 = EMB ? TABS[0] : 'adjust';
    var lang = opts.lang === 'fr' ? 'fr' : 'en';
    UI_LANG = lang;
    var T = function (k) { return (STR[lang] && STR[lang][k]) || STR.en[k] || k; };
    var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
    if (!document.getElementById('apeCss')) {
      var st = document.createElement('style'); st.id = 'apeCss'; st.textContent = CSS; document.head.appendChild(st);
    }
    var root = document.createElement('div');
    root.className = EMB ? 'ape ape-embed' : 'ape';
    if (!EMB) { root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); }
    var targets = (opts.targets || []).filter(function (x) { return x && x.id; });
    root.innerHTML =
      '<div class="ape-top">' +
        '<button class="ape-ic" data-a="close" data-tip="' + esc(T('close')) + '" data-key="Esc" aria-label="' + esc(T('close')) + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>' +
        '<div class="ape-ttl"><b>' + esc(T('title')) + '</b><span>' + esc(opts.note ? opts.note : (opts.name || '')) + '</span></div>' +
        '<div class="ape-sp"></div>' +
        '<button class="ape-ic" data-a="undo" data-tip="' + esc(T('undo')) + '" data-key="' + KEYS.undo + '" aria-label="' + esc(T('undo')) + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg></button>' +
        '<button class="ape-ic" data-a="redo" data-tip="' + esc(T('redo')) + '" data-key="' + KEYS.redo + '" aria-label="' + esc(T('redo')) + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/></svg></button>' +
        '<button class="ape-ic" data-a="clip" data-tip="' + esc(T('edits')) + '" data-key="' + KEYS.clip + '" data-tip2="' + esc(T('tip_clip2')) + '" aria-label="' + esc(T('edits')) + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>' +
        '<button class="ape-ic" data-a="compare" data-tip="' + esc(T('compare')) + '" data-key="\\" data-tip2="' + esc(T('tip_compare2')) + '" aria-label="' + esc(T('compare')) + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/><path d="M12 8h9M12 12h9M12 16h9" opacity=".4"/></svg></button>' +
        '<button class="ape-cta" data-a="save" data-tip="' + esc(T('tip_save2')) + '">' + esc(T('save')) + '</button>' +
      '</div>' +
      '<div class="ape-main">' +
        '<div class="ape-stage"><canvas class="ape-gl"></canvas><canvas class="ape-txt"></canvas><div class="ape-sel"></div><div class="ape-brush"></div><button class="ape-fit" style="display:none">' + esc(T('fit')) + '</button>' +
          '<div class="ape-crop"><div class="g"></div><div class="ph"></div><i data-h="nw"></i><i data-h="n"></i><i data-h="ne"></i><i data-h="e"></i><i data-h="se"></i><i data-h="s"></i><i data-h="sw"></i><i data-h="w"></i></div>' +
          '<div class="ape-busy on"><div class="ape-spin"></div><div class="ape-busy-t">' + esc(T('loading')) + '</div></div></div>' +
        '<div class="ape-side">' +
          '<div class="ape-tabs">' + [['crop', 'tCrop'], ['adjust', 'tAdjust'], ['filters', 'tFilters'], ['text', 'tText'], ['retouch', 'tRetouch'], ['body', 'tBody'], ['reshape', 'tReshape']].filter(function (t) { return TABS.indexOf(t[0]) !== -1; }).map(function (t) {
            return '<button data-tab="' + t[0] + '" data-tip="' + esc(T('tt_' + t[0])) + '"' + (t[0] === tab0 ? ' class="on"' : '') + '>' + esc(T(t[1])) + '</button>';
          }).join('') + '</div>' +
          ['crop', 'adjust', 'filters', 'text', 'retouch', 'body', 'reshape'].map(function (t) { return '<div class="ape-panel' + (t === tab0 ? ' on' : '') + '" data-p="' + t + '"></div>'; }).join('') +
        '</div>' +
      '</div>' +
      '<div class="ape-menu"></div><div class="ape-menu ape-clipm"></div><div class="ape-toast"></div>' +
      '<div class="ape-dlg"><div><h4></h4><p></p><div class="r"><button data-d="0"></button><button class="ape-cta" data-d="1"></button></div></div></div>';
    var sideWrap = null, prevOverflow = '';
    if (EMB) {
      EMB.stage.appendChild(root);
      sideWrap = document.createElement('div');
      sideWrap.className = 'ape ape-embed ape-embed-side';
      sideWrap.appendChild(root.querySelector('.ape-side'));
      EMB.panel.appendChild(sideWrap);
    } else {
      document.body.appendChild(root);
      prevOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
    }
    var $ = function (sel) { return root.querySelector(sel) || (sideWrap ? sideWrap.querySelector(sel) : null); };
    var $$ = function (sel) { var a = Array.prototype.slice.call(root.querySelectorAll(sel)); return sideWrap ? a.concat(Array.prototype.slice.call(sideWrap.querySelectorAll(sel))) : a; };
    var stage = $('.ape-stage'), glCanvas = $('.ape-gl'), txtCanvas = $('.ape-txt'), cropBox = $('.ape-crop'), selBox = $('.ape-sel');
    var busy = $('.ape-busy'), busyT = $('.ape-busy-t');
    // ---- infobulles ---------------------------------------------------------
    // Souris seulement ; 0,14 s d'attente, puis aucune tant qu'on passe d'un
    // bouton à l'autre (comme macOS). Disparaît au clic et à la molette.
    var tipEl = document.createElement('div'); tipEl.className = 'ape-tip'; tipEl.setAttribute('role', 'tooltip');
    root.appendChild(tipEl);
    var tipFor = null, tipOver = null, tipTimer = 0, tipWarm = 0;
    function tipShow(el) {
      var t1 = el.getAttribute('data-tip'); if (!t1) return;
      var k = el.getAttribute('data-key'), t2 = el.getAttribute('data-tip2');
      tipEl.innerHTML = '<span>' + esc(t1) + (k ? '<kbd>' + esc(k) + '</kbd>' : '') + '</span>' + (t2 ? '<small>' + esc(t2) + '</small>' : '');
      var r = el.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
      var below = r.bottom + 8 + th <= window.innerHeight - 8;
      tipEl.style.left = Math.max(8, Math.min(window.innerWidth - 8 - tw, r.left + r.width / 2 - tw / 2)) + 'px';
      tipEl.style.top = (below ? r.bottom + 8 : r.top - 8 - th) + 'px';
      tipEl.classList.toggle('up', !below);
      tipEl.classList.add('on');
      tipFor = el;
    }
    function tipHide() { clearTimeout(tipTimer); if (tipFor) tipWarm = Date.now() + 600; tipFor = null; tipEl.classList.remove('on'); }
    [root, sideWrap].forEach(function (host) { if (!host) return;
    host.addEventListener('pointerover', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      var el = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      tipOver = el;
      if (el === tipFor) return;
      clearTimeout(tipTimer);
      if (!el) { if (tipFor) tipHide(); return; }
      var wait = tipFor || Date.now() < tipWarm ? 0 : 140;
      tipTimer = setTimeout(function () { if (!closed && tipOver === el && el.isConnected) tipShow(el); }, wait);
    });
    host.addEventListener('pointerout', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) { if (tipOver === el) tipOver = null; tipHide(); }
    });
    host.addEventListener('pointerdown', tipHide, true);
    host.addEventListener('wheel', tipHide, { passive: true, capture: true });
    });
    // Ouverture instantanée (Adam, 2026-10-21 : « le plus instantané possible ») :
    // l'image que l'hôte a déjà à l'écran s'affiche tout de suite, la photo
    // pleine qualité la remplace dès qu'elle est prête.
    var pvImg = null;
    if (opts.preview) {
      pvImg = document.createElement('img');
      pvImg.className = 'ape-pv'; pvImg.alt = '';
      pvImg.onerror = function () { if (pvImg) { pvImg.remove(); pvImg = null; busy.classList.remove('soft'); busyT.textContent = T('loading'); } };
      pvImg.src = opts.preview;
      if (EMB && EMB.pad != null) { pvImg.style.left = pvImg.style.top = EMB.pad + 'px'; pvImg.style.width = pvImg.style.height = 'calc(100% - ' + (2 * EMB.pad) + 'px)'; }
      stage.insertBefore(pvImg, busy);
      busy.classList.add('soft'); busyT.textContent = T('loadingFull');
    }

    var R = normRecipe(opts.recipe);
    // The body snapshot (R.pose) is detection, not an edit: never makes the photo « changed ».
    var sig = function (r) { return JSON.stringify(Object.assign({}, r, { pose: null })); };
    var startJson = sig(R);
    var hist = [JSON.stringify(R)], hpos = 0;
    var tab = tab0, comparing = false, selText = null, renderer = null, src = null, doc = null, closed = false;
    var srcBytes = null, srcMime = String(opts.mime || '').toLowerCase();
    var resolveOpen;
    var done = new Promise(function (r) { resolveOpen = r; });

    function setBusy(on, text) { busy.classList.toggle('on', !!on); if (text) busyT.textContent = text; }
    function toast(text, err) {
      var el = $('.ape-toast'); el.textContent = text; el.classList.toggle('err', !!err); el.classList.add('on');
      clearTimeout(toast._t); toast._t = setTimeout(function () { el.classList.remove('on'); }, err ? 7000 : 3000);
    }
    function ask(title, msg, okLabel, cancelLabel) {
      var d = $('.ape-dlg');
      d.querySelector('h4').textContent = title; d.querySelector('p').textContent = msg;
      d.querySelector('[data-d="1"]').textContent = okLabel; d.querySelector('[data-d="0"]').textContent = cancelLabel;
      d.classList.add('on');
      return new Promise(function (res) {
        d.onclick = function (e) {
          var b = e.target.closest('[data-d]');
          if (!b && e.target !== d) return;
          d.classList.remove('on'); d.onclick = null; res(Boolean(b && b.dataset.d === '1'));
        };
      });
    }

    // ---- history -----------------------------------------------------------
    function commit() {
      var j = JSON.stringify(R);
      if (j === hist[hpos]) return;
      hist = hist.slice(0, hpos + 1); hist.push(j);
      if (hist.length > 120) hist.shift();
      hpos = hist.length - 1;
      syncButtons();
    }
    function restore(j) { R = normRecipe(JSON.parse(j)); if (!R.pose && posePinned) R.pose = posePinned; if (selText && !R.texts.some(function (t) { return t.id === selText; })) selText = null; buildPanels(); schedule(); syncButtons(); }
    function undo() { if (hpos > 0) { hpos--; restore(hist[hpos]); } }
    function redo() { if (hpos < hist.length - 1) { hpos++; restore(hist[hpos]); } }
    function dirty() { return sig(R) !== startJson; }
    function syncButtons() {
      $('[data-a="undo"]').disabled = hpos <= 0;
      $('[data-a="redo"]').disabled = hpos >= hist.length - 1;
      notify();
    }
    var loadErr = null;
    function notify() {
      if (!EMB || !EMB.onChange || closed) return;
      try { EMB.onChange({ ready: Boolean(doc && src), dirty: dirty(), canUndo: hpos > 0, canRedo: hpos < hist.length - 1, comparing: comparing, error: loadErr }); } catch (e) {}
    }

    // ---- layout / render ---------------------------------------------------
    // Zoom (brush work): z ≥ 1 and the centre of the view, in output-normalised
    // coordinates (0..1 across the cropped photo). The crop tab always shows the whole frame.
    var view = { x: 0, y: 0, w: 0, h: 0, dpr: 1, frame: false, vis: { x: 0, y: 0, w: 1, h: 1 } };
    var zoom = { z: 1, cx: 0.5, cy: 0.5 };
    var raf = 0;
    function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; render(); }); }
    function outPx(r) {
      var o = orientedSize(src.width, src.height, r.rot);
      return { w: Math.max(1, Math.round(r.crop.w * o.w)), h: Math.max(1, Math.round(r.crop.h * o.h)), ow: o.w, oh: o.h };
    }
    function visRegion() {
      var w = 1 / zoom.z;
      return { x: clamp(zoom.cx - w / 2, 0, 1 - w), y: clamp(zoom.cy - w / 2, 0, 1 - w), w: w, h: w };
    }
    var BRUSH_TABS = { retouch: 1, reshape: 1 };
    function render() {
      if (!renderer || !src || closed) return;
      doc.sync(R);
      var frame = tab === 'crop';
      var px = outPx(R);
      var aw = frame ? px.ow : px.w, ah = frame ? px.oh : px.h;
      var sw = stage.clientWidth, sh = stage.clientHeight, pad = EMB && EMB.pad != null ? EMB.pad : sw < 600 ? 14 : 28;
      var k = Math.min((sw - pad * 2) / aw, (sh - pad * 2) / ah);
      var w = Math.max(1, Math.round(aw * k)), h = Math.max(1, Math.round(ah * k));
      var x = Math.round((sw - w) / 2), y = Math.round((sh - h) / 2);
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var cw = Math.min(renderer.maxOut, Math.round(w * dpr)), ch = Math.min(renderer.maxOut, Math.round(h * dpr));
      var vis = frame ? { x: 0, y: 0, w: 1, h: 1 } : visRegion();
      view = { x: x, y: y, w: w, h: h, dpr: dpr, frame: frame, vis: vis };
      [glCanvas, txtCanvas].forEach(function (c) { c.style.left = x + 'px'; c.style.top = y + 'px'; c.style.width = w + 'px'; c.style.height = h + 'px'; });
      if (glCanvas.width !== cw || glCanvas.height !== ch) { glCanvas.width = cw; glCanvas.height = ch; }
      var gl = renderer.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      var region = frame ? { x: 0, y: 0, w: 1, h: 1 } : { x: R.crop.x + vis.x * R.crop.w, y: R.crop.y + vis.y * R.crop.h, w: R.crop.w * vis.w, h: R.crop.h * vis.h };
      var showProt = tab === 'reshape' && (showProtect || wTool === 'protect' || wTool === 'unprotect');
      renderer.draw(R, region, cw, ch, { compare: comparing, showFreeze: showProt });
      // Texts (not while cropping: they belong to the cropped photo), zoomed with the photo.
      txtCanvas.width = Math.round(w * dpr); txtCanvas.height = Math.round(h * dpr);
      var ctx = txtCanvas.getContext('2d');
      ctx.clearRect(0, 0, txtCanvas.width, txtCanvas.height);
      boxes = {};
      if (!frame && !comparing) {
        var FW = txtCanvas.width / vis.w, FH = txtCanvas.height / vis.h;
        ctx.setTransform(1, 0, 0, 1, -vis.x * FW, -vis.y * FH);
        R.texts.forEach(function (L) { boxes[L.id] = drawText(ctx, FW, FH, L); });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      // Body: the detected outline glows for a moment when a part is chosen or moved,
      // brighter where the slider acts — the editor shows it understood the body.
      if (tab === 'body' && !frame && !comparing && R.pose && R.pose.v === 2 && performance.now() < glowUntil) drawBodyGlow(ctx, vis);
      // Selection outline of the text being edited.
      var b = selText && boxes[selText];
      if (b && tab === 'text') {
        var sx = function (u) { return x + (u - vis.x) / vis.w * w; }, sy = function (v) { return y + (v - vis.y) / vis.h * h; };
        selBox.style.display = 'block';
        selBox.style.left = (sx(b.x0) - 4) + 'px'; selBox.style.top = (sy(b.y0) - 4) + 'px';
        selBox.style.width = (sx(b.x1) - sx(b.x0) + 8) + 'px'; selBox.style.height = (sy(b.y1) - sy(b.y0) + 8) + 'px';
      } else selBox.style.display = 'none';
      // Crop rectangle.
      if (frame) {
        cropBox.style.display = 'block';
        cropBox.style.left = (x + R.crop.x * w) + 'px'; cropBox.style.top = (y + R.crop.y * h) + 'px';
        cropBox.style.width = (R.crop.w * w) + 'px'; cropBox.style.height = (R.crop.h * h) + 'px';
        var phA = ASPECTS.find(function (a) { return a.id === R.aspect; }), phBox = cropBox.querySelector('.ph');
        if (phBox) { var phF = phA && phA.phone; phBox.style.display = phF ? 'block' : 'none'; if (phF) { phBox.style.left = ((1 - phF) / 2 * 100) + '%'; phBox.style.right = ((1 - phF) / 2 * 100) + '%'; } }
      } else cropBox.style.display = 'none';
      fitBtn.style.display = !frame && zoom.z > 1.01 ? '' : 'none';
      stage.classList.toggle('brushing', Boolean(BRUSH_TABS[tab] && activeTool()));
    }
    var boxes = {};
    // ---- body outline glow ---------------------------------------------------
    var glowUntil = 0, glowRaf = 0;
    function glow() {
      glowUntil = performance.now() + 1600;
      if (glowRaf) return;
      var tick = function () { schedule(); glowRaf = performance.now() < glowUntil + 50 ? requestAnimationFrame(tick) : 0; };
      glowRaf = requestAnimationFrame(tick);
    }
    function drawBodyGlow(ctx, vis) {
      var pose = R.pose, L = doc.L, now = performance.now();
      var fade = clamp((glowUntil - now) / 450, 0, 1);
      var m = sourceMatrix(doc.W, doc.H, R, { x: 0, y: 0, w: 1, h: 1 }), det = m[0] * m[4] - m[3] * m[1];
      if (!det) return;
      // Photo px → canvas px (inverse of the display mapping; longer legs inverted by bisection).
      var toCv = function (X, Y) {
        var sx = X / doc.W, sy = Y / doc.H;
        if (doc.row) { var lo = 0, hi = 1; for (var it = 0; it < 22; it++) { var md = (lo + hi) / 2; if (doc.rowAt(md) < sy) lo = md; else hi = md; } sy = (lo + hi) / 2; }
        var fx = (m[4] * (sx - m[6]) - m[3] * (sy - m[7])) / det, fy = (-m[1] * (sx - m[6]) + m[0] * (sy - m[7])) / det;
        var u = (fx - R.crop.x) / R.crop.w, v = (fy - R.crop.y) / R.crop.h;
        return [(u - vis.x) / vis.w * txtCanvas.width, (v - vis.y) / vis.h * txtCanvas.height];
      };
      var S = [pose.sm[0] * L, pose.sm[1] * L], Hm = [pose.hm[0] * L, pose.hm[1] * L];
      var T = Math.hypot(Hm[0] - S[0], Hm[1] - S[1]), a = [(Hm[0] - S[0]) / T, (Hm[1] - S[1]) / T], p = [a[1], -a[0]];
      var part = bodyPart;
      var weight = function (t) {
        if (part === 'waist') return win(t, pose.tw || 0.68, 0.3);
        if (part === 'hips') return win(t, pose.th || 1.12, 0.32);
        if (part === 'belly') return win(t, 0.84, 0.3);
        if (part === 'breasts') return win(t, 0.3, 0.25);
        if (part === 'shoulders') return win(t, 0.02, 0.3);
        return 0;
      };
      var dpr = view.dpr || 1;
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      var seg = function (A, B, wgt) {
        ctx.strokeStyle = 'rgba(' + (wgt > 0.05 ? '120,190,255' : '255,255,255') + ',' + ((0.28 + 0.62 * wgt) * fade) + ')';
        ctx.lineWidth = (1.4 + 2.6 * wgt) * dpr;
        ctx.shadowColor = 'rgba(90,170,255,' + (0.9 * wgt * fade) + ')'; ctx.shadowBlur = 12 * wgt * dpr;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      };
      [-1, 1].forEach(function (sd) {
        var k = sd < 0 ? 'l' : 'r', prev = null;
        for (var i = 0; i < TOR_N; i++) {
          var e = pose.tor['e' + k][i] * L, t = TOR_T0 + i * TOR_DT;
          if (!(e > 0)) { prev = null; continue; }
          var d = torsoDeltas(R.body, pose, L, sd, i, e), C = [S[0] + a[0] * t * T, S[1] + a[1] * t * T];
          var q = toCv(C[0] + p[0] * sd * (e + d), C[1] + p[1] * sd * (e + d));
          if (prev) seg(prev, q, weight(t));
          prev = q;
        }
      });
      // Limbs (arms / thighs) and the head when they are the part being edited.
      var limbs = pose.limb || {};
      Object.keys(LIMB_SEG).forEach(function (name) {
        var lb = limbs[name], ks = LIMB_SEG[name];
        if (!lb) return;
        var on = (part === 'arms' && name.indexOf('arm') === 0) || (part === 'thighs' && name.indexOf('leg') === 0);
        for (var sg = 0; sg < 2; sg++) {
          var P0 = pose.lm[ks[sg]], Q0 = pose.lm[ks[sg + 1]]; if (!P0 || !Q0) continue;
          if (part === 'thighs' && sg === 1) on = false;
          var Px = [P0[0] * L, P0[1] * L], Qx = [Q0[0] * L, Q0[1] * L], len = Math.hypot(Qx[0] - Px[0], Qx[1] - Px[1]);
          if (len < 4) continue;
          var dd = [(Qx[0] - Px[0]) / len, (Qx[1] - Px[1]) / len], nn = [dd[1], -dd[0]];
          [[lb.a, 1], [lb.b, -1]].forEach(function (side) {
            var prv = null;
            for (var j = 0; j < LIMB_N; j++) {
              var e2 = side[0][sg * LIMB_N + j] * L, s2 = j / (LIMB_N - 1);
              if (!(e2 > 0)) { prv = null; continue; }
              var A0 = [Px[0] + (Qx[0] - Px[0]) * s2, Px[1] + (Qx[1] - Px[1]) * s2];
              var q2 = toCv(A0[0] + nn[0] * side[1] * e2, A0[1] + nn[1] * side[1] * e2);
              if (prv) seg(prv, q2, on ? 0.85 : 0);
              prv = q2;
            }
          });
        }
      });
      if (pose.head) {
        var hc = toCv(pose.head.c[0] * L, pose.head.c[1] * L), he = toCv(pose.head.c[0] * L + pose.head.r * L, pose.head.c[1] * L);
        var hr = Math.hypot(he[0] - hc[0], he[1] - hc[1]), hw = part === 'head' ? 0.85 : 0;
        if (hw) { ctx.strokeStyle = 'rgba(120,190,255,' + (0.9 * fade) + ')'; ctx.lineWidth = 3 * dpr; ctx.shadowColor = 'rgba(90,170,255,' + (0.8 * fade) + ')'; ctx.shadowBlur = 12 * dpr; ctx.beginPath(); ctx.arc(hc[0], hc[1], hr, 0, 6.2832); ctx.stroke(); }
      }
      // Neck: the stretched band between the chin and the shoulders.
      if (part === 'neck' && pose.head) {
        [pose.head.p[1] * L, S[1]].forEach(function (yy) { var l0 = toCv(0, yy), l1 = toCv(doc.W, yy); ctx.setLineDash([8 * dpr, 7 * dpr]); seg(l0, l1, 0.85); ctx.setLineDash([]); });
      }
      // Longer legs: the stretched band, between two soft lines.
      if (part === 'legs') {
        var lgb = legsBand(pose, doc.W, doc.H);
        if (lgb) {
          (lgb.open ? [lgb.a] : [lgb.a, lgb.b]).forEach(function (yy) {
            var l0 = toCv(0, yy), l1 = toCv(doc.W, yy);
            ctx.setLineDash([8 * dpr, 7 * dpr]); seg(l0, l1, 0.85); ctx.setLineDash([]);
          });
        }
      }
      ctx.restore();
    }
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (ro) ro.observe(stage); else window.addEventListener('resize', schedule);

    // Stage point → photo coordinates (px of the real photo). `content`: where the
    // pixel shown there really comes from (after the reshape) — for heal and brush masks.
    function stageToOut(p) { return { u: view.vis.x + (p.x - view.x) / view.w * view.vis.w, v: view.vis.y + (p.y - view.y) / view.h * view.vis.h }; }
    function outToSrc(u, v, content) {
      var fx = R.crop.x + u * R.crop.w, fy = R.crop.y + v * R.crop.h;
      var m = sourceMatrix(doc.W, doc.H, R, { x: 0, y: 0, w: 1, h: 1 });
      var sx = m[0] * fx + m[3] * fy + m[6], sy = doc.rowAt(m[1] * fx + m[4] * fy + m[7]);
      var X = sx * doc.W, Y = sy * doc.H;
      if (content && doc.fieldUsed) { var d = doc.field.sample(X, Y); X += d[0]; Y += d[1]; }
      return [X, Y];
    }
    function stageToSrc(p, content) { var o = stageToOut(p); return outToSrc(o.u, o.v, content); }
    /** Brush radius in photo px for a size given in % of the visible width. */
    function brushPx(p, pct) {
      var rs = pct / 100 * view.w, a = stageToSrc(p), b = stageToSrc({ x: p.x + 10, y: p.y });
      return Math.max(1, rs * Math.hypot(b[0] - a[0], b[1] - a[1]) / 10);
    }

    // ---- panels ------------------------------------------------------------
    var wTool = 'push', wSize = 14, wStrength = 70, showProtect = false;
    var rTool = null, rSize = 5;
    var bodyPart = 'waist', bodyState = R.pose ? 'ok' : 'idle', skinState = 'idle', posePinned = R.pose;
    function activeTool() { return tab === 'reshape' ? wTool : tab === 'retouch' ? rTool : null; }
    function aspectRatio(id) {
      if (id === 'original') { var o = orientedSize(src.width, src.height, R.rot); return o.w / o.h; }
      var a = ASPECTS.find(function (x) { return x.id === id; });
      return a && a.r ? a.r : null;
    }
    /** Largest centred crop with the aspect's ratio (frame pixels). */
    function fitCrop(id) {
      var ar = aspectRatio(id);
      if (!ar) return;
      var o = orientedSize(src.width, src.height, R.rot);
      var w = 1, h = (o.w / ar) / o.h;
      if (h > 1) { h = 1; w = (o.h * ar) / o.w; }
      R.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w: w, h: h };
    }
    function slider(key, label, min, max, step, val, fmt) {
      return '<div class="ape-lbl' + (val ? ' nz' : '') + '" data-l="' + key + '"><b data-tip="' + esc(T('resetHint')) + '">' + esc(label) + '</b><span>' + esc(fmt ? fmt(val) : val) + '</span></div>' +
        '<input type="range" data-k="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + esc(label) + '">';
    }
    var chip = function (attr, val, label, on, tip) { return '<button ' + attr + '="' + val + '"' + (tip ? ' data-tip="' + esc(tip) + '"' : '') + (on ? ' class="on"' : '') + '>' + esc(label) + '</button>'; };
    function buildPanels() {
      // Crop
      var pc = $('[data-p="crop"]');
      pc.innerHTML = '<div class="ape-row">' + ASPECTS.map(function (a) {
        return '<button data-asp="' + a.id + '"' + (a.id === 'ofBanner' ? ' data-tip="' + esc(T('aOfBannerTip')) + '"' : '') + (R.aspect === a.id ? ' class="on"' : '') + '>' + esc(a.id === 'original' ? T('aOriginal') : a.id === 'free' ? T('aFree') : a.id === 'ofBanner' ? T('aOfBanner') : a.id) + '</button>';
      }).join('') + '</div>' +
        '<div class="ape-row"><button data-c="rot">↻ ' + esc(T('rotate')) + '</button><button data-c="fh"' + (R.flipH ? ' class="on"' : '') + '>' + esc(T('flipH')) + '</button><button data-c="fv"' + (R.flipV ? ' class="on"' : '') + '>' + esc(T('flipV')) + '</button></div>' +
        slider('straighten', T('straighten'), -45, 45, 0.5, R.straighten, function (v) { return (Math.round(v * 10) / 10) + '°'; }) +
        '<div class="ape-row" style="margin-top:8px"><button data-c="reset">' + esc(T('resetCrop')) + '</button></div>';
      // Adjust
      var pa = $('[data-p="adjust"]');
      pa.innerHTML = ADJ.map(function (a) { return slider(a.k, T(a.k), a.min, 100, 1, R.adj[a.k]); }).join('') +
        '<div class="ape-row" style="margin-top:6px"><button data-c="resetAdj">' + esc(T('resetAll')) + '</button></div><p class="ape-hint">' + esc(T(COARSE ? 'resetHintTouch' : 'resetHint')) + '</p>';
      // Filters
      var pf = $('[data-p="filters"]');
      pf.innerHTML = '<div class="ape-flt">' + FILTERS.map(function (f) {
        return '<button data-f="' + f.id + '"' + (R.filter.id === f.id ? ' class="on"' : '') + '><img alt="" data-fi="' + f.id + '"' + (filterThumbs[f.id] ? ' src="' + filterThumbs[f.id] + '"' : '') + '>' + esc(T('f_' + f.id)) + '</button>';
      }).join('') + '</div>' + (R.filter.id !== 'none' ? slider('famount', T('amount'), 0, 100, 1, R.filter.amount) : '');
      // Retouch
      var pr = $('[data-p="retouch"]'), rt = R.retouch;
      var SW = { natural: 'linear-gradient(135deg,#f3d2bd,#d8a487)', creamy: 'linear-gradient(135deg,#fff3e6,#f0cdb0)', dewy: 'radial-gradient(circle at 35% 30%,#fff 0 18%,#f5c8ae 45%,#d99a7c)', velvet: 'linear-gradient(135deg,#d9b39b,#a9785f)' };
      pr.innerHTML = '<div class="ape-pre" style="--n:2"><div class="ape-pre-h"><span>' + (EMB ? '' : '✨ ') + esc(T('presets')) + ' · ' + esc(T('skinAuto')) + '</span>' +
          '<button data-tx="none"' + (rt.texture === 'none' ? ' class="on"' : '') + ' data-tip="' + esc(T('txd_none')) + '">' + esc(T('presetOff')) + '</button></div>' +
        '<div class="ape-pre-g">' + Object.keys(TEXTURES).filter(function (t) { return t !== 'none'; }).map(function (t) {
          return '<button class="ape-pz' + (rt.texture === t ? ' on' : '') + '" data-tx="' + t + '" data-tip="' + esc(T('txd_' + t)) + '"><i><span class="ape-pdot" style="background:' + SW[t] + '"></span></i><b>' + esc(T('tx_' + t)) + '</b><small>' + esc(T('txs_' + t)) + '</small></button>';
        }).join('') + '</div></div>' +
        '<h5 class="ape-h">' + esc(T('fineTune')) + '</h5>' +
        slider('rt_smooth', T('smooth'), 0, 100, 1, rt.smooth) + slider('rt_conceal', T('conceal'), 0, 100, 1, rt.conceal) +
        slider('rt_glow', T('glow'), -100, 100, 1, rt.glow) + slider('rt_brighten', T('skinBright'), 0, 100, 1, rt.brighten) +
        (skinState !== 'idle' ? '<p class="ape-hint ape-st">' + esc(T(skinState === 'detecting' ? 'skinDetecting' : skinState === 'ok' ? 'skinOk' : 'skinColor')) + '</p>' : '') +
        '<h5 class="ape-h">' + esc(T('brushes')) + '</h5>' +
        '<div class="ape-row">' + ['heal', 'smooth', 'teeth', 'circles', 'eyes', 'erase'].map(function (t) { return chip('data-rtool', t, T('b_' + t), rTool === t, T('h_' + t)); }).join('') + '</div>' +
        (rTool ? '<p class="ape-hint">' + esc(T('h_' + rTool)) + '</p>' + slider('rsize', T('brush'), 1, 30, 0.5, rSize) : '') +
        '<div class="ape-row" style="margin-top:6px"><button data-c="resetRetouch">' + esc(T('resetRetouch')) + '</button></div><p class="ape-hint">' + esc(T('zoomHint')) + '</p>';
      // Body
      var pb = $('[data-p="body"]'), bv = R.body[bodyPart];
      var bodyMsg = bodyState === 'ok' ? T('bodyOkView').replace('{v}', T('bodyView_' + (R.pose && R.pose.back ? 'back' : (R.pose && R.pose.view) || 'front')))
        : T(bodyState === 'detecting' || bodyState === 'idle' ? 'bodyDetecting' : bodyState === 'none' ? 'bodyNone' : 'bodyFail');
      var isPreset = function (id) { return BODY.every(function (k) { return (R.body[k] || 0) === (BODY_PRESETS[id][k] || 0); }); };
      var legsOk = Boolean(doc && legsBand(R.pose, doc.W, doc.H));
      pb.innerHTML = '<p class="ape-hint ape-st">' + (bodyState === 'detecting' ? '<span class="ape-spin sm"></span> ' : '') + esc(bodyMsg) + '</p>' +
        (bodyState === 'ok' ? '<div class="ape-pre"><div class="ape-pre-h"><span>' + (EMB ? '' : '✨ ') + esc(T('presets')) + '</span></div><div class="ape-pre-g">' + Object.keys(BODY_PRESETS).map(function (id) {
          var ic = { natural: '✨', curvy: '⏳', slim: '🪶' }[id] || '✨';
          return '<button class="ape-pz' + (isPreset(id) ? ' on' : '') + '" data-c="bodyAuto" data-preset="' + id + '" data-tip="' + esc(T('bpt_' + id)) + '">' + (EMB ? '' : '<i>' + ic + '</i>') + '<b>' + esc(T('bp_' + id).replace(/^✨\s*/, '')) + '</b><small>' + esc(T('bps_' + id)) + '</small></button>';
        }).join('') + '</div></div>' : '') +
        '<h5 class="ape-h">' + esc(T('zones')) + '</h5>' +
        '<div class="ape-row">' + BODY.map(function (k) { return '<button data-bp="' + k + '" data-tip="' + esc(T('bdt_' + k)) + '"' + (bodyPart === k ? ' class="on"' : '') + '>' + esc(T('bd_' + k)) + (R.body[k] ? ' •' : '') + '</button>'; }).join('') + '</div>' +
        (bodyState === 'ok' ? slider('body', T('bd_' + bodyPart), -100, 100, 1, bv) + '<div class="ape-ends"><span>← ' + esc(T('lo_' + bodyPart)) + '</span><span>' + esc(T('hi_' + bodyPart)) + ' →</span></div>' +
          (bodyPart === 'legs' && !legsOk ? '<p class="ape-hint">' + esc(T('legsNeedFeet')) + '</p>' : '') +
          ((bodyPart === 'breasts' || bodyPart === 'belly') && R.pose && (R.pose.back || R.pose.view === 'back') ? '<p class="ape-hint">' + esc(T('backNoFront')) + '</p>' : '') : '') +
        '<div class="ape-row" style="margin-top:6px"><button data-c="resetBody">' + esc(T('resetBody')) + '</button></div>';
      // Reshape
      var pw = $('[data-p="reshape"]');
      pw.innerHTML = '<div class="ape-row">' + ['push', 'detail', 'bloat', 'shrink', 'restore', 'protect', 'unprotect'].map(function (t) { return chip('data-wtool', t, T('w_' + t), wTool === t, T('hw_' + t)); }).join('') + '</div>' +
        '<p class="ape-hint">' + esc(T('hw_' + wTool)) + '</p>' +
        slider('wsize', T('brush'), 2, 40, 0.5, wSize) + slider('wstrength', T('strength'), 10, 100, 1, wStrength) +
        '<label class="ape-chk"><input type="checkbox" data-c2="showProt"' + (showProtect ? ' checked' : '') + '> ' + esc(T('showProtect')) + '</label>' +
        '<div class="ape-row" style="margin-top:6px"><button data-c="resetReshape">' + esc(T('resetReshape')) + '</button></div><p class="ape-hint">' + esc(T('zoomHint')) + '</p>';
      // Text
      var ptx = $('[data-p="text"]');
      var L = R.texts.find(function (t) { return t.id === selText; });
      var html = '<div class="ape-row"><button data-c="addText">' + esc(T('addText')) + '</button></div>';
      if (L) {
        html += '<textarea data-t="text" placeholder="' + esc(T('textPh')) + '">' + esc(L.text) + '</textarea>' +
          '<div class="ape-row">' + [['classic', 0, 'sClassic'], ['classic', 1, 'sBox'], ['classic', 2, 'sSoft'], ['snap', 0, 'sSnap']].map(function (s) {
            var on = L.style === s[0] && (s[0] === 'snap' || L.bg === s[1]);
            return '<button data-st="' + s[0] + ':' + s[1] + '"' + (on ? ' class="on"' : '') + '>' + esc(T(s[2])) + '</button>';
          }).join('') + '</div>';
        if (L.style !== 'snap') {
          html += '<div class="ape-sw">' + COLORS.map(function (c) { return '<button data-col="' + c + '" style="background:' + c + '"' + (L.color.toUpperCase() === c ? ' class="on"' : '') + ' aria-label="' + c + '"></button>'; }).join('') + '</div>' +
            slider('tsize', T('size'), 2, 25, 0.5, Math.round(L.size * 1000) / 10) +
            '<div class="ape-row">' + [['left', 'alignL'], ['center', 'alignC'], ['right', 'alignR']].map(function (a) { return '<button data-al="' + a[0] + '"' + (L.align === a[0] ? ' class="on"' : '') + '>' + esc(T(a[1])) + '</button>'; }).join('') + '</div>';
        }
        html += '<p class="ape-hint">' + esc(T('textHint')) + '</p><div class="ape-row"><button data-c="delText" style="color:var(--ape-danger)">' + esc(T('del')) + '</button></div>';
      } else html += '<p class="ape-hint">' + esc(T('noText')) + '</p>';
      ptx.innerHTML = html;
      if (tab === 'filters') ensureFilterThumbs();
    }
    function setTab(t) {
      tab = t;
      $$('.ape-tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === t); });
      $$('.ape-panel').forEach(function (p) { p.classList.toggle('on', p.dataset.p === t); });
      if (t === 'filters') ensureFilterThumbs();
      if (t === 'body') startBody();
      if (t === 'retouch') startSkin();
      if (t === 'crop') { zoom = { z: 1, cx: 0.5, cy: 0.5 }; }
      brushEl.style.display = 'none';
      schedule();
    }
    /** Body snapshot for THIS photo (once). Kept out of the undo history: undo never loses it. */
    function startBody() {
      if (R.pose) { bodyState = 'ok'; posePinned = R.pose; buildPanels(); return; }
      if (bodyState === 'detecting' || !doc) return;
      bodyState = 'detecting'; buildPanels();
      doc.detect().then(function (pose) {
        if (closed) return;
        if (pose) { R.pose = posePinned = pose; bodyState = 'ok'; } else bodyState = 'none';
        buildPanels(); schedule();
      }, function () { if (closed) return; bodyState = 'fail'; buildPanels(); });
    }
    function startSkin() {
      if (skinState !== 'idle' || !doc) return;
      skinState = 'detecting'; buildPanels();
      doc.ensureSeg().then(function (s) { if (closed) return; skinState = s ? 'ok' : 'color'; buildPanels(); schedule(); });
    }
    var filterThumbs = {}, thumbsFor = '';
    function ensureFilterThumbs() {
      if (!renderer || !src) return;
      var key = JSON.stringify([R.rot, R.flipH, R.flipV, R.straighten, R.crop, R.body, R.warp.length, R.heal.length]);
      if (thumbsFor === key) return;
      thumbsFor = key;
      doc.sync(R);
      var px = outPx(R), side = Math.min(px.w, px.h);
      // Square from the centre of the current crop.
      var region = { x: R.crop.x + (R.crop.w * (1 - side / px.w)) / 2, y: R.crop.y + (R.crop.h * (1 - side / px.h)) / 2, w: R.crop.w * side / px.w, h: R.crop.h * side / px.h };
      var c = document.createElement('canvas'); c.width = c.height = 120;
      var ctx = c.getContext('2d');
      FILTERS.forEach(function (f) {
        var r = normRecipe(R); r.filter = { id: f.id, amount: 100 }; ADJ.forEach(function (a) { r.adj[a.k] = 0; });
        ctx.putImageData(renderer.readRegion(r, region, 120, 120), 0, 0);
        filterThumbs[f.id] = c.toDataURL('image/jpeg', 0.8);
        var img = $('img[data-fi="' + f.id + '"]'); if (img) img.src = filterThumbs[f.id];
      });
      schedule();
    }

    // ---- panel events ------------------------------------------------------
    var side = $('.ape-side');
    side.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tab) { setTab(b.dataset.tab); try { b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); } catch (e2) {} return; }
      if (b.dataset.asp) {
        R.aspect = b.dataset.asp;
        if (R.aspect !== 'free') fitCrop(R.aspect);
        buildPanels(); schedule(); commit(); return;
      }
      if (b.dataset.f) { R.filter = { id: b.dataset.f, amount: R.filter.id === b.dataset.f ? R.filter.amount : 100 }; buildPanels(); schedule(); commit(); return; }
      if (b.dataset.tx) { var tx = TEXTURES[b.dataset.tx]; R.retouch = { texture: b.dataset.tx, smooth: tx.smooth, conceal: tx.conceal, glow: tx.glow, brighten: tx.brighten }; startSkin(); buildPanels(); schedule(); commit(); return; }
      if (b.dataset.rtool) { rTool = rTool === b.dataset.rtool ? null : b.dataset.rtool; buildPanels(); schedule(); return; }
      if (b.dataset.wtool) { wTool = b.dataset.wtool; buildPanels(); schedule(); return; }
      if (b.dataset.bp) {
        bodyPart = b.dataset.bp; buildPanels(); glow();
        // Téléphone : le curseur de la zone peut être sous le pli du panneau.
        var bs = $('[data-p="body"] .ape-ends') || $('[data-p="body"] input[data-k="body"]');
        if (bs && bs.scrollIntoView) try { bs.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e2) {}
        return;
      }
      var L = R.texts.find(function (t) { return t.id === selText; });
      if (b.dataset.st && L) { var p = b.dataset.st.split(':'); L.style = p[0]; L.bg = Number(p[1]); if (L.style === 'snap') L.x = 0.5; buildPanels(); schedule(); commit(); return; }
      if (b.dataset.col && L) { L.color = b.dataset.col; buildPanels(); schedule(); commit(); return; }
      if (b.dataset.al && L) { L.align = b.dataset.al; buildPanels(); schedule(); commit(); return; }
      var c = b.dataset.c;
      if (c === 'rot') { R.rot = (R.rot + 90) % 360; R.aspect = 'original'; R.crop = { x: 0, y: 0, w: 1, h: 1 }; }
      else if (c === 'fh') { R.flipH = !R.flipH; R.crop.x = 1 - R.crop.x - R.crop.w; }
      else if (c === 'fv') { R.flipV = !R.flipV; R.crop.y = 1 - R.crop.y - R.crop.h; }
      else if (c === 'reset') { R.rot = 0; R.flipH = R.flipV = false; R.straighten = 0; R.aspect = 'original'; R.crop = { x: 0, y: 0, w: 1, h: 1 }; }
      else if (c === 'resetAdj') ADJ.forEach(function (a) { R.adj[a.k] = 0; });
      else if (c === 'resetRetouch') { R.retouch = { texture: 'none', smooth: 0, conceal: 0, glow: 0, brighten: 0 }; R.heal = []; R.paint = []; }
      else if (c === 'resetBody') Object.keys(R.body).forEach(function (k) { R.body[k] = 0; });
      else if (c === 'bodyAuto') {
        var pr = BODY_PRESETS[b.dataset.preset] || BODY_AUTO;
        var was = BODY.every(function (k) { return (R.body[k] || 0) === (pr[k] || 0); });
        Object.keys(R.body).forEach(function (k) { R.body[k] = was ? 0 : (pr[k] || 0); });
        glow();
      }
      else if (c === 'resetReshape') R.warp = [];
      else if (c === 'addText') {
        var id = 't' + Date.now().toString(36);
        R.texts.push({ id: id, text: lang === 'fr' ? 'Texte' : 'Text', x: 0.5, y: 0.5, size: 0.07, color: '#FFFFFF', bg: 0, align: 'center', style: 'classic' });
        selText = id; buildPanels(); schedule(); commit();
        var ta = $('[data-t="text"]'); if (ta) { ta.focus(); ta.select(); }
        return;
      } else if (c === 'delText') { R.texts = R.texts.filter(function (t) { return t.id !== selText; }); selText = null; }
      else return;
      buildPanels(); schedule(); commit();
    });
    side.addEventListener('input', function (e) {
      var el = e.target;
      if (el.dataset.c2 === 'showProt') { showProtect = el.checked; schedule(); return; }
      var L = R.texts.find(function (t) { return t.id === selText; });
      if (el.dataset.t === 'text' && L) { L.text = el.value; schedule(); clearTimeout(side._tt); side._tt = setTimeout(commit, 600); return; }
      var k = el.dataset.k; if (!k) return;
      var v = Number(el.value);
      if (k === 'straighten') R.straighten = v;
      else if (k === 'famount') R.filter.amount = v;
      else if (k === 'tsize' && L) L.size = v / 100;
      else if (k.indexOf('rt_') === 0) { R.retouch[k.slice(3)] = v; startSkin(); }
      else if (k === 'body') { R.body[bodyPart] = v; var cb = $('[data-bp="' + bodyPart + '"]'); if (cb) cb.textContent = T('bd_' + bodyPart) + (v ? ' •' : ''); glow(); }
      else if (k === 'wsize') wSize = v;
      else if (k === 'wstrength') wStrength = v;
      else if (k === 'rsize') rSize = v;
      else if (R.adj.hasOwnProperty(k)) R.adj[k] = v;
      var lab = $('[data-l="' + k + '"]');
      if (lab) { lab.classList.toggle('nz', Boolean(v)); lab.querySelector('span').textContent = k === 'straighten' ? (Math.round(v * 10) / 10) + '°' : v; }
      schedule();
    });
    side.addEventListener('change', function (e) { var k = e.target.dataset.k; if (k && ['wsize', 'wstrength', 'rsize'].indexOf(k) === -1) commit(); });
    // Clavier de l'iPhone (texte) : l'éditeur se cale sur la partie VISIBLE de l'écran, sinon Safari
    // pousse tout vers le haut et « Enregistrer » / ✕ sortent de l'écran pendant la saisie.
    function fitVV() {
      var vv = window.visualViewport;
      if (!vv || closed) return;
      var fe = document.activeElement;
      var typing = fe && root.contains(fe) && (fe.tagName === 'TEXTAREA' || (fe.tagName === 'INPUT' && !/^(range|checkbox|radio|button)$/.test(fe.type)));
      if (typing && vv.height < window.innerHeight - 80) {
        root.classList.add('kb'); root.style.top = vv.offsetTop + 'px'; root.style.height = vv.height + 'px'; root.style.bottom = 'auto';
      } else if (root.classList.contains('kb')) {
        root.classList.remove('kb'); root.style.top = ''; root.style.height = ''; root.style.bottom = '';
      }
    }
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', fitVV); window.visualViewport.addEventListener('scroll', fitVV); }
    root.addEventListener('focusin', function () { setTimeout(fitVV, 60); });
    root.addEventListener('focusout', function () { setTimeout(fitVV, 120); });
    // Onglets qui défilent sur téléphone : un fondu à droite tant qu'il en reste à voir.
    var tabsEl = $('.ape-tabs');
    function tabsMore() { if (tabsEl) tabsEl.classList.toggle('more', tabsEl.scrollLeft + tabsEl.clientWidth < tabsEl.scrollWidth - 4); }
    if (tabsEl) { tabsEl.addEventListener('scroll', tabsMore, { passive: true }); setTimeout(tabsMore, 0); window.addEventListener('resize', tabsMore); }

    // Double-tap au doigt (iOS n'envoie pas toujours dblclick) : même remise à zéro.
    var lastTap = { k: null, t: 0 };
    side.addEventListener('pointerup', function (e) {
      if (e.pointerType !== 'touch') return;
      var lab = e.target.closest('[data-l]'); if (!lab || e.target.closest('input')) return;
      var now = Date.now();
      if (lastTap.k === lab.dataset.l && now - lastTap.t < 380) { lastTap = { k: null, t: 0 }; lab.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }
      else lastTap = { k: lab.dataset.l, t: now };
    });
    side.addEventListener('dblclick', function (e) {
      var lab = e.target.closest('[data-l]'); if (!lab) return;
      var k = lab.dataset.l, inp = $('input[data-k="' + k + '"]');
      if (!inp) return;
      var v = k === 'famount' ? 100 : k === 'tsize' ? 7 : k === 'wsize' ? 14 : k === 'wstrength' ? 70 : k === 'rsize' ? 5 : 0;
      inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); commit();
    });

    // ---- stage gestures: crop handles, text drag, brushes, zoom ------------
    var drag = null, stroke = null, pointers = {}, pinch = null, spaceDown = false;
    var brushEl = $('.ape-brush'), fitBtn = $('.ape-fit');
    fitBtn.addEventListener('click', function () { zoom = { z: 1, cx: 0.5, cy: 0.5 }; schedule(); });
    function stagePoint(e) { var r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function zoomAt(p, factor) {
      if (view.frame) return;
      var vis = visRegion(), rx = (p.x - view.x) / view.w, ry = (p.y - view.y) / view.h;
      var u = vis.x + rx * vis.w, v = vis.y + ry * vis.h;
      zoom.z = clamp(zoom.z * factor, 1, 10);
      var w = 1 / zoom.z;
      zoom.cx = u - rx * w + w / 2; zoom.cy = v - ry * w + w / 2;
      var nv = visRegion(); zoom.cx = nv.x + w / 2; zoom.cy = nv.y + w / 2;
      schedule();
    }
    function panBy(dx, dy) { var vis = visRegion(); zoom.cx += -dx / view.w * vis.w; zoom.cy += -dy / view.h * vis.h; var nv = visRegion(); zoom.cx = nv.x + nv.w / 2; zoom.cy = nv.y + nv.h / 2; schedule(); }
    stage.addEventListener('wheel', function (e) {
      if (!renderer || !src || view.frame) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(stagePoint(e), Math.exp(-e.deltaY * 0.01));
      else if (zoom.z > 1) panBy(-e.deltaX, -e.deltaY);
    }, { passive: false });
    function showBrush(p) {
      var t = activeTool();
      if (!BRUSH_TABS[tab] || !t || pinch) { brushEl.style.display = 'none'; return; }
      var pct = tab === 'reshape' ? (wTool === 'detail' ? wSize / 2 : wSize) : rSize;
      var d = pct / 100 * view.w * 2;
      brushEl.style.display = 'block';
      brushEl.style.width = brushEl.style.height = d + 'px';
      brushEl.style.left = (p.x - d / 2) + 'px'; brushEl.style.top = (p.y - d / 2) + 'px';
    }
    /** Starts a brush stroke (reshape, brush masks) or heals a spot. */
    function startStroke(p) {
      var L = doc.L;
      if (tab === 'retouch' && rTool === 'heal') {
        var c = stageToSrc(p, true), r = brushPx(p, rSize);
        R.heal.push([r4(c[0] / L), r4(c[1] / L), r4(Math.min(0.2 * L, r) / L)]);
        schedule(); commit();
        return null;
      }
      if (tab === 'retouch') {
        var c2 = stageToSrc(p, true);
        var st = { c: rTool, r: r4(brushPx(p, rSize) / L), s: 1, pts: [[r4(c2[0] / L), r4(c2[1] / L)]] };
        if (!doc.paint) doc.paint = new PaintGrid(doc.W, doc.H);
        applyPaintStroke(doc.paint, st, 0); doc.uploadPaint();
        return { kind: 'paint', st: st, p: p };
      }
      var t = wTool === 'detail' ? 'push' : wTool, pct = wTool === 'detail' ? wSize / 2 : wSize;
      var c3 = stageToSrc(p, false);
      var st2 = { t: t, r: r4(brushPx(p, pct) / L), s: Math.round((wTool === 'detail' ? 0.6 : 1) * wStrength) / 100, pts: [[r4(c3[0] / L), r4(c3[1] / L)]] };
      if (t !== 'push') { applyWarpStroke(doc.field, st2, 0); doc.upload(); }
      var s = { kind: 'warp', st: st2, p: p };
      // Bloat / shrink keep acting while the finger stays down.
      if (t === 'bloat' || t === 'shrink') s.hold = setInterval(function () { var q = st2.pts[st2.pts.length - 1]; st2.pts.push([q[0], q[1]]); applyWarpStroke(doc.field, st2, st2.pts.length - 1); doc.upload(); schedule(); }, 60);
      return s;
    }
    function moveStroke(p) {
      if (Math.hypot(p.x - stroke.p.x, p.y - stroke.p.y) < 2) return;
      stroke.p = p;
      var L = doc.L, c = stageToSrc(p, stroke.kind === 'paint'), st = stroke.st;
      st.pts.push([r4(c[0] / L), r4(c[1] / L)]);
      if (stroke.kind === 'paint') { applyPaintStroke(doc.paint, st, st.pts.length - 1); doc.uploadPaint(); }
      else { applyWarpStroke(doc.field, st, st.pts.length - 1); doc.upload(); }
      schedule();
    }
    function endStroke(cancel) {
      var s = stroke; stroke = null;
      if (!s) return;
      if (s.hold) clearInterval(s.hold);
      if (cancel) { doc.k.warpRef = null; doc.k.paintRef = null; schedule(); return; } // rebuilt from the recipe
      if (s.kind === 'paint') { R.paint.push(s.st); doc.k.paintRef = R.paint; doc.k.paintN = R.paint.length; }
      else {
        if (s.st.t === 'push' && s.st.pts.length < 2) return;
        R.warp.push(s.st);
        // Already in the field — except protection, which is replayed for every stroke.
        if (s.st.t !== 'protect' && s.st.t !== 'unprotect') { doc.k.warpRef = R.warp; doc.k.warpN = R.warp.length; }
      }
      schedule(); commit();
    }
    stage.addEventListener('pointerdown', function (e) {
      if (!renderer || !src || e.target === fitBtn) return;
      var p = stagePoint(e);
      pointers[e.pointerId] = p;
      var ids = Object.keys(pointers);
      if (ids.length === 2 && !view.frame) {
        // Two fingers: zoom / pan; a stroke that just began is dropped.
        if (stroke) endStroke(true);
        drag = null;
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, z: zoom.z };
        brushEl.style.display = 'none';
        return;
      }
      if (ids.length > 2) return;
      if (e.button === 1 || (spaceDown && e.button === 0)) { drag = { kind: 'pan', p0: p }; stage.setPointerCapture && stage.setPointerCapture(e.pointerId); e.preventDefault(); return; }
      if (e.button > 0) return;
      if (tab === 'crop') {
        var h = e.target.dataset && e.target.dataset.h;
        if (!h && !cropBox.contains(e.target)) return;
        drag = { kind: 'crop', h: h || 'move', p0: p, c0: Object.assign({}, R.crop) };
      } else if (BRUSH_TABS[tab] && activeTool()) {
        if (p.x < view.x || p.y < view.y || p.x > view.x + view.w || p.y > view.y + view.h) return;
        stroke = startStroke(p);
      } else {
        // Text under the pointer (top-most first), else the selected one keeps its selection.
        var o = stageToOut(p), hit = null;
        for (var i = R.texts.length - 1; i >= 0; i--) {
          var bx = boxes[R.texts[i].id];
          if (bx && o.u >= bx.x0 - 0.02 && o.u <= bx.x1 + 0.02 && o.v >= bx.y0 - 0.02 && o.v <= bx.y1 + 0.02) { hit = R.texts[i]; break; }
        }
        if (!hit) {
          if (tab === 'text' && selText) { selText = null; buildPanels(); schedule(); }
          if (zoom.z > 1) drag = { kind: 'pan', p0: p };
          else return;
        } else {
          if (tab !== 'text') setTab('text');
          if (selText !== hit.id) { selText = hit.id; buildPanels(); }
          drag = { kind: 'text', id: hit.id, p0: p, x0: hit.x, y0: hit.y };
          schedule();
        }
      }
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    stage.addEventListener('pointermove', function (e) {
      var p = stagePoint(e);
      if (pointers[e.pointerId]) pointers[e.pointerId] = p;
      if (pinch) {
        var ids = Object.keys(pointers); if (ids.length < 2) return;
        var a = pointers[ids[0]], b = pointers[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        panBy(m.x - pinch.m.x, m.y - pinch.m.y);
        zoomAt(m, (pinch.z * d / Math.max(1, pinch.d)) / zoom.z);
        pinch.m = m;
        return;
      }
      if (e.pointerType !== 'touch') showBrush(p);
      if (stroke) { moveStroke(p); return; }
      if (!drag) return;
      if (drag.kind === 'pan') { panBy(p.x - drag.p0.x, p.y - drag.p0.y); drag.p0 = p; return; }
      var dx = (p.x - drag.p0.x) / view.w * view.vis.w, dy = (p.y - drag.p0.y) / view.h * view.vis.h;
      if (drag.kind === 'text') {
        var L = R.texts.find(function (t) { return t.id === drag.id; }); if (!L) return;
        L.y = clamp(drag.y0 + dy, 0, 1);
        if (L.style !== 'snap') L.x = clamp(drag.x0 + dx, 0, 1);
        // Snap to the centre lines.
        if (L.style !== 'snap' && Math.abs(L.x - 0.5) < 0.015) L.x = 0.5;
        if (Math.abs(L.y - 0.5) < 0.012) L.y = 0.5;
        schedule(); return;
      }
      var c = Object.assign({}, drag.c0), h = drag.h, min = 0.05;
      if (h === 'move') { c.x = clamp(c.x + dx, 0, 1 - c.w); c.y = clamp(c.y + dy, 0, 1 - c.h); R.crop = c; schedule(); return; }
      var x1 = c.x + c.w, y1 = c.y + c.h;
      if (h.indexOf('w') !== -1) c.x = clamp(c.x + dx, 0, x1 - min);
      if (h.indexOf('e') !== -1) x1 = clamp(x1 + dx, c.x + min, 1);
      if (h.indexOf('n') !== -1) c.y = clamp(c.y + dy, 0, y1 - min);
      if (h.indexOf('s') !== -1) y1 = clamp(y1 + dy, c.y + min, 1);
      c.w = x1 - c.x; c.h = y1 - c.y;
      var ar = R.aspect === 'free' ? null : aspectRatio(R.aspect);
      if (ar) {
        // Keep the ratio (in frame pixels), anchored on the opposite side.
        var o = orientedSize(src.width, src.height, R.rot), k = o.w / o.h;
        var horiz = h === 'e' || h === 'w';
        if (horiz) c.h = c.w * k / ar; else c.w = c.h * ar / k;
        if (c.w > 1) { c.w = 1; c.h = k / ar; } if (c.h > 1) { c.h = 1; c.w = ar / k; }
        if (h.indexOf('w') !== -1) c.x = x1 - c.w;
        if (h.indexOf('n') !== -1) c.y = y1 - c.h;
        if (h === 'e' || h === 'w') c.y = clamp(drag.c0.y + (drag.c0.h - c.h) / 2, 0, 1 - c.h);
        if (h === 'n' || h === 's') c.x = clamp(drag.c0.x + (drag.c0.w - c.w) / 2, 0, 1 - c.w);
        c.x = clamp(c.x, 0, 1 - c.w); c.y = clamp(c.y, 0, 1 - c.h);
      }
      R.crop = c; schedule();
    });
    var endDrag = function (e) {
      delete pointers[e.pointerId];
      if (pinch) { if (Object.keys(pointers).length < 2) pinch = null; return; }
      if (stroke) { endStroke(e.type === 'pointercancel'); return; }
      if (drag) { var k = drag.kind; drag = null; if (k !== 'pan') { commit(); buildPanels(); } }
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('pointerleave', function () { brushEl.style.display = 'none'; });

    // ---- top bar -----------------------------------------------------------
    var cmp = $('[data-a="compare"]');
    var cmpOn = function (on) { if (comparing === on) return; comparing = on; cmp.classList.toggle('on', on); schedule(); notify(); };
    cmp.addEventListener('pointerdown', function (e) { e.preventDefault(); cmpOn(true); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { cmp.addEventListener(t, function () { cmpOn(false); }); });
    $('.ape-top').addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      var a = b.dataset.a;
      if (a === 'close') close(false);
      else if (a === 'undo') undo();
      else if (a === 'redo') redo();
      else if (a === 'save') toggleMenu();
      else if (a === 'clip') toggleClip();
    });
    var menu = $('.ape-menu');
    function toggleMenu(force) {
      var on = force != null ? force : !menu.classList.contains('on');
      if (on) {
        var list = targets.length ? targets : [{ id: 'download' }];
        menu.innerHTML = list.map(function (x) {
          return '<button data-tg="' + esc(x.id) + '"><b>' + esc(x.label || (x.id === 'download' ? T('download') : x.id)) + '</b>' + (x.hint ? '<small>' + esc(x.hint) + '</small>' : '') + '</button>';
        }).join('');
      }
      menu.classList.toggle('on', on);
    }
    menu.addEventListener('click', function (e) { var b = e.target.closest('[data-tg]'); if (b) { toggleMenu(false); save(b.dataset.tg); } });
    root.addEventListener('pointerdown', function (e) { if (menu.classList.contains('on') && !menu.contains(e.target) && !e.target.closest('[data-a="save"]')) toggleMenu(false); });

    // ---- copy / paste edits ------------------------------------------------
    var clipm = $('.ape-clipm');
    /** Parts ticked by default: what this photo has, minus the crop (like Apple Photos) unless it's all there is. */
    function defaultParts() {
      var has = recipeParts(R), p = {};
      PARTS.forEach(function (k) { p[k] = has[k] && k !== 'crop'; });
      if (!PARTS.some(function (k) { return p[k]; })) p.crop = has.crop;
      return p;
    }
    function toggleClip(force) {
      var on = force != null ? force : !clipm.classList.contains('on');
      if (on) {
        var has = recipeParts(R), def = defaultParts(), clip = clipboard.get();
        var any = PARTS.some(function (k) { return has[k]; });
        clipm.innerHTML = '<h5>' + esc(T('copyEdits')) + '</h5>' +
          (any ? PARTS.map(function (k) {
            var lab = T({ adjust: 'pAdjust', filter: 'pFilter', crop: 'pCrop', text: 'pText', retouch: 'pRetouch', body: 'pBody' }[k]);
            return '<label class="' + (has[k] ? '' : 'off') + '"><input type="checkbox" data-part="' + k + '"' + (def[k] ? ' checked' : '') + (has[k] ? '' : ' disabled') + '> ' + esc(lab) + '</label>';
          }).join('') + '<div class="r"><button data-c2="copy">' + esc(T('copyBtn')) + '</button></div>' : '<p>' + esc(T('nothingToCopy')) + '</p>') +
          '<hr><h5>' + esc(T('pasteEdits')) + '</h5>' +
          (clip ? '<p>' + esc(clipboard.describe(clip, lang)) + (clip.from ? '<br>' + esc(T('clipFrom').replace('{name}', clip.from)) : '') + '</p><div class="r"><button data-c2="paste">' + esc(T('pasteEdits')) + '</button></div>' : '<p>' + esc(T('clipEmpty')) + '</p>');
        toggleMenu(false);
      }
      clipm.classList.toggle('on', on);
    }
    function copyEdits(parts) {
      if (!PARTS.some(function (k) { return parts[k]; })) return;
      clipboard.set(R, parts, opts.name || '');
      toast(T('copied'));
    }
    function pasteEdits() {
      var clip = clipboard.get();
      if (!clip || !src) { toast(T('clipEmpty')); return; }
      R = pasteRecipe(R, clip, src.width, src.height);
      selText = null; buildPanels(); schedule(); commit();
      toast(T('pasted'));
    }
    clipm.addEventListener('click', function (e) {
      var b = e.target.closest('[data-c2]'); if (!b) return;
      if (b.dataset.c2 === 'copy') {
        var parts = {};
        clipm.querySelectorAll('input[data-part]').forEach(function (i) { parts[i.dataset.part] = i.checked && !i.disabled; });
        copyEdits(parts);
      } else pasteEdits();
      toggleClip(false);
    });
    root.addEventListener('pointerdown', function (e) { if (clipm.classList.contains('on') && !clipm.contains(e.target) && !e.target.closest('[data-a="clip"]')) toggleClip(false); });

    function onKey(e) {
      if (closed) return;
      var typing = /^(TEXTAREA|INPUT)$/.test((e.target && e.target.tagName) || '') && e.target.type !== 'range';
      if (EMB) {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (!typing && e.key === '\\') cmpOn(true);
        if (!typing && e.key === ' ' && BRUSH_TABS[tab]) { e.preventDefault(); spaceDown = true; stage.classList.add('panning'); }
        return;
      }
      var mod = e.metaKey || e.ctrlKey;
      if (mod && e.shiftKey && (e.key === 'c' || e.key === 'C') && !typing) { e.preventDefault(); copyEdits(defaultParts()); return; }
      if (mod && e.shiftKey && (e.key === 'v' || e.key === 'V') && !typing) { e.preventDefault(); pasteEdits(); return; }
      if (mod && (e.key === 'z' || e.key === 'Z')) { if (typing) return; e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && (e.key === 'y' || e.key === 'Y')) { if (typing) return; e.preventDefault(); redo(); return; }
      if (e.key === 'Escape') {
        if (menu.classList.contains('on')) { toggleMenu(false); return; }
        if (clipm.classList.contains('on')) { toggleClip(false); return; }
        if ($('.ape-dlg').classList.contains('on')) return;
        e.preventDefault(); close(false); return;
      }
      if (!typing && (e.key === 'Delete' || e.key === 'Backspace') && selText && tab === 'text') {
        e.preventDefault(); R.texts = R.texts.filter(function (t) { return t.id !== selText; }); selText = null; buildPanels(); schedule(); commit();
      }
      if (!typing && e.key === '\\') cmpOn(true);
      if (!typing && e.key === ' ' && BRUSH_TABS[tab]) { e.preventDefault(); spaceDown = true; stage.classList.add('panning'); }
    }
    function onKeyUp(e) { if (e.key === '\\') cmpOn(false); if (e.key === ' ') { spaceDown = false; stage.classList.remove('panning'); } }
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('keyup', onKeyUp, true);

    async function close(force) {
      if (closed) return;
      if (!force && dirty() && !(await ask(T('unsavedTitle'), T('unsavedMsg'), T('leave'), T('stay')))) return;
      closed = true;
      if (window.visualViewport) { window.visualViewport.removeEventListener('resize', fitVV); window.visualViewport.removeEventListener('scroll', fitVV); }
      window.removeEventListener('resize', tabsMore);
      window.removeEventListener('apple-emoji-loaded', schedule);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('keyup', onKeyUp, true);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', schedule);
      try { var ext = renderer && renderer.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) {}
      if (doc) doc.dispose();
      root.remove();
      if (sideWrap) sideWrap.remove();
      if (!EMB) document.documentElement.style.overflow = prevOverflow;
      if (!force) resolveOpen(null);
    }

    // ---- export & save -----------------------------------------------------
    async function exportPhoto() {
      if (retouchActive(R) && !doc.seg) await withTimeout(doc.ensureSeg(), 20000);
      doc.sync(R);
      return exportRecipe(renderer, src, srcBytes, srcMime, opts.name, R);
    }
    function download(out) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(out.blob); a.download = out.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
    }
    async function save(targetId) {
      if (!renderer || !src) return;
      var tg = targets.find(function (x) { return x.id === targetId; }) || { id: targetId };
      setBusy(true, T('saving'));
      try {
        var ui = { progress: function (text) { busyT.textContent = text; } };
        // L'hôte peut préparer l'enregistrement (session d'envoi…) pendant le rendu.
        if (opts.onSaveStart) { try { opts.onSaveStart(targetId); } catch (e) {} }
        // `raw` : action sans la photo retouchée (ex. remettre l'original).
        var out = tg.raw ? null : await exportPhoto();
        var res;
        if (targetId === 'download' && !tg.handled) { download(out); res = { message: T('saved'), stay: true }; }
        else res = await opts.onSave(targetId, out, ui);
        setBusy(false);
        if (out) startJson = sig(R);
        if (out && out.scaled) toast(T('tooBig').replace('{w}', out.width).replace('{h}', out.height));
        if (res && res.stay) { if (!(out && out.scaled)) toast((res && res.message) || T('saved')); return; }
        await close(true);
        if (res && res.message && !res.silent) floatToast(res.message);
        resolveOpen({ target: targetId, result: res || null });
      } catch (e) {
        setBusy(false);
        toast(T('saveFail').replace('{e}', String((e && e.message) || e).replace(/^\[\w+\]\s*/, '')), true);
      }
    }

    // ---- load --------------------------------------------------------------
    (async function load() {
      try {
        renderer = new Renderer(glCanvas);
      } catch (e) {
        setBusy(false); stage.innerHTML = '<div class="ape-err">' + esc(T('noGl')) + '</div>'; loadErr = T('noGl'); notify(); return;
      }
      var hostErr = null;
      try {
        // Ce que l'hôte va encore chercher (appel serveur) : réglages, cibles, source.
        if (opts.prepare) {
          var more;
          try { more = await opts.prepare; } catch (e) { hostErr = e; throw e; }
          if (closed) return;
          if (more) {
            ['source', 'name', 'note'].forEach(function (k) { if (more[k] !== undefined) opts[k] = more[k]; });
            if (more.mime) srcMime = String(more.mime).toLowerCase();
            if (more.targets) targets = more.targets.filter(function (x) { return x && x.id; });
            if (more.recipe !== undefined) {
              R = normRecipe(more.recipe); startJson = sig(R); hist = [JSON.stringify(R)]; hpos = 0;
              bodyState = R.pose ? 'ok' : 'idle'; posePinned = R.pose;
            }
            $('.ape-ttl span').textContent = opts.note || opts.name || '';
          }
        }
        var source = await opts.source;
        var blob = source instanceof Blob ? source : source && source.url ? await (await fetch(source.url)).blob() : null;
        if (!blob) throw new Error('no source');
        if (!srcMime) srcMime = blob.type || '';
        srcBytes = isJpeg(srcMime, opts.name) ? new Uint8Array(await blob.arrayBuffer()) : null;
        var bmp = await decodePhoto(blob, renderer);
        if (closed) { bmp.close(); return; }
        doc = new Doc(renderer, bmp, srcBytes, srcMime);
        src = doc.dims;
        doc.sync(R);
        buildPanels(); syncButtons(); setBusy(false); schedule();
        if (pvImg) { var pv = pvImg; pvImg = null; requestAnimationFrame(function () { pv.remove(); }); }
        busy.classList.remove('soft');
        // Ordinateur : Corps et Retouche se préparent en fond (modèles + détection),
        // pour que leurs onglets répondent tout de suite. Rien sur téléphone (données).
        var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
        var saveData = navigator.connection && navigator.connection.saveData;
        if (!coarse && !saveData) {
          var warm = function () { if (!closed && doc) doc.detect().catch(function () {}); };
          setTimeout(function () { if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 4000 }); else warm(); }, 1200);
        }
        // Re-edit with skin effects: the skin model comes in the background (colour meanwhile).
        if (retouchActive(R)) startSkin();
        // Re-edit with body edits made before the v2 snapshot (or a pasted body): detected again at once.
        if (BODY.some(function (k) { return R.body[k]; }) && !R.pose) startBody();
        if (R.texts.length) loadFont().then(schedule);
        else if (!EMB) loadFont();
        notify();
        // Une image d'émoji Apple arrivée après le dessin → l'aperçu est refait.
        window.addEventListener('apple-emoji-loaded', schedule);
      } catch (e) {
        setBusy(false);
        if (closed) return;
        var heic = /hei[cf]/i.test(srcMime) || /\.hei[cf]$/i.test(opts.name || '');
        loadErr = hostErr ? String((hostErr && hostErr.message) || hostErr).replace(/^\[\w+\]\s*/, '') : heic ? T('heic') : T('loadFail');
        stage.innerHTML = '<div class="ape-err">' + esc(loadErr) + '</div>';
        notify();
      }
    })();

    syncButtons();
    if (!EMB) return done;
    return {
      undo: undo, redo: redo,
      /** back to the photo as opened — one step of the history (undo brings the work back) */
      reset: function () { R = normRecipe(JSON.parse(hist[0])); if (!R.pose && posePinned) R.pose = posePinned; buildPanels(); schedule(); commit(); },
      compare: function (on) { cmpOn(Boolean(on)); },
      /** the full-resolution file (open()'s export: JPEG with the source's EXIF, PNG stays PNG) */
      export: async function () { if (!renderer || !src || closed) throw new Error(T('loadFail')); return exportPhoto(); },
      /** the host saved the current state: nothing is « changed » any more */
      saved: function () { startJson = sig(R); notify(); },
      destroy: function () { close(true); },
    };
  }

  window.AscPhotoEditor = {
    open: function (o) { return open(o); }, version: VERSION,
    // Ascensus Lab patch (LE2): the editor inside a host's frame — see the header.
    mount: function (o) { o = o || {}; if (!o.stage || !o.panel) throw new Error('mount: stage and panel are required'); return open(o, { stage: o.stage, panel: o.panel, tools: o.tools, pad: o.pad, onChange: o.onChange }); },
    // Exposed for tests and for hosts that render without the UI.
    normRecipe: normRecipe, defaultRecipe: defaultRecipe, isIdentity: isIdentity, sourceMatrix: sourceMatrix, coverScale: coverScale,
    // Copier / coller les retouches (2026-10-21).
    clipboard: clipboard, recipeParts: recipeParts, pasteRecipe: pasteRecipe, renderPhoto: renderPhoto, PARTS: PARTS,
    // Retouche / Corps / Remodeler (2026-10-21) — moteur exposé pour les bancs.
    _engine: { detectBody: detectBody, legsBand: legsBand, segmentPhoto: segmentPhoto, mpPose: mpPose, Field: Field, applyWarpStroke: applyWarpStroke, applyBody: applyBody, legsRowMap: legsRowMap, monoEval: monoEval, guidedFilter: guidedFilter, BODY_AUTO: BODY_AUTO, BODY_PRESETS: BODY_PRESETS, healSpot: healSpot, PaintGrid: PaintGrid, applyPaintStroke: applyPaintStroke, BODY: BODY, TEXTURES: TEXTURES },
    FILTERS: FILTERS.map(function (f) { return f.id; }),
  };
})();
