export type ButtonElementProps = {
  href?: string
  type?: 'button' | 'submit' | 'reset'
}

export type ButtonProps = ButtonElementProps & {
  size?: 'sm' | 'md' | 'lg'
  variant?:
    | 'primary'
    | 'secondary'
    | 'ghost'
    | 'ghost-primary'
    | 'ghost-danger'
    | 'outline'
    | 'danger'
}
