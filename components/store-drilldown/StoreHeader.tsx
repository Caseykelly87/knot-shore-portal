import { Card, CardContent } from "@/components/ui/card";
import { profileStyle } from "@/lib/profiles";

interface StoreHeaderProps {
  storeName: string;
  address: string | null;
  city: string | null;
  zip: string | null;
  tradeAreaProfile: string;
  sqft: number;
  openDate: string;
}



const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatOpenDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

export function StoreHeader({
  storeName,
  address,
  city,
  zip,
  tradeAreaProfile,
  sqft,
  openDate,
}: StoreHeaderProps) {
  const { label: tradeLabel, badge: tradeBadge } = profileStyle(tradeAreaProfile);

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div className="space-y-2">
            <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
              {storeName}
            </h1>
            <p className="text-muted-foreground">
              {address} · {city}, MO {zip}
            </p>
          </div>
          <div
            className={`inline-flex items-center rounded-full border px-3 py-1 text-sm font-medium ${tradeBadge}`}
          >
            {tradeLabel}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-6 text-sm text-muted-foreground">
          <div>
            <span className="font-medium tabular-nums text-brand-deep-navy">{sqft.toLocaleString()}</span> sq ft
          </div>
          <div>
            Opened <span className="font-medium text-brand-deep-navy">{formatOpenDate(openDate)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
