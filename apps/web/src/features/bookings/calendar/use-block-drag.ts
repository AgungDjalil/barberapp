/**
 * Dragging booking blocks around the calendar grid.
 *
 * Mouse and pen: press and move past a few pixels to pick a booking up.
 * Touch: a swipe scrolls the calendar as usual; press and hold a booking
 * (HOLD_MS) to pick it up, then drag. While dragging near an edge of the
 * grid, it scrolls so a booking can reach barbers, days and hours that are
 * off screen.
 */
import type { Booking } from "@barberbot/shared";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { edgeScrollDelta, yToMinute, type CalendarColumn, type MinuteRange, type PlacedBooking } from "./layout";

const DRAG_THRESHOLD = 4;
const HOLD_MS = 350;

export interface DragGhost {
  bookingId: string;
  columnKey: string;
  minute: number;
  duration: number;
}

interface DragState {
  booking: Booking;
  duration: number;
  grabOffset: number;
  el: HTMLButtonElement;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  holdTimer: number | undefined;
  target: { column: CalendarColumn; minute: number } | null;
}

export function useBlockDrag({
  columns,
  range,
  onMove,
}: {
  columns: CalendarColumn[];
  range: MinuteRange;
  onMove: (booking: Booking, column: CalendarColumn, minute: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const suppressClick = useRef(false);
  const frame = useRef(0);
  const [ghost, setGhost] = useState<DragGhost | null>(null);

  // The auto-scroll loop and the hold timer outlive a render, so read the latest props through a ref.
  const latest = useRef({ columns, range, onMove });
  useLayoutEffect(() => {
    latest.current = { columns, range, onMove };
  });

  const updateTarget = () => {
    const d = drag.current;
    if (!d?.active) return;
    const el = document.elementFromPoint(d.x, d.y)?.closest<HTMLElement>("[data-column-key]");
    const column = el ? latest.current.columns.find((c) => c.key === el.dataset.columnKey) : undefined;
    if (!el || !column) return;
    const top = d.y - el.getBoundingClientRect().top - d.grabOffset;
    const minute = yToMinute(top, latest.current.range, d.duration);
    d.target = { column, minute };
    setGhost({ bookingId: d.booking.id, columnKey: column.key, minute, duration: d.duration });
  };

  const tick = () => {
    const d = drag.current;
    const scroller = scrollRef.current;
    const corner = cornerRef.current;
    if (!d?.active || !scroller || !corner) {
      frame.current = 0;
      return;
    }
    const box = scroller.getBoundingClientRect();
    const inner = corner.getBoundingClientRect();
    const { dx, dy } = edgeScrollDelta({ x: d.x, y: d.y }, { left: inner.right, top: inner.bottom, right: box.right, bottom: box.bottom });
    if (dx || dy) {
      scroller.scrollBy(dx, dy);
      updateTarget();
    }
    frame.current = requestAnimationFrame(tick);
  };

  const activate = () => {
    const d = drag.current;
    if (!d) return;
    d.active = true;
    if (!d.el.hasPointerCapture(d.pointerId)) d.el.setPointerCapture(d.pointerId);
    updateTarget();
    if (!frame.current) frame.current = requestAnimationFrame(tick);
  };

  const finish = (commit: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    window.clearTimeout(d.holdTimer);
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (d.el.hasPointerCapture(d.pointerId)) d.el.releasePointerCapture(d.pointerId);
    setGhost(null);
    if (!d.active) return;
    suppressClick.current = true;
    if (commit && d.target) latest.current.onMove(d.booking, d.target.column, d.target.minute);
  };

  useEffect(() => {
    // Once a touch drag has started, stop the browser from scrolling the page under the finger.
    // It has to be a non-passive listener; CSS touch-action can't change mid-gesture.
    const onTouchMove = (e: TouchEvent) => {
      if (drag.current?.active && e.cancelable) e.preventDefault();
    };
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.removeEventListener("touchmove", onTouchMove);
      window.clearTimeout(drag.current?.holdTimer);
      cancelAnimationFrame(frame.current);
    };
  }, []);

  const blockHandlers = (placed: PlacedBooking, onClick: () => void) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      suppressClick.current = false;
      const { booking } = placed;
      if (booking.status !== "pending" && booking.status !== "confirmed") return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const touch = e.pointerType === "touch";
      const el = e.currentTarget;
      drag.current = {
        booking,
        duration: placed.durationMinutes,
        grabOffset: e.clientY - el.getBoundingClientRect().top,
        el,
        pointerId: e.pointerId,
        touch,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
        holdTimer: undefined,
        target: null,
      };
      if (touch) {
        drag.current.holdTimer = window.setTimeout(() => {
          navigator.vibrate?.(10);
          activate();
        }, HOLD_MS);
      } else {
        el.setPointerCapture(e.pointerId);
      }
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      const d = drag.current;
      if (!d) return;
      d.x = e.clientX;
      d.y = e.clientY;
      if (!d.active) {
        if (Math.hypot(d.x - d.startX, d.y - d.startY) < DRAG_THRESHOLD) return;
        // A touch that moves before the hold is a swipe: leave it to the browser to scroll.
        if (d.touch) return finish(false);
        activate();
        return;
      }
      updateTarget();
    },
    onPointerUp: () => finish(true),
    onPointerCancel: () => finish(false),
    onContextMenu: (e: MouseEvent<HTMLButtonElement>) => {
      // Android opens a context menu on long press; the long press is how a touch drag starts.
      if (drag.current?.touch) e.preventDefault();
    },
    onClick: () => {
      if (suppressClick.current) {
        suppressClick.current = false;
        return;
      }
      onClick();
    },
  });

  return { scrollRef, cornerRef, ghost, isDragging: () => drag.current?.active ?? false, blockHandlers };
}
