import { z } from 'zod'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './account-party'

/** Depo, kategori ve birim kartlarının ortak şema parçaları. */

const idSchema = z.number().int().positive()

const nameField = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(2, `${label} en az 2 karakter olmalı`)
    .max(max, `${label} en fazla ${max} karakter olmalı`)

const listRequestSchema = z.strictObject({
  search: z.string().trim().max(120).optional(),
  isActive: z.union([z.boolean(), z.literal('all')]).default(true),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
})

const listResponse = <T extends z.ZodType>(record: T) =>
  z.object({
    items: z.array(record),
    total: z.number().int().nonnegative(),
    page: z.number().int(),
    pageSize: z.number().int()
  })

const idRequestSchema = z.strictObject({ id: idSchema })

/* Kategori */

export const categoryInputSchema = z.strictObject({ name: nameField('Kategori adı', 80) })
export const categoryUpdateRequestSchema = categoryInputSchema.extend({ id: idSchema })
export const categoryRecordSchema = z.object({
  id: idSchema,
  name: z.string(),
  isActive: z.boolean(),
  createdAt: z.string()
})
export const categoryListRequestSchema = listRequestSchema
export const categoryListResponseSchema = listResponse(categoryRecordSchema)
export const categoryIdRequestSchema = idRequestSchema
export type CategoryInput = z.output<typeof categoryInputSchema>
export type CategoryRecord = z.output<typeof categoryRecordSchema>

/* Birim */

export const unitInputSchema = z.strictObject({
  name: nameField('Birim adı', 40),
  code: z
    .string()
    .trim()
    .min(1, 'Birim kodu boş olamaz')
    .max(10, 'Birim kodu en fazla 10 karakter olmalı')
    .transform((v) => v.toUpperCase())
})
export const unitUpdateRequestSchema = unitInputSchema.extend({ id: idSchema })
export const unitRecordSchema = z.object({
  id: idSchema,
  name: z.string(),
  code: z.string(),
  isActive: z.boolean(),
  createdAt: z.string()
})
export const unitListRequestSchema = listRequestSchema
export const unitListResponseSchema = listResponse(unitRecordSchema)
export const unitIdRequestSchema = idRequestSchema
export type UnitInput = z.output<typeof unitInputSchema>
export type UnitRecord = z.output<typeof unitRecordSchema>

/* Depo */

export const warehouseInputSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .max(20, 'Depo kodu en fazla 20 karakter olmalı')
    .refine(
      (v) => v === '' || /^[A-Za-z0-9-]+$/.test(v),
      'Depo kodu yalnızca harf, rakam ve tire içerebilir; boş bırakırsanız otomatik verilir'
    )
    .default(''),
  name: nameField('Depo adı', 80)
})
export const warehouseUpdateRequestSchema = warehouseInputSchema.extend({ id: idSchema })
export const warehouseRecordSchema = z.object({
  id: idSchema,
  code: z.string(),
  name: z.string(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.string()
})
export const warehouseListRequestSchema = listRequestSchema
export const warehouseListResponseSchema = listResponse(warehouseRecordSchema)
export const warehouseIdRequestSchema = idRequestSchema
export type WarehouseInput = z.output<typeof warehouseInputSchema>
export type WarehouseRecord = z.output<typeof warehouseRecordSchema>
