import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { queryKeys } from "@/api/query-keys";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { barbersApi, servicesApi } from "@/features/catalog/queries";
import { useBookings, useCustomers } from "@/features/bookings/queries";
import { formatTime } from "@/lib/format";
import { createRouteMap, type RouteMap } from "@/lib/map";
import { fetchRouteGeometry } from "@/lib/osrm";
import { shopToday } from "@/lib/time";

export function RoutesPage() {
  const queryClient = useQueryClient();
  const barbers = barbersApi.useList();
  const services = servicesApi.useList();
  const customers = useCustomers();
  const [date, setDate] = useState(shopToday());
  const [barberId, setBarberId] = useState("");
  const pickedId = barberId || (barbers.data?.[0]?.id ?? "");

  const query = useBookings({ from: date, to: date });
  const visits = useMemo(
    () =>
      (query.data ?? [])
        .filter((b) => b.visitType === "home" && b.status !== "cancelled" && b.barberId === pickedId)
        .sort((a, b) => a.startAt.localeCompare(b.startAt)),
    [query.data, pickedId],
  );

  // The map host only exists once every query has loaded, so rebuild when that flips.
  const loaded = !(barbers.isPending || services.isPending || customers.isPending || query.isPending);
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<RouteMap | null>(null);
  const [mapReady, setMapReady] = useState(false);

  // Creation is async, so chain each build behind the previous one: Leaflet
  // refuses to init a container that a not-yet-destroyed map still owns.
  const pending = useRef<Promise<void>>(Promise.resolve());

  // New date or barber: rebuild the map around the day's visits.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !loaded || visits.length === 0) return;
    let alive = true;
    setMapReady(false);
    pending.current = pending.current
      .then(async () => {
        if (!alive) return;
        const map = await createRouteMap(host);
        if (!alive) {
          map.destroy();
          return;
        }
        mapRef.current = map;
        setMapReady(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      mapRef.current?.destroy();
      mapRef.current = null;
    };
  }, [visits, loaded]);

  // Pin markers once the map exists; draw the route when there are two or more stops.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const points = visits.map((v) => v.location).filter((p): p is NonNullable<typeof p> => Boolean(p));
    for (const [i, b] of visits.entries()) {
      const point = points[i];
      if (!point) continue;
      map.addMarker(point, `${formatTime(b.startAt)} · ${(b.address ?? "").split(",")[0]}`);
    }
    map.fit();
    if (points.length >= 2) {
      void fetchRouteGeometry(points).then(
        (route) => {
          if (!route) map.addStraightSegments(points);
          else map.addPolyline(route);
        },
        () => map.addStraightSegments(points),
      );
    }
  }, [visits, mapReady]);

  if (barbers.isPending || services.isPending || customers.isPending || query.isPending) {
    return <LoadingState label="Loading routes" rows={5} />;
  }
  if (barbers.isError || services.isError || customers.isError || query.isError) {
    return (
      <>
        <PageHeader title="Routes" description="Home visits for the day, in visiting order." />
        <ErrorState
          error={barbers.error ?? services.error ?? customers.error ?? query.error}
          onRetry={() => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.customers() });
            void barbers.refetch();
            void services.refetch();
            void query.refetch();
          }}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Routes" description="Home visits for the day, in visiting order." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="routes-date" className="text-sm font-medium">
            Date
          </label>
          <Input
            id="routes-date"
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-40 tabular-nums"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="routes-barber" className="text-sm font-medium">
            Barber
          </label>
          <Select value={pickedId} onValueChange={setBarberId}>
            <SelectTrigger id="routes-barber" aria-label="Barber" className="w-48">
              <SelectValue placeholder="Pick a barber" />
            </SelectTrigger>
            <SelectContent>
              {barbers.data.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {visits.length === 0 ? (
        <EmptyState
          title="No home visits on this day."
          description="Home visits appear when customers ask the bot for a home service."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_minmax(0,20rem)]">
          <div ref={hostRef} aria-label="Home visit map" className="h-[26rem] overflow-hidden rounded-lg border lg:h-[calc(100dvh-14rem)] lg:min-h-[26rem]" />
          <ul className="flex flex-col gap-2" aria-label="Visiting order">
            {visits.map((b) => {
              const customer = customers.data?.find((c) => c.id === b.customerId)?.name ?? "Unknown customer";
              const service = services.data?.find((s) => s.id === b.serviceId)?.name ?? "Deleted service";
              return (
                <li key={b.id} className="rounded-lg border bg-surface p-3 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold tabular-nums">{formatTime(b.startAt)}</span>
                    <span className="text-xs text-muted-foreground capitalize">{b.status}</span>
                  </div>
                  <p className="mt-0.5 font-medium">
                    {customer} · {service}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{b.address}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
