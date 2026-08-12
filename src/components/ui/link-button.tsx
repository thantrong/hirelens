import * as React from "react";
import Link from "next/link";
import {
  buttonVariants,
  type ButtonVariant,
  type ButtonSize,
} from "@/components/ui/button";

export function LinkButton({
  href,
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <Link
      href={href}
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}
