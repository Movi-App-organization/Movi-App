import { createElement } from 'react'
import type { ComponentType, ReactElement } from 'react'
import type { MovementDetail } from '../../../types/movement-detail'
import { ProductCreateContent, ProductEditContent } from './ProductContent'
import { ReturnContent } from './ReturnContent'
import { SaleContent } from './SaleContent'
import { StockInContent, StockOutContent } from './StockContent'

type ContentMap = { [K in MovementDetail['type']]: ComponentType<{ detail: Extract<MovementDetail, { type: K }> }> }

/** Un componente de contenido por tipo (sin mega-switch en JSX). */
export const CONTENT: ContentMap = {
  sale: SaleContent,
  return: ReturnContent,
  stock_in: StockInContent,
  stock_out: StockOutContent,
  product_edit: ProductEditContent,
  product_create: ProductCreateContent,
}

/** Elige el componente de contenido según el tipo del movimiento. */
export function renderContent(detail: MovementDetail): ReactElement {
  return createElement(CONTENT[detail.type] as ComponentType<{ detail: MovementDetail }>, { detail })
}
