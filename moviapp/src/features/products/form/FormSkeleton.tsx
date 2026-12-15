import { Skeleton } from '../../../components/ui/Skeleton'

export function FormSkeleton() {
  return (
    <div className="flex flex-col gap-4 md:gap-5" aria-busy="true" aria-label="Cargando">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-9 w-72 max-w-full" />
      <Skeleton className="h-8 w-full max-w-xl" />
      <Skeleton className="h-72" />
    </div>
  )
}
