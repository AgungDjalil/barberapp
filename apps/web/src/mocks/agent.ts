/**
 * The scripted fake agent behind the Simulator (mock mode only).
 * Keyword matching in English and Indonesian against the mock store: it lists
 * services and opening hours, answers FAQ entries, offers free slots, books
 * after a yes, and hands off to a human on "human" or "admin".
 */
import {
  SHOP_TIMEZONE,
  type AvailabilitySlot,
  type Booking,
  type Conversation,
  type ID,
  type ISODate,
  type ISODateTime,
  type Service,
} from "@barberbot/shared";
import { formatDuration, formatIdr, formatTime } from "@/lib/format";
import { summarizeHours } from "@/lib/hours";
import { addDays, shopToday, toShopParts, weekdayOf } from "@/lib/time";
import { geocode } from "./geocode";
import type { MockDb } from "./db";
import { createBooking } from "./ops";
import { availableSlots } from "./rules";

type Lang = "en" | "id";

export interface AgentState {
  lang: Lang;
  step: "idle" | "service" | "time" | "confirm";
  /** Set when the customer wants the barber to come to them. */
  home?: { address?: string } | undefined;
  serviceId?: ID | undefined;
  barberId?: ID | undefined;
  date?: ISODate | undefined;
  /** Slot waiting for the customer's yes. */
  slot?: AvailabilitySlot | undefined;
  /** Slots offered in the last message. */
  offered?: AvailabilitySlot[] | undefined;
}

export interface AgentResult {
  replies: string[];
  booking: Booking | null;
  handoff: boolean;
}

const ID_WORDS = [
  "halo", "mau", "bisa", "kak", "besok", "hari", "jam", "berapa", "harga", "dong", "saya", "ya", "tidak", "gak",
  "nggak", "ada", "kapan", "buka", "potong", "rambut", "makasih", "terima", "lusa", "layanan", "jadwal", "kosong",
  "pagi", "siang", "sore", "malam", "tolong", "apakah", "boleh", "minta", "dengan", "aja", "iya", "oke",
];

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean);
const has = (text: string, list: readonly string[]) => {
  const w = new Set(words(text));
  return list.some((k) => (k.includes(" ") ? text.toLowerCase().includes(k) : w.has(k)));
};

function detectLang(text: string, fallback: Lang): Lang {
  const w = words(text);
  if (w.some((x) => ID_WORDS.includes(x))) return "id";
  if (w.some((x) => ["hi", "hello", "please", "book", "price", "tomorrow", "today", "what", "when", "yes", "thanks"].includes(x)))
    return "en";
  return fallback;
}

const HANDOFF = ["human", "admin", "manusia", "staff", "cs"];
const YES = ["yes", "ya", "iya", "y", "ok", "oke", "okay", "sure", "confirm", "betul", "benar", "boleh", "jadi", "setuju"];
const NO = ["no", "tidak", "gak", "nggak", "ga", "enggak", "batal", "cancel", "jangan", "nope"];
/** "No." is standard street-number shorthand in addresses, so the bare word is not a refusal in the address step. */
const REFUSALS = NO.filter((w) => w !== "no");
const BOOK = [
  "book", "booking", "reserve", "appointment", "slot", "slots", "available", "free", "kosong", "jadwal", "potong",
  "cut", "haircut", "pesan", "reservasi", "cukur", "shave", "trim", "beard", "wash", "kids", "anak", "jenggot",
];
const SERVICES_WORDS = ["price", "prices", "harga", "service", "services", "layanan", "menu", "list", "daftar", "pricelist", "biaya", "tarif"];
const HOURS_WORDS = ["open", "opening", "hours", "close", "closing", "buka", "tutup", "jam buka", "jam operasional"];
const GREETING = ["hi", "hello", "hey", "halo", "hai", "pagi", "siang", "sore", "malam", "assalamualaikum", "permisi"];
const THANKS = ["thanks", "thank", "makasih", "terima kasih", "thx"];
const HOME_WORDS = [
  "home service", "home visit", "come to my", "at my place", "my house", "to my home", "home",
  "ke rumah", "kerumah", "di rumah", "ke tempat saya", "ke tempatku", "panggil ke",
];

const SERVICE_SYNONYMS: [string, string[]][] = [
  ["wash", ["wash", "cuci", "keramas"]],
  ["beard", ["beard", "jenggot", "brewok"]],
  ["shave", ["shave", "cukur", "towel"]],
  ["kids", ["kid", "kids", "anak", "child", "children"]],
  ["haircut", ["haircut", "potong", "cut", "pangkas", "rambut"]],
];

function findService(text: string, services: Service[]): Service | undefined {
  const lower = text.toLowerCase();
  const active = services.filter((s) => s.active);
  const exact = [...active].sort((a, b) => b.name.length - a.name.length).find((s) => lower.includes(s.name.toLowerCase()));
  if (exact) return exact;
  for (const [canonical, synonyms] of SERVICE_SYNONYMS) {
    if (has(text, synonyms)) {
      const match = active.find((s) => s.name.toLowerCase().includes(canonical));
      if (match) return match;
    }
  }
  return undefined;
}

const WEEKDAY_WORDS: [number, string[]][] = [
  [0, ["monday", "mon", "senin"]],
  [1, ["tuesday", "tue", "selasa"]],
  [2, ["wednesday", "wed", "rabu"]],
  [3, ["thursday", "thu", "kamis"]],
  [4, ["friday", "fri", "jumat", "jum'at"]],
  [5, ["saturday", "sat", "sabtu"]],
  [6, ["sunday", "sun", "minggu"]],
];

export function parseDate(text: string, now: Date): ISODate | undefined {
  const today = shopToday(now);
  if (has(text, ["today", "hari ini", "sekarang", "nanti"])) return today;
  if (has(text, ["lusa", "day after tomorrow"])) return addDays(today, 2);
  if (has(text, ["tomorrow", "besok"])) return addDays(today, 1);
  for (const [weekday, names] of WEEKDAY_WORDS) {
    if (has(text, names)) {
      const diff = (weekday - weekdayOf(today) + 7) % 7;
      return addDays(today, diff);
    }
  }
  const m = /\b(\d{1,2})[/-](\d{1,2})\b/.exec(text);
  if (m) {
    const [y] = today.split("-");
    const date = `${y}-${m[2]?.padStart(2, "0")}-${m[1]?.padStart(2, "0")}`;
    return date < today ? `${Number(y) + 1}${date.slice(4)}` : date;
  }
  return undefined;
}

/** Minutes since midnight, or undefined. "16:45", "16.45", "jam 4 sore", "4pm". */
export function parseTime(text: string): number | undefined {
  const lower = text.toLowerCase();
  let hour: number | undefined;
  let minute = 0;
  const hm = /\b(\d{1,2})[:.](\d{2})\b/.exec(lower);
  const pm = /\b(pm|sore|malam)\b/.test(lower) || /\d\s*pm\b/.test(lower);
  const am = /\b(am|pagi)\b/.test(lower) || /\d\s*am\b/.test(lower);
  if (hm) {
    hour = Number(hm[1]);
    minute = Number(hm[2]);
  } else {
    const h = /\b(?:jam|pukul|at)\s*(\d{1,2})\b/.exec(lower) ?? /\b(\d{1,2})\s*(?:am|pm)\b/.exec(lower);
    if (h) hour = Number(h[1]);
  }
  if (hour === undefined || hour > 23 || minute > 59) return undefined;
  if (pm && hour < 12) hour += 12;
  // The shop never opens before 09:00, so "jam 4" means 16:00.
  if (!pm && !am && hour < 9) hour += 12;
  return hour * 60 + minute;
}

function longDate(iso: ISODateTime, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-GB", {
    timeZone: SHOP_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

const t = (lang: Lang, en: string, id: string) => (lang === "id" ? id : en);

function servicesList(db: MockDb, lang: Lang): string {
  const lines = db.services
    .filter((s) => s.active)
    .map((s) => `• ${s.name}, ${lang === "id" ? `${s.durationMinutes} menit` : formatDuration(s.durationMinutes)}, ${formatIdr(s.priceIdr)}`);
  return `${t(lang, "Here are our services:", "Ini layanan kami:")}\n${lines.join("\n")}`;
}

function barberName(db: MockDb, id: ID): string {
  return db.barbers.find((b) => b.id === id)?.name.split(" ")[0] ?? "";
}

function findSlots(db: MockDb, state: AgentState, now: Date): { date: ISODate; slots: AvailabilitySlot[] } | null {
  const service = db.services.find((s) => s.id === state.serviceId);
  if (!service) return null;
  const barbers = state.barberId ? db.barbers.filter((b) => b.id === state.barberId) : db.barbers;
  const dates = state.date ? [state.date] : Array.from({ length: 7 }, (_, i) => addDays(shopToday(now), i));
  for (const date of dates) {
    const slots = availableSlots(date, { service, barbers, openingHours: db.openingHours, bookings: db.bookings, closures: db.closures, now });
    if (slots.length > 0 || state.date) return { date, slots };
  }
  return null;
}

/** Up to 6 distinct start times, spread across the day. */
function pickOffer(slots: AvailabilitySlot[]): AvailabilitySlot[] {
  const byTime = new Map<string, AvailabilitySlot>();
  for (const s of slots) if (!byTime.has(s.startAt)) byTime.set(s.startAt, s);
  const unique = [...byTime.values()];
  if (unique.length <= 6) return unique;
  const step = (unique.length - 1) / 5;
  return Array.from({ length: 6 }, (_, i) => unique[Math.round(i * step)]).filter((s): s is AvailabilitySlot => !!s);
}

function offerSlots(db: MockDb, state: AgentState, now: Date): string {
  const lang = state.lang;
  const service = db.services.find((s) => s.id === state.serviceId);
  const found = findSlots(db, state, now);
  if (!service || !found) {
    state.step = "idle";
    return t(lang, "Sorry, I couldn't find a free time in the next 7 days. Type 'human' to ask our team.", "Maaf, tidak ada jadwal kosong 7 hari ke depan. Ketik 'admin' untuk bicara dengan tim kami.");
  }
  if (found.slots.length === 0) {
    state.date = undefined;
    return t(
      lang,
      `There's nothing free for ${service.name} on ${longDate(found.date + "T05:00:00.000Z", lang)}. Try another day, e.g. "tomorrow" or "Saturday".`,
      `Untuk ${service.name} di hari ${longDate(found.date + "T05:00:00.000Z", lang)} sudah penuh. Coba hari lain, misalnya "besok" atau "Sabtu".`,
    );
  }
  state.date = found.date;
  state.offered = pickOffer(found.slots);
  state.step = "time";
  const times = state.offered.map((s) => (state.barberId ? formatTime(s.startAt) : `${formatTime(s.startAt)} (${barberName(db, s.barberId)})`));
  const day = longDate(found.slots[0]?.startAt ?? found.date, lang);
  return t(
    lang,
    `${service.name} (${formatDuration(service.durationMinutes)}, ${formatIdr(service.priceIdr)}) on ${day}. Free times: ${times.join(", ")}. Which time would you like?`,
    `${service.name} (${service.durationMinutes} menit, ${formatIdr(service.priceIdr)}) hari ${day}. Jam kosong: ${times.join(", ")}. Mau jam berapa?`,
  );
}

function askConfirm(db: MockDb, state: AgentState): string {
  const lang = state.lang;
  const slot = state.slot;
  const service = db.services.find((s) => s.id === state.serviceId);
  if (!slot || !service) return "";
  state.step = "confirm";
  return t(
    lang,
    `Please confirm: ${service.name} with ${barberName(db, slot.barberId)} on ${longDate(slot.startAt, lang)} at ${formatTime(slot.startAt)} (${formatIdr(service.priceIdr)}). Reply YES to book or NO to cancel.`,
    `Konfirmasi: ${service.name} dengan ${barberName(db, slot.barberId)}, ${longDate(slot.startAt, lang)} jam ${formatTime(slot.startAt)} (${formatIdr(service.priceIdr)}). Balas YA untuk booking atau TIDAK untuk batal.`,
  );
}

function chooseTime(db: MockDb, state: AgentState, text: string, now: Date): string | null {
  const minutes = parseTime(text);
  if (minutes === undefined || !state.date) return null;
  const found = findSlots(db, state, now);
  const slot = found?.slots.find((s) => toShopParts(s.startAt).minutes === minutes);
  if (!slot) {
    const offered = (state.offered ?? []).map((s) => formatTime(s.startAt)).join(", ");
    return t(
      state.lang,
      `Sorry, that time isn't free. Free times: ${offered}.`,
      `Maaf, jam itu tidak tersedia. Jam kosong: ${offered}.`,
    );
  }
  state.slot = slot;
  return askConfirm(db, state);
}

function matchFaq(db: MockDb, text: string): string | undefined {
  return db.faq.find((f) => has(text, f.keywords.map((k) => k.toLowerCase())))?.answer;
}

export function runAgent(db: MockDb, conversation: Conversation, text: string, now: Date): AgentResult {
  db.agentStates ??= {};
  const prev = db.agentStates[conversation.id] ?? { lang: "en", step: "idle" };
  const state: AgentState = { ...prev, lang: detectLang(text, prev.lang) };
  db.agentStates[conversation.id] = state;
  const lang = state.lang;
  const reply = (...replies: string[]): AgentResult => ({ replies, booking: null, handoff: false });

  // 1. Hand-off always wins.
  if (has(text, HANDOFF)) {
    db.agentStates[conversation.id] = { lang, step: "idle" };
    return {
      replies: [t(lang, "Sure. I'm handing you over to our team. Someone will reply here shortly.", "Baik, saya sambungkan ke admin. Mohon tunggu sebentar, tim kami akan membalas di sini.")],
      booking: null,
      handoff: true,
    };
  }

  // 1b. Collecting the home-service address. The message here IS the address —
  // unless it is an info request or a new booking attempt, which are answered
  // normally and leave the address question open. After storing, fall through
  // to the booking flow.
  if (state.home && state.home.address === undefined) {
    const notAnAddress =
      has(text, SERVICES_WORDS) ||
      has(text, HOURS_WORDS) ||
      has(text, GREETING) ||
      has(text, THANKS) ||
      has(text, BOOK) ||
      has(text, YES) ||
      has(text, REFUSALS) ||
      parseTime(text) !== undefined ||
      parseDate(text, now) !== undefined;
    if (!notAnAddress) {
      state.home.address = text.trim();
      if (state.step === "confirm" && state.slot && state.serviceId) return reply(askConfirm(db, state));
      if (state.serviceId) return reply(offerSlots(db, state, now));
      state.step = "service";
      return reply(t(lang, "Which service would you like?", "Mau layanan yang mana?"), servicesList(db, lang));
    }
  }

  // 2. Waiting for a yes or no.
  if (state.step === "confirm" && state.slot && state.serviceId) {
    if (has(text, YES)) {
      if (state.home && state.home.address === undefined) {
        return reply(t(lang, "One more thing — what's the address for the home visit?", "Satu lagi — alamat untuk kunjungan ke rumah?"));
      }
      const visit = state.home?.address
        ? { address: state.home.address, location: geocode(state.home.address) }
        : undefined;
      const result = createBooking(
        db,
        { customerId: conversation.customerId, serviceId: state.serviceId, barberId: state.slot.barberId, startAt: state.slot.startAt },
        { status: "pending", now, visit },
      );
      if (!result.ok) {
        state.step = "idle";
        state.slot = undefined;
        return reply(t(lang, `Sorry, that slot was just taken. ${offerSlots(db, state, now)}`, `Maaf, slot itu baru saja terisi. ${offerSlots(db, state, now)}`));
      }
      const booking = result.value;
      db.agentStates[conversation.id] = { lang, step: "idle" };
      return {
        replies: [
          visit
            ? t(
                lang,
                `Booked! ${longDate(booking.startAt, lang)} at ${formatTime(booking.startAt)}. ${barberName(db, booking.barberId)} will come to ${booking.address}. Our team will confirm shortly.`,
                `Booking dibuat! ${longDate(booking.startAt, lang)} jam ${formatTime(booking.startAt)}. ${barberName(db, booking.barberId)} akan datang ke ${booking.address}. Tim kami akan segera mengonfirmasi.`,
              )
            : t(
                lang,
                `Booked! ${longDate(booking.startAt, lang)} at ${formatTime(booking.startAt)} with ${barberName(db, booking.barberId)}. Our team will confirm it shortly. See you then!`,
                `Booking dibuat! ${longDate(booking.startAt, lang)} jam ${formatTime(booking.startAt)} dengan ${barberName(db, booking.barberId)}. Tim kami akan segera mengonfirmasi. Sampai jumpa!`,
              ),
        ],
        booking,
        handoff: false,
      };
    }
    if (has(text, NO)) {
      db.agentStates[conversation.id] = { lang, step: "idle" };
      return reply(t(lang, "No problem, nothing was booked. Anything else I can help with?", "Oke, tidak jadi booking. Ada lagi yang bisa dibantu?"));
    }
    const changed = chooseTime(db, state, text, now);
    if (changed) return reply(changed);
    return reply(t(lang, "Reply YES to book or NO to cancel.", "Balas YA untuk booking atau TIDAK untuk batal."));
  }

  // 3. Booking details from this message.
  const service = findService(text, db.services);
  const date = parseDate(text, now);
  const barber = db.barbers.find((b) => has(text, [b.name.split(" ")[0]?.toLowerCase() ?? ""]));
  if (service) state.serviceId = service.id;
  if (date) state.date = date;
  if (barber) state.barberId = barber.id;

  // 4. Waiting for a time.
  if (state.step === "time" && !service && !date && !barber) {
    const chosen = chooseTime(db, state, text, now);
    if (chosen) return reply(chosen);
  }

  const wantsBooking = state.step !== "idle" || has(text, BOOK) || Boolean(service);
  if (wantsBooking && !has(text, SERVICES_WORDS)) {
    if (has(text, HOME_WORDS) && !state.home) {
      state.home = {};
      return reply(t(lang, "Sure, we can come to you. What's the address?", "Bisa Kak, kami bisa datang ke tempat Kakak. Alamatnya di mana?"));
    }
    if (!state.serviceId) {
      state.step = "service";
      return reply(t(lang, "Which service would you like?", "Mau layanan yang mana?"), servicesList(db, lang));
    }
    if (parseTime(text) !== undefined && state.date) {
      const offer = offerSlots(db, state, now);
      const chosen = chooseTime(db, state, text, now);
      return reply(chosen ?? offer);
    }
    return reply(offerSlots(db, state, now));
  }

  // 5. Information.
  if (has(text, SERVICES_WORDS)) return reply(servicesList(db, lang));
  if (has(text, HOURS_WORDS)) {
    return reply(t(lang, `We're open ${summarizeHours(db.openingHours)} (WIB).`, `Kami buka ${summarizeHours(db.openingHours)} (WIB).`));
  }
  const faq = matchFaq(db, text);
  if (faq) return reply(faq);
  if (has(text, GREETING)) {
    return reply(
      t(
        lang,
        "Hi! I'm the BarberBot assistant. I can show prices and opening hours, check free times and book for you. What would you like?",
        "Halo Kak! Saya asisten BarberBot. Saya bisa info harga, jam buka, cek jadwal kosong, dan bantu booking. Ada yang bisa dibantu?",
      ),
    );
  }
  if (has(text, THANKS)) {
    return reply(t(lang, "You're welcome!", "Sama-sama, Kak!"));
  }
  return reply(
    t(
      lang,
      "Sorry, I didn't catch that. I can show prices, opening hours or free times, or book a service. Type 'human' to talk to our team.",
      "Maaf, saya belum paham. Saya bisa info harga, jam buka, jadwal kosong, atau bantu booking. Ketik 'admin' untuk bicara dengan tim kami.",
    ),
  );
}
