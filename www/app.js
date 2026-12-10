/* =====================================================================
   BAITA SANTA LUCIA - Prenotazioni tavoli
   Web app + APK Android (Capacitor). Dati condivisi in tempo reale con Supabase.
   ===================================================================== */
(function () {
'use strict';

const CFG = window.BAITA_CONFIG || {};
const PROVA = !CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY;
// l'elenco dei giorni va da oggi allo stesso giorno del mese prossimo (es. 9 dicembre -> 9 gennaio);
// se quel giorno non esiste (31 gennaio -> febbraio) si ferma all'ultimo giorno del mese
let canaleOnline = null;
function giorniAvanti() {
  const o = new Date(); const oggi0 = new Date(o.getFullYear(), o.getMonth(), o.getDate());
  const ultimo = new Date(o.getFullYear(), o.getMonth() + 2, 0).getDate();
  const fine = new Date(o.getFullYear(), o.getMonth() + 1, Math.min(o.getDate(), ultimo));
  return Math.round((fine - oggi0) / 864e5);
}

/* ---------------------------------------------------------------------
   UTILITÀ
   --------------------------------------------------------------------- */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const piuGiorni = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const oggiIso = () => iso(new Date());
const GIORNI = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const etichettaData = (s, anno) => { const d = daIso(s); return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}${anno ? ' ' + d.getFullYear() : ''}`; };
const breveData = (s) => { const d = daIso(s); return `${GIORNI[d.getDay()].slice(0, 3)} ${d.getDate()}/${d.getMonth() + 1}`; };
const quando = (ts) => { if (!ts) return ''; const d = new Date(ts); return `${d.getDate()}/${d.getMonth() + 1} alle ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const SERV = { pranzo: 'Pranzo', cena: 'Cena' };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now() + Math.random().toString(16).slice(2));
const oraOra = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// prenotazione di oggi, orario passato e cliente non ancora segnato come arrivato
const inRitardo = (p) => !p.arrivato_il && p.orario && p.data === oggiIso() && p.orario <= oraOra();
const ordinaOrario = (a, b) => (a.orario || '99').localeCompare(b.orario || '99') || (a.nome || '').localeCompare(b.nome || '');

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), 2600);
}

/* ---------------------------------------------------------------------
   PIANTINA (stesse proporzioni della foto, spazio 1080 x 1500)
   r = [x, y, larghezza, altezza]   cap = posti indicativi
   --------------------------------------------------------------------- */
const T = {
  N:   { nome: 'Nicchia',    r: [38, 100, 184, 180],  cap: 2 },
  '5': { nome: '5',          r: [272, 95, 294, 182],  cap: 6, div: true },
  '6': { nome: '6',          r: [596, 95, 290, 182],  cap: 6, div: true },
  GEL: { nome: 'Gelati',     r: [910, 270, 145, 147], cap: 4 },
  '3': { nome: '3',          r: [46, 310, 188, 292],  cap: 7, div: true },
  '2B':{ nome: '2B',         r: [284, 307, 172, 118], cap: 2 },
  '2A':{ nome: '2A',         r: [284, 486, 172, 116], cap: 2 },
  '1B':{ nome: '1B',         r: [484, 486, 170, 116], cap: 2 },
  '1A':{ nome: '1A',         r: [682, 486, 170, 116], cap: 3 },
  CAM: { nome: 'Camino',     r: [68, 655, 342, 170],  cap: 5, div: true },
  SEP: { nome: 'Separé',     r: [462, 655, 330, 170], cap: 6, div: true },
  TV1: { nome: 'TV 1',       r: [84, 875, 226, 270],  cap: 5, div: true },
  TAV: { nome: 'Taverna',    r: [388, 875, 216, 268], cap: 6, div: true },
  TV2: { nome: 'TV 2',       r: [84, 1190, 226, 258], cap: 5, div: true },
  SOT: { nome: 'Sottoscala', r: [388, 1190, 216, 258],cap: 6, div: true },
  '7': { nome: '7',          r: [658, 1342, 186, 104],cap: 2 },
  // GIARDINO (spazio a parte 1080 x 420): in fila come il 5 e il 6 ma in verticale
  F1:  { nome: 'Fuori 1', breve: 'F1',    r: [28, 95, 118, 200],   cap: 6, div: true, zona: 'giardino' },
  F2:  { nome: 'Fuori 2', breve: 'F2',    r: [168, 95, 118, 200],  cap: 6, div: true, zona: 'giardino' },
  F3:  { nome: 'Fuori 3', breve: 'F3',    r: [308, 95, 118, 200],  cap: 6, div: true, zona: 'giardino' },
  F4:  { nome: 'Fuori 4', breve: 'F4',    r: [448, 95, 118, 200],  cap: 6, div: true, zona: 'giardino' },
  F5:  { nome: 'Fuori 5', breve: 'F5',    r: [588, 95, 118, 200],  cap: 6, div: true, zona: 'giardino' },
  GIA: { nome: 'Tavolo giallo', breve: 'Giallo', r: [738, 70, 160, 250], cap: 7, div: true, zona: 'giardino' },
  GAZ: { nome: 'Gazebo',     r: [905, 300, 165, 100], cap: 3, zona: 'giardino' }
};
const GIARDINO = '_giardino', ALT_GIARDINO = 420;
const MURI = [[8, 58, 1052, 9], [8, 58, 9, 1432], [38, 628, 868, 9], [898, 628, 9, 190], [342, 875, 9, 575]];

const UNIONI = {
  '3+N':       { nome: '3 + N',                    cap: 9 },
  '1A+1B':     { nome: '1A + 1B',                  cap: 6 },
  '1A+1B+2A':  { nome: '1A + 1B + 2A',             cap: 8 },
  '2A+2B':     { nome: '2A + 2B',                  cap: 4 },
  'CAM+SEP':   { nome: 'Camino + Separé',          cap: 10 },
  'TV1+TV2':   { nome: 'TV1 + TV2',                cap: 9 },
  'TAV+SOT':   { nome: 'Taverna + Sottoscala',     cap: 11 },
  'SOT+7':     { nome: 'Sottoscala + 7',           cap: 8 },
  'TAV+SOT+7': { nome: 'Taverna + Sottoscala + 7', cap: 15 }
};

// Gruppi di tavoli che si possono dividere/unire tra loro, con le unioni ammesse
const GRUPPI = [
  { id: 'g5', nome: 'Tavolo 5', tavoli: ['5'], unioni: [[]] },
  { id: 'g6', nome: 'Tavolo 6', tavoli: ['6'], unioni: [[]] },
  { id: 'g3', nome: '3 e Nicchia', tavoli: ['3', 'N'], unioni: [[], ['3+N']] },
  { id: 'g1', nome: '1A, 1B, 2A, 2B', tavoli: ['1A', '1B', '2A', '2B'], unioni: [[], ['1A+1B'], ['1A+1B+2A'], ['2A+2B'], ['1A+1B', '2A+2B']] },
  { id: 'gC', nome: 'Camino e Separé', tavoli: ['CAM', 'SEP'], unioni: [[], ['CAM+SEP']] },
  { id: 'gT', nome: 'TV 1 e TV 2', tavoli: ['TV1', 'TV2'], unioni: [[], ['TV1+TV2']] },
  { id: 'gS', nome: 'Taverna, Sottoscala e 7', tavoli: ['TAV', 'SOT', '7'], unioni: [[], ['TAV+SOT'], ['SOT+7'], ['TAV+SOT+7']] },
  { id: 'gG', nome: 'Gelati', tavoli: ['GEL'], unioni: [[]] },
  { id: 'gF1', nome: 'Fuori 1', tavoli: ['F1'], unioni: [[]], zona: 'giardino' },
  { id: 'gF2', nome: 'Fuori 2', tavoli: ['F2'], unioni: [[]], zona: 'giardino' },
  { id: 'gF3', nome: 'Fuori 3', tavoli: ['F3'], unioni: [[]], zona: 'giardino' },
  { id: 'gF4', nome: 'Fuori 4', tavoli: ['F4'], unioni: [[]], zona: 'giardino' },
  { id: 'gF5', nome: 'Fuori 5', tavoli: ['F5'], unioni: [[]], zona: 'giardino' },
  { id: 'gGIA', nome: 'Tavolo giallo', tavoli: ['GIA'], unioni: [[]], zona: 'giardino' },
  { id: 'gGAZ', nome: 'Gazebo', tavoli: ['GAZ'], unioni: [[]], zona: 'giardino' }
];

const nomeMeta = (t, l) => (/^\d/.test(T[t].nome) ? T[t].nome + l : T[t].nome + ' ' + l);
function nomeUnita(id) {
  if (!id) return '?';
  if (UNIONI[id]) return UNIONI[id].nome;
  const m = id.match(/^(.+)-([AB])$/);
  if (m && T[m[1]]) return nomeMeta(m[1], m[2]);
  return T[id] ? T[id].nome : id;
}
function meta(r) { // divide un rettangolo in due (sul lato lungo)
  const [x, y, w, h] = r, g = 10;
  if (w >= h) { const ww = (w - g) / 2; return [[x, y, ww, h], [x + ww + g, y, ww, h]]; }
  const hh = (h - g) / 2; return [[x, y, w, hh], [x, y + hh + g, w, hh]];
}
function opzioniGruppo(g) {
  const out = [];
  for (const us of g.unioni) {
    const inU = new Set(us.flatMap((k) => k.split('+')));
    const divisibili = g.tavoli.filter((t) => T[t].div && !inU.has(t));
    for (let mask = 0; mask < (1 << divisibili.length); mask++) {
      out.push({ u: us.slice(), d: divisibili.filter((t, i) => mask & (1 << i)) });
    }
  }
  return out;
}
const chiaveOpz = (v) => JSON.stringify({ u: [...((v && v.u) || [])].sort(), d: [...((v && v.d) || [])].sort() });
function normalizza(g, v) {
  const k = chiaveOpz(v || {});
  return opzioniGruppo(g).find((o) => chiaveOpz(o) === k) || { u: [], d: [] };
}
function etichettaOpz(g, o) {
  const inU = new Set(o.u.flatMap((k) => k.split('+')));
  const parti = o.u.map((k) => UNIONI[k].nome + ' (uniti)');
  for (const t of g.tavoli) {
    if (inU.has(t)) continue;
    if (T[t].div) parti.push(o.d.includes(t) ? `${T[t].nome} diviso (${nomeMeta(t, 'A')} / ${nomeMeta(t, 'B')})` : `${T[t].nome} intero`);
    else parti.push(T[t].nome);
  }
  return parti.join(' · ');
}
// Tutti i tavoli "veri" di un servizio, in base all'assetto scelto
function calcolaUnita(assetti) {
  const out = [];
  const giardinoAperto = !!(assetti[GIARDINO] && assetti[GIARDINO].aperto);
  for (const g of GRUPPI) {
    if (g.zona === 'giardino' && !giardinoAperto) continue;
    const z = g.zona || 'sala';
    const v = normalizza(g, assetti[g.id]);
    const inU = new Set();
    for (const k of v.u) {
      const membri = k.split('+'); membri.forEach((m) => inU.add(m));
      out.push({ id: k, nome: UNIONI[k].nome, cap: UNIONI[k].cap, rects: membri.map((m) => T[m].r), gruppo: g.id, tipo: 'unito', zona: z });
    }
    for (const t of g.tavoli) {
      if (inU.has(t)) continue;
      if (v.d.includes(t)) {
        const [a, b] = meta(T[t].r), c = Math.ceil(T[t].cap / 2);
        const br = T[t].breve;
        out.push({ id: t + '-A', nome: nomeMeta(t, 'A'), breve: br && br + 'A', cap: c, rects: [a], gruppo: g.id, tipo: 'meta', zona: z });
        out.push({ id: t + '-B', nome: nomeMeta(t, 'B'), breve: br && br + 'B', cap: c, rects: [b], gruppo: g.id, tipo: 'meta', zona: z });
      } else out.push({ id: t, nome: T[t].nome, breve: T[t].breve, cap: T[t].cap, rects: [T[t].r], gruppo: g.id, tipo: 'intero', zona: z });
    }
  }
  return out;
}
function ponte(a, b) { // collegamento disegnato tra due tavoli uniti
  const [ax, ay, aw, ah] = a, [bx, by, bw, bh] = b, s = 22;
  const ox1 = Math.max(ax, bx), ox2 = Math.min(ax + aw, bx + bw);
  if (ox2 - ox1 > 20) { const cx = (ox1 + ox2) / 2, top = Math.min(ay + ah, by + bh), bot = Math.max(ay, by); return [cx - s / 2, top, s, bot - top]; }
  const oy1 = Math.max(ay, by), oy2 = Math.min(ay + ah, by + bh);
  const cy = oy2 - oy1 > 20 ? (oy1 + oy2) / 2 : (ay + ah / 2 + by + bh / 2) / 2;
  const left = Math.min(ax + aw, bx + bw), right = Math.max(ax, bx);
  return [left, cy - s / 2, right - left, s];
}

/* ---------------------------------------------------------------------
   DATI: Supabase (vero) oppure modalità prova (solo su questo dispositivo)
   --------------------------------------------------------------------- */
function traduciErrore(e) {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e);
  if (/Invalid login credentials/i.test(m)) return 'Email o password sbagliate.';
  if (/Email not confirmed/i.test(m)) return 'Devi prima confermare la mail: controlla la posta.';
  if (/already registered|already been registered/i.test(m)) return 'Questa email è già registrata: usa "Accedi".';
  if (/Password should be at least/i.test(m)) return 'La password deve avere almeno 6 caratteri.';
  if (/rate limit/i.test(m)) return 'Troppi tentativi, riprova tra qualche minuto.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Nessuna connessione a internet.';
  if (/row-level security/i.test(m)) return 'Non hai il permesso (account non ancora approvato?).';
  return m;
}

function creaSupabase() {
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  return {
    async sessione() { const { data } = await sb.auth.getSession(); return data.session ? { id: data.session.user.id, email: data.session.user.email } : null; },
    async accedi(email, pw) { const d = ok(await sb.auth.signInWithPassword({ email, password: pw })); return { id: d.user.id, email: d.user.email }; },
    async registrati(nome, email, pw) { const d = ok(await sb.auth.signUp({ email, password: pw, options: { data: { nome } } })); return d.session ? { id: d.user.id, email: d.user.email } : null; },
    async esci() { if (canaleOnline) { await sb.removeChannel(canaleOnline); canaleOnline = null; } await sb.auth.signOut(); },
    async leggi(tab, f = {}) {
      let q = sb.from(tab).select('*');
      if (f.da) q = q.gte('data', f.da);
      if (f.a) q = q.lte('data', f.a);
      if (tab === 'storico') q = q.order('quando', { ascending: false }).limit(400);
      return ok(await q);
    },
    async inserisci(tab, row) { return ok(await sb.from(tab).insert(row).select().single()); },
    async aggiorna(tab, id, patch) { return ok(await sb.from(tab).update(patch).eq('id', id).select().single()); },
    async elimina(tab, id) { ok(await sb.from(tab).delete().eq('id', id)); },
    async salvaAssetto(data, servizio, gruppo, valore) { ok(await sb.from('assetti').upsert({ data, servizio, gruppo, valore })); },
    async cestino() { return ok(await sb.rpc('cestino')); },
    // tutte le prenotazioni di un periodo (anche oltre le 1000 righe che Supabase dà per volta)
    async prenotazioniPeriodo(da, a) {
      const out = [];
      for (let i = 0; ; i += 1000) {
        const r = ok(await sb.from('prenotazioni').select('*').gte('data', da).lte('data', a).order('data').order('id').range(i, i + 999));
        out.push(...r); if (r.length < 1000) break;
      }
      return out;
    },
    async ripristina(id) { ok(await sb.rpc('ripristina', { sid: id })); },
    // chi è collegato adesso (Realtime Presence)
    online(io, cb) {
      if (canaleOnline) { sb.removeChannel(canaleOnline); canaleOnline = null; }
      if (!io) { cb([]); return; }
      const ch = sb.channel('baita-online', { config: { presence: { key: io.id } } });
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState(), out = [];
        for (const k of Object.keys(st)) { const x = st[k][0]; if (x) out.push({ id: k, nome: x.nome }); }
        cb(out);
      });
      ch.subscribe((stato) => { if (stato === 'SUBSCRIBED') ch.track({ nome: io.nome, da: new Date().toISOString() }); });
      canaleOnline = ch;
    },
    ascolta(cb) {
      let ch = sb.channel('baita-db');
      for (const t of ['prenotazioni', 'assetti', 'agenda', 'profili']) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => cb(t));
      ch.subscribe();
    }
  };
}

function creaProva() {
  const K = 'baita_prova_v1';
  const carica = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } };
  let D = Object.assign({ utenti: [], profili: [], prenotazioni: [], assetti: [], agenda: [], storico: [], sess: null }, carica());
  const canale = 'BroadcastChannel' in window ? new BroadcastChannel('baita') : null;
  let ascoltatore = null;
  const salva = (tab) => {
    const mio = D.sess; const tutto = Object.assign({}, D); delete tutto.sess;
    const salvato = carica(); localStorage.setItem(K, JSON.stringify(Object.assign(tutto, { sess: salvato.sess })));
    localStorage.setItem(K + '_sess', mio || '');
    if (canale && tab) canale.postMessage(tab);
  };
  D.sess = localStorage.getItem(K + '_sess') || null;
  if (canale) canale.onmessage = (e) => { const s = D.sess; D = Object.assign(D, carica()); D.sess = s; ascoltatore && ascoltatore(e.data); };
  const io = () => D.profili.find((p) => p.id === D.sess);
  const log = (azione, tabella, prima, dopo) => {
    const p = io();
    D.storico.unshift({ id: Date.now() + Math.random(), quando: new Date().toISOString(), utente: D.sess, utente_nome: p && p.nome, azione, tabella,
      record_id: (dopo || prima || {}).id, prima: prima || null, dopo: dopo || null });
    D.storico = D.storico.slice(0, 400);
  };
  return {
    async sessione() { const u = D.utenti.find((x) => x.id === D.sess); return u ? { id: u.id, email: u.email } : null; },
    async accedi(email, pw) {
      const u = D.utenti.find((x) => x.email.toLowerCase() === email.toLowerCase() && x.pw === pw);
      if (!u) throw new Error('Invalid login credentials');
      D.sess = u.id; salva(); return { id: u.id, email: u.email };
    },
    async registrati(nome, email, pw) {
      if (D.utenti.some((x) => x.email.toLowerCase() === email.toLowerCase())) throw new Error('User already registered');
      if (pw.length < 6) throw new Error('Password should be at least 6 characters');
      const id = uuid(), primo = D.profili.length === 0;
      D.utenti.push({ id, email, pw });
      D.profili.push({ id, nome, email, ruolo: primo ? 'admin' : 'utente', stato: primo ? 'attivo' : 'in_attesa', creato_il: new Date().toISOString() });
      D.sess = id; salva('profili'); return { id, email };
    },
    async esci() { D.sess = null; salva(); },
    async leggi(tab, f = {}) {
      let r = (D[tab] || []).slice();
      if (f.da) r = r.filter((x) => x.data >= f.da);
      if (f.a) r = r.filter((x) => x.data <= f.a);
      return JSON.parse(JSON.stringify(r));
    },
    async inserisci(tab, row) {
      const r = Object.assign({ id: uuid() }, row, { creato_da: D.sess, creato_il: new Date().toISOString(), modificato_da: null, modificato_il: null });
      D[tab].push(r); log('inserita', tab, null, r); salva(tab); return r;
    },
    async aggiorna(tab, id, patch) {
      const i = D[tab].findIndex((x) => x.id === id); if (i < 0) throw new Error('Non trovato');
      const prima = D[tab][i];
      const dopo = Object.assign({}, prima, patch);
      if (tab !== 'profili') { dopo.modificato_da = D.sess; dopo.modificato_il = new Date().toISOString(); }
      D[tab][i] = dopo; log('modificata', tab, prima, dopo); salva(tab); return dopo;
    },
    async elimina(tab, id) {
      const i = D[tab].findIndex((x) => x.id === id); if (i < 0) return;
      const prima = D[tab][i]; D[tab].splice(i, 1); log('cancellata', tab, prima, null); salva(tab);
    },
    async salvaAssetto(data, servizio, gruppo, valore) {
      const i = D.assetti.findIndex((x) => x.data === data && x.servizio === servizio && x.gruppo === gruppo);
      const r = { data, servizio, gruppo, valore, modificato_da: D.sess, modificato_il: new Date().toISOString() };
      const prima = i >= 0 ? D.assetti[i] : null;
      if (i >= 0) D.assetti[i] = r; else D.assetti.push(r);
      log(prima ? 'modificata' : 'inserita', 'assetti', prima, r); salva('assetti');
    },
    async cestino() {
      const limite = new Date(Date.now() - 90 * 864e5).toISOString();
      return D.storico.filter((x) => x.azione === 'cancellata' && ['prenotazioni', 'agenda'].includes(x.tabella) && x.quando > limite && x.prima
        && !D[x.tabella].some((r) => r.id === x.prima.id));
    },
    async ripristina(id) {
      const x = D.storico.find((y) => y.id === id && y.azione === 'cancellata'); if (!x) throw new Error('Elemento non trovato nel cestino');
      if (D[x.tabella].some((r) => r.id === x.prima.id)) throw new Error('Già ripristinata');
      const r = Object.assign({}, x.prima, { modificato_da: D.sess, modificato_il: new Date().toISOString() });
      D[x.tabella].push(r); log('ripristinata', x.tabella, null, r); salva(x.tabella);
    },
    online(io, cb) { cb(io ? [{ id: io.id, nome: io.nome }] : []); },
    async prenotazioniPeriodo(da, a) { return this.leggi('prenotazioni', { da, a }); },
    ascolta(cb) { ascoltatore = cb; }
  };
}

const DB = PROVA ? creaProva() : creaSupabase();

/* ---------------------------------------------------------------------
   STATO
   --------------------------------------------------------------------- */
const S = {
  utente: null, profilo: null, profili: {},
  pren: [], assetti: [], agenda: [], storico: [], cestino: null, online: [], stat: { per: 'mese', da: '', a: '', dati: null, elenco: false },
  zoom: false, mese: null, giornoAgenda: null, filtroStorico: '',
  sheet: null           // contenuto del foglio aperto
};
const isAdmin = () => S.profilo && S.profilo.ruolo === 'admin' && S.profilo.stato === 'attivo';
const nomeUtente = (id) => (id && S.profili[id] ? S.profili[id].nome : (id ? 'utente sconosciuto' : '—'));

async function caricaDati() {
  const da = oggiIso(), a = iso(piuGiorni(new Date(), giorniAvanti()));
  const daAgenda = iso(piuGiorni(new Date(), -40));
  const [pren, ass, ag, prof] = await Promise.all([
    DB.leggi('prenotazioni', { da, a }), DB.leggi('assetti', { da, a }), DB.leggi('agenda', { da: daAgenda }), DB.leggi('profili')
  ]);
  S.pren = pren; S.assetti = ass; S.agenda = ag;
  aggiornaAvvisiRitardi(); setTimeout(controllaRitardiWeb, 1500);
  S.profili = {}; prof.forEach((p) => { S.profili[p.id] = p; });
  if (S.utente) S.profilo = S.profili[S.utente.id] || S.profilo;
}
let ricaricaTimer = null;
function ricaricaPresto() {
  clearTimeout(ricaricaTimer);
  ricaricaTimer = setTimeout(async () => {
    try { await caricaDati(); render(true); } catch (e) { console.warn(e); }
  }, 250);
}

const CHIUSO = '_chiuso';
const chiusoDi = (data, serv) => S.assetti.some((a) => a.data === data && a.servizio === serv && a.gruppo === CHIUSO && a.valore && a.valore.chiuso);
const giardinoDi = (data, serv) => S.assetti.some((a) => a.data === data && a.servizio === serv && a.gruppo === GIARDINO && a.valore && a.valore.aperto);
async function impostaGiardino(date, servizi, aperto) {
  for (const d of date) for (const sv of servizi) await DB.salvaAssetto(d, sv, GIARDINO, { aperto });
}
async function impostaChiusura(date, servizi, chiuso) {
  for (const d of date) for (const sv of servizi) await DB.salvaAssetto(d, sv, CHIUSO, { chiuso });
}
const assettiDi = (data, serv) => { const m = {}; S.assetti.filter((a) => a.data === data && a.servizio === serv).forEach((a) => { m[a.gruppo] = a.valore; }); return m; };
const prenDi = (data, serv) => S.pren.filter((p) => p.data === data && p.servizio === serv);


/* ---------- assetto automatico: torna all'origine / si ricrea ---------- */
const gruppoDiTavolo = (t) => GRUPPI.find((g) => g.tavoli.includes(t));
// dopo aver cancellato una prenotazione: se il suo tavolo (unito o metà) è rimasto vuoto, lo riporta com'era
async function ripristinaAssettoSeVuoto(p) {
  const id = p.tavolo || '';
  const resto = prenDi(p.data, p.servizio).filter((x) => x.id !== p.id);
  let g, v, nuovo;
  if (UNIONI[id]) {
    if (resto.some((x) => x.tavolo === id)) return false;
    g = gruppoDiTavolo(id.split('+')[0]); if (!g) return false;
    v = normalizza(g, assettiDi(p.data, p.servizio)[g.id]); if (!v.u.includes(id)) return false;
    nuovo = { u: v.u.filter((k) => k !== id), d: v.d.slice() };
  } else {
    const m = id.match(/^(.+)-([AB])$/); if (!m) return false;
    const t = m[1];
    if (resto.some((x) => x.tavolo === t + '-A' || x.tavolo === t + '-B')) return false;
    g = gruppoDiTavolo(t); if (!g) return false;
    v = normalizza(g, assettiDi(p.data, p.servizio)[g.id]); if (!v.d.includes(t)) return false;
    nuovo = { u: v.u.slice(), d: v.d.filter((x) => x !== t) };
  }
  if (!opzioniGruppo(g).some((o) => chiaveOpz(o) === chiaveOpz(nuovo))) return false;
  await DB.salvaAssetto(p.data, p.servizio, g.id, nuovo);
  return true;
}
// prima di ripristinare una prenotazione: se il suo tavolo non c'è più, rifà l'unione o la divisione.
// Restituisce un avviso se non si può fare senza togliere il tavolo ad altre prenotazioni.
async function assicuraTavolo(p, altre) {
  const id = p.tavolo || '';
  if (!p.data || !p.servizio) return '';
  if (calcolaUnita(assettiDi(p.data, p.servizio)).some((u) => u.id === id)) return '';
  let g, nuovo;
  if (UNIONI[id]) {
    g = gruppoDiTavolo(id.split('+')[0]); if (!g) return '';
    const v = normalizza(g, assettiDi(p.data, p.servizio)[g.id]);
    // tieni le unioni compatibili, togli le divisioni dei tavoli che entrano nell'unione
    const cand = opzioniGruppo(g).filter((o) => o.u.includes(id));
    const punteggio = (o) => o.u.filter((k) => v.u.includes(k)).length * 10 + o.d.filter((t) => v.d.includes(t)).length - o.d.filter((t) => !v.d.includes(t)).length * 5;
    cand.sort((a, b) => punteggio(b) - punteggio(a));
    nuovo = cand[0]; if (!nuovo) return '';
  } else {
    const m = id.match(/^(.+)-([AB])$/); if (!m) return '';
    g = gruppoDiTavolo(m[1]); if (!g) return '';
    const v = normalizza(g, assettiDi(p.data, p.servizio)[g.id]);
    const cand = opzioniGruppo(g).filter((o) => o.d.includes(m[1]));
    const punteggio = (o) => o.u.filter((k) => v.u.includes(k)).length * 10 + o.d.filter((t) => v.d.includes(t)).length - o.d.filter((t) => !v.d.includes(t) && t !== m[1]).length * 5;
    cand.sort((a, b) => punteggio(b) - punteggio(a));
    nuovo = cand[0]; if (!nuovo) return '';
  }
  const ass = assettiDi(p.data, p.servizio); ass[g.id] = nuovo;
  const ids = new Set(calcolaUnita(ass).map((u) => u.id));
  const perse = altre.filter((x) => x.data === p.data && x.servizio === p.servizio && !ids.has(x.tavolo));
  if (perse.length) return `Attenzione: il tavolo ${nomeUnita(id)} non è disponibile (ci sono già ${perse.map((x) => x.nome).join(', ')}). Spostala tu dalla piantina.`;
  await DB.salvaAssetto(p.data, p.servizio, g.id, { u: nuovo.u.slice(), d: nuovo.d.slice() });
  return '';
}


/* ---------------------------------------------------------------------
   AVVISI RITARDI: notifica + suono quando un cliente non è arrivato all'orario
   - APK Android: notifiche programmate sul telefono (arrivano anche ad app chiusa)
   - web app / iPhone: suono e avviso mentre l'app è aperta
   --------------------------------------------------------------------- */
const Notif = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()
  && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
const CANALE = 'ritardi-telefono';
const idNotifica = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 2000000000 + 1; };
const momentoPren = (p) => { if (!p.data || !/^\d{1,2}:\d{2}/.test(p.orario || '')) return null; const [h, m] = p.orario.split(':').map(Number); const d = daIso(p.data); d.setHours(h, m, 0, 0); return d; };
const testoRitardo = (p) => `${p.nome} x${p.ospiti} · ${p.tavolo ? 'Tavolo ' + nomeUnita(p.tavolo) + ' · ' : ''}${SERV[p.servizio] || ''} ore ${p.orario}: non ancora arrivati`;

let notifPronte = null;
async function preparaNotifiche() {
  if (!Notif) return false;
  if (notifPronte) return notifPronte;
  notifPronte = (async () => {
    try {
      let perm = await Notif.checkPermissions();
      if (perm.display !== 'granted') perm = await Notif.requestPermissions();
      if (perm.display !== 'granted') { toast('Notifiche disattivate: abilitale nelle impostazioni del telefono per gli avvisi dei ritardi'); return false; }
      await Notif.createChannel({ id: CANALE, name: 'Clienti in ritardo', description: 'Avviso quando un cliente prenotato non è arrivato all\'orario',
        importance: 5, visibility: 1, sound: 'telefono.mp3', vibration: true, lights: true, lightColor: '#C62828' });
      Notif.addListener('localNotificationActionPerformed', (a) => {
        const x = a && a.notification && a.notification.extra;
        if (x && x.data && x.servizio) vai(`#/s/${x.data}/${x.servizio}`);
      });
      return true;
    } catch (e) { console.warn('notifiche', e); return false; }
  })();
  return notifPronte;
}

let programmaTimer = null;
function aggiornaAvvisiRitardi() { clearTimeout(programmaTimer); programmaTimer = setTimeout(programmaAvvisi, 800); }
async function programmaAvvisi() {
  if (!Notif || !S.utente || !S.profilo || S.profilo.stato !== 'attivo') return;
  if (!(await preparaNotifiche())) return;
  try {
    const ora = Date.now();
    const voluti = [];
    for (const p of S.pren) {
      if (p.arrivato_il) continue;
      const at = momentoPren(p); if (!at || at.getTime() <= ora + 5000) continue;
      voluti.push({ id: idNotifica(p.id), title: '⏰ Cliente in ritardo', body: testoRitardo(p), largeBody: testoRitardo(p),
        channelId: CANALE, sound: 'telefono.mp3', schedule: { at, allowWhileIdle: true },
        extra: { pren: p.id, data: p.data, servizio: p.servizio }, autoCancel: true });
    }
    voluti.sort((a, b) => a.schedule.at - b.schedule.at);
    const daProgrammare = voluti.slice(0, 400); // limite di sicurezza di Android
    const pend = await Notif.getPending();
    const vecchie = (pend.notifications || []).map((n) => ({ id: n.id }));
    if (vecchie.length) await Notif.cancel({ notifications: vecchie });
    if (daProgrammare.length) await Notif.schedule({ notifications: daProgrammare });
  } catch (e) { console.warn('programma avvisi', e); }
}
// annulla subito l'avviso di una prenotazione (arrivati / cancellata)
async function annullaAvviso(id) { if (Notif) { try { await Notif.cancel({ notifications: [{ id: idNotifica(id) }] }); } catch (e) { console.warn(e); } } }

// web app (e iPhone): suona quando un cliente diventa in ritardo mentre l'app è aperta
const suonoRitardo = new Audio('suoni/telefono.mp3');
let audioSbloccato = false;
const giaAvvisati = new Set();
document.addEventListener('click', () => {
  if (Notif || audioSbloccato) return;
  audioSbloccato = true;
  suonoRitardo.muted = true; suonoRitardo.play().then(() => { suonoRitardo.pause(); suonoRitardo.currentTime = 0; suonoRitardo.muted = false; }).catch(() => { suonoRitardo.muted = false; });
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
}, { capture: true });
function controllaRitardiWeb() {
  if (Notif || !S.utente || !S.profilo || S.profilo.stato !== 'attivo') return;
  const nuovi = S.pren.filter((p) => inRitardo(p) && !giaAvvisati.has(p.id));
  if (!nuovi.length) return;
  nuovi.forEach((p) => giaAvvisati.add(p.id));
  // all'apertura dell'app non far suonare per ritardi vecchi di più di 15 minuti
  const recenti = nuovi.filter((p) => { const at = momentoPren(p); return at && Date.now() - at.getTime() < 15 * 60000; });
  if (!recenti.length) return;
  try { suonoRitardo.currentTime = 0; suonoRitardo.play().catch(() => {}); } catch (e) { /* niente */ }
  const testo = recenti.map(testoRitardo).join('\n');
  toast('⏰ ' + recenti.map((p) => `${p.nome} (${p.orario})`).join(', ') + ' in ritardo');
  if ('Notification' in window && Notification.permission === 'granted') {
    const opz = { body: testo, icon: 'icon-192.png', tag: 'ritardo-' + recenti[0].id };
    const semplice = () => { try { new Notification('⏰ Cliente in ritardo', opz); } catch (e) { /* niente */ } };
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then((r) => (r ? r.showNotification('⏰ Cliente in ritardo', opz) : semplice())).catch(semplice);
    } else semplice();
  }
}
setInterval(controllaRitardiWeb, 20000);

/* ---------------------------------------------------------------------
   NAVIGAZIONE
   --------------------------------------------------------------------- */
function rotta() {
  const h = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (h[0] === 's' && h[1] && SERV[h[2]]) return { v: 'mappa', data: h[1], serv: h[2] };
  if (h[0] === 'agenda') return { v: 'agenda', data: h[1] };
  if (h[0] === 'utenti') return { v: 'utenti' };
  if (h[0] === 'statistiche') return { v: 'statistiche' };
  if (h[0] === 'storico') return { v: 'storico' };
  if (h[0] === 'cestino') return { v: 'cestino' };
  return { v: 'home' };
}
const vai = (h) => { if (location.hash === h) render(); else location.hash = h; };
function indietro() { if (history.length > 1 && rotta().v !== 'home') history.back(); else vai('#/'); }

/* foglio dal basso: il tasto "indietro" del telefono lo chiude */
let sheetAperto = false;
function apriSheet() {
  if (!sheetAperto) { history.pushState({ sheet: 1 }, '', location.href); sheetAperto = true; }
  $('#sheet').classList.remove('hidden'); $('#sheet-bg').classList.remove('hidden');
  renderSheet();
}
function nascondiSheet() { S.sheet = null; $('#sheet').classList.add('hidden'); $('#sheet-bg').classList.add('hidden'); }
function chiudiSheet() {
  nascondiSheet();
  if (sheetAperto) { sheetAperto = false; history.back(); }
}
window.addEventListener('popstate', () => { if (sheetAperto) { sheetAperto = false; nascondiSheet(); } });

/* tasto "indietro" di Android (APK): chiude la finestra aperta, poi torna alla schermata precedente;
   dalla home manda l'app in secondo piano invece di chiuderla */
(function tastoIndietroAndroid() {
  const CapApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (!CapApp || !CapApp.addListener) return;
  CapApp.addListener('backButton', () => {
    const sh = S.sheet;
    const visibile = !$('#sheet').classList.contains('hidden');
    if (sh && visibile) {
      if (sh.tipo === 'conferma') { sh.res(false); return; }
      if (sh.tipo === 'formpren' && sh.torna) { AZ.annullaform(); return; }
      chiudiSheet(); return;
    }
    if (S.utente && rotta().v !== 'home') { indietro(); return; }
    if (CapApp.minimizeApp) CapApp.minimizeApp(); else CapApp.exitApp();
  });
})();
window.addEventListener('hashchange', () => { if (sheetAperto) { sheetAperto = false; nascondiSheet(); } render(); });

function chiedi(msg, siTesto = 'Sì', rosso = false) {
  return new Promise((res) => {
    const prec = S.sheet;
    S.sheet = { tipo: 'conferma', msg, siTesto, rosso, res: (v) => { S.sheet = prec; if (prec) renderSheet(); else chiudiSheet(); res(v); } };
    apriSheet();
  });
}

/* ---------------------------------------------------------------------
   RENDER PRINCIPALE
   --------------------------------------------------------------------- */
const BANNER_PROVA = '<div class="prova">MODALITÀ PROVA · i dati restano solo su questo dispositivo</div>';
function barra(titolo, sotto, conIndietro) {
  return `<div class="top">${conIndietro ? '<button class="ico" data-a="indietro" aria-label="Indietro">←</button>' : ''}
    <h1 class="${conIndietro ? '' : 'logo'}">${titolo}${sotto ? `<small>${sotto}</small>` : ''}</h1></div>${PROVA ? BANNER_PROVA : ''}`;
}

function render(daRealtime) {
  const app = $('#app');
  if (!S.utente) { renderLogin(); return; }
  if (!S.profilo || S.profilo.stato !== 'attivo') { renderAttesa(); return; }
  const r = rotta();
  const y = window.scrollY;
  const mw = document.querySelector('.mapwrap'), mx = mw ? mw.scrollLeft : 0;
  if (r.v === 'mappa') app.innerHTML = vistaMappa(r);
  else if (r.v === 'agenda') app.innerHTML = vistaAgenda(r);
  else if (r.v === 'utenti' && isAdmin()) app.innerHTML = vistaUtenti();
  else if (r.v === 'statistiche' && isAdmin()) { app.innerHTML = vistaStatistiche(); if (!daRealtime && S.stat.dati === null) caricaStatistiche(); }
  else if (r.v === 'storico' && isAdmin()) { app.innerHTML = vistaStorico(); if (!daRealtime) caricaStorico(); }
  else if (r.v === 'cestino') { app.innerHTML = vistaCestino(); caricaCestino(); }
  else app.innerHTML = vistaHome();
  if (daRealtime) { window.scrollTo(0, y); const m2 = document.querySelector('.mapwrap'); if (m2) m2.scrollLeft = mx; } else window.scrollTo(0, 0);
  if (daRealtime && sheetAperto && S.sheet && S.sheet.tipo === 'tavolo') renderSheet();
}

/* ---------- HOME: elenco dei giorni ---------- */
function vistaHome() {
  const oggi = new Date();
  let h = `<div class="top home"><h1 class="logo">Baita Santa Lucia</h1>
    <div class="chi"><span class="io">👤 ${esc(S.profilo.nome)}</span><span id="online" class="online">${testoOnline()}</span></div></div>${PROVA ? BANNER_PROVA : ''}`;
  h += '<main><div class="menu">';
  h += '<button data-a="vai" data-h="#/agenda">📅 Agenda</button>';
  if (isAdmin()) h += '<button data-a="vai" data-h="#/utenti">👥 Utenti</button><button data-a="vai" data-h="#/storico">🕘 Storico</button><button data-a="vai" data-h="#/statistiche">📊 Statistiche</button>';
  h += '<button data-a="vai" data-h="#/cestino">🗑 Cestino</button>';
  h += '<button data-a="esci">⎋ Esci</button></div>';
  for (let i = 0; i <= giorniAvanti(); i++) {
    const d = iso(piuGiorni(oggi, i));
    const chP = chiusoDi(d, 'pranzo'), chC = chiusoDi(d, 'cena');
    const etCh = chP && chC ? 'CHIUSO' : chP ? 'chiuso a pranzo' : chC ? 'chiuso a cena' : '';
    const gP = giardinoDi(d, 'pranzo'), gC = giardinoDi(d, 'cena');
    const etG = gP && gC ? '🌳 giardino' : gP ? '🌳 giardino a pranzo' : gC ? '🌳 giardino a cena' : '';
    h += `<div class="giorno ${i === 0 ? 'oggi' : ''} ${chP && chC ? 'chiusogiorno' : ''}"><h2><span class="tit">${etichettaData(d)}${etCh ? ` <em class="badgechiuso">${etCh}</em>` : ''}${etG ? ` <em class="badgegiardino">${etG}</em>` : ''}</span>
      <span class="dx">${i === 0 ? 'oggi' : i === 1 ? 'domani' : ''}${isAdmin() ? `<button class="tre" data-a="menugiorno" data-d="${d}" aria-label="Opzioni giorno">⋮</button>` : ''}</span></h2><div class="servizi">`;
    for (const s of ['pranzo', 'cena']) {
      const p = prenDi(d, s), cop = p.reduce((a, x) => a + (+x.ospiti || 0), 0), seg = p.reduce((a, x) => a + (+x.seggioloni || 0), 0);
      const ch = s === 'pranzo' ? chP : chC;
      h += `<button class="servizio ${s} ${ch ? 'chiuso' : ''}" data-a="vai" data-h="#/s/${d}/${s}"><b>${SERV[s]}${ch ? ' · CHIUSO' : ''}</b>
        <small>${p.length ? `${cop} coperti${seg ? ` + ${seg} segg.` : ''} · ${p.length} pren.` : ch ? 'chiuso' : 'nessuna prenotazione'}</small>${p.filter(inRitardo).length ? `<span class="ritardi">⏰ ${p.filter(inRitardo).length} non arrivati</span>` : ''}</button>`;
    }
    h += '</div>';
    const note = S.agenda.filter((n) => n.data === d);
    if (note.length) h += `<div class="agnota" data-a="vai" data-h="#/agenda/${d}">📒 In agenda: ${note.map((n) => esc(n.nome) + (n.ospiti ? ' x' + n.ospiti : '')).join(', ')}</div>`;
    h += '</div>';
  }
  return h + '</main>';
}

/* ---------- PIANTINA ---------- */
function vistaMappa(r) {
  const { data, serv } = r;
  const unita = calcolaUnita(assettiDi(data, serv));
  const pren = prenDi(data, serv);
  const ids = new Set(unita.map((u) => u.id));
  const orfane = pren.filter((p) => !ids.has(p.tavolo));
  const cop = pren.reduce((a, x) => a + (+x.ospiti || 0), 0), seg = pren.reduce((a, x) => a + (+x.seggioloni || 0), 0);
  const altro = serv === 'pranzo' ? 'cena' : 'pranzo';

  let h = barra(etichettaData(data), SERV[serv], true) + '<main>';
  h += `<div class="mapbar"><div class="tot"><b>${cop}</b> coperti${seg ? ` + ${seg} segg.` : ''} · ${pren.length} prenotazioni</div>
    <button class="pill" data-a="vai" data-h="#/s/${data}/${altro}">Vai a ${SERV[altro]}</button>
    <button class="pill" data-a="zoom">${S.zoom ? '🔍 −' : '🔍 +'}</button>${isAdmin() ? `<button class="pill ${giardinoDi(data, serv) ? 'attivo' : ''}" data-a="giardino" data-d="${data}" data-s="${serv}" data-v="${giardinoDi(data, serv) ? 0 : 1}">🌳 ${giardinoDi(data, serv) ? 'Chiudi giardino' : 'Giardino'}</button>` : ''}</div>`;

  if (chiusoDi(data, serv)) h += `<div class="avvisochiuso">🚫 CHIUSO · ${SERV[serv]}${isAdmin() ? ` <button class="pill" data-a="chiusura" data-d="${data}" data-s="${serv}" data-v="0">Riapri</button>` : ''}</div>`;
  const note = S.agenda.filter((n) => n.data === data && (!n.servizio || n.servizio === serv));
  if (note.length) {
    h += `<div class="avviso giallo">📒 <b>Dall'agenda per questo ${SERV[serv].toLowerCase()}:</b><br>${note.map((n) => `• ${esc(n.nome)}${n.ospiti ? ' x' + n.ospiti : ''}${n.orario ? ' ' + esc(n.orario) : ''}${n.telefono ? ' · ' + esc(n.telefono) : ''}${n.note ? ' · ' + esc(n.note) : ''}`).join('<br>')}<br><small>Tocca un tavolo per inserirle nella piantina.</small></div>`;
  }
  if (orfane.length) {
    h += `<div class="avviso">⚠️ <b>${orfane.length} prenotazion${orfane.length > 1 ? 'i' : 'e'} senza tavolo</b> (l'assetto dei tavoli è cambiato):<br>`;
    h += orfane.map((p) => `• x${p.ospiti} ${esc(p.nome)} ${esc(p.orario || '')} (era al ${esc(nomeUnita(p.tavolo))}) <button class="btn small" data-a="modpren" data-id="${p.id}">Sposta</button>`).join('<br>');
    h += '</div>';
  }

  h += `<div class="mapwrap"><div class="map ${S.zoom ? 'zoom' : ''}">`;
  h += '<div class="titmappa">BAITA SANTA LUCIA</div>';
  const pc = (q) => `left:${(q[0] / 1080) * 100}%;top:${(q[1] / 1500) * 100}%;width:${(q[2] / 1080) * 100}%;height:${(q[3] / 1500) * 100}%`;
  for (const m of MURI) h += `<div class="muro" style="${pc(m)}"></div>`;
  const disegnaTavoli = (lista, pc) => { for (const u of lista) {
    const pp = pren.filter((p) => p.tavolo === u.id).sort(ordinaOrario);
    const tot = pp.reduce((a, x) => a + (+x.ospiti || 0), 0);
    const troppi = pp.some((p) => p.ospiti > u.cap);
    const ritardo = pp.some(inRitardo);
    const cls = ['box', u.tipo === 'unito' ? 'unito' : '', pp.length ? 'pren' : '', troppi ? 'troppi' : '', ritardo ? 'ritardo' : ''].join(' ');
    if (u.tipo === 'unito') for (let i = 1; i < u.rects.length; i++) h += `<div class="ponte ${pp.length ? 'pren' : ''}" style="${pc(ponte(u.rects[i - 1], u.rects[i]))}"></div>`;
    const princ = u.rects.reduce((bi, rc, i, a) => (rc[2] * rc[3] > a[bi][2] * a[bi][3] ? i : bi), 0);
    u.rects.forEach((rc, i) => {
      h += `<div class="${cls}" style="${pc(rc)}" data-a="tavolo" data-id="${u.id}">`;
      if (i === princ) {
        h += `<div class="righe"><span class="cap">${tot ? tot + '/' : 'max '}${u.cap}</span>`;
        const max = rc[3] > 200 ? 5 : rc[3] > 140 ? 3 : 2;
        pp.slice(0, max).forEach((p) => {
          h += `<div class="riga ${p.arrivato_il ? 'arr' : ''}">${p.arrivato_il ? '✓' : inRitardo(p) ? '⏰' : ''}<b>x${p.ospiti}</b> ${esc(p.nome)} ${p.orario ? esc(p.orario) : ''}${p.seggioloni ? ' +' + p.seggioloni + 'S' : ''}</div>`;
        });
        if (pp.length > max) h += `<div class="piu">+${pp.length - max} altre…</div>`;
        h += '</div>';
      }
      h += `<div class="nome">${esc(i === princ ? (u.breve || u.nome) : '↔')}</div></div>`;
    });
  } };
  disegnaTavoli(unita.filter((u) => u.zona !== 'giardino'), pc);
  h += '</div></div>';
  if (giardinoDi(data, serv)) {
    const pcG = (q) => `left:${(q[0] / 1080) * 100}%;top:${(q[1] / ALT_GIARDINO) * 100}%;width:${(q[2] / 1080) * 100}%;height:${(q[3] / ALT_GIARDINO) * 100}%`;
    h += `<div class="mapwrap"><div class="map giardino ${S.zoom ? 'zoom' : ''}"><div class="titmappa">🌳 GIARDINO</div>`;
    disegnaTavoli(unita.filter((u) => u.zona === 'giardino'), pcG);
    h += '</div></div>';
  }
  h += `<div class="legenda"><span><i style="background:var(--tav)"></i>libero</span><span><i style="background:var(--pren)"></i>prenotato</span>
    <span><i style="background:var(--unito)"></i>tavoli uniti</span><span><i style="background:var(--pieno)"></i>più ospiti dei posti</span><span><i style="background:#fff;border:2px solid #ff1a1a"></i>non ancora arrivati</span><span>✓ arrivati · S = seggiolone</span></div>`;

  h += '<h3 style="margin:16px 4px 4px">Elenco per orario</h3>';
  if (!pren.length) h += '<div class="vuoto">Nessuna prenotazione. Tocca un tavolo sulla piantina per inserirne una.</div>';
  pren.slice().sort(ordinaOrario).forEach((p) => { h += cardPren(p, true); });
  return h + '</main>';
}

function cardPren(p, conTavolo) {
  const tel = p.telefono ? p.telefono.replace(/[^\d+]/g, '') : '';
  const rit = inRitardo(p);
  return `<div class="card ${rit ? 'ritardo' : ''} ${p.arrivato_il ? 'arrivata' : ''}"><div class="t">x${p.ospiti} · ${esc(p.nome)}${p.orario ? ' · ' + esc(p.orario) : ''}${conTavolo ? ` <span class="badge">${esc(nomeUnita(p.tavolo))}</span>` : ''}</div>
    ${p.arrivato_il ? `<div class="stato ok">✓ Arrivati alle ${quando(p.arrivato_il).split(' alle ')[1]}</div>` : rit ? '<div class="stato no">⏰ Non ancora arrivati</div>' : ''}
    ${p.telefono ? `<a class="chiama" href="tel:${esc(tel)}">📞 Chiama ${esc(p.telefono)}</a>` : ''}
    <div class="m">${p.seggioloni ? p.seggioloni + ' seggiolon' + (p.seggioloni > 1 ? 'i' : 'e') + ' · ' : ''}${p.note ? '📝 ' + esc(p.note) : ''}</div>
    <div class="m">Inserita da <b>${esc(nomeUtente(p.creato_da))}</b> il ${quando(p.creato_il)}${p.modificato_da ? ` · modificata da <b>${esc(nomeUtente(p.modificato_da))}</b> il ${quando(p.modificato_il)}` : ''}</div>
    <div class="a">${p.arrivato_il ? `<button class="btn small sec" data-a="arrivo" data-id="${p.id}" data-v="0">Annulla arrivo</button>` : `<button class="btn small verde" data-a="arrivo" data-id="${p.id}" data-v="1">✓ Arrivati</button>`}<button class="btn small sec" data-a="modpren" data-id="${p.id}">Modifica</button><button class="btn small rosso" data-a="delpren" data-id="${p.id}">Elimina</button></div></div>`;
}

/* tutti i dati di una prenotazione o nota (per storico e cestino), telefono cliccabile */
// tasto Ripristina solo se il giorno non è già passato (un giorno passato non è più visibile nell'app)
function tastoRipristina(s) {
  const r = s.prima || {};
  if (r.data && r.data < oggiIso()) return '<div class="m passata">Data passata: non si ripristina</div>';
  return `<div style="margin-top:8px"><button class="btn small" data-a="ripristina" data-id="${s.id}">↩ Ripristina</button></div>`;
}
function datiCompleti(r, tabella) {
  r = r || {};
  const tel = r.telefono ? String(r.telefono).replace(/[^\d+]/g, '') : '';
  const cosa = tabella === 'agenda' ? 'Nota in agenda' : 'Prenotazione';
  const righe = [];
  righe.push(`<div class="t">${esc(r.nome || '—')} · x${esc(r.ospiti || '?')}</div>`);
  righe.push(`<div class="m">${cosa} · ${r.data ? etichettaData(r.data, true) : 'giorno —'} · ${r.servizio ? SERV[r.servizio] : 'servizio —'}${r.orario ? ' · ore ' + esc(r.orario) : ''}</div>`);
  if (tabella !== 'agenda') righe.push(`<div class="m">Tavolo: <b>${r.tavolo ? esc(nomeUnita(r.tavolo)) : '—'}</b></div>`);
  righe.push(r.telefono ? `<a class="chiama" href="tel:${esc(tel)}">📞 Chiama ${esc(r.telefono)}</a>` : '<div class="m">Telefono: —</div>');
  if (tabella !== 'agenda' && +r.seggioloni > 0) righe.push(`<div class="m">Seggioloni: ${+r.seggioloni}</div>`);
  righe.push(`<div class="m">Note: ${r.note ? '📝 ' + esc(r.note) : '—'}</div>`);
  if (r.arrivato_il) righe.push(`<div class="m">✓ Arrivati alle ${quando(r.arrivato_il).split(' alle ')[1]}</div>`);
  if (r.creato_il) righe.push(`<div class="m">Inserita da <b>${esc(nomeUtente(r.creato_da))}</b> il ${quando(r.creato_il)}${r.modificato_da ? ` · modificata da <b>${esc(nomeUtente(r.modificato_da))}</b> il ${quando(r.modificato_il)}` : ''}</div>`);
  return righe.join('');
}

/* ---------- FOGLIO (tavolo, modulo, conferma) ---------- */
function renderSheet() {
  const sh = $('#sheet'), s = S.sheet;
  if (!s) return;
  let h = '<div class="maniglia"></div>';
  if (s.tipo === 'menugiorno') {
    const chP = chiusoDi(s.data, 'pranzo'), chC = chiusoDi(s.data, 'cena');
    h += `<h3>${etichettaData(s.data, true)}</h3><div class="sub">${chP && chC ? 'Chiuso tutto il giorno' : chP ? 'Chiuso a pranzo' : chC ? 'Chiuso a cena' : 'Aperto'}</div>
      <div class="elencoopz">
        <button class="btn full" data-a="chiusura" data-d="${s.data}" data-s="tutto" data-v="1">🚫 Chiuso tutto il giorno</button>
        <button class="btn full sec" data-a="chiusura" data-d="${s.data}" data-s="pranzo" data-v="1">Chiuso solo a pranzo</button>
        <button class="btn full sec" data-a="chiusura" data-d="${s.data}" data-s="cena" data-v="1">Chiuso solo a cena</button>
        ${chP || chC ? `<button class="btn full sec" data-a="chiusura" data-d="${s.data}" data-s="tutto" data-v="0">✅ Riapri</button>` : ''}
        <div class="sepmenu">🌳 Giardino esterno: ${giardinoDi(s.data, 'pranzo') && giardinoDi(s.data, 'cena') ? 'aperto' : giardinoDi(s.data, 'pranzo') ? 'aperto a pranzo' : giardinoDi(s.data, 'cena') ? 'aperto a cena' : 'chiuso'}</div>
        <button class="btn full sec" data-a="giardino" data-d="${s.data}" data-s="tutto" data-v="1">🌳 Apri giardino (pranzo e cena)</button>
        <div class="riga2"><button class="btn sec" data-a="giardino" data-d="${s.data}" data-s="pranzo" data-v="1">Solo pranzo</button><button class="btn sec" data-a="giardino" data-d="${s.data}" data-s="cena" data-v="1">Solo cena</button></div>
        ${giardinoDi(s.data, 'pranzo') || giardinoDi(s.data, 'cena') ? `<button class="btn full sec" data-a="giardino" data-d="${s.data}" data-s="tutto" data-v="0">Chiudi giardino</button>` : ''}
        <button class="btn full sec" data-a="chiudipiu" data-d="${s.data}">📅 Più giorni (chiusure, giardino)…</button>
        <button class="btn full sec" data-a="chiudi">Annulla</button></div>`;
  } else if (s.tipo === 'chiudipiu') {
    h += `<h3>Più giorni</h3><div class="sub">Chiusure per ferie, oppure apertura del giardino per un periodo</div>
      <div class="riga2"><div><label>Dal</label><input id="cp-da" type="date" value="${esc(s.da)}"></div><div><label>Al</label><input id="cp-a" type="date" value="${esc(s.a)}"></div></div>
      <label>Cosa</label><select id="cp-cosa"><option value="tutto">Tutto il giorno</option><option value="pranzo">Solo pranzo</option><option value="cena">Solo cena</option></select>
      <div class="azioni"><button class="btn sec" data-a="riaprpiu">Riapri questi giorni</button><button class="btn rosso" data-a="chiudipiuok">Chiudi</button></div>
      <div class="azioni"><button class="btn sec" data-a="giardinopiu" data-v="0">Chiudi giardino</button><button class="btn" data-a="giardinopiu" data-v="1">🌳 Apri giardino</button></div>
      <button class="btn full sec" style="margin-top:8px" data-a="chiudi">Annulla</button>`;
  } else if (s.tipo === 'conferma') {
    h += `<h3>${esc(s.msg)}</h3><div class="azioni"><button class="btn sec" data-a="conf-no">Annulla</button><button class="btn ${s.rosso ? 'rosso' : ''}" data-a="conf-si">${esc(s.siTesto)}</button></div>`;
  } else if (s.tipo === 'tavolo') {
    const unita = calcolaUnita(assettiDi(s.data, s.serv));
    const u = unita.find((x) => x.id === s.id);
    if (!u) { chiudiSheet(); return; }
    const g = GRUPPI.find((x) => x.id === u.gruppo);
    const pp = prenDi(s.data, s.serv).filter((p) => p.tavolo === u.id).sort(ordinaOrario);
    h += `<h3>Tavolo ${esc(u.nome)}</h3><div class="sub">${etichettaData(s.data)} · ${SERV[s.serv]} · max indicativo ${u.cap} persone</div>`;
    const opz = opzioniGruppo(g);
    if (opz.length > 1) {
      const att = chiaveOpz(normalizza(g, assettiDi(s.data, s.serv)[g.id]));
      h += `<label>Assetto tavoli (${esc(g.nome)})</label><select data-a="assetto" data-g="${g.id}">`;
      opz.forEach((o) => { const k = chiaveOpz(o); h += `<option value='${esc(k)}' ${k === att ? 'selected' : ''}>${esc(etichettaOpz(g, o))}</option>`; });
      h += '</select>';
    }
    h += `<h4 style="margin:14px 0 4px">Prenotazioni (${pp.length})</h4>`;
    if (!pp.length) h += '<div class="vuoto">Tavolo libero.</div>';
    pp.forEach((p) => { h += cardPren(p, false); });
    h += `<button class="btn full" data-a="nuovapren">+ Nuova prenotazione</button><button class="btn full sec" data-a="chiudi">Chiudi</button>`;
  } else if (s.tipo === 'formpren') {
    const p = s.p, unita = calcolaUnita(assettiDi(p.data, p.servizio));
    const orari = p.servizio === 'pranzo' ? ['12:00', '12:30', '13:00', '13:30', '14:00'] : ['19:00', '19:30', '20:00', '20:30', '21:00'];
    h += `<h3>${p.id ? 'Modifica prenotazione' : 'Nuova prenotazione'}</h3><div class="sub">${etichettaData(p.data)} · ${SERV[p.servizio]}</div>
      <label>Nome *</label><input id="f-nome" value="${esc(p.nome || '')}" autocomplete="off" placeholder="es. Luciano">
      <div class="riga2"><div><label>Ospiti *</label><div class="stepper"><button data-a="step" data-f="f-ospiti" data-d="-1">−</button><input id="f-ospiti" type="number" inputmode="numeric" min="1" value="${p.ospiti || 2}"><button data-a="step" data-f="f-ospiti" data-d="1">+</button></div></div>
      <div><label>Seggioloni</label><div class="stepper"><button data-a="step" data-f="f-segg" data-d="-1">−</button><input id="f-segg" type="number" inputmode="numeric" min="0" value="${p.seggioloni || 0}"><button data-a="step" data-f="f-segg" data-d="1">+</button></div></div></div>
      <label>Orario</label><input id="f-orario" type="time" step="300" value="${esc(p.orario || '')}">
      <div class="chips">${orari.map((o) => `<button data-a="ora" data-o="${o}" class="${p.orario === o ? 'on' : ''}">${o}</button>`).join('')}</div>
      <label>Telefono</label><input id="f-tel" type="tel" inputmode="tel" value="${esc(p.telefono || '')}" placeholder="es. 339 1234567">
      <label>Tavolo</label><select id="f-tav">${unita.some((u) => u.id === p.tavolo) ? '' : '<option value="" selected>— scegli un tavolo —</option>'}${unita.map((u) => `<option value="${u.id}" ${u.id === p.tavolo ? 'selected' : ''}>${esc(u.nome)} (max ${u.cap})</option>`).join('')}</select>
      <label>Note</label><textarea id="f-note" placeholder="allergie, compleanno, cane…">${esc(p.note || '')}</textarea>
      <div class="err" id="f-err"></div>
      <div class="azioni"><button class="btn sec" data-a="annullaform">Annulla</button><button class="btn" data-a="salvapren">Salva</button></div>`;
  } else if (s.tipo === 'formnota') {
    const n = s.n;
    h += `<h3>${n.id ? 'Modifica nota' : 'Nuova nota in agenda'}</h3>
      <label>Giorno *</label><input id="n-data" type="date" value="${esc(n.data)}">
      <label>Nome *</label><input id="n-nome" value="${esc(n.nome || '')}" autocomplete="off">
      <div class="riga2"><div><label>Ospiti</label><div class="stepper"><button data-a="step" data-f="n-ospiti" data-d="-1">−</button><input id="n-ospiti" type="number" inputmode="numeric" min="1" value="${n.ospiti || ''}"><button data-a="step" data-f="n-ospiti" data-d="1">+</button></div></div>
      <div><label>Servizio</label><select id="n-serv"><option value="">—</option><option value="pranzo" ${n.servizio === 'pranzo' ? 'selected' : ''}>Pranzo</option><option value="cena" ${n.servizio === 'cena' ? 'selected' : ''}>Cena</option></select></div></div>
      <label>Orario</label><input id="n-orario" type="time" step="300" value="${esc(n.orario || '')}">
      <label>Telefono</label><input id="n-tel" type="tel" inputmode="tel" value="${esc(n.telefono || '')}">
      <label>Note</label><textarea id="n-note">${esc(n.note || '')}</textarea>
      <div class="err" id="n-err"></div>
      <div class="azioni"><button class="btn sec" data-a="chiudi">Annulla</button><button class="btn" data-a="salvanota">Salva</button></div>`;
  }
  sh.innerHTML = h;
}

/* ---------- AGENDA (calendario annuale) ---------- */
function linkGoogle(n) {
  const d = n.data.replace(/-/g, '');
  let dates;
  if (n.orario) {
    const [hh, mm] = n.orario.split(':').map(Number);
    dates = `${d}T${pad(hh)}${pad(mm)}00/${d}T${pad(Math.min(hh + 2, 23))}${pad(mm)}00`;
  } else dates = `${d}/${iso(piuGiorni(daIso(n.data), 1)).replace(/-/g, '')}`;
  const titolo = `${n.nome}${n.ospiti ? ' x' + n.ospiti : ''}${n.servizio ? ' - ' + SERV[n.servizio] : ''}`;
  const det = [n.telefono ? 'Tel: ' + n.telefono : '', n.note || '', 'Inserita da ' + nomeUtente(n.creato_da) + ' (app Baita Santa Lucia)'].filter(Boolean).join('\n');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&ctz=Europe/Rome&text=' + encodeURIComponent(titolo) + '&dates=' + dates + '&details=' + encodeURIComponent(det);
}
function vistaAgenda(r) {
  const oggi = oggiIso();
  if (r.data) S.giornoAgenda = r.data;
  if (!S.giornoAgenda) S.giornoAgenda = oggi;
  if (!S.mese) { const d = daIso(S.giornoAgenda); S.mese = new Date(d.getFullYear(), d.getMonth(), 1); }
  const m = S.mese, primo = new Date(m.getFullYear(), m.getMonth(), 1);
  const giorniMese = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const vuoti = (primo.getDay() + 6) % 7;  // la settimana parte da lunedì
  let h = barra('Agenda', 'prenotazioni per i giorni più avanti', true) + '<main><div class="cal">';
  h += `<div class="calhead"><button class="pill" data-a="mese" data-d="-1">‹</button><b>${MESI[m.getMonth()]} ${m.getFullYear()}</b><button class="pill" data-a="mese" data-d="1">›</button></div><div class="calgrid">`;
  ['Lu', 'Ma', 'Me', 'Gi', 'Ve', 'Sa', 'Do'].forEach((d) => { h += `<div class="dow">${d}</div>`; });
  for (let i = 0; i < vuoti; i++) h += '<button class="cday fuori"></button>';
  for (let g = 1; g <= giorniMese; g++) {
    const d = iso(new Date(m.getFullYear(), m.getMonth(), g));
    const n = S.agenda.filter((x) => x.data === d).length;
    h += `<button class="cday ${d === oggi ? 'oggi' : ''} ${d === S.giornoAgenda ? 'sel' : ''} ${d < oggi ? 'passato' : ''}" data-a="giornoag" data-d="${d}">${g}${n ? `<span class="pt">${n}</span>` : ''}</button>`;
  }
  h += '</div></div>';
  const d = S.giornoAgenda;
  h += `<h3 style="margin:16px 4px 6px">${etichettaData(d, true)}</h3>`;
  const fine = iso(piuGiorni(new Date(), giorniAvanti()));
  if (d >= oggi && d <= fine) h += `<div class="servizi" style="margin-bottom:8px"><button class="servizio" data-a="vai" data-h="#/s/${d}/pranzo"><b>Piantina pranzo</b></button><button class="servizio cena" data-a="vai" data-h="#/s/${d}/cena"><b>Piantina cena</b></button></div>`;
  const note = S.agenda.filter((x) => x.data === d).sort(ordinaOrario);
  if (!note.length) h += '<div class="vuoto">Nessuna nota per questo giorno.</div>';
  note.forEach((n) => {
    h += `<div class="card"><div class="t">${esc(n.nome)}${n.ospiti ? ' x' + n.ospiti : ''}${n.servizio ? ' · ' + SERV[n.servizio] : ''}${n.orario ? ' · ' + esc(n.orario) : ''}</div>
      ${n.telefono ? `<a class="chiama" href="tel:${esc(n.telefono.replace(/[^\d+]/g, ''))}">📞 Chiama ${esc(n.telefono)}</a>` : ''}<div class="m">${n.note ? '📝 ' + esc(n.note) : ''}</div>
      <div class="m">Scritta da <b>${esc(nomeUtente(n.creato_da))}</b> il ${quando(n.creato_il)}${n.modificato_da ? ` · modificata da <b>${esc(nomeUtente(n.modificato_da))}</b>` : ''}</div>
      <div class="a"><a class="btn small sec" href="${linkGoogle(n)}" target="_blank" rel="noopener">＋ Google Calendar</a><button class="btn small sec" data-a="modnota" data-id="${n.id}">Modifica</button><button class="btn small rosso" data-a="delnota" data-id="${n.id}">Elimina</button></div></div>`;
  });
  h += '<button class="btn full" data-a="nuovanota">+ Nuova nota per questo giorno</button></main>';
  return h;
}

/* ---------- UTENTI (solo admin) ---------- */
function vistaUtenti() {
  let h = barra('Utenti', 'chi può usare l\'app', true) + '<main>';
  h += '<div class="avviso giallo">Per aggiungere qualcuno (tua sorella, il cameriere): installa l\'app sul suo telefono, premi <b>Registrati</b> con la sua mail e una password. Poi lo approvi qui sotto.</div>';
  const peso = (p) => (p.stato === 'in_attesa' ? 0 : 1);
  const lista = Object.values(S.profili).sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome));
  lista.forEach((p) => {
    const io = p.id === S.utente.id;
    h += `<div class="card"><div class="t">${esc(p.nome)} ${p.ruolo === 'admin' ? '<span class="badge admin">admin</span>' : '<span class="badge">utente</span>'}
      ${p.stato === 'in_attesa' ? '<span class="badge attesa">da approvare</span>' : p.stato === 'disattivato' ? '<span class="badge off">disattivato</span>' : ''}${io ? ' <span class="badge">sei tu</span>' : ''}</div>
      <div class="m">${esc(p.email || '')}</div>`;
    if (!io) {
      h += '<div class="a">';
      if (p.stato !== 'attivo') h += `<button class="btn small" data-a="utente" data-id="${p.id}" data-k="stato" data-v="attivo">${p.stato === 'in_attesa' ? 'Approva' : 'Riattiva'}</button>`;
      else h += `<button class="btn small rosso" data-a="utente" data-id="${p.id}" data-k="stato" data-v="disattivato">Disattiva</button>`;
      h += p.ruolo === 'admin' ? `<button class="btn small sec" data-a="utente" data-id="${p.id}" data-k="ruolo" data-v="utente">Rendi utente</button>`
        : `<button class="btn small sec" data-a="utente" data-id="${p.id}" data-k="ruolo" data-v="admin">Rendi admin</button>`;
      h += '</div>';
    }
    h += '</div>';
  });
  return h + '</main>';
}

/* ---------- STORICO (solo admin) ---------- */
async function caricaStorico() {
  try { S.storico = await DB.leggi('storico'); S.storico.sort((a, b) => (b.quando || '').localeCompare(a.quando || '')); }
  catch (e) { toast(traduciErrore(e)); }
  if (rotta().v === 'storico') $('#app').innerHTML = vistaStorico();
}
const CAMPI = { nome: 'nome', telefono: 'telefono', ospiti: 'ospiti', seggioloni: 'seggioloni', orario: 'orario', note: 'note', tavolo: 'tavolo', data: 'giorno', servizio: 'servizio', arrivato_il: 'arrivo' };
function descriviStorico(s) {
  const r = s.dopo || s.prima || {};
  if (s.tabella === 'prenotazioni' || s.tabella === 'agenda') {
    const cosa = s.tabella === 'agenda' ? 'nota in agenda' : 'prenotazione';
    let t = `<div class="azione ${esc(s.azione)}">${esc(s.azione)} ${cosa}</div>` + datiCompleti(r, s.tabella);
    if (s.azione === 'cancellata') t += tastoRipristina(s);
    if (s.azione === 'modificata' && s.prima && s.dopo) {
      const diff = Object.keys(CAMPI).filter((k) => String(s.prima[k] ?? '') !== String(s.dopo[k] ?? ''))
        .map((k) => { const f = (v) => (k === 'arrivato_il' ? (v ? 'arrivati alle ' + quando(v).split(' alle ')[1] : 'non arrivati') : k === 'tavolo' ? nomeUnita(v) : k === 'data' && v ? breveData(v) : v ?? '—'); return `${CAMPI[k]}: ${esc(f(s.prima[k]))} → ${esc(f(s.dopo[k]))}`; });
      if (diff.length) t += `<div class="cambi"><b>Cambiato:</b><br>${diff.join('<br>')}</div>`;
    }
    return t;
  }
  if (s.tabella === 'assetti' && r.gruppo === GIARDINO) {
    return `${s.dopo && s.dopo.valore && s.dopo.valore.aperto ? '🌳 <b>giardino aperto</b>' : 'giardino <b>chiuso</b>'} · ${r.data ? breveData(r.data) : ''} ${SERV[r.servizio] || ''}`;
  }
  if (s.tabella === 'assetti' && r.gruppo === CHIUSO) {
    return `${s.dopo && s.dopo.valore && s.dopo.valore.chiuso ? '🚫 segnato <b>CHIUSO</b>' : '✅ <b>riaperto</b>'} · ${r.data ? breveData(r.data) : ''} ${SERV[r.servizio] || ''}`;
  }
  if (s.tabella === 'assetti') {
    const g = GRUPPI.find((x) => x.id === r.gruppo);
    return `cambiato assetto <b>${esc(g ? g.nome : r.gruppo)}</b> · ${r.data ? breveData(r.data) : ''} ${SERV[r.servizio] || ''}<br><small>${g ? esc(etichettaOpz(g, normalizza(g, s.dopo && s.dopo.valore))) : ''}</small>`;
  }
  if (s.tabella === 'profili') {
    const cambi = ['stato', 'ruolo', 'nome'].filter((k) => s.prima && s.dopo && s.prima[k] !== s.dopo[k]).map((k) => `${k}: ${esc(s.prima[k])} → ${esc(s.dopo[k])}`);
    return `modificato utente <b>${esc(r.nome)}</b> · ${cambi.join(' · ')}`;
  }
  return esc(s.azione + ' ' + s.tabella);
}
function vistaStorico() {
  let h = barra('Storico', 'chi ha fatto cosa', true) + '<main>';
  h += `<label>Filtra per persona</label><select data-a="filtrost"><option value="">Tutti</option>${Object.values(S.profili).map((p) => `<option value="${p.id}" ${S.filtroStorico === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>`;
  const lista = S.storico.filter((s) => !S.filtroStorico || s.utente === S.filtroStorico);
  if (!lista.length) h += '<div class="vuoto" style="margin-top:10px">Nessuna azione registrata.</div>';
  lista.forEach((s) => {
    h += `<div class="card"><div class="m">${quando(s.quando)} · <b>${esc(s.utente_nome || nomeUtente(s.utente))}</b></div><div style="margin-top:4px">${descriviStorico(s)}</div></div>`;
  });
  return h + '</main>';
}

/* ---------- STATISTICHE (solo admin) ---------- */
const PERIODI = { settimana: 'Questa settimana', settimanascorsa: 'Settimana scorsa', mese: 'Questo mese', mesescorso: 'Mese scorso', anno: "Quest'anno", annoscorso: 'Anno scorso', libero: 'Scegli le date' };
function intervalloPeriodo(per) {
  const o = new Date(), lun = piuGiorni(o, -((o.getDay() + 6) % 7));
  switch (per) {
    case 'settimana': return [iso(lun), iso(piuGiorni(lun, 6))];
    case 'settimanascorsa': return [iso(piuGiorni(lun, -7)), iso(piuGiorni(lun, -1))];
    case 'mese': return [iso(new Date(o.getFullYear(), o.getMonth(), 1)), iso(new Date(o.getFullYear(), o.getMonth() + 1, 0))];
    case 'mesescorso': return [iso(new Date(o.getFullYear(), o.getMonth() - 1, 1)), iso(new Date(o.getFullYear(), o.getMonth(), 0))];
    case 'anno': return [`${o.getFullYear()}-01-01`, `${o.getFullYear()}-12-31`];
    case 'annoscorso': return [`${o.getFullYear() - 1}-01-01`, `${o.getFullYear() - 1}-12-31`];
    default: return [S.stat.da || oggiIso(), S.stat.a || oggiIso()];
  }
}
async function caricaStatistiche() {
  const [da, a] = intervalloPeriodo(S.stat.per);
  S.stat.da = da; S.stat.a = a; S.stat.dati = null;
  if (rotta().v === 'statistiche') $('#app').innerHTML = vistaStatistiche();
  try { S.stat.dati = await DB.prenotazioniPeriodo(da, a); } catch (e) { S.stat.dati = []; toast(traduciErrore(e)); }
  if (rotta().v === 'statistiche') $('#app').innerHTML = vistaStatistiche();
}
function contaStat(lista) {
  const oggi = oggiIso();
  const arr = lista.filter((p) => p.arrivato_il);
  const nonArr = lista.filter((p) => !p.arrivato_il && p.data < oggi);
  const somma = (l, k) => l.reduce((t, p) => t + (+p[k] || 0), 0);
  return { pren: lista.length, coperti: somma(lista, 'ospiti'), arrPren: arr.length, arrPers: somma(arr, 'ospiti'), arrSegg: somma(arr, 'seggioloni'),
    nonArrPren: nonArr.length, nonArrPers: somma(nonArr, 'ospiti') };
}
function vistaStatistiche() {
  const st = S.stat;
  let h = barra('Statistiche', 'persone arrivate per periodo', true) + '<main>';
  h += `<label>Periodo</label><select data-a="statper">${Object.entries(PERIODI).map(([k, v]) => `<option value="${k}" ${st.per === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
  if (st.per === 'libero') h += `<div class="riga2"><div><label>Dal</label><input type="date" data-a="statda" value="${esc(st.da)}"></div><div><label>Al</label><input type="date" data-a="stata" value="${esc(st.a)}"></div></div>`;
  if (st.da) h += `<div class="m" style="margin:8px 0">Dal <b>${etichettaData(st.da, true)}</b> al <b>${etichettaData(st.a, true)}</b></div>`;
  if (st.dati === null) return h + '<div class="vuoto">Caricamento…</div></main>';
  const tot = contaStat(st.dati);
  const box = (num, txt, cls) => `<div class="statbox ${cls || ''}"><div class="n">${num}</div><div class="l">${txt}</div></div>`;
  h += '<div class="statgriglia">' + box(tot.arrPers, 'persone arrivate', 'verde') + box(tot.arrPren, 'tavoli arrivati') + box(tot.arrSegg, 'seggioloni (arrivati)')
    + box(tot.nonArrPers, 'persone non arrivate', 'rosso') + box(tot.coperti, 'coperti prenotati') + box(tot.pren, 'prenotazioni') + '</div>';
  h += '<div class="m" style="margin:4px 0 10px">Contano come arrivate solo le prenotazioni segnate con "✓ Arrivati". "Non arrivate" = giorni già passati senza arrivo segnato.</div>';
  // pranzo / cena
  h += '<table class="stat"><tr><th></th><th>Arrivati</th><th>Non arrivati</th><th>Prenotati</th></tr>';
  for (const sv of ['pranzo', 'cena']) { const c = contaStat(st.dati.filter((p) => p.servizio === sv)); h += `<tr><td>${SERV[sv]}</td><td><b>${c.arrPers}</b></td><td>${c.nonArrPers}</td><td>${c.coperti}</td></tr>`; }
  h += '</table>';
  // per giorno
  const giorni = [...new Set(st.dati.map((p) => p.data))].sort();
  if (giorni.length) {
    h += '<h3 class="sez">Giorno per giorno (persone arrivate)</h3><table class="stat"><tr><th>Giorno</th><th>Pranzo</th><th>Cena</th><th>Totale</th></tr>';
    for (const g of giorni) {
      const l = st.dati.filter((p) => p.data === g), pr = contaStat(l.filter((p) => p.servizio === 'pranzo')), ce = contaStat(l.filter((p) => p.servizio === 'cena'));
      h += `<tr><td>${breveData(g)}</td><td>${pr.arrPers}</td><td>${ce.arrPers}</td><td><b>${pr.arrPers + ce.arrPers}</b></td></tr>`;
    }
    h += '</table>';
  } else h += '<div class="vuoto">Nessuna prenotazione nel periodo.</div>';
  // elenco completo
  if (st.dati.length) {
    h += `<button class="btn sec" style="margin-top:12px;width:100%" data-a="statelenco">${st.elenco ? 'Nascondi' : 'Mostra'} tutte le prenotazioni del periodo (${st.dati.length})</button>`;
    if (st.elenco) {
      st.dati.slice().sort((x, y) => (x.data + x.servizio).localeCompare(y.data + y.servizio) || ordinaOrario(x, y)).forEach((p) => {
        h += `<div class="card"><div class="azione ${p.arrivato_il ? 'ripristinata' : p.data < oggiIso() ? 'cancellata' : ''}">${p.arrivato_il ? 'arrivati' : p.data < oggiIso() ? 'non arrivati' : 'in programma'}</div>${datiCompleti(p, 'prenotazioni')}</div>`;
      });
    }
  }
  return h + '</main>';
}

/* ---------- CESTINO (tutti gli utenti attivi) ---------- */
async function caricaCestino() {
  try { S.cestino = await DB.cestino(); } catch (e) { S.cestino = []; toast(traduciErrore(e)); }
  if (rotta().v === 'cestino') $('#app').innerHTML = vistaCestino();
}
function vistaCestino() {
  let h = barra('Cestino', 'prenotazioni e note cancellate (ultimi 90 giorni)', true) + '<main>';
  if (S.cestino === null) return h + '<div class="vuoto">Caricamento…</div></main>';
  if (!S.cestino.length) return h + '<div class="vuoto">Il cestino è vuoto.</div></main>';
  S.cestino.forEach((s) => {
    h += `<div class="card">${datiCompleti(s.prima, s.tabella)}
      <div class="m canc">🗑 Cancellata il ${quando(s.quando)} da <b>${esc(s.utente_nome || nomeUtente(s.utente))}</b></div>
      ${tastoRipristina(s)}</div>`;
  });
  return h + '</main>';
}

/* ---------- ACCESSO ---------- */
let modoLogin = 'accedi';
function renderLogin(err) {
  const reg = modoLogin === 'registrati';
  $('#app').innerHTML = `${PROVA ? BANNER_PROVA : ''}<div class="login">
    <div class="marchio"><div class="logo">Baita Santa Lucia</div><small>Prenotazioni tavoli</small></div>
    ${reg ? '<label>Nome (come comparirà nelle prenotazioni)</label><input id="l-nome" autocomplete="name">' : ''}
    <label>Email</label><input id="l-email" type="email" autocomplete="email" inputmode="email">
    <label>Password ${reg ? '(almeno 6 caratteri)' : ''}</label><input id="l-pw" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}">
    <div class="err">${err ? esc(err) : ''}</div>
    <button class="btn full" data-a="${reg ? 'registrati' : 'accedi'}">${reg ? 'Registrati' : 'Accedi'}</button>
    <button class="link" data-a="cambialogin">${reg ? 'Hai già un account? Accedi' : 'Nuovo utente? Registrati'}</button></div>`;
}
function renderAttesa() {
  const off = S.profilo && S.profilo.stato === 'disattivato';
  $('#app').innerHTML = `${barra('Baita Santa Lucia', '')}<main><div class="avviso giallo" style="margin-top:20px">
    ${off ? 'Il tuo account è stato <b>disattivato</b> da un amministratore.' : `Ciao <b>${esc(S.profilo ? S.profilo.nome : '')}</b>, la registrazione è andata a buon fine.<br>Ora un amministratore deve <b>approvare</b> il tuo account.`}</div>
    <button class="btn full" data-a="riprova">Riprova</button><button class="btn full sec" data-a="esci">Esci</button></main>`;
}

/* ---------------------------------------------------------------------
   AZIONI
   --------------------------------------------------------------------- */
const val = (id) => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };

async function avvioUtente() {
  await caricaDati();
  if (!S.profilo) S.profilo = S.profili[S.utente.id] || null;
  if (S.profilo && S.profilo.stato === 'attivo') {
    try { DB.online({ id: S.utente.id, nome: S.profilo.nome }, (l) => { S.online = l; aggiornaOnline(); }); } catch (e) { console.warn(e); }
  }
  render();
}
function testoOnline() {
  const altri = (S.online || []).filter((x) => S.utente && x.id !== S.utente.id).map((x) => esc(x.nome));
  return altri.length ? `<span class="pallino"></span>${altri.join(', ')}` : '<span class="nessuno">nessun altro online</span>';
}
function aggiornaOnline() { const el = document.getElementById('online'); if (el) el.innerHTML = testoOnline(); }

const AZ = {
  indietro: () => indietro(),
  vai: (el) => vai(el.dataset.h),
  zoom: () => { S.zoom = !S.zoom; render(true); },
  chiudi: () => chiudiSheet(),
  'conf-si': () => S.sheet.res(true),
  'conf-no': () => S.sheet.res(false),
  cambialogin: () => { modoLogin = modoLogin === 'accedi' ? 'registrati' : 'accedi'; renderLogin(); },
  async accedi() {
    try { S.utente = await DB.accedi(val('l-email'), $('#l-pw').value); await avvioUtente(); }
    catch (e) { renderLogin(traduciErrore(e)); }
  },
  async registrati() {
    const nome = val('l-nome'), email = val('l-email'), pw = $('#l-pw').value;
    if (!nome || !email || !pw) { renderLogin('Compila nome, email e password.'); return; }
    try {
      const u = await DB.registrati(nome, email, pw);
      if (!u) { modoLogin = 'accedi'; renderLogin('Registrazione fatta! Controlla la mail per confermare, poi accedi.'); return; }
      S.utente = u; await avvioUtente();
    } catch (e) { renderLogin(traduciErrore(e)); }
  },
  async esci() {
    if (Notif) { try { const pend = await Notif.getPending(); if (pend.notifications.length) await Notif.cancel({ notifications: pend.notifications.map((n) => ({ id: n.id })) }); } catch (e) { console.warn(e); } }
    await DB.esci(); S.online = []; S.utente = null; S.profilo = null; history.replaceState(null, '', '#/'); renderLogin(); },
  async riprova() { await avvioUtente(); },

  tavolo(el) { const r = rotta(); S.sheet = { tipo: 'tavolo', data: r.data, serv: r.serv, id: el.dataset.id }; apriSheet(); },
  menugiorno(el) { S.sheet = { tipo: 'menugiorno', data: el.dataset.d }; apriSheet(); },
  chiudipiu(el) { S.sheet = { tipo: 'chiudipiu', da: el.dataset.d, a: el.dataset.d }; renderSheet(); },
  async chiusura(el) {
    if (!isAdmin()) return;
    const d = el.dataset.d, cosa = el.dataset.s, chiuso = el.dataset.v === '1';
    const servizi = cosa === 'tutto' ? ['pranzo', 'cena'] : [cosa];
    await AZ._applicaChiusura([d], servizi, chiuso);
  },
  async chiudipiuok() { await AZ._chiudiPiu(true); },
  async giardino(el) {
    if (!isAdmin()) return;
    const d = el.dataset.d, cosa = el.dataset.s, aperto = el.dataset.v === '1';
    await AZ._applicaGiardino([d], cosa === 'tutto' ? ['pranzo', 'cena'] : [cosa], aperto);
  },
  async giardinopiu(el) {
    let da = $('#cp-da').value, a = $('#cp-a').value; const cosa = $('#cp-cosa').value;
    if (!da || !a) { toast('Scegli le due date'); return; }
    if (da > a) { const t = da; da = a; a = t; }
    const date = []; for (let d = daIso(da); iso(d) <= a; d = piuGiorni(d, 1)) date.push(iso(d));
    if (date.length > 200) { toast('Massimo 200 giorni per volta'); return; }
    await AZ._applicaGiardino(date, cosa === 'tutto' ? ['pranzo', 'cena'] : [cosa], el.dataset.v === '1');
  },
  async _applicaGiardino(date, servizi, aperto) {
    if (!aperto) {
      const fuori = S.pren.filter((p) => date.includes(p.data) && servizi.includes(p.servizio) && /^(F[1-5]|GIA|GAZ)(-[AB])?$/.test(p.tavolo || ''));
      if (fuori.length && !(await chiedi(`Ci sono ${fuori.length} prenotazioni in giardino (${fuori.map((p) => p.nome).slice(0, 5).join(', ')}). Chiudendo il giardino restano senza tavolo e vanno spostate. Chiudere lo stesso?`, 'Chiudi giardino', true))) return;
    }
    try {
      await impostaGiardino(date, servizi, aperto);
      await caricaDati(); chiudiSheet(); render(true);
      toast(aperto ? '🌳 Giardino aperto' : 'Giardino chiuso');
    } catch (e) { toast(traduciErrore(e)); }
  },
  async riaprpiu() { await AZ._chiudiPiu(false); },
  async _chiudiPiu(chiuso) {
    let da = $('#cp-da').value, a = $('#cp-a').value; const cosa = $('#cp-cosa').value;
    if (!da || !a) { toast('Scegli le due date'); return; }
    if (da > a) { const t = da; da = a; a = t; }
    const date = []; for (let d = daIso(da); iso(d) <= a; d = piuGiorni(d, 1)) date.push(iso(d));
    if (date.length > 120) { toast('Massimo 120 giorni per volta'); return; }
    await AZ._applicaChiusura(date, cosa === 'tutto' ? ['pranzo', 'cena'] : [cosa], chiuso);
  },
  async _applicaChiusura(date, servizi, chiuso) {
    if (chiuso) {
      const conPren = S.pren.filter((p) => date.includes(p.data) && servizi.includes(p.servizio));
      if (conPren.length && !(await chiedi(`Ci sono ${conPren.length} prenotazioni in quei servizi (${conPren.map((p) => p.nome).slice(0, 5).join(', ')}${conPren.length > 5 ? '…' : ''}). Chiudere lo stesso? Le prenotazioni restano, vanno avvisati i clienti.`, 'Chiudi', true))) return;
    }
    try {
      await impostaChiusura(date, servizi, chiuso);
      await caricaDati(); chiudiSheet(); render(true);
      toast(chiuso ? (date.length > 1 ? `Chiusi ${date.length} giorni` : 'Segnato come chiuso') : (date.length > 1 ? `Riaperti ${date.length} giorni` : 'Riaperto'));
    } catch (e) { toast(traduciErrore(e)); }
  },
  async nuovapren() {
    const s = S.sheet;
    if (chiusoDi(s.data, s.serv) && !(await chiedi(`${SERV[s.serv]} di ${etichettaData(s.data)} è segnato CHIUSO. Inserire lo stesso la prenotazione?`, 'Inserisci'))) return;
    S.sheet = { tipo: 'formpren', torna: s, p: { data: s.data, servizio: s.serv, tavolo: s.id, ospiti: 2, seggioloni: 0 } };
    renderSheet(); setTimeout(() => { const n = $('#f-nome'); if (n) n.focus(); }, 50);
  },
  modpren(el) {
    const p = S.pren.find((x) => x.id === el.dataset.id); if (!p) return;
    const torna = S.sheet && S.sheet.tipo === 'tavolo' ? S.sheet : null;
    S.sheet = { tipo: 'formpren', torna, p: Object.assign({}, p) };
    apriSheet();
  },
  annullaform() { const t = S.sheet.torna; if (t) { S.sheet = t; renderSheet(); } else chiudiSheet(); },
  step(el) { const i = document.getElementById(el.dataset.f); const min = +i.min || 0; i.value = Math.max(min, (+i.value || 0) + (+el.dataset.d)); },
  ora(el) { $('#f-orario').value = el.dataset.o; document.querySelectorAll('[data-a="ora"]').forEach((b) => b.classList.toggle('on', b === el)); },
  async salvapren(el) {
    const p = S.sheet.p;
    const row = { data: p.data, servizio: p.servizio, tavolo: val('f-tav'), nome: val('f-nome'), ospiti: parseInt(val('f-ospiti'), 10) || 0,
      seggioloni: parseInt(val('f-segg'), 10) || 0, orario: val('f-orario') || null, telefono: val('f-tel') || null, note: val('f-note') || null };
    const err = (m) => { $('#f-err').textContent = m; };
    if (!row.nome) return err('Scrivi il nome.');
    if (row.ospiti < 1) return err('Indica il numero di ospiti.');
    if (!row.tavolo) return err('Scegli il tavolo.');
    el.disabled = true;
    try {
      if (p.id) await DB.aggiorna('prenotazioni', p.id, row); else await DB.inserisci('prenotazioni', row);
      await caricaDati();
      toast(p.id ? 'Prenotazione modificata' : 'Prenotazione salvata');
      const t = S.sheet.torna;
      if (t) { t.id = row.tavolo; S.sheet = t; renderSheet(); } else chiudiSheet();
      render(true);
    } catch (e) { el.disabled = false; err(traduciErrore(e)); }
  },
  async arrivo(el) {
    const p = S.pren.find((x) => x.id === el.dataset.id); if (!p) return;
    el.disabled = true;
    try { await DB.aggiorna('prenotazioni', p.id, { arrivato_il: el.dataset.v === '1' ? new Date().toISOString() : null }); await caricaDati(); render(true); if (S.sheet) renderSheet(); }
    catch (e) { el.disabled = false; toast(traduciErrore(e)); }
  },
  async delpren(el) {
    const p = S.pren.find((x) => x.id === el.dataset.id); if (!p) return;
    if (!(await chiedi(`Eliminare la prenotazione di ${p.nome} (x${p.ospiti})?`, 'Elimina', true))) return;
    try {
      await DB.elimina('prenotazioni', p.id);
      let tornato = false;
      try { tornato = await ripristinaAssettoSeVuoto(p); } catch (e) { console.warn(e); }
      await caricaDati();
      if (tornato && S.sheet && S.sheet.tipo === 'tavolo' && !calcolaUnita(assettiDi(S.sheet.data, S.sheet.serv)).some((u) => u.id === S.sheet.id)) {
        const base = S.sheet.id.replace(/-[AB]$/, '').split('+')[0];
        S.sheet.id = base;
      }
      toast(tornato ? 'Prenotazione eliminata · tavoli riportati come prima' : 'Prenotazione eliminata'); render(true); if (S.sheet) renderSheet();
    }
    catch (e) { toast(traduciErrore(e)); }
  },
  async assetto(el) {
    const s = S.sheet, g = GRUPPI.find((x) => x.id === el.dataset.g);
    const nuovo = JSON.parse(el.value);
    const ass = assettiDi(s.data, s.serv); ass[g.id] = nuovo;
    const dopo = calcolaUnita(ass), idsDopo = new Set(dopo.map((u) => u.id));
    // tavoli fisici occupati da un vecchio tavolo -> il nuovo tavolo che li contiene tutti (es. 3 -> 3 + N, 6A -> 6)
    const membri = (id) => (UNIONI[id] ? id.split('+') : [id.replace(/-[AB]$/, '')]);
    const destinazione = (id) => {
      const m = membri(id);
      const c = dopo.filter((u) => u.tipo !== 'meta' && m.every((x) => membri(u.id).includes(x)));
      return c.length === 1 ? c[0].id : null;
    };
    const daSpostare = [], perse = [];
    prenDi(s.data, s.serv).filter((p) => !idsDopo.has(p.tavolo)).forEach((p) => {
      const d = destinazione(p.tavolo); if (d) daSpostare.push([p, d]); else perse.push(p);
    });
    if (perse.length) {
      const ok = await chiedi(`Ci sono ${perse.length} prenotazioni su tavoli che spariscono (${perse.map((p) => p.nome).join(', ')}). Cambio lo stesso? Poi dovrai spostarle.`, 'Cambia');
      if (!ok) { renderSheet(); return; }
    }
    try {
      await DB.salvaAssetto(s.data, s.serv, g.id, nuovo);
      for (const [p, d] of daSpostare) await DB.aggiorna('prenotazioni', p.id, { tavolo: d });
      await caricaDati();
      if (!idsDopo.has(s.id)) { // il tavolo aperto è cambiato: apri quello nuovo che lo contiene
        const base = s.id.replace(/-[AB]$/, '').split('+')[0];
        const nuovoU = dopo.find((u) => u.id === base || u.id.split('+').includes(base) || u.id === base + '-A');
        if (nuovoU) s.id = nuovoU.id;
      }
      toast('Assetto aggiornato'); render(true); renderSheet();
    } catch (e) { toast(traduciErrore(e)); renderSheet(); }
  },

  // agenda
  mese(el) { S.mese = new Date(S.mese.getFullYear(), S.mese.getMonth() + (+el.dataset.d), 1); render(true); },
  giornoag(el) { S.giornoAgenda = el.dataset.d; history.replaceState(null, '', '#/agenda/' + el.dataset.d); render(true); },
  nuovanota() { S.sheet = { tipo: 'formnota', n: { data: S.giornoAgenda || oggiIso() } }; apriSheet(); },
  modnota(el) { const n = S.agenda.find((x) => x.id === el.dataset.id); if (!n) return; S.sheet = { tipo: 'formnota', n: Object.assign({}, n) }; apriSheet(); },
  async salvanota(el) {
    const n = S.sheet.n;
    const row = { data: val('n-data'), nome: val('n-nome'), ospiti: parseInt(val('n-ospiti'), 10) || null, servizio: val('n-serv') || null,
      orario: val('n-orario') || null, telefono: val('n-tel') || null, note: val('n-note') || null };
    if (!row.data || !row.nome) { $('#n-err').textContent = 'Servono giorno e nome.'; return; }
    el.disabled = true;
    try {
      if (n.id) await DB.aggiorna('agenda', n.id, row); else await DB.inserisci('agenda', row);
      await caricaDati(); S.giornoAgenda = row.data; const d = daIso(row.data); S.mese = new Date(d.getFullYear(), d.getMonth(), 1);
      toast('Nota salvata'); chiudiSheet(); render(true);
    } catch (e) { el.disabled = false; $('#n-err').textContent = traduciErrore(e); }
  },
  async delnota(el) {
    const n = S.agenda.find((x) => x.id === el.dataset.id); if (!n) return;
    if (!(await chiedi(`Eliminare la nota di ${n.nome}?`, 'Elimina', true))) return;
    try { await DB.elimina('agenda', n.id); await caricaDati(); toast('Nota eliminata'); render(true); } catch (e) { toast(traduciErrore(e)); }
  },

  // statistiche
  statelenco() { S.stat.elenco = !S.stat.elenco; $('#app').innerHTML = vistaStatistiche(); },

  // cestino
  async ripristina(el) {
    const id = Number(el.dataset.id) || el.dataset.id;
    const s = (S.cestino || []).concat(S.storico || []).find((x) => String(x.id) === String(id) && x.azione !== 'modificata' && x.prima); if (!s) return;
    const r = s.prima || {};
    if (r.data && r.data < oggiIso()) { toast('La data è già passata: non si può ripristinare'); return; }
    try {
      let avviso = '';
      if (s.tabella === 'prenotazioni' && r.data) {
        const [ass, altre] = await Promise.all([DB.leggi('assetti', { da: r.data, a: r.data }), DB.leggi('prenotazioni', { da: r.data, a: r.data })]);
        const salvati = S.assetti; S.assetti = ass;
        try { avviso = await assicuraTavolo(r, altre); } finally { S.assetti = salvati; }
      }
      await DB.ripristina(s.id); await caricaDati(); S.cestino = null; render();
      if (rotta().v === 'storico') caricaStorico();
      if (avviso) await chiedi(`Ripristinata: ${r.nome}. ${avviso}`, 'OK'); else toast(`Ripristinata: ${r.nome}`);
    }
    catch (e) { toast(traduciErrore(e)); }
  },

  // utenti
  async utente(el) {
    const p = S.profili[el.dataset.id]; if (!p) return;
    const k = el.dataset.k, v = el.dataset.v;
    if (k === 'stato' && v === 'disattivato' && !(await chiedi(`Disattivare ${p.nome}? Non potrà più usare l'app.`, 'Disattiva', true))) return;
    try { await DB.aggiorna('profili', p.id, { [k]: v }); await caricaDati(); toast('Fatto'); render(true); } catch (e) { toast(traduciErrore(e)); }
  }
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.tagName === 'SELECT') return;
  const f = AZ[el.dataset.a];
  if (f) { ev.preventDefault(); f(el); }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset && el.dataset.a === 'assetto') AZ.assetto(el);
  if (el.dataset && el.dataset.a === 'filtrost') { S.filtroStorico = el.value; $('#app').innerHTML = vistaStorico(); }
  if (el.dataset && el.dataset.a === 'statper') {
    S.stat.per = el.value;
    if (el.value === 'libero') { const [da, a] = intervalloPeriodo('mese'); S.stat.da = S.stat.da || da; S.stat.a = S.stat.a || a; }
    caricaStatistiche();
  }
  if (el.dataset && (el.dataset.a === 'statda' || el.dataset.a === 'stata') && el.value) {
    S.stat[el.dataset.a === 'statda' ? 'da' : 'a'] = el.value;
    if (S.stat.da > S.stat.a) { const t = S.stat.da; S.stat.da = S.stat.a; S.stat.a = t; }
    caricaStatistiche();
  }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.id === 'l-pw') AZ[modoLogin === 'registrati' ? 'registrati' : 'accedi']();
});
$('#sheet-bg').addEventListener('click', () => {
  if (S.sheet && S.sheet.tipo === 'conferma') S.sheet.res(false);
  else if (S.sheet && S.sheet.tipo === 'tavolo') chiudiSheet();
});

// ogni 30 secondi ridisegna: i tavoli in ritardo diventano rossi anche senza toccare nulla
setInterval(() => { if (S.utente && !document.hidden && ['mappa', 'home'].includes(rotta().v)) render(true); }, 30000);

// quando l'app torna in primo piano (es. il giorno dopo) ricarica i dati
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.utente) ricaricaPresto(); });

/* ---------------------------------------------------------------------
   AVVIO
   --------------------------------------------------------------------- */
(async function avvio() {
  $('#app').innerHTML = '<div class="login"><div class="marchio"><div class="logo">Baita Santa Lucia</div><small>caricamento…</small></div></div>';
  DB.ascolta(() => { if (S.utente) ricaricaPresto(); });
  try {
    S.utente = await DB.sessione();
    if (S.utente) await avvioUtente(); else renderLogin();
  } catch (e) { renderLogin(traduciErrore(e)); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();

})();
