export function generateVariantCode(productId, sequence) {
  const seqWidth = sequence > 99 ? 3 : 2;
  return `${String(productId).padStart(6, '0')}${String(sequence).padStart(seqWidth, '0')}`;
}
