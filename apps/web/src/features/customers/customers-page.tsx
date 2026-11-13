import { useState } from "react";
import { Link } from "react-router";
import { PageHeader } from "@/components/page-header";
import { ListQueryView } from "@/components/query-view";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { useCustomers } from "./queries";

export function CustomersPage() {
  const [search, setSearch] = useState("");
  const query = useCustomers({ search });

  return (
    <>
      <PageHeader title="Customers" description="Everyone who has messaged the shop on WhatsApp." />

      <div className="mb-4 max-w-sm">
        <Input
          type="search"
          aria-label="Search name or phone"
          placeholder="Search name or phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <ListQueryView
        query={query}
        loadingLabel="Loading customers"
        empty={{ title: "No customers found", description: "Customers appear when they message the shop on WhatsApp." }}
      >
        {(customers) => (
          <div className="overflow-hidden rounded-lg border bg-surface">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Name</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Member since</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customers.map((customer) => (
                  <TableRow key={customer.id}>
                    <TableCell className="pl-4 font-medium">
                      <Link to={`/customers/${customer.id}`} className="hover:underline">
                        {customer.name}
                      </Link>
                    </TableCell>
                    <TableCell className="tabular-nums">{customer.phone || "—"}</TableCell>
                    <TableCell>{formatDate(customer.createdAt)}</TableCell>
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
