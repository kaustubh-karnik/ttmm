import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[96px] w-full rounded-base border-2 border-border bg-secondary-background selection:bg-main selection:text-main-foreground px-3.5 py-2.5 text-base font-base text-foreground placeholder:text-muted/70 transition-shadow focus-visible:outline-none focus-visible:shadow-shadow focus-visible:bg-[#fffbea] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-owe",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
