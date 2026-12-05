// Éditeur vidéo v2 — annuler / rétablir.
//
// Une pile d'états IMMUABLES du projet (les opérations de ops.ts ne modifient
// jamais leur entrée : garder l'ancien objet suffit, sans copie profonde, et le
// partage structurel rend chaque étape presque gratuite en mémoire).
//
// Les gestes continus (glisser un élément, tirer un curseur, pincer l'aperçu)
// produisent des dizaines d'états intermédiaires : `begin()` ouvre un geste,
// `update()` remplace l'état courant sans créer d'étape, `commit()` referme le
// geste en UNE seule étape d'annulation (ou aucune si rien n'a changé).
//
// Indépendant de React : le hook (useSyncExternalStore sur subscribe /
// getSnapshot) est écrit côté interface.

export const HISTORY_LIMIT = 100;

export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private current: T;
  private gestureBase: T | null = null;
  private listeners = new Set<(state: T) => void>();
  private readonly limit: number;

  constructor(initial: T, opts?: { limit?: number }) {
    this.current = initial;
    this.limit = Math.max(1, opts?.limit ?? HISTORY_LIMIT);
  }

  /** État courant. */
  get present(): T {
    return this.current;
  }
  get canUndo(): boolean {
    return this.past.length > 0 || (this.gestureBase !== null && this.gestureBase !== this.current);
  }
  get canRedo(): boolean {
    return this.future.length > 0 && this.gestureBase === null;
  }
  /** Un geste est-il en cours (entre begin et commit) ? */
  get inGesture(): boolean {
    return this.gestureBase !== null;
  }
  /** Nombre d'étapes annulables / rétablissables (affichage, tests). */
  get sizes(): { past: number; future: number } {
    return { past: this.past.length, future: this.future.length };
  }

  /** Nouvel état = une étape d'annulation. Pendant un geste, équivaut à `update`. */
  push(next: T): void {
    if (next === this.current) return;
    if (this.gestureBase !== null) {
      this.current = next;
      this.emit();
      return;
    }
    this.record(this.current);
    this.current = next;
    this.emit();
  }

  /** Applique une opération pure à l'état courant (`h.apply(p => split(p, {...}))`). */
  apply(fn: (state: T) => T): T {
    this.push(fn(this.current));
    return this.current;
  }

  /** Ouvre un geste continu. Un begin dans un geste déjà ouvert est ignoré
   *  (deux poignées qui démarrent ensemble ne cassent pas le regroupement). */
  begin(): void {
    if (this.gestureBase === null) this.gestureBase = this.current;
  }

  /** Remplace l'état courant sans créer d'étape (pendant un geste). Hors geste, = push. */
  update(next: T): void {
    if (this.gestureBase === null) return this.push(next);
    if (next === this.current) return;
    this.current = next;
    this.emit();
  }

  /** Referme le geste : une seule étape si l'état a changé. */
  commit(): void {
    const base = this.gestureBase;
    if (base === null) return;
    this.gestureBase = null;
    if (base !== this.current) this.record(base);
  }

  /** Abandonne le geste et revient à l'état d'avant (Échap, geste annulé). */
  cancel(): void {
    const base = this.gestureBase;
    if (base === null) return;
    this.gestureBase = null;
    if (base !== this.current) {
      this.current = base;
      this.emit();
    }
  }

  undo(): T | null {
    if (this.gestureBase !== null) this.commit();
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(this.current);
    this.current = prev;
    this.emit();
    return prev;
  }

  redo(): T | null {
    if (this.gestureBase !== null) return null;
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(this.current);
    this.current = next;
    this.emit();
    return next;
  }

  /** Charge un autre état (ouverture d'un projet) : piles vidées. */
  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.gestureBase = null;
    this.current = state;
    this.emit();
  }

  /** Remplace l'état courant SANS étape ni effacement du « rétablir » — pour
   *  les changements qui ne doivent pas s'annuler (ex. métadonnées reçues du
   *  serveur après un envoi). */
  replacePresent(state: T): void {
    if (state === this.current) return;
    this.current = state;
    this.emit();
  }

  // Fonctions fléchées : passables telles quelles à useSyncExternalStore.
  subscribe = (fn: (state: T) => void): (() => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getSnapshot = (): T => this.current;

  private record(state: T): void {
    this.past.push(state);
    if (this.past.length > this.limit) this.past.splice(0, this.past.length - this.limit);
    this.future = [];
  }

  private emit(): void {
    for (const fn of this.listeners) fn(this.current);
  }
}
