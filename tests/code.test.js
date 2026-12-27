import { expect, it } from 'vitest'
import { lireCode } from '../src/code.js'

it('accepte les codes valides et refuse les autres', () => {
  expect(lireCode('4006381333931')).toBe('4006381333931')
  expect(lireCode('4 006381 333931')).toBe('4006381333931')
  expect(lireCode('036000291452')).toBe('0036000291452') // UPC-A
  expect(lireCode('96385074')).toBe('96385074')
  for (const x of ['4006381333932', '400638133393', '', 'abc', '123']) expect(lireCode(x)).toBe('')
})
