import  useBudgetStore  from "@/store/useBudgetStore"
import { Card } from "@/components/ui/card"
import useTripDetailsStore from "@/store/useTripDetails"
import { formatMoney } from "@/lib/money"

export default function BudgetSummaryCards() {

  const totalDebt = useBudgetStore(s => s.totalDebt)
  const yourBalance = useBudgetStore(s => s.yourBalance)
  const currency = useTripDetailsStore((s) => s.selectedTrip?.budget.currency ?? "NPR")
  console.log(totalDebt, yourBalance);
  return (

    <div className="grid grid-cols-2 gap-6">

      <Card className="p-6 flex items-center justify-between">

        <div>
          <p className="text-sm text-muted-foreground">
            TOTAL GROUP DEBT
          </p>

          <h2 className="text-2xl font-semibold">
            {formatMoney(totalDebt, currency)}
          </h2>
        </div>

      </Card>

      <Card className="p-6 flex items-center justify-between">

        <div>
          <p className="text-sm text-muted-foreground">
            YOUR BALANCE
          </p>

          <h2
            className={`text-2xl font-semibold ${
              yourBalance < 0
                ? "text-red-500"
                : "text-green-500"
            }`}
          >
            {formatMoney(yourBalance, currency)}
          </h2>
        </div>

      </Card>

    </div>

  )
}