import { Card } from "@/components/ui/card";
import useTripDetailsStore from "@/store/useTripDetails"
import useBudgetStore from "@/store/useBudgetStore"
import { formatMoney } from "@/lib/money"

export default function TripSummary() {
  const trip = useTripDetailsStore((state) => state.selectedTrip)
  const spent = useBudgetStore((state) => state.dashboard?.totalSpent ?? 0)
  const total = trip?.budget.total ?? 0
  const currency = trip?.budget.currency ?? "NPR"
  const percentage = total > 0 ? Math.min(100, (spent / total) * 100) : 0

  return (
    <Card className="p-6 bg-navy text-white rounded-2xl">

      <h4 className="text-sm uppercase opacity-70 mb-4">
        Trip Summary
      </h4>

      <div className="flex justify-between mb-4">
        <div>
          <p className="text-2xl font-bold">12</p>
          <p className="text-xs opacity-70">Days Total</p>
        </div>

        <div>
          <p className="text-2xl font-bold">28</p>
          <p className="text-xs opacity-70">Activities</p>
        </div>
      </div>

      <div>
        <p className="text-sm mb-2">Budget Spent</p>

        <div className="h-2 bg-white/20 rounded-full">
          <div className="h-2 bg-primary rounded-full" style={{ width: `${percentage}%` }}></div>
        </div>

        <p className="text-xs mt-2">{formatMoney(spent, currency)} / {formatMoney(total, currency)}</p>
      </div>

    </Card>
  );
}