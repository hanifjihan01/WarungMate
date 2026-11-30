import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'dark' | 'quiet' | 'ghost'
}

export function Button({ variant = 'primary', className, type = 'button', ...props }: ButtonProps) {
  const variantClass = {
    primary: 'button-primary',
    dark: 'button-dark',
    quiet: 'button-quiet',
    ghost: 'button-ghost',
  }[variant]

  return <button type={type} className={cn('button', variantClass, className)} {...props} />
}
