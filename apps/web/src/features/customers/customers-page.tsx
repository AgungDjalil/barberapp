import { Download } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { PageHeader } from "@/components/page-header";
import { ListQueryView } from "@/components/query-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadCsv } from "@/lib/csv";
import { formatDate } from "@/lib/format";
import { useCustomers } from "./queries";

export function CustomersPage() {
  const [search, setSearch] = useState("");
  const query = useCustomers({ search });

  return (
    <>
      <PageHeader
        title="Customers"
        description="Everyone who has messaged the shop on WhatsApp."
        actions={
          <Button
            variant="outline"
            disabled={!query.data?.length}
            onClick={() =>
              downloadCsv("customers.csv", [
                ["Name", "Phone", "Member since"],
                ...(query.data ?? []).map((c) => [c.name, c.phone, c.createdAt.slice(0, 10)]),
              ])
            }
          >
            <Download aria-hidden /> Export CSV
          </Button>
        }
      />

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
                  <TableHead className="hidden md:table-cell">Member since</TableHead>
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
                    <TableCell className="hidden md:table-cell">{formatDate(customer.createdAt)}</TableCell>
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
