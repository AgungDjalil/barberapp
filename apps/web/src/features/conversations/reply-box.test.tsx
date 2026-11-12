import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReplyBox } from "./reply-box";

const NOW = new Date("2026-11-12T10:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

describe("ReplyBox", () => {
  it("sends the trimmed text on Enter and clears the box", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<ReplyBox conversation={{ status: "human", lastCustomerMessageAt: hoursAgo(1) }} onSend={onSend} now={NOW} />);

    const box = screen.getByLabelText("Reply to customer");
    await user.type(box, "  Halo Kak, sudah kami cek  {Enter}");

    expect(onSend).toHaveBeenCalledWith("Halo Kak, sudah kami cek");
    expect(box).toHaveValue("");
  });

  it("adds a new line on Shift+Enter instead of sending", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<ReplyBox conversation={{ status: "human", lastCustomerMessageAt: hoursAgo(1) }} onSend={onSend} now={NOW} />);

    await user.type(screen.getByLabelText("Reply to customer"), "line one{Shift>}{Enter}{/Shift}line two");

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Reply to customer")).toHaveValue("line one\nline two");
  });

  it("is disabled and explains why when the customer wrote more than 24 hours ago", () => {
    render(<ReplyBox conversation={{ status: "human", lastCustomerMessageAt: hoursAgo(25) }} onSend={vi.fn()} now={NOW} />);

    expect(screen.getByLabelText("Reply to customer")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send reply" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("more than 24 hours ago");
    expect(screen.getByLabelText("Reply to customer")).toHaveAccessibleDescription(/WhatsApp only allows/);
  });

  it("stays enabled just inside the 24-hour window", () => {
    render(<ReplyBox conversation={{ status: "human", lastCustomerMessageAt: hoursAgo(23.9) }} onSend={vi.fn()} now={NOW} />);
    expect(screen.getByLabelText("Reply to customer")).toBeEnabled();
  });

  it("asks staff to take over while the bot has the chat", () => {
    render(<ReplyBox conversation={{ status: "bot", lastCustomerMessageAt: hoursAgo(1) }} onSend={vi.fn()} now={NOW} />);
    expect(screen.getByLabelText("Reply to customer")).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Take over to reply");
  });

  it("keeps the draft when sending fails", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockRejectedValue(new Error("offline"));
    render(<ReplyBox conversation={{ status: "human", lastCustomerMessageAt: hoursAgo(1) }} onSend={onSend} now={NOW} />);

    await user.type(screen.getByLabelText("Reply to customer"), "Hello");
    await user.click(screen.getByRole("button", { name: "Send reply" }));

    expect(onSend).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Reply to customer")).toHaveValue("Hello");
  });
});
