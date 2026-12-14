import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { z } from "zod";
import { SALE_PAYMENT_METHODS, dateStringSchema, reasonSchema, salePlanSchema } from "@platform/shared";
import { CurrentUser, Roles, zod, type AuthUser } from "@platform/nest-common";
import { SALES, SALES_MANAGERS } from "../access";
import { ReceiptsService } from "../rentals/receipts.service";
import { SALE_SLIP_MAX_BYTES, SalesService } from "./sales.service";

/** Multipart form fields arrive as strings, so the payment form is parsed here. */
const salePaymentFormSchema = z.object({
  amountMinor: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  method: z.enum(SALE_PAYMENT_METHODS),
  reference: z.string().trim().max(200).optional().nullable(),
  paidAt: dateStringSchema,
});

/**
 * Sales payment plans. Everyone in sales can see the plans on the leads they can see; only sales managers
 * and the owner set plans, record money and void payments.
 */
@Controller()
@Roles(...SALES)
export class SalesController {
  constructor(
    private readonly sales: SalesService,
    private readonly receipts: ReceiptsService,
  ) {}

  @Get("sale-plans")
  list(@CurrentUser() user: AuthUser) {
    return this.sales.list(user);
  }

  @Get("leads/:id/sale-plan")
  detail(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.sales.detail(user, id);
  }

  @Put("leads/:id/sale-plan")
  @Roles(...SALES_MANAGERS)
  setPlan(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body(zod(salePlanSchema)) body: z.infer<typeof salePlanSchema>) {
    return this.sales.setPlan(user, id, body);
  }

  @Post("leads/:id/sale-payments")
  @Roles(...SALES_MANAGERS)
  @UseInterceptors(FileInterceptor("slip", { limits: { fileSize: SALE_SLIP_MAX_BYTES } }))
  async record(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zod(salePaymentFormSchema)) body: z.infer<typeof salePaymentFormSchema>,
    @UploadedFile() slip?: Express.Multer.File,
  ) {
    return { payment: await this.sales.recordPayment(user, id, body, slip) };
  }

  @Post("sale-payments/:id/void")
  @Roles(...SALES_MANAGERS)
  @HttpCode(200)
  async void(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body(zod(reasonSchema)) body: z.infer<typeof reasonSchema>) {
    return { payment: await this.sales.voidPayment(user, id, body.reason) };
  }

  @Get("sale-payments/:id/receipt.pdf")
  async receipt(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response) {
    await this.sales.paymentFor(user, id);
    const pdf = await this.receipts.saleReceiptPdf(id);
    res.setHeader("content-type", "application/pdf");
    res.setHeader("content-disposition", `inline; filename="${pdf.filename}"`);
    res.send(pdf.body);
  }

  @Get("sale-payments/:id/slip")
  async slip(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response) {
    const file = await this.sales.slip(user, id);
    res.setHeader("content-type", file.contentType);
    res.send(file.body);
  }
}
