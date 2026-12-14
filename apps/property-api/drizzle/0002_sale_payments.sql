-- Sales payment plans: the agreed price of a sold unit, its instalments, and the buyer's payments.
CREATE TABLE "sale_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"price_minor" bigint NOT NULL,
	"currency" text DEFAULT 'ETB' NOT NULL,
	"notes" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sale_instalments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"label" text NOT NULL,
	"due_date" date NOT NULL,
	"amount_minor" bigint NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sale_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"paid_at" date NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"receipt_number" text NOT NULL,
	"status" text DEFAULT 'VALID' NOT NULL,
	"void_reason" text,
	"voided_at" timestamp with time zone,
	"voided_by_id" uuid,
	"slip_key" text,
	"recorded_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_payments_receipt_number_unique" UNIQUE("receipt_number")
);
--> statement-breakpoint
ALTER TABLE "sale_plans" ADD CONSTRAINT "sale_plans_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_plans" ADD CONSTRAINT "sale_plans_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_plans" ADD CONSTRAINT "sale_plans_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_plans" ADD CONSTRAINT "sale_plans_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_instalments" ADD CONSTRAINT "sale_instalments_plan_id_sale_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."sale_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_plan_id_sale_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."sale_plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_voided_by_id_users_id_fk" FOREIGN KEY ("voided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sale_plans_lead_unique" ON "sale_plans" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "sale_plans_unit_idx" ON "sale_plans" USING btree ("unit_id");--> statement-breakpoint
CREATE INDEX "sale_plans_customer_idx" ON "sale_plans" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "sale_instalments_plan_idx" ON "sale_instalments" USING btree ("plan_id","due_date");--> statement-breakpoint
CREATE INDEX "sale_payments_plan_idx" ON "sale_payments" USING btree ("plan_id","paid_at");--> statement-breakpoint
CREATE INDEX "sale_payments_paid_idx" ON "sale_payments" USING btree ("status","paid_at");
