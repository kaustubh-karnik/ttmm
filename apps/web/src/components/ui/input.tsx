import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-12 w-full min-w-0 rounded-base border-2 border-border bg-secondary-background selection:bg-main selection:text-main-foreground px-3.5 py-2 text-base font-base transition-shadow text-foreground file:border-0 file:bg-transparent file:text-sm file:font-heading placeholder:text-muted/70 focus-visible:outline-hidden focus-visible:shadow-shadow focus-visible:bg-[#fffbea] aria-invalid:border-owe aria-invalid:bg-[#fff0f0] disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  )
}

export { Input }
