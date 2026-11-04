import { z } from 'zod'

z.config(z.locales.tr())

export const appInfoSchema = z.object({
  name: z.string(),
  motto: z.string()
})

export const pingRequestSchema = z.strictObject({
  message: z.string().min(1).max(100)
})

export const pingResponseSchema = z.object({
  message: z.string(),
  receivedAt: z.string()
})

export const settingKeySchema = z
  .string()
  .max(64)
  .regex(
    /^[a-z][a-z0-9_.]*$/,
    'Anahtar küçük harfle başlamalı; harf, rakam, nokta ve alt çizgi içerebilir'
  )

export const settingGetRequestSchema = z.strictObject({ key: settingKeySchema })

export const settingSetRequestSchema = z.strictObject({
  key: settingKeySchema,
  value: z.string().max(1000)
})

export const settingGetResponseSchema = z.object({
  key: z.string(),
  value: z.string().nullable()
})

/** IPC kanalları: her kanalın istek ve yanıt şeması burada tanımlanır. */
export const ipcContract = {
  'app:get-info': { request: z.undefined(), response: appInfoSchema },
  'app:ping': { request: pingRequestSchema, response: pingResponseSchema },
  'setting:get': { request: settingGetRequestSchema, response: settingGetResponseSchema },
  'setting:set': {
    request: settingSetRequestSchema,
    response: settingGetResponseSchema.extend({ value: z.string() })
  }
} as const

export type IpcContract = typeof ipcContract
export type IpcChannel = keyof IpcContract
export type IpcRequest<C extends IpcChannel> = z.input<IpcContract[C]['request']>
export type IpcResponse<C extends IpcChannel> = z.output<IpcContract[C]['response']>
