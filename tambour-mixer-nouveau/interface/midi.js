/* TAMBOUR MIXER — contrôle MIDI (learn complet, en jeu)
 *
 * Aucun menu déroulant : les cibles sont listées, on arme l'apprentissage puis on
 * bouge un contrôle de l'interface et le contrôle MIDI. Les mappings sont sauvés
 * dans localStorage et appliqués en jeu, quel que soit le panneau affiché.
 *
 * Licence : GPL-3.0.
 */
(function (G) {
  'use strict';
  const CLE = 'tambour.mixer.midi.v1';
  const TYPES = { CC: 0xB0, NOTEON: 0x90, NOTEOFF: 0x80 };

  class ControleMIDI {
    constructor() {
      this.cibles = new Map();
      this.mappings = [];
      this.learn = null;          // id de la cible en attente d'un message
      this.modeApprendre = false; // mode « touchez un contrôle »
      this.canal = 0;             // 0 = tous
      this.entreeIndex = -1;      // -1 = toutes
      this.entrees = [];
      this.access = null;
      this.surMessage = null;
      this.surChangement = null;
      this.journal = [];
      this.charger();
    }

    definir(cible) {
      if (!cible || !cible.id || typeof cible.set !== 'function') throw new Error('cible MIDI invalide');
      this.cibles.set(cible.id, Object.assign({ groupe: 'DIVERS', bouton: false }, cible));
      return this;
    }

    cible(id) { return this.cibles.get(id) || null; }
    lister() { return [...this.cibles.values()]; }
    mappingDe(id) { return this.mappings.find((m) => m.id === id) || null; }
    estMappe(id) { return !!this.mappingDe(id); }

    associer(acces) {
      this.access = acces;
      this.entrees = [...acces.inputs.values()];
      for (const e of this.entrees) {
        e.onmidimessage = (msg) => this.message(msg.data, e.id);
      }
      acces.onstatechange = () => {
        this.entrees = [...acces.inputs.values()];
        for (const e of this.entrees) e.onmidimessage = (msg) => this.message(msg.data, e.id);
        if (this.surChangement) this.surChangement();
      };
      if (this.surChangement) this.surChangement();
      return this;
    }

    rafraichirEntrees() { this.entrees = this.access ? [...this.access.inputs.values()] : []; }

    entreeActive() {
      if (this.entreeIndex < 0) return null;
      return this.entrees[this.entreeIndex] || null;
    }

    libelleEntree() {
      if (this.entreeIndex < 0) return 'TOUTES (' + this.entrees.length + ')';
      const e = this.entrees[this.entreeIndex];
      return e ? (e.name || 'ENTRÉE ' + (this.entreeIndex + 1)) : 'TOUTES';
    }

    cyclerEntree(dir) {
      const n = this.entrees.length;
      if (!n) { this.entreeIndex = -1; return this.libelleEntree(); }
      let i = this.entreeIndex + 1; // -1 → 0
      i = (i + dir + (n + 1)) % (n + 1);
      this.entreeIndex = i - 1; // 0 → -1 (toutes)
      this.sauver();
      return this.libelleEntree();
    }

    libelleCanal() { return this.canal === 0 ? 'TOUS' : String(this.canal); }
    cyclerCanal(dir) {
      this.canal = (this.canal + dir + 17) % 17;
      this.sauver();
      return this.libelleCanal();
    }

    // data = [status, d1, d2] ; source = id de l'entrée
    message(data, source) {
      if (!data || data.length < 2) return false;
      if (this.surBrut) this.surBrut(data);
      const status = data[0] & 0xF0;
      const canal = (data[0] & 0x0F) + 1;
      const d1 = data[1] | 0;
      const d2 = data.length > 2 ? (data[2] | 0) : 0;
      if (status === 0xF0 || status === 0xF8 || status === 0xFE) return false;
      const actif = this.entreeActive();
      if (actif && source && actif.id !== source) return false;
      if (this.canal && canal !== this.canal) return false;

      let type = null;
      if (status === TYPES.CC) type = 'cc';
      else if (status === TYPES.NOTEON && d2 > 0) type = 'note';
      else if (status === TYPES.NOTEOFF || (status === TYPES.NOTEON && d2 === 0)) type = 'note-off';
      if (!type) return false;

      const info = {
        type, canal, num: d1, valeur: d2,
        texte: (type === 'cc' ? 'CC ' : type === 'note' ? 'NOTE ' : 'NOTE OFF ') + d1 + ' · canal ' + canal + ' · ' + d2,
      };
      if (this.surMessage) this.surMessage(info);

      // apprentissage : le prochain CC ou note-on crée le mapping
      if (this.learn && (type === 'cc' || type === 'note')) {
        const cible = this.cible(this.learn);
        if (cible) {
          this.mappings = this.mappings.filter((m) => m.id !== cible.id);
          this.mappings.push({ id: cible.id, type, num: d1, canal: this.canal ? canal : 0 });
          this.sauver();
          const id = cible.id;
          this.learn = null;
          this.modeApprendre = false;
          if (this.surChangement) this.surChangement(id);
        }
        return true;
      }

      if (type === 'note-off') {
        const m = this.mappings.find((x) => x.type === 'note' && x.num === d1 && (!x.canal || x.canal === canal));
        if (m) {
          const cible = this.cible(m.id);
          if (cible && cible.bouton) { try { cible.set(0, 0, 'note-off'); } catch (e) {} return true; }
        }
        if (this.surNoteNonMappee) this.surNoteNonMappee(info);
        return false;
      }
      const mapping = this.mappings.find((m) => m.type === type && m.num === d1 && (!m.canal || m.canal === canal));
      if (!mapping) {
        if (type === 'note' && this.surNoteNonMappee) this.surNoteNonMappee(info);
        else if (type === 'cc' && this.surCcNonMappe) this.surCcNonMappe(info);
        return false;
      }
      const cible = this.cible(mapping.id);
      if (!cible) return false;
      try {
        if (cible.bouton) cible.set(d2 >= 64 ? 1 : 0, d2, type);
        else cible.set(Math.max(0, Math.min(1, d2 / 127)), d2, type);
      } catch (e) { /* un contrôle peut avoir disparu */ }
      return true;
    }

    armer(id) {
      const cible = this.cible(id);
      if (!cible) return false;
      this.learn = id;
      this.modeApprendre = false;
      if (this.surChangement) this.surChangement(id);
      return true;
    }

    modeLearn(on) {
      this.modeApprendre = on != null ? !!on : !this.modeApprendre;
      if (this.modeApprendre) this.learn = null;
      if (!this.modeApprendre) this.learn = null;
      if (this.surChangement) this.surChangement();
      return this.modeApprendre;
    }

    choisir(id) {
      if (!this.modeApprendre) return false;
      const cible = this.cible(id);
      if (!cible) return false;
      this.learn = id;
      this.modeApprendre = false;
      if (this.surChangement) this.surChangement(id);
      return true;
    }

    annuler() {
      this.learn = null;
      this.modeApprendre = false;
      if (this.surChangement) this.surChangement();
    }

    supprimer(id) {
      this.mappings = this.mappings.filter((m) => m.id !== id);
      this.sauver();
      if (this.surChangement) this.surChangement(id);
    }

    toutEffacer() {
      this.mappings = [];
      this.learn = null;
      this.modeApprendre = false;
      this.sauver();
      if (this.surChangement) this.surChangement();
    }

    texteMapping(id) {
      const m = this.mappingDe(id);
      if (!m) return null;
      return (m.type === 'cc' ? 'CC ' : 'NOTE ') + m.num + (m.canal ? ' · canal ' + m.canal : ' · tous canaux');
    }

    etat() {
      if (this.learn) return 'apprentissage : ' + (this.cible(this.learn) ? this.cible(this.learn).nom : this.learn) + ' — bougez un contrôle MIDI';
      if (this.modeApprendre) return 'apprentissage : touchez un contrôle de l’interface';
      return 'prêt · ' + this.mappings.length + ' mapping(s)';
    }

    sauver() {
      try {
        G.localStorage.setItem(CLE, JSON.stringify({ mappings: this.mappings, canal: this.canal }));
      } catch (e) {}
    }

    charger() {
      try {
        const brut = G.localStorage.getItem(CLE);
        if (!brut) return;
        const o = JSON.parse(brut);
        if (Array.isArray(o.mappings)) {
          this.mappings = o.mappings.filter((m) => m && typeof m.id === 'string' && (m.type === 'cc' || m.type === 'note') && m.num >= 0 && m.num <= 127);
        }
        if (o.canal >= 0 && o.canal <= 16) this.canal = o.canal | 0;
      } catch (e) {}
    }
  }

  G.TB_MIDI = new ControleMIDI();
  if (typeof module !== 'undefined' && module.exports) module.exports = G.TB_MIDI;
})(globalThis);
