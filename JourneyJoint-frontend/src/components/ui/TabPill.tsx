import { cn } from "@/lib/utils"

interface TabPillProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean
}

function TabPill({ active = false, className, children, ...props }: TabPillProps) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      data-state={active ? "active" : "inactive"}
      className={cn(
        "relative inline-flex min-h-11 items-center justify-center rounded-[var(--radius-pill)] px-4 text-sm font-bold text-[var(--color-text)] hover:bg-[var(--color-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-edge)] disabled:cursor-not-allowed disabled:opacity-50",
        "after:absolute after:inset-x-3 after:bottom-1 after:h-0.5 after:bg-[var(--color-primary)] after:content-['']",
        active
          ? "bg-[var(--color-highlight)] after:opacity-100"
          : "bg-transparent after:opacity-0",
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export { TabPill }
