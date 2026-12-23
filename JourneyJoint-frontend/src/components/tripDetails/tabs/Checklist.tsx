import { useEffect, useMemo, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import useChecklist from "@/hooks/useChecklist"
import { populated, refId } from "@/lib/refs"
import useAuthStore from "@/store/useAuthStore"
import useTripDetailsStore from "@/store/useTripDetails"
import { useChecklistStore } from "@/store/useCheckListStore"

const MAIN_LISTS = ["Packing", "Before leaving"]

export default function Checklist() {
  const trip = useTripDetailsStore((state) => state.selectedTrip)
  const user = useAuthStore((state) => state.backendUser)
  const categories = useChecklistStore((state) => state.checklists)
  const isLoading = useChecklistStore((state) => state.isLoading)
  const loadError = useChecklistStore((state) => state.loadError)
  const { fetchChecklist, addItem, toggleItem, updateItem, deleteItem } = useChecklist()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [title, setTitle] = useState("")
  const [categoryName, setCategoryName] = useState(MAIN_LISTS[0])
  const [assignedTo, setAssignedTo] = useState("")
  const [saving, setSaving] = useState(false)
  const canEdit = trip?.members.some((entry) => refId(entry.user) === user?._id && ["owner", "editor"].includes(entry.role)) ?? false

  useEffect(() => {
    if (trip?._id) void fetchChecklist(trip._id)
  }, [trip?._id, fetchChecklist])

  const orderedCategories = useMemo(() => {
    const known = MAIN_LISTS.map((name) => categories.find((category) => category.name.toLowerCase() === name.toLowerCase())
      ?? { _id: `empty-${name}`, name, items: [] })
    const legacy = categories.filter((category) => !MAIN_LISTS.some((name) => name.toLowerCase() === category.name.toLowerCase()))
    return [...known, ...legacy]
  }, [categories])

  const openNew = (name = MAIN_LISTS[0]) => {
    setEditId(null)
    setTitle("")
    setCategoryName(name)
    setAssignedTo("")
    setDialogOpen(true)
  }

  const openEdit = (categoryId: string, itemId: string) => {
    const category = categories.find((entry) => entry._id === categoryId)
    const item = category?.items.find((entry) => entry._id === itemId)
    if (!category || !item) return
    setEditId(itemId)
    setTitle(item.title)
    setCategoryName(category.name)
    setAssignedTo(item.assignee ? refId(item.assignee) : "")
    setDialogOpen(true)
  }

  const saveItem = async (event: FormEvent) => {
    event.preventDefault()
    if (!trip?._id || !title.trim()) return
    setSaving(true)
    const saved = editId
      ? await updateItem(trip._id, editId, { title: title.trim(), categoryName, assignedTo: assignedTo || null })
      : await addItem(trip._id, categoryName, title.trim(), assignedTo || null)
    setSaving(false)
    if (saved) setDialogOpen(false)
  }

  if (isLoading) {
    return <div className="grid gap-4 p-4 md:grid-cols-2" aria-label="Loading checklist">{[0, 1].map((n) => <div key={n} className="h-48 animate-pulse rounded-[var(--radius-card)] bg-[var(--color-border)]" />)}</div>
  }

  return (
    <div className="w-full space-y-4 p-4 text-[var(--color-text)] md:p-0">
      {loadError && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"><p>{loadError}</p><Button variant="systemSecondary" onClick={() => trip?._id && void fetchChecklist(trip._id)}>Try again</Button></div>}
      {!canEdit && <p className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-sm">You can view this checklist, but only trip editors can change it.</p>}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {orderedCategories.map((category) => {
          const done = category.items.filter((item) => item.isDone ?? item.completedBy.length > 0).length
          return (
            <Card key={category._id} variant="system" className="gap-2 p-4">
              <CardHeader className="p-0">
                <CardTitle className="font-[var(--font-heading)] text-xl">{category.name}, {done} of {category.items.length} done</CardTitle>
              </CardHeader>
              <CardContent className="space-y-0 p-0">
                {category.items.map((item) => {
                  const assigned = item.assignee ? populated(item.assignee)?.name ?? "Trip member" : "Everyone"
                  const checked = item.isDone ?? item.completedBy.length > 0
                  return (
                    <div key={item._id} className="flex min-h-11 items-center gap-3 border-b border-dashed border-[var(--color-border)] py-2">
                      <Checkbox checked={checked} disabled={!canEdit} onCheckedChange={(value) => void toggleItem(category._id, item._id, Boolean(value))} aria-label={`Mark ${item.title} ${checked ? "not done" : "done"}`} />
                      <button type="button" disabled={!canEdit} onClick={() => openEdit(category._id, item._id)} className={`min-h-11 min-w-0 flex-1 truncate text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-edge)] ${checked ? "line-through opacity-60" : ""}`}>{item.title}</button>
                      <span className="shrink-0 text-right text-xs font-bold">{assigned}</span>
                      {canEdit && <button type="button" aria-label={`Delete ${item.title}`} onClick={() => window.confirm(`Delete "${item.title}"?`) && void deleteItem(trip?._id ?? "", item._id)} className="min-h-11 min-w-11 rounded-full text-sm text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary-edge)]">×</button>}
                    </div>
                  )
                })}
                {category.items.length === 0 && <p className="py-3 text-sm">No items yet.</p>}
                {canEdit && <Button variant="systemPrimary" className="mt-3 w-full" onClick={() => openNew(category.name)}>Add item</Button>}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {dialogOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onMouseDown={(event) => event.target === event.currentTarget && setDialogOpen(false)}>
        <form role="dialog" aria-modal="true" aria-labelledby="checklist-dialog-title" onSubmit={(event) => void saveItem(event)} className="w-full max-w-md space-y-4 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-6 text-[var(--color-text)] shadow-xl">
          <h2 id="checklist-dialog-title" className="font-[var(--font-heading)] text-2xl">{editId ? "Edit item" : "Add item"}</h2>
          <label className="grid gap-2 text-sm font-bold">Item<input className="h-11 rounded-[var(--radius-input)] border border-[var(--color-border-strong)] px-3" value={title} onChange={(event) => setTitle(event.target.value)} required autoFocus /></label>
          <label className="grid gap-2 text-sm font-bold">List<select className="h-11 rounded-[var(--radius-input)] border border-[var(--color-border-strong)] bg-white px-3" value={categoryName} onChange={(event) => setCategoryName(event.target.value)}>{[...new Set([...MAIN_LISTS, ...categories.map((category) => category.name)])].map((name) => <option key={name}>{name}</option>)}</select></label>
          <label className="grid gap-2 text-sm font-bold">Assign to<select className="h-11 rounded-[var(--radius-input)] border border-[var(--color-border-strong)] bg-white px-3" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)}><option value="">Everyone</option>{trip?.members.map((entry) => { const member = populated(entry.user); const id = refId(entry.user); return <option key={id} value={id}>{member?.name ?? "Trip member"}</option> })}</select></label>
          <div className="flex justify-end gap-2"><Button type="button" variant="systemSecondary" onClick={() => setDialogOpen(false)}>Cancel</Button><Button type="submit" variant="systemPrimary" loading={saving}>{editId ? "Save item" : "Add item"}</Button></div>
        </form>
      </div>}
    </div>
  )
}
