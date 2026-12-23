import { cn } from "@/lib/utils"

interface ListRowProps extends React.HTMLAttributes<HTMLDivElement> {
  label: React.ReactNode
  value?: React.ReactNode
}

function ListRow({ label, value, className, children, ...props }: ListRowProps) {
  return (
    <div
      className={cn(
        "flex min-h-11 items-center justify-between gap-4 border-b border-dashed border-[var(--color-border-strong)] py-2 text-[var(--color-text)] last:border-b-0",
        className
      )}
      {...props}
    >
      <span>{label}</span>
      {value !== undefined ? <strong>{value}</strong> : children}
    </div>
  )
}

export { ListRow }
