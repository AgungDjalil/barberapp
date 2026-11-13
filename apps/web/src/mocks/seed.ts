/**
 * Seed data, built relative to "now" so the demo always has bookings this
 * week and next. A PRNG seeded by the week keeps it stable within a week.
 */
import type {
  Barber,
  Booking,
  BookingStatus,
  Closure,
  Conversation,
  ConversationStatus,
  Customer,
  DayHours,
  FaqEntry,
  Message,
  MessageSender,
  Service,
  Weekday,
  WeeklyHours,
} from "@barberbot/shared";
import { addDays, addMinutes, shopDateTimeToIso, shopToday, startOfShopWeek, weekdayOf } from "@/lib/time";
import type { MockDb, MockUser } from "./db";
import { DEMO_CREDENTIALS } from "./demo-credentials";
import { geocode } from "./geocode";
import { checkSlot } from "./rules";

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function week(spec: Partial<Record<Weekday, [string, string]>>): WeeklyHours {
  return ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday): DayHours => {
    const hours = spec[weekday];
    return hours
      ? { weekday, open: true, start: hours[0], end: hours[1] }
      : { weekday, open: false, start: "10:00", end: "18:00" };
  });
}

const minutesAgo = (now: Date, minutes: number): string => new Date(now.getTime() - minutes * 60_000).toISOString();

export function createSeed(now: Date = new Date()): MockDb {
  const today = shopToday(now);
  const monday = startOfShopWeek(today);
  const rand = mulberry32(Number(monday.replaceAll("-", "")));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T;

  const users: MockUser[] = [
    { id: "usr_admin", email: DEMO_CREDENTIALS[0].email, password: DEMO_CREDENTIALS[0].password, name: "Alya Rahman", role: "admin" },
    { id: "usr_staff", email: DEMO_CREDENTIALS[1].email, password: DEMO_CREDENTIALS[1].password, name: "Bayu Wicaksono", role: "staff" },
  ];

  const services: Service[] = [
    { id: "svc_haircut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true },
    { id: "svc_haircut_wash", name: "Haircut & Wash", durationMinutes: 60, priceIdr: 95_000, active: true },
    { id: "svc_beard", name: "Beard Trim", durationMinutes: 30, priceIdr: 50_000, active: true },
    { id: "svc_shave", name: "Hot Towel Shave", durationMinutes: 45, priceIdr: 85_000, active: true },
    { id: "svc_kids", name: "Kids Haircut", durationMinutes: 30, priceIdr: 55_000, active: true },
  ];

  const openingHours = week({
    0: ["10:00", "21:00"],
    1: ["10:00", "21:00"],
    2: ["10:00", "21:00"],
    3: ["10:00", "21:00"],
    4: ["10:00", "21:00"],
    5: ["09:00", "21:00"],
    6: ["10:00", "17:00"],
  });

  const barbers: Barber[] = [
    {
      id: "brb_raka",
      name: "Raka Pratama",
      hours: week({ 0: ["10:00", "19:00"], 1: ["10:00", "19:00"], 2: ["10:00", "19:00"], 3: ["10:00", "19:00"], 4: ["10:00", "19:00"], 5: ["09:00", "17:00"] }),
    },
    {
      id: "brb_dimas",
      name: "Dimas Saputra",
      hours: week({ 1: ["12:00", "21:00"], 2: ["12:00", "21:00"], 3: ["12:00", "21:00"], 4: ["12:00", "21:00"], 5: ["12:00", "21:00"], 6: ["10:00", "17:00"] }),
    },
    {
      id: "brb_budi",
      name: "Budi Santoso",
      hours: week({ 0: ["10:00", "18:00"], 2: ["10:00", "18:00"], 3: ["10:00", "18:00"], 4: ["10:00", "18:00"], 5: ["09:00", "15:00"], 6: ["10:00", "17:00"] }),
    },
  ];

  const faq: FaqEntry[] = [
    {
      id: "faq_location",
      question: "Where is the barbershop?",
      answer: "We're at Jl. Kemang Raya No. 18, South Jakarta, next to the bakery. Look for the teal sign.",
      keywords: ["where", "address", "location", "lokasi", "alamat", "dimana", "di mana"],
    },
    {
      id: "faq_parking",
      question: "Is there parking?",
      answer: "Yes. Motorbike parking is in front of the shop and there's car parking for 4 cars at the back. Parking is free for customers.",
      keywords: ["parking", "park", "parkir", "mobil", "motor"],
    },
    {
      id: "faq_payment",
      question: "Which payment methods do you accept?",
      answer: "Cash, debit card and QRIS (GoPay, OVO, DANA, ShopeePay and bank apps).",
      keywords: ["pay", "payment", "qris", "cash", "card", "bayar", "pembayaran", "tunai", "debit"],
    },
    {
      id: "faq_walkin",
      question: "Do you accept walk-ins?",
      answer: "Yes, if a barber is free. Booking on WhatsApp guarantees your slot, so we recommend it on evenings and weekends.",
      keywords: ["walk-in", "walk in", "without booking", "langsung datang", "tanpa booking", "antri", "antre"],
    },
    {
      id: "faq_cancel",
      question: "How do I cancel or reschedule?",
      answer: "Message us here at least 2 hours before your booking and we'll move or cancel it for free.",
      keywords: ["cancel", "reschedule", "change", "batal", "batalkan", "ganti jadwal", "pindah jadwal", "ubah"],
    },
    {
      id: "faq_kids",
      question: "Do you cut children's hair?",
      answer: "Yes. Our Kids Haircut is for children under 12 and takes about 30 minutes.",
      keywords: ["kid", "kids", "child", "children", "anak", "balita"],
    },
    {
      id: "faq_late",
      question: "What happens if I'm late?",
      answer: "We hold your slot for 10 minutes. After that we may need to shorten the service or move you to the next free slot.",
      keywords: ["late", "telat", "terlambat"],
    },
    {
      id: "faq_products",
      question: "Do you sell hair products?",
      answer: "Yes. We sell pomade, clay and beard oil at the counter. Ask your barber which suits your hair.",
      keywords: ["product", "products", "pomade", "wax", "clay", "produk", "minyak rambut", "beard oil"],
    },
  ];

  const customerSeed: [string, string][] = [
    ["Andi Wijaya", "+6281234567801"],
    ["Sarah Collins", "+6281234567802"],
    ["Rizky Hidayat", "+6281234567803"],
    ["Michael Tan", "+6281234567804"],
    ["Dewi Lestari", "+6281234567805"],
    ["Fajar Nugroho", "+6281234567806"],
    ["Kevin Hartono", "+6281234567807"],
    ["Putri Ayu", "+6281234567808"],
    ["Tommy Lee", "+6281234567809"],
    ["Siti Rahmawati", "+6281234567810"],
    ["Agus Setiawan", "+6281234567811"],
    ["Yusuf Maulana", "+6281234567812"],
  ];
  const customers: Customer[] = customerSeed.map(([name, phone], i) => ({
    id: `cus_${String(i + 1).padStart(2, "0")}`,
    name,
    phone,
    createdAt: minutesAgo(now, (60 - i * 3) * 24 * 60),
  }));
  const simulatorCustomer: Customer = {
    id: "cus_simulator",
    name: "Simulator Customer",
    phone: "+6281200000000",
    createdAt: minutesAgo(now, 30 * 24 * 60),
  };

  // ---- bookings: ~2 per day over this week and next, plus extra today ----
  // The demo closure comes first, so no booking is seeded on a closed day.
  const closures: Closure[] = [
    {
      id: "cls_renovation",
      fromDate: addDays(monday, 10),
      toDate: addDays(monday, 10),
      reason: "Shop renovation",
      createdAt: minutesAgo(now, 60),
    },
  ];
  const bookings: Booking[] = [];
  let bookingNo = 0;
  const addBooking = (date: string): void => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const barber = pick(barbers);
      const day = barber.hours[weekdayOf(date)];
      if (!day?.open) continue;
      const service = pick(services);
      const [h = 10] = day.start.split(":").map(Number);
      const [eh = 18] = day.end.split(":").map(Number);
      const startMinutes = (h + Math.floor(rand() * Math.max(1, eh - h - 1))) * 60 + pick([0, 15, 30, 45]);
      const startAt = shopDateTimeToIso(date, startMinutes);
      const err = checkSlot(startAt, { service, barber, openingHours, bookings, closures, now, allowPast: true });
      if (err) continue;
      const endAt = addMinutes(startAt, service.durationMinutes);
      const past = Date.parse(endAt) < now.getTime();
      const r = rand();
      const status: BookingStatus = past
        ? r < 0.88 ? "completed" : "cancelled"
        : r < 0.65 ? "confirmed" : r < 0.93 ? "pending" : "cancelled";
      bookingNo += 1;
      bookings.push({
        id: `bkg_${String(bookingNo).padStart(3, "0")}`,
        customerId: pick(customers).id,
        serviceId: service.id,
        barberId: barber.id,
        startAt,
        endAt,
        status,
        createdAt: minutesAgo(new Date(Math.min(Date.parse(startAt), now.getTime())), Math.floor(rand() * 3 * 24 * 60) + 60),
      });
      return;
    }
  };
  for (let d = 0; d < 14; d++) {
    const date = addDays(monday, d);
    addBooking(date);
    addBooking(date);
    if (date === today) {
      addBooking(date);
      addBooking(date);
    }
  }
  bookings.sort((a, b) => a.startAt.localeCompare(b.startAt));

  // ---- home visits: a few this week and next, so the Routes page has data ----
  const HOME_ADDRESSES = [
    "Jl. Melati XII No. 8, Bangka",
    "Jl. Kenanga Raya No. 21, Bangka",
    "Jl. Cempaka Putih No. 4, Mampang",
    "Jl. Bangka IX No. 15, Bangka",
  ];
  const addHomeBooking = (date: string): void => {
    const address = HOME_ADDRESSES[bookingNo % HOME_ADDRESSES.length] ?? "Jl. Bangka IX No. 15, Bangka";
    const location = geocode(address);
    for (let attempt = 0; attempt < 40; attempt++) {
      const barber = pick(barbers);
      const day = barber.hours[weekdayOf(date)];
      if (!day?.open) continue;
      const service = pick(services);
      const [h = 10] = day.start.split(":").map(Number);
      const [eh = 18] = day.end.split(":").map(Number);
      const startMinutes = (h + Math.floor(rand() * Math.max(1, eh - h - 1))) * 60 + pick([0, 15, 30, 45]);
      const startAt = shopDateTimeToIso(date, startMinutes);
      const err = checkSlot(startAt, { service, barber, openingHours, bookings, closures, now, allowPast: true });
      if (err) continue;
      const endAt = addMinutes(startAt, service.durationMinutes);
      const past = Date.parse(endAt) < now.getTime();
      const r = rand();
      const status: BookingStatus = past ? "completed" : r < 0.7 ? "confirmed" : "pending";
      bookingNo += 1;
      bookings.push({
        id: `bkg_${String(bookingNo).padStart(3, "0")}`,
        customerId: pick(customers).id,
        serviceId: service.id,
        barberId: barber.id,
        startAt,
        endAt,
        status,
        createdAt: minutesAgo(new Date(Math.min(Date.parse(startAt), now.getTime())), Math.floor(rand() * 2 * 24 * 60) + 60),
        visitType: "home",
        address,
        location,
      });
      return;
    }
  };
  addHomeBooking(today);
  addHomeBooking(addDays(monday, 2));
  addHomeBooking(addDays(monday, 3));
  addHomeBooking(addDays(monday, 8));
  bookings.sort((a, b) => a.startAt.localeCompare(b.startAt));

  // ---- conversations ----
  const conversations: Conversation[] = [];
  const messages: Message[] = [];
  type Line = [MessageSender, string];
  const addConversation = (
    customerId: string,
    status: ConversationStatus,
    lastMinutesAgo: number,
    lines: Line[],
    handedOff: boolean,
  ): void => {
    const id = `cnv_${String(conversations.length + 1).padStart(2, "0")}`;
    const gap = 2;
    const firstAt = lastMinutesAgo + (lines.length - 1) * gap;
    let lastCustomerAt: string | null = null;
    let handedOffAt: string | null = null;
    lines.forEach(([sender, text], i) => {
      const sentAt = minutesAgo(now, firstAt - i * gap);
      messages.push({ id: `${id}_m${String(i + 1).padStart(2, "0")}`, conversationId: id, sender, text, sentAt });
      if (sender === "customer") lastCustomerAt = sentAt;
      if (handedOff && handedOffAt === null && (sender === "staff" || i === lines.length - 1)) handedOffAt = sentAt;
    });
    const last = lines[lines.length - 1];
    conversations.push({
      id,
      customerId,
      status,
      lastCustomerMessageAt: lastCustomerAt,
      lastMessagePreview: last ? last[1] : "",
      handedOffAt,
      createdAt: minutesAgo(now, firstAt),
      updatedAt: minutesAgo(now, lastMinutesAgo),
    });
  };

  addConversation("cus_01", "bot", 15, [
    ["customer", "Halo, mau potong rambut besok sore bisa?"],
    ["bot", "Halo Kak Andi! Bisa. Untuk Haircut (45 menit, Rp 75.000) besok sore masih ada slot 16:00, 16:45 dan 17:30. Mau jam berapa?"],
    ["customer", "16:45 ya"],
    ["bot", "Konfirmasi: Haircut besok jam 16:45. Balas YA untuk konfirmasi."],
    ["customer", "Ya"],
    ["bot", "Booking sudah dibuat. Sampai jumpa besok, Kak!"],
  ], false);
  addConversation("cus_02", "human", 6, [
    ["customer", "Hi, do you do hair colouring?"],
    ["bot", "We don't offer colouring yet. Our services are Haircut, Haircut & Wash, Beard Trim, Hot Towel Shave and Kids Haircut. Would you like to talk to our team?"],
    ["customer", "Yes please, I'd like to talk to a human."],
    ["bot", "Sure. I'm handing you over to our team. Someone will reply shortly."],
  ], true);
  addConversation("cus_03", "human", 22, [
    ["customer", "Kak, kemarin saya potong di sini, bagian belakangnya kurang rapi. Bisa dirapikan?"],
    ["bot", "Mohon maaf atas ketidaknyamanannya, Kak Rizky. Mau saya sambungkan ke admin?"],
    ["customer", "Iya, admin tolong ya"],
    ["bot", "Baik, saya sambungkan ke admin. Mohon tunggu sebentar."],
  ], true);
  addConversation("cus_04", "bot", 125, [
    ["customer", "Is there parking near the shop?"],
    ["bot", "Yes. Motorbike parking is in front of the shop and there's car parking for 4 cars at the back. Parking is free for customers."],
    ["customer", "Great, thanks!"],
    ["bot", "You're welcome! Message me any time if you'd like to book."],
  ], false);
  addConversation("cus_05", "bot", 30 * 60, [
    ["customer", "Apakah bisa potong rambut anak umur 5 tahun?"],
    ["bot", "Bisa, Kak. Kids Haircut untuk anak di bawah 12 tahun, sekitar 30 menit, Rp 55.000."],
    ["customer", "Oke, nanti saya kabari lagi ya"],
    ["bot", "Siap, Kak Dewi. Kabari saja kalau mau booking."],
  ], false);
  addConversation("cus_06", "bot", 190, [
    ["customer", "Daftar harga dong"],
    ["bot", "Ini daftar layanan kami:\n• Haircut, 45 menit, Rp 75.000\n• Haircut & Wash, 60 menit, Rp 95.000\n• Beard Trim, 30 menit, Rp 50.000\n• Hot Towel Shave, 45 menit, Rp 85.000\n• Kids Haircut, 30 menit, Rp 55.000"],
    ["customer", "Makasih"],
  ], false);
  addConversation("cus_07", "bot", 50, [
    ["customer", "Do you have anything free on Saturday morning for a beard trim?"],
    ["bot", "On Saturday morning I can offer a Beard Trim at 09:00, 09:30 or 10:15. Which time works for you?"],
  ], false);
  addConversation("cus_08", "closed", 2 * 24 * 60, [
    ["customer", "Kak, booking saya hari Jumat bisa dipindah ke Sabtu?"],
    ["bot", "Untuk pindah jadwal saya sambungkan ke admin ya, Kak."],
    ["staff", "Halo Kak Putri, sudah saya pindahkan ke Sabtu jam 10:00 dengan Raka ya."],
    ["customer", "Terima kasih banyak!"],
    ["staff", "Sama-sama, Kak. Sampai ketemu Sabtu."],
  ], true);
  addConversation("cus_09", "closed", 4 * 24 * 60, [
    ["customer", "I need to cancel my booking tomorrow, sorry."],
    ["bot", "No problem, Tommy. Your Haircut tomorrow at 14:00 is cancelled. Hope to see you another time!"],
    ["customer", "Thanks"],
  ], false);
  addConversation("cus_10", "closed", 6 * 24 * 60, [
    ["customer", "Bisa bayar pakai QRIS?"],
    ["bot", "Bisa, Kak. Kami terima tunai, kartu debit dan QRIS."],
    ["customer", "Kalau transfer bank bisa? Mau bicara dengan admin"],
    ["bot", "Baik, saya sambungkan ke admin."],
    ["staff", "Halo Kak Siti, bisa transfer ke BCA atas nama BarberBot Kemang. Nomor rekening kami kirim saat di kasir ya."],
    ["customer", "Oke siap, makasih kak"],
  ], true);

  return {
    version: 2,
    seededForWeek: monday,
    users,
    services,
    barbers,
    faq,
    openingHours,
    customers: [...customers, simulatorCustomer],
    bookings,
    closures,
    conversations,
    messages,
    simulatorCustomerId: simulatorCustomer.id,
  };
}
