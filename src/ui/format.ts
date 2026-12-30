const count = new Intl.NumberFormat('th-TH-u-nu-latn')
const share = new Intl.NumberFormat('th-TH-u-nu-latn', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

export const number = (n: number) => count.format(n)
export const percent = (n: number) => share.format(n)
