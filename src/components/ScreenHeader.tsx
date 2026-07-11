interface ScreenHeaderProps {
  title: string
  subtitle?: string
}

export function ScreenHeader({ title, subtitle }: ScreenHeaderProps) {
  return (
    <header className="flex items-end justify-between gap-3 pt-6 pb-4">
      <div className="min-w-0">
        <h1 className="font-heading text-[1.7rem] leading-none font-semibold tracking-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
        )}
      </div>
    </header>
  )
}
