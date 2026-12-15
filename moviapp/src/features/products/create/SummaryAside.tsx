import { Reveal } from '../../../components/ui/Reveal'
import type { WizardSummary } from './StepReview'

function Row({ label, children, mono = false }: { label: string; children: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-muted">{label}</dt>
      <dd className={`m-0 text-right ${mono ? 'font-mono text-[12.5px]' : 'font-semibold tabular-nums'}`}>{children}</dd>
    </div>
  )
}

/** Resumen lateral (solo desktop): se actualiza en vivo, "—" en lo que falta. */
export function SummaryAside({ summary, withStock }: { summary: WizardSummary; withStock: boolean }) {
  return (
    <Reveal
      index={3}
      className="hidden min-w-0 flex-[1_1_280px] flex-col gap-3.5 rounded-card border border-border bg-surface p-5 shadow-sh-1 md:flex"
    >
      <h2 className="text-[15px] font-bold text-text">Resumen</h2>
      <dl className="m-0 flex flex-col gap-2.5 text-body-sm">
        <Row label="Nombre">{summary.name}</Row>
        <Row label="Categoría">{summary.category}</Row>
        <Row label="Código base" mono>
          {summary.code}
        </Row>
        <Row label="Atributos">{summary.attributes}</Row>
        <Row label="Variantes">{summary.variants}</Row>
        {withStock && <Row label="Unidades">{summary.units}</Row>}
      </dl>
      <p className="border-t border-ink-100 pt-3 text-[12.5px] leading-normal text-text-muted">
        Formato de código: <span className="font-mono">BASE-TALLE-COLOR</span> (3 letras del color).
      </p>
    </Reveal>
  )
}
