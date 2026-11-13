import type { Conversation } from "@barberbot/shared";
import { describe, expect, it } from "vitest";
import { shopDateTimeToIso } from "@/lib/time";
import { parseDate, parseTime, runAgent } from "./agent";
import { geocode } from "./geocode";
import { createSeed } from "./seed";
import { setDb } from "./store";

// Monday 2026-11-16, 08:00 WIB: the whole week ahead is bookable.
const NOW = new Date(shopDateTimeToIso("2026-11-16", "08:00"));

function setup() {
  const db = createSeed(NOW);
  // A clean diary keeps the test independent of random seed bookings.
  db.bookings = [];
  setDb(db);
  const conversation: Conversation = {
    id: "cnv_sim",
    customerId: db.simulatorCustomerId,
    status: "bot",
    lastCustomerMessageAt: null,
    lastMessagePreview: "",
    handedOffAt: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  };
  db.conversations.push(conversation);
  return { db, conversation };
}

describe("parsers", () => {
  it("reads dates in English and Indonesian", () => {
    expect(parseDate("besok ya", NOW)).toBe("2026-11-17");
    expect(parseDate("tomorrow please", NOW)).toBe("2026-11-17");
    expect(parseDate("hari sabtu", NOW)).toBe("2026-11-21");
    expect(parseDate("on 20/11", NOW)).toBe("2026-11-20");
  });

  it("reads times", () => {
    expect(parseTime("16:45")).toBe(16 * 60 + 45);
    expect(parseTime("jam 4 sore")).toBe(16 * 60);
    expect(parseTime("at 11")).toBe(11 * 60);
    expect(parseTime("jam 4")).toBe(16 * 60);
    expect(parseTime("hello")).toBeUndefined();
  });
});

describe("runAgent", () => {
  it("lists services when asked for prices", () => {
    const { db, conversation } = setup();
    const result = runAgent(db, conversation, "Daftar harga dong", NOW);
    expect(result.replies[0]).toContain("Haircut, 45 menit");
  });

  it("answers FAQ entries by keyword", () => {
    const { db, conversation } = setup();
    expect(runAgent(db, conversation, "Is there parking?", NOW).replies[0]).toContain("parking");
  });

  it("offers free times, asks to confirm, then books as pending", () => {
    const { db, conversation } = setup();
    const offer = runAgent(db, conversation, "Mau potong rambut besok dengan Raka", NOW);
    expect(offer.replies[0]).toContain("Jam kosong");
    expect(offer.replies[0]).toContain("10:00");

    const confirm = runAgent(db, conversation, "jam 10:00", NOW);
    expect(confirm.replies[0]).toContain("Balas YA");
    expect(db.bookings).toHaveLength(0);

    const done = runAgent(db, conversation, "ya", NOW);
    expect(done.booking).not.toBeNull();
    expect(done.booking?.status).toBe("pending");
    expect(done.booking?.barberId).toBe("brb_raka");
    expect(done.booking?.startAt).toBe(shopDateTimeToIso("2026-11-17", "10:00"));
    expect(db.bookings).toHaveLength(1);
  });

  it("refuses a time that is not free", () => {
    const { db, conversation } = setup();
    runAgent(db, conversation, "book a haircut tomorrow with Raka", NOW);
    expect(runAgent(db, conversation, "at 20:00", NOW).replies[0]).toContain("isn't free");
  });

  it("does not book when the customer says no", () => {
    const { db, conversation } = setup();
    runAgent(db, conversation, "book a beard trim tomorrow", NOW);
    runAgent(db, conversation, "12:00", NOW);
    const result = runAgent(db, conversation, "no", NOW);
    expect(result.booking).toBeNull();
    expect(db.bookings).toHaveLength(0);
  });

  it("hands off on 'human' or 'admin'", () => {
    const { db, conversation } = setup();
    expect(runAgent(db, conversation, "I want to talk to a human", NOW).handoff).toBe(true);
    expect(runAgent(db, conversation, "admin tolong", NOW).handoff).toBe(true);
  });
});

describe("runAgent: home service", () => {
  it("asks for the address when the customer wants a home service", () => {
    const { db, conversation } = setup();
    const result = runAgent(db, conversation, "Mau potong rambut, tapi ke rumah ya", NOW);
    expect(result.replies[0]).toMatch(/alamat|address/i);
    expect(result.booking).toBeNull();
    expect(db.bookings).toHaveLength(0);
  });

  it("collects the address, then offers slots", () => {
    const { db, conversation } = setup();
    runAgent(db, conversation, "Book a haircut at my place", NOW);
    const next = runAgent(db, conversation, "Jl. Melati XII No. 8, Bangka", NOW);
    expect(next.replies.join(" ")).toMatch(/Free times|Jam kosong/);
  });

  it("books a home visit with address and geocoded location on yes", () => {
    const { db, conversation } = setup();
    runAgent(db, conversation, "I want a haircut at home tomorrow at 2pm", NOW);
    runAgent(db, conversation, "Jl. Kenanga Raya No. 21", NOW);
    const offer = runAgent(db, conversation, "14:00", NOW);
    expect(offer.replies.join(" ")).toMatch(/confirm|Konfirmasi/);
    const done = runAgent(db, conversation, "yes", NOW);
    expect(done.booking?.visitType).toBe("home");
    expect(done.booking?.address).toBe("Jl. Kenanga Raya No. 21");
    expect(done.booking?.location).toEqual(geocode("Jl. Kenanga Raya No. 21"));
    expect(done.replies[0]).toMatch(/come to|akan datang ke/);
    expect(db.bookings).toHaveLength(1);
  });

  it("still hands off when the user types human during the address step", () => {
    const { db, conversation } = setup();
    runAgent(db, conversation, "haircut at my place please", NOW);
    const result = runAgent(db, conversation, "human", NOW);
    expect(result.handoff).toBe(true);
  });

  it("does not swallow info or booking messages as the address, and re-asks before booking", () => {
    const { db, conversation } = setup();
    runAgent(db, conversation, "Book a haircut at my place tomorrow", NOW); // asks for the address
    const info = runAgent(db, conversation, "Daftar harga dong", NOW); // not an address
    expect(info.replies[0]).toContain("Haircut");
    const confirm = runAgent(db, conversation, "book tomorrow at 2pm", NOW); // booking attempt, not an address
    expect(confirm.replies.join(" ")).toMatch(/confirm|Konfirmasi/);
    const askAgain = runAgent(db, conversation, "yes", NOW); // no address yet -> ask, don't book
    expect(askAgain.replies[0]).toMatch(/alamat|address/i);
    expect(db.bookings).toHaveLength(0);
    const reconfirm = runAgent(db, conversation, "Jl. Kenanga Raya No. 21", NOW);
    expect(reconfirm.replies.join(" ")).toMatch(/confirm|Konfirmasi/);
    const done = runAgent(db, conversation, "yes", NOW);
    expect(done.booking?.visitType).toBe("home");
    expect(done.booking?.address).toBe("Jl. Kenanga Raya No. 21");
  });
});
