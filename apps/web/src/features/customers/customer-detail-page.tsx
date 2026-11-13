import { useParams } from "react-router";
import { PageHeader } from "@/components/page-header";
import { ListQueryView } from "@/components/query-view";
import { ErrorState, LoadingState } from "@/components/states";
import { BookingStatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBookings } from "@/features/bookings/queries";
import { barbersApi, servicesApi } from "@/features/catalog/queries";
import { formatDate, formatTimeRange } from "@/lib/format";
import { useCustomer } from "./queries";

export function CustomerDetailPage() {
  const { id } = useParams();
  const customer = useCustomer(id ?? "");
  const bookings = useBookings({ customerId: id });
  const services = servicesApi.useList();
  const barbers = barbersApi.useList();

  if (customer.isPending) return <LoadingState label="Loading customer" rows={2} />;
  if (customer.isError) return <ErrorState error={customer.error} onRetry={() => void customer.refetch()} />;

  const data = customer.data;
  const serviceName = (serviceId: string) => services.data?.find((s) => s.id === serviceId)?.name ?? "Deleted service";
  const barberName = (barberId: string) => barbers.data?.find((b) => b.id === barberId)?.name ?? "Removed barber";

  return (
    <>
      <PageHeader title={data.name} description={data.phone || "No phone on record"} />

      <Card className="mb-6">
        <CardContent>
          <p>Member since {formatDate(data.createdAt)}</p>
        </CardContent>
      </Card>

      <ListQueryView query={bookings} loadingLabel="Loading bookings" empty={{ title: "No bookings yet." }}>
        {(items) => (
          <div className="overflow-hidden rounded-lg border bg-surface">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Date</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead>Barber</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((booking) => (
                  <TableRow key={booking.id}>
                    <TableCell className="pl-4">{formatDate(booking.startAt)}</TableCell>
                    <TableCell className="tabular-nums">{formatTimeRange(booking.startAt, booking.endAt)}</TableCell>
                    <TableCell>{serviceName(booking.serviceId)}</TableCell>
                    <TableCell>{barberName(booking.barberId)}</TableCell>
                    <TableCell>
                      <BookingStatusBadge status={booking.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </ListQueryView>
    </>
  );
}
