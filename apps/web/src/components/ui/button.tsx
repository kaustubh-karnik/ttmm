import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import * as React from "react"

import { cn } from "@/lib/utils"

/** Pressable buttons: they drop into their own shadow on press (see `.press` in index.css). */
const buttonVariants = cva(
  "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-base font-heading text-[0.95rem] font-bold tracking-[-0.01em] gap-2 select-none [&_svg]:pointer-events-none [&_svg]:size-[1.15em] [&_svg]:shrink-0 [&_svg]:stroke-[2.5] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45 disabled:shadow-none data-disabled:pointer-events-none data-disabled:opacity-45 data-disabled:shadow-none",
  {
    variants: {
      variant: {
        default: "press bg-main text-main-foreground border-2 border-border shadow-shadow",
        neutral: "press bg-secondary-background text-foreground border-2 border-border shadow-shadow",
        accent: "press bg-accent text-black border-2 border-border shadow-shadow",
        danger: "press bg-owe text-black border-2 border-border shadow-shadow",
        noShadow: "bg-main text-main-foreground border-2 border-border",
        ghost: "text-foreground border-2 border-transparent hover:border-border hover:bg-secondary-background",
        reverse:
          "text-main-foreground bg-main border-2 border-border transition-all hover:translate-x-reverseBoxShadowX hover:translate-y-reverseBoxShadowY hover:shadow-shadow",
      },
      size: {
        default: "h-11 px-5",
        xs: "h-8 gap-1.5 px-2.5 text-xs",
        sm: "h-10 px-3.5 text-sm",
        lg: "h-13 px-7 text-base",
        icon: "size-11 min-w-[44px]",
        "icon-xs": "size-8 min-w-[44px]",
        "icon-sm": "size-10 min-w-[44px]",
        "icon-lg": "size-13",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

function Button({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof ButtonPrimitive> &
  VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
