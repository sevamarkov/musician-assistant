type PlaceholderWidgetProps = {
  title: string
  description: string
}

export default function PlaceholderWidget({ title, description }: PlaceholderWidgetProps) {
  return (
    <article className="rounded-2xl border border-white/10 bg-white/5 p-5 shadow-[0_10px_30px_rgba(0,0,0,0.25)] backdrop-blur">
      <h3 className="text-sm font-semibold tracking-wide text-slate-100">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">{description}</p>
    </article>
  )
}
