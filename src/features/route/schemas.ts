import { z } from 'zod'

export const stopNameSchema = z
  .string()
  .trim()
  .min(1, 'Give the stop a name.')
  .max(120, 'Keep the name under 120 characters.')

export const groupNameSchema = z
  .string()
  .trim()
  .min(1, 'Give the group a name, e.g. the city.')
  .max(80, 'Keep the group name under 80 characters.')

export const notesSchema = z.string().max(2000, 'Notes can be up to 2000 characters.')
