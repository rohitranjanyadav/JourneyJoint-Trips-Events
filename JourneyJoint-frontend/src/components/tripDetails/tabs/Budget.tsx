import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { apiRoutes, BUDGET_CATEGORIES, EXPENSE_CATEGORIES, type BudgetDashboard, type DebtSummary, type Expense, type ExpenseCategory, type PlanItem, type PlanSummary, type RecordedPayment, type TripMoneySummary } from "@/contract"
import { populated, refId } from "@/lib/refs"
import { formatMoney, toMinorUnits } from "@/lib/money"
import { api, errorMessage } from "@/services/api"
import useAuthStore from "@/store/useAuthStore"
import useTripDetailsStore from "@/store/useTripDetails"
import toast from "react-hot-toast"

const CATEGORY_ORDER: readonly ExpenseCategory[] = ["Hotel", "Food", "Transport", "Activities", "Shopping", "Other"]
const fieldClass = "min-h-11 w-full rounded-[var(--radius-input)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-edge)]"
const cardClass = "rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-[var(--color-text)]"

function todayDate(): string {
  const date = new Date()
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

function dateLabel(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString()
}

function firstName(value: unknown): string {
  const name = typeof value === "object" && value !== null && "name" in value && typeof value.name === "string"
    ? value.name
    : "Trip member"
  return name.split(/\s+/)[0] || "Trip member"
}

type DialogProps = {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
}

function Modal({ open, title, onClose, children }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="money-dialog-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialogRef.current?.close()
      }}
      className="w-[min(94vw,34rem)] max-h-[90vh] overflow-y-auto rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-0 text-[var(--color-text)] shadow-xl backdrop:bg-black/40"
    >
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="money-dialog-title" className="font-[var(--font-heading)] text-2xl font-bold">{title}</h2>
          <button type="button" aria-label="Close dialog" onClick={() => dialogRef.current?.close()} className="grid min-h-11 min-w-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-[var(--color-primary-edge)]">×</button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export default function Budget() {
  const trip = useTripDetailsStore((state) => state.selectedTrip)
  const tripId = useTripDetailsStore((state) => state.selectedTripId)
  const setSelectedTrip = useTripDetailsStore((state) => state.setSelectedTrip)
  const user = useAuthStore((state) => state.backendUser)
  const [dashboard, setDashboard] = useState<BudgetDashboard | null>(null)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [payments, setPayments] = useState<RecordedPayment[]>([])
  const [balances, setBalances] = useState<DebtSummary | null>(null)
  const [planSummary, setPlanSummary] = useState<PlanSummary | null>(null)
  const [moneySummary, setMoneySummary] = useState<TripMoneySummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const expenseSaveLock = useRef(false)
  const expenseClientRef = useRef<string | null>(null)
  const [error, setError] = useState("")
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [budgetOpen, setBudgetOpen] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)
  const [amount, setAmount] = useState("")
  const [title, setTitle] = useState("")
  const [category, setCategory] = useState<ExpenseCategory>("Food")
  const [expenseDate, setExpenseDate] = useState(todayDate())
  const [paidBy, setPaidBy] = useState("")
  const [selectedMembers, setSelectedMembers] = useState<string[]>([])
  const [exactSplit, setExactSplit] = useState(false)
  const [shareValues, setShareValues] = useState<Record<string, string>>({})
  const [budgetTotal, setBudgetTotal] = useState("")
  const [budgetLimits, setBudgetLimits] = useState<Record<ExpenseCategory, string>>({
    Food: "", Transport: "", Activities: "", Hotel: "", Shopping: "", Other: "",
  })
  const [paymentFrom, setPaymentFrom] = useState("")
  const [paymentTo, setPaymentTo] = useState("")
  const [paymentAmount, setPaymentAmount] = useState("")
  const [paymentDate, setPaymentDate] = useState(todayDate())
  const [paymentMaximum, setPaymentMaximum] = useState<number | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const [editingPlan, setEditingPlan] = useState<PlanItem | null>(null)
  const [planItemId, setPlanItemId] = useState<string | null>(null)
  const [planTitle, setPlanTitle] = useState("")
  const [planCategory, setPlanCategory] = useState<ExpenseCategory>("Hotel")
  const [planQuantity, setPlanQuantity] = useState("1")
  const [planUnitPrice, setPlanUnitPrice] = useState("")
  const [planSharedBy, setPlanSharedBy] = useState<string[]>([])
  const [moneySettingsOpen, setMoneySettingsOpen] = useState(false)
  const [moneyMethod, setMoneyMethod] = useState<"pay_and_split" | "group_fund">("pay_and_split")
  const [treasurerId, setTreasurerId] = useState("")
  const [fundTarget, setFundTarget] = useState("")
  const [requestedAmounts, setRequestedAmounts] = useState<Record<string, string>>({})
  const [contributionOpen, setContributionOpen] = useState(false)
  const [contributionMember, setContributionMember] = useState("")
  const [contributionAmount, setContributionAmount] = useState("")
  const [useGroupFund, setUseGroupFund] = useState(false)
  const [extraPayer, setExtraPayer] = useState("")

  const currency = trip?.budget.currency ?? "NPR"
  const members = useMemo(() => (trip?.members ?? []).map((member) => {
    const id = refId(member.user)
    return { id, name: populated(member.user)?.name ?? "Trip member" }
  }).filter((member): member is { id: string; name: string } => Boolean(member.id)), [trip?.members])
  const expenseMembers = useMemo(() => {
    const known = new Map(members.map((member) => [member.id, member.name]))
    if (editing) {
      const historicalUsers = [editing.paidBy, ...editing.participants, ...editing.splitDetails.map((split) => split.user)]
      historicalUsers.forEach((person) => {
        const id = refId(person)
        const name = populated(person)?.name
        if (id && !known.has(id)) known.set(id, `${name ?? "Former member"} (former member)`)
      })
    }
    return [...known].map(([id, name]) => ({ id, name }))
  }, [editing, members])
  const paymentMembers = useMemo(() => {
    const known = new Map(members.map((member) => [member.id, member.name]))
    balances?.travelerBalances.forEach(({ user }) => {
      const id = refId(user)
      const name = populated(user)?.name
      if (id && !known.has(id)) known.set(id, `${name ?? "Former member"} (former member)`)
    })
    return [...known].map(([id, name]) => ({ id, name }))
  }, [balances?.travelerBalances, members])
  const canEdit = trip?.members.some((member) => refId(member.user) === user?._id && (member.role === "owner" || member.role === "editor")) ?? false
  const isOwner = trip?.members.some((member) => refId(member.user) === user?._id && member.role === "owner") ?? false
  const isTreasurer = Boolean(user?._id && moneySummary?.treasurer && refId(moneySummary.treasurer) === user._id)

  const load = useCallback(async () => {
    if (!tripId) {
      setLoading(false)
      setError("Choose a trip to see its Money tab.")
      return
    }
    setLoading(true)
    setError("")
    try {
      const [dashboardResponse, expensesResponse, balancesResponse, paymentResponse, planResponse, moneyResponse] = await Promise.all([
        api.call(apiRoutes.expenses.budgetDashboard, { params: { tripId } }),
        api.call(apiRoutes.expenses.list, { params: { tripId } }),
        api.call(apiRoutes.expenses.debts, { params: { tripId } }),
        api.call(apiRoutes.expenses.payments, { params: { tripId } }),
        api.call(apiRoutes.expenses.planSummary, { params: { tripId } }),
        api.call(apiRoutes.expenses.groupFund, { params: { tripId } }),
      ])
      setDashboard(dashboardResponse.data)
      setExpenses(expensesResponse.data)
      setBalances(balancesResponse.data)
      setPayments(paymentResponse.data)
      setPlanSummary(planResponse.data)
      setMoneySummary(moneyResponse.data)
    } catch (loadError) {
      setError(errorMessage(loadError, "Couldn't load trip money."))
    } finally {
      setLoading(false)
    }
  }, [tripId])

  useEffect(() => { void load() }, [load])

  const beginExpense = (expense?: Expense, planItem?: PlanItem) => {
    if (!expense) expenseClientRef.current = crypto.randomUUID()
    setEditing(expense ?? null)
    setPlanItemId(planItem?._id ?? null)
    setTitle(expense?.title ?? planItem?.title ?? "")
    setAmount(expense ? (expense.amount / 100).toFixed(2) : "")
    setCategory(expense?.category ?? planItem?.category ?? "Food")
    setExpenseDate(expense ? new Date(expense.expenseDate).toISOString().slice(0, 10) : todayDate())
    const fundExpense = moneySummary?.method === "group_fund"
      && (expense ? (expense.fundAmount ?? 0) > 0 : Boolean(moneySummary.fundLeft))
    setUseGroupFund(fundExpense)
    setExtraPayer(expense?.extraPayer ? refId(expense.extraPayer) : "")
    setPaidBy(fundExpense && moneySummary?.treasurer
      ? refId(moneySummary.treasurer)
      : expense ? refId(expense.paidBy) : planItem ? "" : user?._id ?? members[0]?.id ?? "")
    const previousShares: Record<string, string> = {}
    if (expense) {
      expense.splitDetails.forEach((share) => { previousShares[refId(share.user)] = (share.share / 100).toFixed(2) })
      if (expense.payerShare > 0) previousShares[refId(expense.paidBy)] = (expense.payerShare / 100).toFixed(2)
    }
    const selected = expense
      ? [...new Set([...expense.splitDetails.map((share) => refId(share.user)), ...(expense.payerShare > 0 ? [refId(expense.paidBy)] : [])])].filter((id): id is string => Boolean(id))
      : planItem
        ? planItem.sharedBy.map(refId).filter((id): id is string => Boolean(id))
        : members.map((member) => member.id)
    setSelectedMembers(selected)
    setShareValues(previousShares)
    setExactSplit(Boolean(expense))
    setExpenseOpen(true)
  }

  const amountMinor = (() => {
    try { return amount.trim() ? toMinorUnits(Number(amount)) : 0 } catch { return 0 }
  })()
  const splitPreview = useMemo(() => {
    if (selectedMembers.length === 0 || amountMinor <= 0) return new Map<string, number>()
    if (exactSplit) {
      return new Map(selectedMembers.map((id) => {
        try { return [id, shareValues[id]?.trim() ? toMinorUnits(Number(shareValues[id])) : 0] as const } catch { return [id, 0] as const }
      }))
    }
    const share = Math.floor(amountMinor / selectedMembers.length)
    const remainder = amountMinor % selectedMembers.length
    return new Map(selectedMembers.map((id, index) => [id, share + Number(index < remainder)]))
  }, [amountMinor, exactSplit, selectedMembers, shareValues])
  const splitTotal = [...splitPreview.values()].reduce((sum, value) => sum + value, 0)
  const budgetSum = BUDGET_CATEGORIES.reduce((sum, key) => {
    try { return sum + (budgetLimits[key].trim() ? toMinorUnits(Number(budgetLimits[key])) : 0) } catch { return sum }
  }, 0)
  const budgetTotalMinor = (() => {
    try { return budgetTotal.trim() ? toMinorUnits(Number(budgetTotal)) : 0 } catch { return 0 }
  })()
  const fundAvailableForExpense = (moneySummary?.fundLeft ?? 0) + (editing?.fundAmount ?? 0)
  const currentFundAmount = useGroupFund && fundAvailableForExpense > 0 ? Math.min(amountMinor, fundAvailableForExpense) : 0
  const beyondFundAmount = amountMinor - currentFundAmount
  const effectivePayer = useGroupFund && moneySummary?.treasurer ? refId(moneySummary.treasurer) : paidBy
  const expenseFormValid = title.trim().length > 0 && amountMinor > 0 && Boolean(expenseDate) && Boolean(effectivePayer)
    && (!useGroupFund || fundAvailableForExpense > 0)
    && (beyondFundAmount <= 0 || Boolean(extraPayer))
    && (selectedMembers.length === 0 || splitTotal === amountMinor)
  const planUnitPriceMinor = (() => {
    try { return planUnitPrice.trim() ? toMinorUnits(Number(planUnitPrice)) : 0 } catch { return 0 }
  })()
  const planQuantityValue = Number(planQuantity)
  const planFormValid = planTitle.trim().length > 0 && Number.isSafeInteger(planQuantityValue)
    && planQuantityValue > 0 && Number.isSafeInteger(planUnitPriceMinor) && planUnitPriceMinor > 0
    && planSharedBy.length > 0

  const beginPlanItem = (item?: PlanItem) => {
    setEditingPlan(item ?? null)
    setPlanTitle(item?.title ?? "")
    setPlanCategory(item?.category ?? "Hotel")
    setPlanQuantity(String(item?.quantity ?? 1))
    setPlanUnitPrice(item ? (item.unitPrice / 100).toFixed(2) : "")
    setPlanSharedBy(item ? item.sharedBy.map(refId).filter((id): id is string => Boolean(id)) : members.map((member) => member.id))
    setPlanOpen(true)
  }

  const savePlanItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!tripId || !planFormValid || saving) return
    setSaving(true)
    try {
      const body = {
        title: planTitle.trim(),
        category: planCategory,
        quantity: planQuantityValue,
        unitPrice: planUnitPriceMinor,
        sharedBy: planSharedBy,
      }
      if (editingPlan) {
        await api.call(apiRoutes.expenses.updatePlanItem, { params: { tripId, itemId: editingPlan._id }, body })
      } else {
        await api.call(apiRoutes.expenses.createPlanItem, { params: { tripId }, body })
      }
      setPlanOpen(false)
      toast.success(editingPlan ? "Expected expense updated." : "Expected expense added.")
      await load()
    } catch (saveError) {
      toast.error(errorMessage(saveError, "Couldn't save the expected expense."))
    } finally {
      setSaving(false)
    }
  }

  const removePlanItem = async (item: PlanItem) => {
    if (!tripId || item.linkedExpenseId || !window.confirm(`Delete "${item.title}" from the plan?`)) return
    try {
      await api.call(apiRoutes.expenses.deletePlanItem, { params: { tripId, itemId: item._id } })
      toast.success("Expected expense deleted.")
      await load()
    } catch (deleteError) {
      toast.error(errorMessage(deleteError, "Couldn't delete the expected expense."))
    }
  }

  const applyPlanAsBudget = async () => {
    if (!tripId || !planSummary || !window.confirm(`Set the trip budget to the expected total of ${formatMoney(planSummary.estimatedTotal, currency)} and use expected category totals as limits?`)) return
    setSaving(true)
    try {
      const response = await api.call(apiRoutes.expenses.usePlanAsBudget, {
        params: { tripId },
        body: { confirmed: true },
      })
      if (trip) setSelectedTrip({ ...trip, budget: response.data })
      toast.success("Budget set from expected expenses.")
      await load()
    } catch (saveError) {
      toast.error(errorMessage(saveError, "Couldn't use the plan as the budget."))
    } finally {
      setSaving(false)
    }
  }

  const saveExpense = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!tripId || !expenseFormValid || expenseSaveLock.current) return
    expenseSaveLock.current = true
    setSaving(true)
    try {
      const body = {
        title: title.trim(),
        amount: amountMinor,
        category,
        paidBy: effectivePayer,
        participants: selectedMembers,
        splitType: selectedMembers.length === 0 ? "none" as const : exactSplit ? "exact" as const : "equally" as const,
        shares: selectedMembers.length === 0 ? undefined : selectedMembers.map((userId) => ({ userId, amount: splitPreview.get(userId) ?? 0 })),
        expenseDate,
        clientRef: editing ? undefined : expenseClientRef.current ?? crypto.randomUUID(),
        planItemId: editing ? undefined : planItemId ?? undefined,
        fundAmount: moneySummary?.method === "group_fund" ? currentFundAmount : undefined,
        extraPayer: beyondFundAmount > 0 ? extraPayer : undefined,
      }
      if (editing) {
        await api.call(apiRoutes.expenses.update, { params: { tripId, expenseId: editing._id }, body })
      } else {
        await api.call(apiRoutes.expenses.add, { params: { tripId }, body })
      }
      if (!editing) expenseClientRef.current = null
      setPlanItemId(null)
      setUseGroupFund(false)
      setExtraPayer("")
      setExpenseOpen(false)
      toast.success(editing ? "Expense updated." : "Expense added.")
      await load()
    } catch (saveError) {
      toast.error(errorMessage(saveError, "Couldn't save the expense."))
    } finally {
      expenseSaveLock.current = false
      setSaving(false)
    }
  }

  const openMoneySettings = () => {
    const summary = moneySummary
    const target = summary?.target ?? 0
    setMoneyMethod(summary?.method ?? "pay_and_split")
    setTreasurerId(summary?.treasurer ? refId(summary.treasurer) : "")
    setFundTarget(target > 0 ? (target / 100).toFixed(2) : "")
    setRequestedAmounts(Object.fromEntries((summary?.requestedContributions ?? []).map((item) => [
      refId(item.user),
      (item.amount / 100).toFixed(2),
    ])))
    setMoneySettingsOpen(true)
  }

  const fundTargetMinor = (() => {
    try { return fundTarget.trim() ? toMinorUnits(Number(fundTarget)) : 0 } catch { return 0 }
  })()
  const requestedMinorAmounts = members.map(({ id }) => {
    try { return requestedAmounts[id]?.trim() ? toMinorUnits(Number(requestedAmounts[id])) : 0 } catch { return 0 }
  })
  const requestedTotal = requestedMinorAmounts.reduce((sum, amount) => sum + amount, 0)
  const splitFundEqually = () => {
    if (fundTargetMinor <= 0 || members.length === 0) return
    const base = Math.floor(fundTargetMinor / members.length)
    const remainder = fundTargetMinor % members.length
    setRequestedAmounts(Object.fromEntries(members.map(({ id }, index) => [
      id,
      ((base + Number(index < remainder)) / 100).toFixed(2),
    ])))
  }

  const saveMoneySettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!tripId || saving) return
    setSaving(true)
    try {
      await api.call(apiRoutes.expenses.moneySettings, {
        params: { tripId },
        body: moneyMethod === "group_fund"
          ? {
            method: moneyMethod,
            treasurerId,
            target: fundTargetMinor,
            requestedContributions: members.map(({ id }, index) => ({ userId: id, amount: requestedMinorAmounts[index] ?? 0 })),
          }
          : { method: moneyMethod, target: 0 },
      })
      setMoneySettingsOpen(false)
      toast.success("Money method updated.")
      await load()
    } catch (saveError) {
      toast.error(errorMessage(saveError, "Couldn't update the money method."))
    } finally {
      setSaving(false)
    }
  }

  const beginContribution = (memberId: string) => {
    setContributionMember(memberId)
    setContributionAmount("")
    setContributionOpen(true)
  }

  const saveContribution = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!tripId || saving || !contributionMember) return
    let minor: number
    try { minor = toMinorUnits(Number(contributionAmount)) } catch (saveError) {
      toast.error(errorMessage(saveError, "Enter a valid contribution amount."))
      return
    }
    if (minor <= 0) {
      toast.error("Enter a positive contribution amount.")
      return
    }
    setSaving(true)
    try {
      await api.call(apiRoutes.expenses.addFundContribution, {
        params: { tripId },
        body: { memberId: contributionMember, amount: minor, clientRef: crypto.randomUUID() },
      })
      setContributionOpen(false)
      toast.success("External contribution recorded. Jhola did not move money.")
      await load()
    } catch (saveError) {
      toast.error(errorMessage(saveError, "Couldn't record the contribution."))
    } finally {
      setSaving(false)
    }
  }

  const removeExpense = async (expense: Expense) => {
    if (!tripId || !window.confirm(`Delete "${expense.title}"? Recorded payments will remain in the trip ledger.`)) return
    try {
      await api.call(apiRoutes.expenses.delete, { params: { tripId, expenseId: expense._id } })
      toast.success("Expense deleted.")
      await load()
    } catch (deleteError) {
      toast.error(errorMessage(deleteError, "Couldn't delete the expense."))
    }
  }

  const openBudgetEditor = () => {
    setBudgetTotal(((trip?.budget.total ?? 0) / 100).toFixed(2))
    setBudgetLimits(Object.fromEntries(BUDGET_CATEGORIES.map((key) => [key, ((trip?.budget.categories[key] ?? 0) / 100).toFixed(2)])) as Record<ExpenseCategory, string>)
    setBudgetOpen(true)
  }

  const saveBudget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!tripId || saving) return
    setSaving(true)
    try {
      const categories = Object.fromEntries(BUDGET_CATEGORIES.map((key) => [key, toMinorUnits(Number(budgetLimits[key] || 0))])) as Record<ExpenseCategory, number>
      await api.call(apiRoutes.trips.setBudget, {
        params: { tripId },
        body: { total: budgetTotalMinor, categories },
      })
      if (trip) setSelectedTrip({ ...trip, budget: { ...trip.budget, total: budgetTotalMinor, categories } })
      setBudgetOpen(false)
      toast.success("Budget updated.")
      await load()
    } catch (saveError) {
      toast.error(errorMessage(saveError, "Couldn't update the budget."))
    } finally {
      setSaving(false)
    }
  }

  const openPayment = (from = "", to = "", maximum: number | null = null) => {
    setPaymentFrom(from)
    setPaymentTo(to)
    setPaymentMaximum(maximum)
    setPaymentAmount(maximum === null ? "" : (maximum / 100).toFixed(2))
    setPaymentDate(todayDate())
    setPaymentOpen(true)
  }

  const savePayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!tripId || saving || !paymentFrom || !paymentTo) return
    let minor: number
    try { minor = toMinorUnits(Number(paymentAmount)) } catch (saveError) {
      toast.error(errorMessage(saveError, "Enter a valid payment amount."))
      return
    }
    if (minor <= 0 || (paymentMaximum !== null && minor > paymentMaximum)) {
      toast.error("Enter a positive amount no greater than the amount owed.")
      return
    }
    setSaving(true)
    try {
      await api.call(apiRoutes.expenses.recordPayment, {
        params: { tripId },
        body: { from: paymentFrom, to: paymentTo, amount: minor, date: paymentDate },
      })
      setPaymentOpen(false)
      toast.success("Payment recorded. No money was moved.")
      await load()
    } catch (saveError) {
      toast.error(errorMessage(saveError, "Couldn't record the payment."))
    } finally {
      setSaving(false)
    }
  }

  const undoPayment = async (payment: RecordedPayment) => {
    if (!tripId || !window.confirm("Undo this payment record?")) return
    try {
      await api.call(apiRoutes.expenses.undoPayment, { params: { tripId, paymentId: payment._id } })
      toast.success("Payment record undone.")
      await load()
    } catch (undoError) {
      toast.error(errorMessage(undoError, "Couldn't undo the payment."))
    }
  }

  if (loading) {
    return <div className="grid gap-4 p-4 md:grid-cols-3" aria-label="Loading money tab">{[0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-[var(--radius-card)] bg-[var(--color-border)]" />)}</div>
  }

  if (error) {
    return <div className={`${cardClass} m-4 flex flex-wrap items-center justify-between gap-3`} role="alert"><p>{error}</p><Button variant="systemSecondary" onClick={() => void load()}>Try again</Button></div>
  }

  const remaining = dashboard ? dashboard.totalBudget - dashboard.totalSpent : 0
  const overBudget = remaining < 0

  return (
    <main className="space-y-4 p-4 text-[var(--color-text)] md:p-0">
      {!canEdit && <p className={cardClass}>You can view trip money, but only trip editors can make changes.</p>}
      <section className={`${cardClass} space-y-3`} aria-labelledby="money-method-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="money-method-title" className="font-[var(--font-heading)] text-xl font-bold">Money method</h2>
            <p className="text-sm">{moneySummary?.method === "group_fund" ? `Group fund · Treasurer: ${moneySummary.treasurer ? firstName(moneySummary.treasurer) : "Not set"}` : "Pay and split"}</p>
            <p className="text-xs">Jhola records payments made outside the app. It never holds or moves money.</p>
          </div>
          {isOwner && <Button variant="systemSecondary" disabled={Boolean(moneySummary?.locked)} onClick={openMoneySettings}>
            {moneySummary?.locked ? "Method locked" : "Change method"}
          </Button>}
        </div>
        {moneySummary?.method === "group_fund" && <div className="space-y-4 border-t border-dashed border-[var(--color-border)] pt-3">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ["Target", moneySummary.target],
              ["Contributed", moneySummary.totalContributed],
              ["Fund spent", moneySummary.fundSpent],
              ["Fund left", moneySummary.fundLeft],
            ].map(([label, amount]) => <div key={label} className="rounded-[var(--radius-input)] border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
              <p className="text-sm">{label}</p><p className="font-[var(--font-heading)] text-xl font-bold">{formatMoney(Number(amount), currency)}</p>
            </div>)}
          </div>
          <div className="space-y-2">
            <h3 className="font-bold">Member contributions</h3>
            {moneySummary.requestedContributions.map((request) => {
              const memberId = refId(request.user)
              const remainingRequest = request.amount - request.contributed
              const canRecord = Boolean(memberId && (canEdit || isTreasurer || user?._id === memberId))
              return <div key={memberId ?? request.amount} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[var(--color-border)] py-2">
                <div>
                  <p className="font-bold">{firstName(request.user)}{memberId && memberId === refId(moneySummary.treasurer) ? " · treasurer" : ""}</p>
                  <p className="text-sm">Contributed {formatMoney(request.contributed, currency)} of {formatMoney(request.amount, currency)}</p>
                </div>
                {canRecord && remainingRequest > 0 && <Button variant="systemSecondary" onClick={() => beginContribution(memberId ?? "")}>Record contribution</Button>}
              </div>
            })}
          </div>
          {moneySummary.contributions.length > 0 && <div>
            <h3 className="font-bold">Contribution records</h3>
            {moneySummary.contributions.map((contribution) => <p key={contribution._id} className="border-b border-dashed border-[var(--color-border)] py-2 text-sm">
              {firstName(contribution.member)} contributed {formatMoney(contribution.amount, currency)} · recorded by {firstName(contribution.recordedBy)}
            </p>)}
          </div>}
          <p className="text-xs">Record only contributions that were paid outside Jhola. The treasurer’s own contribution is recorded directly, not as a payment to themself.</p>
        </div>}
      </section>
      <section className={`${cardClass} space-y-4`} aria-labelledby="expected-expenses-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="expected-expenses-title" className="font-[var(--font-heading)] text-xl font-bold">Plan expenses</h2>
            <p className="text-sm">Estimate what the group may spend before adding actual expenses.</p>
          </div>
          {canEdit && <div className="flex flex-wrap gap-2">
            {Boolean(planSummary?.items.length) && <Button variant="systemSecondary" loading={saving} onClick={() => void applyPlanAsBudget()}>Use as budget</Button>}
            <Button variant="systemPrimary" onClick={() => beginPlanItem()}>Add to plan</Button>
          </div>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <article className="rounded-[var(--radius-input)] border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
            <p className="text-sm">Estimated total</p>
            <p className="font-[var(--font-heading)] text-2xl font-bold">{formatMoney(planSummary?.estimatedTotal ?? 0, currency)}</p>
          </article>
          <article className="rounded-[var(--radius-input)] border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
            <p className="mb-1 text-sm font-bold">Each person’s estimate</p>
            {(planSummary?.personEstimates.length ?? 0) === 0
              ? <p className="text-sm">Add expected expenses to see each person’s estimate.</p>
              : planSummary?.personEstimates.map(({ user: person, amount }) => <p key={refId(person)} className="flex justify-between gap-3 text-sm"><span>{firstName(person)}</span><strong>{formatMoney(amount, currency)}</strong></p>)}
          </article>
        </div>
        {planSummary?.items.length
          ? <div className="space-y-2">{planSummary.items.map((item) => {
            const linkedExpense = expenses.find((expense) => expense._id === item.linkedExpenseId)
            return <article key={item._id} className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-[var(--color-border)] py-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{item.title}</p>
                <p className="text-sm">{item.category} · {item.quantity} × {formatMoney(item.unitPrice, currency)} · shared by {item.sharedBy.map(firstName).join(", ")}</p>
                <p className="text-sm">Estimated {formatMoney(item.estimatedTotal, currency)}{linkedExpense ? ` · Actual ${formatMoney(linkedExpense.amount, currency)}` : ""}</p>
              </div>
              {canEdit && <div className="flex flex-wrap gap-2">
                {item.linkedExpenseId
                  ? <span className="min-h-11 content-center text-sm font-bold">Paid</span>
                  : <Button variant="systemPrimary" onClick={() => beginExpense(undefined, item)}>Mark as paid</Button>}
                <Button variant="systemSecondary" onClick={() => beginPlanItem(item)}>Edit</Button>
                <Button variant="systemDestructive" disabled={Boolean(item.linkedExpenseId)} onClick={() => void removePlanItem(item)}>Delete</Button>
              </div>}
            </article>
          })}</div>
          : <p className="text-sm">No expected expenses yet.</p>}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {planSummary?.categories.map(({ category: name, estimated, actual }) => <div key={name} className="rounded-[var(--radius-input)] border border-[var(--color-border)] p-3 text-sm">
            <p className="font-bold">{name}</p>
            <p>Estimated {formatMoney(estimated, currency)}</p>
            <p>Actual {formatMoney(actual, currency)}</p>
          </div>)}
        </div>
      </section>
      <section className="grid gap-3 md:grid-cols-3" aria-label="Budget summary">
        {[
          { label: "Budget", value: formatMoney(dashboard?.totalBudget ?? 0, currency), tone: "bg-[var(--color-surface)]" },
          { label: "Spent", value: formatMoney(dashboard?.totalSpent ?? 0, currency), tone: "bg-[var(--color-highlight)]" },
          { label: overBudget ? "Over budget" : "Left", value: overBudget ? `Over by ${formatMoney(Math.abs(remaining), currency)}` : formatMoney(remaining, currency), tone: "bg-[var(--color-success)]" },
        ].map((item) => <article key={item.label} className={`rounded-[var(--radius-card)] border border-[var(--color-border)] p-4 ${item.tone}`}><p className="text-sm">{item.label}</p><p className="mt-1 break-words font-[var(--font-heading)] text-2xl font-bold">{item.value}</p></article>)}
      </section>

      {dashboard?.totalBudget === 0 && <p className={`${cardClass} text-sm`}>No budget set yet. Set a trip budget to see what’s left.</p>}

      <div className="grid items-start gap-4 lg:grid-cols-[1.15fr_1fr]">
        <section className={`${cardClass} space-y-3`}>
          <h2 className="font-[var(--font-heading)] text-xl font-bold">Expenses</h2>
          {expenses.length === 0 ? <p className="py-2 text-sm">No expenses yet.</p> : expenses.map((expense) => <article key={expense._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[var(--color-border)] py-2">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{expense.title}</p>
              <p className="text-sm">{expense.category} · {firstName(expense.paidBy)} paid · {dateLabel(expense.expenseDate)}</p>
              {(expense.fundAmount ?? 0) > 0 && <p className="text-sm">Group fund {formatMoney(expense.fundAmount ?? 0, currency)}{expense.extraPayer ? ` · Extra beyond fund ${formatMoney(expense.amount - (expense.fundAmount ?? 0), currency)}, paid by ${firstName(expense.extraPayer)}` : ""}</p>}
            </div>
            <p className="font-bold">{formatMoney(expense.amount, currency)}</p>
            {canEdit && <div className="flex gap-1"><Button variant="systemSecondary" onClick={() => beginExpense(expense)}>Edit</Button><Button variant="systemDestructive" onClick={() => void removeExpense(expense)}>Delete</Button></div>}
          </article>)}
          {canEdit && <div className="flex flex-wrap gap-2 pt-1"><Button variant="systemPrimary" onClick={() => beginExpense()}>Add expense</Button><Button variant="systemSecondary" onClick={openBudgetEditor}>Edit budget</Button></div>}
        </section>

        <section className={`${cardClass} space-y-4`}>
          <h2 className="font-[var(--font-heading)] text-xl font-bold">By category</h2>
          {CATEGORY_ORDER.map((name) => {
            const stat = dashboard?.categories.find((item) => item.category === name)
            const spent = stat?.spent ?? 0
            const limit = stat?.limit ?? 0
            const percentage = limit > 0 ? Math.min(100, (spent / limit) * 100) : 0
            return <div key={name} className="space-y-1">
              <div className="flex flex-wrap justify-between gap-x-2 text-sm"><span>{name}</span><strong>{formatMoney(spent, currency)} of {limit > 0 ? formatMoney(limit, currency) : "no limit"}</strong></div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--color-border)]" role="progressbar" aria-label={`${name} budget`} aria-valuenow={percentage} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-[var(--color-primary)]" style={{ width: `${percentage}%` }} /></div>
            </div>
          })}
        </section>

        <section className={`${cardClass} space-y-3 lg:col-span-2`}>
          {moneySummary?.method === "group_fund"
            ? <><h2 className="font-[var(--font-heading)] text-xl font-bold">Balances</h2><p className="text-sm">Final balances from the group fund will be calculated in Phase 3. Fund left and budget left are tracked separately.</p></>
            : <><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-[var(--font-heading)] text-xl font-bold">Balances</h2>{canEdit && <Button variant="systemSecondary" onClick={() => openPayment()}>Record payment</Button>}</div>
              {(balances?.transfers.length ?? 0) === 0 ? <p className="text-sm">No one owes anything right now.</p> : <div className="grid gap-2 sm:grid-cols-2">{balances?.transfers.map((transfer, index) => <article key={`${refId(transfer.from)}-${refId(transfer.to)}-${index}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[var(--color-border)] py-2"><p>{firstName(transfer.from)} owes {firstName(transfer.to)}</p><div className="flex items-center gap-2"><strong>{formatMoney(transfer.amount, currency)}</strong>{canEdit && <Button variant="systemSecondary" onClick={() => openPayment(refId(transfer.from), refId(transfer.to), transfer.amount)}>Record payment</Button>}</div></article>)}</div>}
              {payments.length > 0 && <div className="border-t border-[var(--color-border)] pt-3"><h3 className="mb-2 font-bold">Recorded payments</h3>{payments.map((payment) => <div key={payment._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[var(--color-border)] py-2 text-sm"><span>{firstName(payment.from)} paid {firstName(payment.to)} · {dateLabel(payment.date)}</span><span className="flex items-center gap-2"><strong>{formatMoney(payment.amount, currency)}</strong>{canEdit && <Button variant="systemDestructive" onClick={() => void undoPayment(payment)}>Undo</Button>}</span></div>)}</div>}</>}
        </section>
      </div>

      <Modal open={expenseOpen} title={editing ? "Edit expense" : "Add expense"} onClose={() => setExpenseOpen(false)}>
        <form className="space-y-3" onSubmit={(event) => void saveExpense(event)}>
          {planItemId && <p className="rounded-[var(--radius-input)] border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm">This actual expense will be linked to the expected item. Enter what was really paid.</p>}
          <label className="grid gap-1 text-sm font-bold">Amount ({currency})<input className={fieldClass} type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
          <label className="grid gap-1 text-sm font-bold">Title<input className={fieldClass} required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label className="grid gap-1 text-sm font-bold">Category<select className={fieldClass} value={category} onChange={(event) => setCategory(event.target.value as ExpenseCategory)}>{EXPENSE_CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-bold">Date<input className={fieldClass} type="date" required value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} /></label>
          {moneySummary?.method === "group_fund" && <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={useGroupFund} disabled={fundAvailableForExpense <= 0} onChange={(event) => {
              const checked = event.target.checked
              setUseGroupFund(checked)
              setExtraPayer("")
              if (checked && moneySummary.treasurer) setPaidBy(refId(moneySummary.treasurer) ?? "")
              if (!checked) setPaidBy(user?._id ?? members[0]?.id ?? "")
            }} />
            Use group fund
          </label>}
          {useGroupFund
            ? <div className="space-y-2 rounded-[var(--radius-input)] border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-sm">
              <p>Paid from the fund by {moneySummary?.treasurer ? firstName(moneySummary.treasurer) : "the treasurer"}: <strong>{formatMoney(currentFundAmount, currency)}</strong></p>
              {beyondFundAmount > 0 && <>
                <p>Extra beyond fund: <strong>{formatMoney(beyondFundAmount, currency)}</strong>. Who paid the rest?</p>
                <label className="grid gap-1 font-bold">Extra payer<select className={fieldClass} value={extraPayer} onChange={(event) => setExtraPayer(event.target.value)} required><option value="">Choose member</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
              </>}
            </div>
            : <label className="grid gap-1 text-sm font-bold">Paid by<select className={fieldClass} value={paidBy} onChange={(event) => setPaidBy(event.target.value)} required><option value="">Choose member</option>{expenseMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>}
          <fieldset className="space-y-2"><legend className="text-sm font-bold">Split between</legend><div className="flex flex-wrap gap-x-4 gap-y-2">{expenseMembers.map((member) => <label key={member.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selectedMembers.includes(member.id)} onChange={(event) => {
            setSelectedMembers((selected) => event.target.checked ? [...selected, member.id] : selected.filter((id) => id !== member.id))
            if (event.target.checked) setShareValues((values) => ({ ...values, [member.id]: "" }))
          }} />{member.name}</label>)}</div></fieldset>
          {selectedMembers.length > 0 && <div className="space-y-2 rounded-[var(--radius-input)] border border-[var(--color-border)] p-3">
            <label className="flex min-h-11 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={exactSplit} onChange={(event) => setExactSplit(event.target.checked)} />Set exact shares</label>
            {selectedMembers.map((id) => <label key={id} className="flex items-center justify-between gap-3 text-sm">{expenseMembers.find((member) => member.id === id)?.name ?? "Trip member"}{exactSplit ? <input className={`${fieldClass} max-w-36`} aria-label={`${expenseMembers.find((member) => member.id === id)?.name ?? "Member"} share`} type="number" min="0" step="0.01" value={shareValues[id] ?? ""} onChange={(event) => setShareValues((values) => ({ ...values, [id]: event.target.value }))} /> : <strong>{formatMoney(splitPreview.get(id) ?? 0, currency)}</strong>}</label>)}
            <p className={`text-sm font-bold ${splitTotal === amountMinor ? "text-[var(--color-text)]" : "text-[var(--color-primary)]"}`}>Shares total: {formatMoney(splitTotal, currency)} of {formatMoney(amountMinor, currency)}</p>
          </div>}
          <p className="text-xs">The payer can be outside the split. Shares are stored as integer minor units.</p>
          <div className="flex justify-end gap-2"><Button type="button" variant="systemSecondary" onClick={() => setExpenseOpen(false)}>Cancel</Button><Button type="submit" variant="systemPrimary" loading={saving} disabled={!expenseFormValid}>{editing ? "Save expense" : "Add expense"}</Button></div>
        </form>
      </Modal>

      <Modal open={planOpen} title={editingPlan ? "Edit expected expense" : "Add expected expense"} onClose={() => setPlanOpen(false)}>
        <form className="space-y-3" onSubmit={(event) => void savePlanItem(event)}>
          <label className="grid gap-1 text-sm font-bold">Title<input className={fieldClass} maxLength={120} required value={planTitle} onChange={(event) => setPlanTitle(event.target.value)} /></label>
          <label className="grid gap-1 text-sm font-bold">Category<select className={fieldClass} value={planCategory} onChange={(event) => setPlanCategory(event.target.value as ExpenseCategory)}>{EXPENSE_CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm font-bold">Quantity<input className={fieldClass} type="number" min="1" step="1" required value={planQuantity} onChange={(event) => setPlanQuantity(event.target.value)} /></label>
            <label className="grid gap-1 text-sm font-bold">Unit price ({currency})<input className={fieldClass} type="number" min="0.01" step="0.01" required value={planUnitPrice} onChange={(event) => setPlanUnitPrice(event.target.value)} /></label>
          </div>
          <fieldset className="space-y-2"><legend className="text-sm font-bold">Shared by</legend><div className="flex flex-wrap gap-x-4 gap-y-2">{members.map((member) => <label key={member.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={planSharedBy.includes(member.id)} onChange={(event) => setPlanSharedBy((selected) => event.target.checked ? [...selected, member.id] : selected.filter((id) => id !== member.id))} />{member.name}</label>)}</div></fieldset>
          <div className="flex justify-end gap-2"><Button type="button" variant="systemSecondary" onClick={() => setPlanOpen(false)}>Cancel</Button><Button type="submit" variant="systemPrimary" loading={saving} disabled={!planFormValid}>{editingPlan ? "Save expected expense" : "Add to plan"}</Button></div>
        </form>
      </Modal>

      <Modal open={moneySettingsOpen} title="Money method" onClose={() => setMoneySettingsOpen(false)}>
        <form className="space-y-3" onSubmit={(event) => void saveMoneySettings(event)}>
          <label className="grid gap-1 text-sm font-bold">How will the group handle money?<select className={fieldClass} value={moneyMethod} onChange={(event) => setMoneyMethod(event.target.value as "pay_and_split" | "group_fund")}><option value="pay_and_split">Pay and split</option><option value="group_fund">Group fund</option></select></label>
          {moneyMethod === "group_fund" && <>
            <label className="grid gap-1 text-sm font-bold">Treasurer<select className={fieldClass} value={treasurerId} onChange={(event) => setTreasurerId(event.target.value)} required><option value="">Choose member</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-bold">Fund target ({currency})<input className={fieldClass} type="number" min="0.01" step="0.01" value={fundTarget} onChange={(event) => {
              setFundTarget(event.target.value)
              let minor = 0
              try { minor = event.target.value.trim() ? toMinorUnits(Number(event.target.value)) : 0 } catch { minor = 0 }
              if (minor > 0 && members.length > 0) {
                const base = Math.floor(minor / members.length)
                const remainder = minor % members.length
                setRequestedAmounts(Object.fromEntries(members.map(({ id }, index) => [id, ((base + Number(index < remainder)) / 100).toFixed(2)])))
              }
            }} required /></label>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Requested contribution by member</h3><Button type="button" variant="systemSecondary" onClick={splitFundEqually}>Split equally</Button></div>
            {members.map((member) => <label key={member.id} className="grid gap-1 text-sm font-bold">{member.name}<input className={fieldClass} type="number" min="0" step="0.01" value={requestedAmounts[member.id] ?? ""} onChange={(event) => setRequestedAmounts((amounts) => ({ ...amounts, [member.id]: event.target.value }))} /></label>)}
            <p className={`text-sm font-bold ${requestedTotal === fundTargetMinor ? "text-[var(--color-text)]" : "text-[var(--color-primary)]"}`}>Requested total: {formatMoney(requestedTotal, currency)} of {formatMoney(fundTargetMinor, currency)}</p>
            <p className="text-xs">The requested contributions must add up exactly to the target. Amounts are integer paisa/cents.</p>
          </>}
          <div className="flex justify-end gap-2"><Button type="button" variant="systemSecondary" onClick={() => setMoneySettingsOpen(false)}>Cancel</Button><Button type="submit" variant="systemPrimary" loading={saving} disabled={moneyMethod === "group_fund" && (!treasurerId || fundTargetMinor <= 0 || requestedTotal !== fundTargetMinor)}>Save method</Button></div>
        </form>
      </Modal>

      <Modal open={contributionOpen} title="Record contribution" onClose={() => setContributionOpen(false)}>
        <form className="space-y-3" onSubmit={(event) => void saveContribution(event)}>
          <p className="text-sm">Record only money already paid outside Jhola to the treasurer. Jhola does not move money.</p>
          <p className="font-bold">{firstName(moneySummary?.requestedContributions.find((request) => refId(request.user) === contributionMember)?.user)}{contributionMember === refId(moneySummary?.treasurer) ? " · treasurer’s own contribution" : ""}</p>
          <label className="grid gap-1 text-sm font-bold">Amount ({currency})<input className={fieldClass} type="number" min="0.01" step="0.01" max={(() => {
            const request = moneySummary?.requestedContributions.find((item) => refId(item.user) === contributionMember)
            return request ? ((request.amount - request.contributed) / 100).toFixed(2) : undefined
          })()} value={contributionAmount} onChange={(event) => setContributionAmount(event.target.value)} required /></label>
          <div className="flex justify-end gap-2"><Button type="button" variant="systemSecondary" onClick={() => setContributionOpen(false)}>Cancel</Button><Button type="submit" variant="systemPrimary" loading={saving}>Record contribution</Button></div>
        </form>
      </Modal>

      <Modal open={budgetOpen} title="Edit budget" onClose={() => setBudgetOpen(false)}>
        <form className="space-y-3" onSubmit={(event) => void saveBudget(event)}>
          <label className="grid gap-1 text-sm font-bold">Total budget ({currency})<input className={fieldClass} type="number" min="0" step="0.01" value={budgetTotal} onChange={(event) => setBudgetTotal(event.target.value)} /></label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{CATEGORY_ORDER.map((name) => <label key={name} className="grid gap-1 text-sm font-bold">{name} limit<input className={fieldClass} type="number" min="0" step="0.01" value={budgetLimits[name]} onChange={(event) => setBudgetLimits((limits) => ({ ...limits, [name]: event.target.value }))} /></label>)}</div>
          {budgetSum !== budgetTotalMinor && <p className="rounded-[var(--radius-input)] border border-[var(--color-border)] p-3 text-sm" role="status">Category limits total {formatMoney(budgetSum, currency)}, which doesn’t match the overall budget of {formatMoney(budgetTotalMinor, currency)}.</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="systemSecondary" onClick={() => setBudgetOpen(false)}>Cancel</Button><Button type="submit" variant="systemPrimary" loading={saving}>Save budget</Button></div>
        </form>
      </Modal>

      <Modal open={paymentOpen} title="Record payment" onClose={() => setPaymentOpen(false)}>
        <form className="space-y-3" onSubmit={(event) => void savePayment(event)}>
          <p className="text-sm">This records a payment only; it does not move money or count as spending.</p>
          <label className="grid gap-1 text-sm font-bold">From<select className={fieldClass} value={paymentFrom} onChange={(event) => setPaymentFrom(event.target.value)} required><option value="">Choose member</option>{paymentMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-bold">To<select className={fieldClass} value={paymentTo} onChange={(event) => setPaymentTo(event.target.value)} required><option value="">Choose member</option>{paymentMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-bold">Amount ({currency})<input className={fieldClass} type="number" min="0.01" step="0.01" max={paymentMaximum === null ? undefined : (paymentMaximum / 100).toFixed(2)} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required /></label>
          {paymentMaximum !== null && <p className="text-sm">Outstanding amount: {formatMoney(paymentMaximum, currency)}</p>}
          <label className="grid gap-1 text-sm font-bold">Date<input className={fieldClass} type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></label>
          <div className="flex justify-end gap-2"><Button type="button" variant="systemSecondary" onClick={() => setPaymentOpen(false)}>Cancel</Button><Button type="submit" variant="systemPrimary" loading={saving} disabled={!paymentFrom || !paymentTo || paymentFrom === paymentTo}>Record payment</Button></div>
        </form>
      </Modal>
    </main>
  )
}
