import { useId } from "react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

interface TextFieldProps extends Omit<React.ComponentProps<"input">, "id"> {
  label: string
  error?: string
  id?: string
}

function TextField({ label, error, id, className, ...props }: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`

  return (
    <div className="grid gap-2">
      <Label htmlFor={inputId} className="text-[var(--color-text)]">
        {label}
      </Label>
      <Input
        {...props}
        id={inputId}
        className={cn(
          "h-11 rounded-[var(--radius-input)] border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] focus-visible:border-[var(--color-primary)] focus-visible:ring-[var(--color-primary)]/30",
          className
        )}
        aria-invalid={Boolean(error) || props["aria-invalid"]}
        aria-describedby={error ? errorId : props["aria-describedby"]}
      />
      {error && (
        <p id={errorId} className="text-sm font-bold text-[var(--color-text)]" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export { TextField }
