import { z } from "zod";

const httpUrlSchema = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Target URL must use http or https protocol" },
  );

const headersMapSchema = z.record(z.string().trim().min(1), z.string());

export const createMonitorSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(100, "Max 100 chars"),
    url: httpUrlSchema,
    method: z.enum(["GET", "POST"]).default("GET"),
    headers: headersMapSchema.optional().default({}),
    requestBody: z.string().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.method === "GET" && data.requestBody) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["requestBody"],
        message: "requestBody is only allowed when method is POST",
      });
    }
    if (data.requestBody) {
      try {
        JSON.parse(data.requestBody);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["requestBody"],
          message: "requestBody must be valid JSON",
        });
      }
    }
  });

export const updateMonitorSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    url: httpUrlSchema.optional(),
    method: z.enum(["GET", "POST"]).optional(),
    headers: headersMapSchema.optional(),
    requestBody: z.string().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.method === "GET" && data.requestBody) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["requestBody"],
        message: "requestBody is only allowed when method is POST",
      });
    }
    if (data.requestBody) {
      try {
        JSON.parse(data.requestBody);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["requestBody"],
          message: "requestBody must be valid JSON",
        });
      }
    }
  });

export const promoteBaselineSchema = z.object({
  checkRunId: z.string().trim().min(1, "checkRunId is required"),
});

